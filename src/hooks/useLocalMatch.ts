import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { inspectionWarningEvents, playAlertSound, vibrateAlert } from '../lib/alerts'
import { createId } from '../lib/id'
import { generateScramble } from '../lib/scramble'
import { getApplicationRepository } from '../lib/repository/authority'
import { ACTIVITY_LOCK, holdShared, MATCH_WRITER_LOCK, setTimingActive, tryHold } from '../lib/repository/tabLocks'
import {
  buildMatchDraft,
  countdownDigit,
  createCommittedMatchCandidate,
  createLiveMatchState,
  transitionLiveMatch,
  type LiveMatchEvent,
  type LiveMatchSnapshotSettings,
  type LiveMatchState,
} from '../lib/multiplayer/machine'
import {
  createEmptyMatchesData,
  recordMatchDeletion,
  revokeMatchDeletion,
} from '../lib/multiplayer/storage'
import { deriveMatchScore } from '../lib/multiplayer/scoring'
import {
  SEATS,
  type MatchDraft,
  type MatchEventOptions,
  type MatchInputKind,
  type MatchInspectionConfig,
  type MatchRecord,
  type MatchRound,
  type MatchesData,
  type RoundCorrectionEntry,
  type Seat,
  type SeatResult,
} from '../lib/multiplayer/types'
import type { Penalty, PuzzleEvent, Settings } from '../types'

export interface StartMatchConfig {
  event: PuzzleEvent
  eventOptions?: MatchEventOptions
  players: Record<Seat, { name: string; inputKind: MatchInputKind }>
  targetWins: number
  inspection: MatchInspectionConfig
}

export interface LiveDisplaySnapshot {
  countdown: 3 | 2 | 1 | null
  inspectionElapsedMs: number
  laneElapsedMs: Record<Seat, number>
}

export interface UseLocalMatchOptions {
  matchesData: MatchesData
  onMatchesChange: (next: MatchesData) => void
  settings: Settings
  announce: (message: string) => void
  onMatchLockChange?: (locked: boolean) => void
}

const EMPTY_DISPLAY: LiveDisplaySnapshot = {
  countdown: null,
  inspectionElapsedMs: 0,
  laneElapsedMs: { left: 0, right: 0 },
}

export function useLocalMatch(options: UseLocalMatchOptions) {
  const { matchesData, onMatchesChange, settings, announce, onMatchLockChange } = options
  const [live, setLive] = useState<LiveMatchState | null>(null)
  const [display, setDisplay] = useState<LiveDisplaySnapshot>(EMPTY_DISPLAY)
  const [writerBlocked, setWriterBlocked] = useState<string | null>(null)

  const liveRef = useRef<LiveMatchState | null>(null)
  const matchesRef = useRef<MatchesData>(matchesData)
  const settingsRef = useRef<Settings>(settings)
  const announceRef = useRef(announce)
  const onMatchesChangeRef = useRef(onMatchesChange)
  const onMatchLockChangeRef = useRef(onMatchLockChange)
  const lockReleaseRef = useRef<(() => void) | null>(null)
  const activityReleaseRef = useRef<(() => void) | null>(null)
  const warnedRef = useRef<{ startedAt: number | null; '8s': boolean; '12s': boolean }>({
    startedAt: null,
    '8s': false,
    '12s': false,
  })
  const scrambleAbortRef = useRef<AbortController | null>(null)
  const lastDraftKeyRef = useRef<string>('')
  const prevPhaseRef = useRef<LiveMatchState['phase'] | null>(null)

  useLayoutEffect(() => {
    matchesRef.current = matchesData
    settingsRef.current = settings
    announceRef.current = announce
    onMatchesChangeRef.current = onMatchesChange
    onMatchLockChangeRef.current = onMatchLockChange
  })

  const releaseMatchLocks = useCallback(() => {
    if (activityReleaseRef.current) {
      activityReleaseRef.current()
      activityReleaseRef.current = null
    }
    if (lockReleaseRef.current) {
      lockReleaseRef.current()
      lockReleaseRef.current = null
    }
    setTimingActive(false)
    onMatchLockChangeRef.current?.(false)
  }, [])

  const acquireMatchLocks = useCallback(async (): Promise<boolean> => {
    if (!lockReleaseRef.current) {
      const release = await tryHold(MATCH_WRITER_LOCK)
      if (!release) {
        setWriterBlocked('Another CubeLab tab is currently scoring a local match. You can view history here, but cannot score the same match.')
        return false
      }
      lockReleaseRef.current = release
    }
    setWriterBlocked(null)
    if (!activityReleaseRef.current) {
      activityReleaseRef.current = holdShared(ACTIVITY_LOCK)
    }
    setTimingActive(true)
    onMatchLockChangeRef.current?.(true)
    return true
  }, [])

  const persistMatches = useCallback(async (
    next: MatchesData,
    base: MatchesData,
    scheduleCount = 0,
  ): Promise<boolean> => {
    const repository = getApplicationRepository()
    if (!repository) {
      matchesRef.current = next
      onMatchesChangeRef.current(next)
      return true
    }
    const ok = await repository.saveMatches(next, base, scheduleCount)
    if (ok) {
      const updated = repository.getMatchesData()
      matchesRef.current = updated
      onMatchesChangeRef.current(updated)
    }
    return ok
  }, [])

  const queueDraft = useCallback((state: LiveMatchState) => {
    const draft = buildMatchDraft(state, Date.now())
    const key = draft ? JSON.stringify({
      m: draft.matchId,
      r: draft.roundId,
      p: draft.phase,
      l: draft.seats.left,
      ri: draft.seats.right,
      s: draft.scramble,
    }) : ''
    if (key === lastDraftKeyRef.current) return
    lastDraftKeyRef.current = key

    const base = matchesRef.current
    const existingIndex = base.matches.findIndex((m) => m.id === state.match.id)
    const nextMatches = existingIndex === -1
      ? [state.match, ...base.matches]
      : base.matches.map((m, idx) => (idx === existingIndex ? state.match : m))
    const next: MatchesData = {
      version: 1,
      matches: nextMatches,
      draft,
    }
    void persistMatches(next, base, 0)
  }, [persistMatches])

  const announcePhaseChange = useCallback((prev: LiveMatchState | null, next: LiveMatchState) => {
    if (prev?.phase === next.phase && prev?.falseStartSeat === next.falseStartSeat) return
    prevPhaseRef.current = next.phase
    if (next.falseStartSeat) {
      const name = next.match.players[next.falseStartSeat].name
      announceRef.current(`False start by ${name}. Countdown cancelled. Reset and confirm ready to continue.`)
      return
    }
    switch (next.phase) {
      case 'scrambling':
        announceRef.current(`Round ${next.ordinal}. Ready check.`)
        break
      case 'countdown':
        announceRef.current('Countdown started. 3, 2, 1.')
        break
      case 'inspection':
        announceRef.current('Inspection started.')
        break
      case 'active':
        if (prev?.phase !== 'inspection') announceRef.current('Go.')
        break
      case 'review':
        announceRef.current(`Round ${next.ordinal} ready for review.`)
        break
      case 'interrupted':
        announceRef.current('Round interrupted. Review affected results before scoring.')
        break
      case 'committed':
        announceRef.current(`Round ${next.ordinal} saved.`)
        break
      case 'finished': {
        const score = deriveMatchScore(next.match)
        if (score.winner) {
          announceRef.current(`Match complete. ${next.match.players[score.winner].name} wins ${score.left} to ${score.right}.`)
        }
        break
      }
    }
  }, [])

  /** Single synchronous dispatch path: updates `liveRef` BEFORE notifying React. */
  const dispatch = useCallback((event: LiveMatchEvent): LiveMatchState | null => {
    const prev = liveRef.current
    if (!prev) return null
    const next = transitionLiveMatch(prev, event)
    if (next === prev) return prev
    liveRef.current = next
    setLive(next)
    announcePhaseChange(prev, next)

    // Keep activity/timing lock held while countdown, inspection, active, review or interrupted.
    if (
      next.phase === 'countdown' ||
      next.phase === 'inspection' ||
      next.phase === 'active' ||
      next.phase === 'review' ||
      next.phase === 'interrupted'
    ) {
      setTimingActive(true)
      if (!activityReleaseRef.current) {
        activityReleaseRef.current = holdShared(ACTIVITY_LOCK)
      }
      onMatchLockChangeRef.current?.(true)
    } else if (next.phase === 'committed' || next.phase === 'finished') {
      releaseMatchLocks()
    }

    // Non-blocking draft journaling when results or phase boundaries change.
    if (
      event.type === 'external-stop' ||
      event.type === 'keyboard-down' ||
      event.type === 'manual-submit' ||
      event.type === 'review-edit' ||
      event.type === 'window-blur' ||
      event.type === 'interrupt' ||
      event.type === 'external-reset' ||
      event.type === 'start-countdown'
    ) {
      queueDraft(next)
    }
    return next
  }, [announcePhaseChange, queueDraft, releaseMatchLocks])

  const requestScramble = useCallback(async (match: MatchRecord, roundId: string, freshWorker = false) => {
    scrambleAbortRef.current?.abort()
    const controller = new AbortController()
    scrambleAbortRef.current = controller
    try {
      const scramble = await generateScramble(match.event, {
        cubeSize: match.eventOptions?.cubeSize,
        signal: controller.signal,
        freshWorker,
      })
      if (controller.signal.aborted) return
      const current = liveRef.current
      if (!current || current.match.id !== match.id || current.roundId !== roundId) return
      dispatch({ type: 'scramble-ready', scramble })
    } catch (error) {
      if (controller.signal.aborted) return
      const current = liveRef.current
      if (!current || current.match.id !== match.id || current.roundId !== roundId) return
      dispatch({
        type: 'scramble-error',
        message: error instanceof Error ? error.message : 'Could not generate scramble.',
      })
    }
  }, [dispatch])

  const snapshotSettings = (): LiveMatchSnapshotSettings => {
    const s = settingsRef.current
    return {
      startKeys: { ...s.multiplayerStartKeys },
      stopWithAnyKey: s.stopWithAnyKey,
      holdDurationMs: s.holdDurationMs,
    }
  }

  const startNewMatch = useCallback(async (
    config: StartMatchConfig,
    connected: Record<Seat, boolean>,
    generations: Record<Seat, number>,
  ): Promise<boolean> => {
    const locked = await acquireMatchLocks()
    if (!locked) return false
    const now = Date.now()
    const match: MatchRecord = {
      id: createId(),
      version: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      event: config.event,
      ...(config.eventOptions ? { eventOptions: config.eventOptions } : {}),
      players: {
        left: { name: config.players.left.name, inputKind: config.players.left.inputKind },
        right: { name: config.players.right.name, inputKind: config.players.right.inputKind },
      },
      targetWins: config.targetWins,
      inspection: { ...config.inspection },
      status: 'in-progress',
      roundOrder: [],
      rounds: [],
    }
    const roundId = createId()
    const initial = createLiveMatchState(match, snapshotSettings(), roundId, {
      connected,
      generations,
    })
    lastDraftKeyRef.current = ''
    liveRef.current = initial
    setLive(initial)
    announceRef.current(`Match started: ${match.players.left.name} vs ${match.players.right.name}.`)

    const base = matchesRef.current
    const saved = await persistMatches({ version: 1, matches: [match, ...base.matches], draft: null }, base, 0)
    if (!saved) {
      announceRef.current('Warning: match could not be saved yet. Retry when saving recovers.')
    }
    void requestScramble(match, roundId)
    return true
  }, [acquireMatchLocks, persistMatches, requestScramble])

  const resumeDraftMatch = useCallback(async (
    match: MatchRecord,
    draft: MatchDraft | null,
    connected: Record<Seat, boolean>,
    generations: Record<Seat, number>,
  ): Promise<boolean> => {
    const locked = await acquireMatchLocks()
    if (!locked) return false
    const roundId = draft?.roundId ?? createId()
    const initial = createLiveMatchState(match, snapshotSettings(), roundId, {
      draft,
      connected,
      generations,
    })
    lastDraftKeyRef.current = ''
    liveRef.current = initial
    setLive(initial)
    if (!initial.scramble && initial.phase === 'scrambling') {
      void requestScramble(match, roundId)
    }
    return true
  }, [acquireMatchLocks, requestScramble])

  const retryScramble = useCallback(() => {
    const current = liveRef.current
    if (!current || current.phase !== 'scrambling') return
    dispatch({ type: 'scramble-retry' })
    void requestScramble(current.match, current.roundId, true)
  }, [dispatch, requestScramble])

  /** Snapshots latest keyboard bindings/stop policy right before countdown starts. */
  const startCountdown = useCallback(() => {
    const current = liveRef.current
    if (!current) return
    const refreshed: LiveMatchState = {
      ...current,
      settings: snapshotSettings(),
    }
    liveRef.current = refreshed
    setLive(refreshed)
    dispatch({ type: 'start-countdown', at: performance.now() })
  }, [dispatch])

  /** Commits both results and revision in one atomic repository write with readback check. */
  const commitRound = useCallback(async (): Promise<boolean> => {
    const current = liveRef.current
    if (!current) return false
    const idempotencyKey = current.commitKey ?? `${current.roundId}:${current.match.revision}`
    const candidate = createCommittedMatchCandidate(current, idempotencyKey, Date.now())
    if (!candidate) return false
    dispatch({ type: 'commit-start', idempotencyKey })

    const base = matchesRef.current
    const existingIndex = base.matches.findIndex((m) => m.id === candidate.id)
    const nextMatches = existingIndex === -1
      ? [candidate, ...base.matches]
      : base.matches.map((m, idx) => (idx === existingIndex ? candidate : m))
    const nextData: MatchesData = {
      version: 1,
      matches: nextMatches,
      draft: null,
    }

    const ok = await persistMatches(nextData, base, 1)
    if (!ok) {
      // Checked readback: if an ambiguous write actually committed this idempotency key, adopt it.
      const repo = getApplicationRepository()
      if (repo) {
        await repo.refresh().catch(() => undefined)
        const stored = repo.getMatchesData()
        const match = stored.matches.find((m) => m.id === candidate.id)
        const committedRound = match?.rounds.find(
          (r) => r.id === current.roundId && r.state === 'committed' && r.idempotencyKey === idempotencyKey,
        )
        if (match && committedRound) {
          matchesRef.current = stored
          onMatchesChangeRef.current(stored)
          lastDraftKeyRef.current = ''
          dispatch({ type: 'commit-success', match })
          return true
        }
      }
      dispatch({
        type: 'commit-error',
        message: 'Could not save this round. Both results remain in review. Check storage and press Retry.',
      })
      return false
    }
    lastDraftKeyRef.current = ''
    dispatch({ type: 'commit-success', match: candidate })
    return true
  }, [dispatch, persistMatches])

  const advanceToNextRound = useCallback(() => {
    const current = liveRef.current
    if (!current || current.phase !== 'committed') return
    const nextRoundId = createId()
    const next = dispatch({ type: 'next-round', nextRoundId })
    if (next) {
      void requestScramble(next.match, nextRoundId)
    }
  }, [dispatch, requestScramble])

  const undoLastRound = useCallback(async (): Promise<boolean> => {
    const current = liveRef.current
    if (!current || !current.canUndoLastRound) return false
    const lastIndex = [...current.match.rounds].map((r) => r.state).lastIndexOf('committed')
    if (lastIndex === -1) return false
    const targetRound = current.match.rounds[lastIndex]!
    const remaining = current.match.rounds.filter((_, idx) => idx !== lastIndex)
    const reopenedMatch: MatchRecord = {
      ...current.match,
      revision: current.match.revision + 1,
      updatedAt: Date.now(),
      status: 'in-progress',
      roundOrder: remaining.map((r) => r.id),
      rounds: remaining,
    }
    const base = matchesRef.current
    const nextData: MatchesData = {
      version: 1,
      matches: base.matches.map((m) => (m.id === reopenedMatch.id ? reopenedMatch : m)),
      draft: {
        matchId: reopenedMatch.id,
        roundId: targetRound.id,
        ordinal: targetRound.ordinal,
        scramble: targetRound.scramble,
        phase: 'review',
        seats: targetRound.seats,
        updatedAt: Date.now(),
      },
    }
    const ok = await persistMatches(nextData, base, 0)
    if (!ok) {
      announceRef.current('Could not undo the last round. Please retry.')
      return false
    }
    lastDraftKeyRef.current = ''
    dispatch({ type: 'undo-last-round', match: reopenedMatch, reopenedRound: targetRound })
    return true
  }, [dispatch, persistMatches])

  const voidCurrentRound = useCallback(async (reason: string): Promise<boolean> => {
    const current = liveRef.current
    if (!current) return false
    const nextRoundId = createId()
    const next = dispatch({ type: 'void-round', reason: reason.trim() || 'Voided by players', nextRoundId })
    if (!next) return false
    const base = matchesRef.current
    const nextData: MatchesData = {
      version: 1,
      matches: base.matches.map((m) => (m.id === next.match.id ? next.match : m)),
      draft: null,
    }
    await persistMatches(nextData, base, 0)
    void requestScramble(next.match, nextRoundId)
    return true
  }, [dispatch, persistMatches, requestScramble])

  const rematch = useCallback(async (
    connected: Record<Seat, boolean>,
    generations: Record<Seat, number>,
  ): Promise<boolean> => {
    const current = liveRef.current
    if (!current) return false
    return startNewMatch(
      {
        event: current.match.event,
        eventOptions: current.match.eventOptions,
        players: current.match.players,
        targetWins: current.match.targetWins,
        inspection: current.match.inspection,
      },
      connected,
      generations,
    )
  }, [startNewMatch])

  const applyPostMatchCorrection = useCallback(async (
    matchId: string,
    roundId: string,
    seat: Seat,
    nextResult: SeatResult,
    reason?: string,
  ): Promise<boolean> => {
    const base = matchesRef.current
    const match = base.matches.find((m) => m.id === matchId)
    if (!match) return false
    const index = match.rounds.findIndex((r) => r.id === roundId)
    if (index === -1) return false
    const target = match.rounds[index]!
    const prev = target.seats[seat]
    const correctionEntry: RoundCorrectionEntry = {
      at: Date.now(),
      seat,
      previousRawMs: prev?.rawMs ?? null,
      previousPenalty: prev?.penalty ?? 'dnf',
      nextRawMs: nextResult.rawMs,
      nextPenalty: nextResult.penalty,
      ...(reason ? { reason: reason.slice(0, 200) } : {}),
    }
    const updatedRound: MatchRound = {
      ...target,
      seats: { ...target.seats, [seat]: nextResult },
      correctionHistory: [...(target.correctionHistory ?? []), correctionEntry],
    }
    const rounds = match.rounds.map((r, i) => (i === index ? updatedRound : r))
    const derived = deriveMatchScore({ ...match, rounds })
    const updatedMatch: MatchRecord = {
      ...match,
      revision: match.revision + 1,
      updatedAt: Date.now(),
      status: derived.winner !== null ? 'completed' : 'in-progress',
      rounds,
    }
    const ok = await persistMatches({
      version: 1,
      matches: base.matches.map((m) => (m.id === matchId ? updatedMatch : m)),
      draft: base.draft,
    }, base, 0)
    if (ok && liveRef.current?.match.id === matchId) {
      const nextLive = { ...liveRef.current, match: updatedMatch }
      liveRef.current = nextLive
      setLive(nextLive)
    }
    return ok
  }, [persistMatches])

  const deleteMatch = useCallback(async (matchId: string): Promise<MatchRecord | null> => {
    const base = matchesRef.current
    const removed = base.matches.find((m) => m.id === matchId) ?? null
    if (!removed) return null
    recordMatchDeletion(matchId)
    const ok = await persistMatches({
      version: 1,
      matches: base.matches.filter((m) => m.id !== matchId),
      draft: base.draft?.matchId === matchId ? null : base.draft,
    }, base, 0)
    return ok ? removed : null
  }, [persistMatches])

  const restoreDeletedMatch = useCallback(async (match: MatchRecord): Promise<boolean> => {
    const base = matchesRef.current
    if (base.matches.some((m) => m.id === match.id)) return true
    revokeMatchDeletion(match.id)
    return persistMatches({
      version: 1,
      matches: [match, ...base.matches].sort((a, b) => b.updatedAt - a.updatedAt),
      draft: base.draft,
    }, base, 0)
  }, [persistMatches])

  const exitActiveMatch = useCallback(() => {
    scrambleAbortRef.current?.abort()
    releaseMatchLocks()
    liveRef.current = null
    setLive(null)
    setDisplay(EMPTY_DISPLAY)
  }, [releaseMatchLocks])

  const hasUnsavedRound = live !== null && (
    live.phase === 'countdown' ||
    live.phase === 'inspection' ||
    live.phase === 'active' ||
    live.phase === 'review' ||
    live.phase === 'interrupted'
  )

  // Single requestAnimationFrame loop driving countdown, shared inspection cues, and both clock displays.
  useEffect(() => {
    if (!live) {
      setDisplay(EMPTY_DISPLAY)
      return
    }
    const activePhase =
      live.phase === 'countdown' ||
      live.phase === 'inspection' ||
      live.phase === 'active' ||
      SEATS.some((seat) => live.lanes[seat].phase === 'holding' || live.lanes[seat].phase === 'running')
    if (!activePhase) {
      setDisplay({
        countdown: null,
        inspectionElapsedMs: 0,
        laneElapsedMs: {
          left: live.lanes.left.result?.rawMs ?? 0,
          right: live.lanes.right.result?.rawMs ?? 0,
        },
      })
      return
    }

    let rafId = 0
    const step = () => {
      const now = performance.now()
      const current = dispatch({ type: 'tick', at: now }) ?? liveRef.current
      if (!current) return

      const digit = countdownDigit(current, now)
      const inspectionElapsedMs = current.inspectionStartedAt !== null
        ? Math.max(0, now - current.inspectionStartedAt)
        : 0

      // One shared set of 8s / 12s inspection cues using existing preferences.
      if (current.inspectionStartedAt !== null && current.match.inspection.enabled) {
        if (warnedRef.current.startedAt !== current.inspectionStartedAt) {
          warnedRef.current = { startedAt: current.inspectionStartedAt, '8s': false, '12s': false }
        }
        const s = settingsRef.current
        const events = inspectionWarningEvents(
          current.match.inspection.countDirection,
          current.match.inspection.warning8s,
          current.match.inspection.warning12s,
        )
        for (const warning of events) {
          const already = warnedRef.current[warning.key]
          if (!already && inspectionElapsedMs >= warning.elapsedMs) {
            warnedRef.current[warning.key] = true
            announceRef.current(warning.label)
            const tone = warning.key === '12s' ? 'danger' : 'warning'
            if (s.alertChannel.includes('sound')) playAlertSound(tone, s.alertVolume)
            if (s.alertChannel.includes('haptic')) vibrateAlert(tone)
          }
        }
      }

      const laneElapsedMs: Record<Seat, number> = {
        left:
          current.lanes.left.phase === 'running' && current.lanes.left.startedAt !== null
            ? Math.max(0, now - current.lanes.left.startedAt)
            : (current.lanes.left.result?.rawMs ?? 0),
        right:
          current.lanes.right.phase === 'running' && current.lanes.right.startedAt !== null
            ? Math.max(0, now - current.lanes.right.startedAt)
            : (current.lanes.right.result?.rawMs ?? 0),
      }
      setDisplay({ countdown: digit, inspectionElapsedMs, laneElapsedMs })
      rafId = window.requestAnimationFrame(step)
    }
    rafId = window.requestAnimationFrame(step)
    return () => window.cancelAnimationFrame(rafId)
  }, [dispatch, live])

  useEffect(() => () => {
    scrambleAbortRef.current?.abort()
    releaseMatchLocks()
  }, [releaseMatchLocks])

  const submitManualResult = useCallback((
    seat: Seat,
    rawMs: number | null,
    penalty: Penalty,
    inspectionRuling: Penalty | null,
  ) => {
    dispatch({ type: 'manual-submit', seat, rawMs, penalty, inspectionRuling })
  }, [dispatch])

  const editReviewSeat = useCallback((
    seat: Seat,
    rawMs: number | null,
    penalty: Penalty,
    inspectionRuling: Penalty | null,
    options?: { note?: string; clearNeedsReview?: boolean },
  ) => {
    dispatch({
      type: 'review-edit',
      seat,
      rawMs,
      penalty,
      inspectionRuling,
      note: options?.note,
      clearNeedsReview: options?.clearNeedsReview,
    })
  }, [dispatch])

  return {
    live,
    liveRef,
    display,
    writerBlocked,
    hasUnsavedRound,
    dispatch,
    startNewMatch,
    resumeDraftMatch,
    retryScramble,
    startCountdown,
    commitRound,
    advanceToNextRound,
    undoLastRound,
    voidCurrentRound,
    rematch,
    applyPostMatchCorrection,
    deleteMatch,
    restoreDeletedMatch,
    exitActiveMatch,
    submitManualResult,
    editReviewSeat,
    emptyMatchesData: createEmptyMatchesData,
  }
}
