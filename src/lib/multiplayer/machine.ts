import {
  HOLD_TO_ARM_MS,
  penaltyForInspection,
} from '../../timer/machine'
import type { InspectionPenalty, Penalty } from '../../types'
import { deriveMatchScore, isSeatResultResolved } from './scoring'
import {
  otherSeat,
  SEATS,
  type LanePhase,
  type LiveMatchPhase,
  type MatchDraft,
  type MatchInputKind,
  type MatchRecord,
  type MatchRound,
  type MultiplayerStartKeys,
  type Seat,
  type SeatResult,
} from './types'

export const COUNTDOWN_DURATION_MS = 3_000
export const MAX_TARGET_WINS = 99
export const MIN_TARGET_WINS = 1

export interface LiveLaneState {
  readonly phase: LanePhase
  readonly holdStartedAt: number | null
  readonly startedAt: number | null
  readonly inspectionPenalty: Penalty | null
  readonly result: SeatResult | null
  readonly hands: 'off' | 'on' | 'ready'
  readonly connected: boolean
  readonly readyAck: boolean
  readonly neutral: boolean
  readonly attemptId: string
  readonly sourceGeneration: number
  readonly issue: string | null
}

export interface LiveMatchSnapshotSettings {
  readonly startKeys: MultiplayerStartKeys
  readonly stopWithAnyKey: boolean
  readonly holdDurationMs: number
}

export interface LiveMatchState {
  readonly match: MatchRecord
  readonly settings: LiveMatchSnapshotSettings
  readonly phase: LiveMatchPhase
  readonly roundId: string
  readonly ordinal: number
  readonly scramble: string | null
  readonly scrambleError: string | null
  readonly countdownStartedAt: number | null
  readonly inspectionStartedAt: number | null
  readonly falseStartSeat: Seat | null
  readonly interruptReason: string | null
  readonly lanes: Record<Seat, LiveLaneState>
  readonly commitPending: boolean
  readonly commitError: string | null
  readonly commitKey: string | null
  readonly canUndoLastRound: boolean
}

export type LiveMatchEvent =
  | { type: 'scramble-ready'; scramble: string }
  | { type: 'scramble-error'; message: string }
  | { type: 'scramble-retry' }
  | { type: 'set-ready'; seat: Seat; ready: boolean }
  | { type: 'set-neutral'; seat: Seat; neutral: boolean }
  | { type: 'set-connection'; seat: Seat; connected: boolean; sourceGeneration: number; at: number }
  | { type: 'start-countdown'; at: number }
  | { type: 'tick'; at: number }
  | {
      type: 'keyboard-down'
      seat: Seat
      code: string
      kind: 'start-key' | 'any-key-stop'
      at: number
      sourceGeneration: number
    }
  | {
      type: 'keyboard-up'
      seat: Seat
      code: string
      at: number
      sourceGeneration: number
    }
  | {
      type: 'external-hands'
      seat: Seat
      on: boolean
      at: number
      sourceGeneration: number
    }
  | {
      type: 'external-ready'
      seat: Seat
      at: number
      sourceGeneration: number
    }
  | {
      type: 'external-start'
      seat: Seat
      at: number
      sourceGeneration: number
    }
  | {
      type: 'external-stop'
      seat: Seat
      rawMs: number
      at: number
      sourceGeneration: number
    }
  | {
      type: 'external-reset'
      seat: Seat
      at: number
      sourceGeneration: number
    }
  | {
      type: 'manual-submit'
      seat: Seat
      rawMs: number | null
      penalty: Penalty
      inspectionRuling: Penalty | null
    }
  | {
      type: 'review-edit'
      seat: Seat
      rawMs: number | null
      penalty: Penalty
      inspectionRuling: Penalty | null
      note?: string
      clearNeedsReview?: boolean
    }
  | { type: 'window-blur'; at: number }
  | { type: 'interrupt'; reason: string; at: number }
  | { type: 'resume-to-review' }
  | { type: 'void-round'; reason: string; nextRoundId: string }
  | { type: 'commit-start'; idempotencyKey: string }
  | { type: 'commit-success'; match: MatchRecord }
  | { type: 'commit-error'; message: string }
  | { type: 'next-round'; nextRoundId: string }
  | { type: 'undo-last-round'; match: MatchRecord; reopenedRound: MatchRound }

function initialLane(
  inputKind: MatchInputKind,
  attemptId: string,
  sourceGeneration = 1,
  connected = true,
): LiveLaneState {
  return {
    phase: inputKind === 'manual' ? 'manual' : 'idle',
    holdStartedAt: null,
    startedAt: null,
    inspectionPenalty: null,
    result: null,
    hands: 'off',
    connected,
    readyAck: false,
    neutral: true,
    attemptId,
    sourceGeneration,
    issue: null,
  }
}

export function createLiveMatchState(
  match: MatchRecord,
  settings: LiveMatchSnapshotSettings,
  roundId: string,
  options: {
    draft?: MatchDraft | null
    generations?: Record<Seat, number>
    connected?: Record<Seat, boolean>
  } = {},
): LiveMatchState {
  const generations = options.generations ?? { left: 1, right: 1 }
  const connected = options.connected ?? { left: true, right: true }
  const derived = deriveMatchScore(match)
  const draft = options.draft && options.draft.matchId === match.id ? options.draft : null

  if (match.status === 'completed' || derived.winner !== null) {
    return {
      match,
      settings,
      phase: 'finished',
      roundId: match.rounds.at(-1)?.id ?? roundId,
      ordinal: match.rounds.length,
      scramble: match.rounds.at(-1)?.scramble ?? null,
      scrambleError: null,
      countdownStartedAt: null,
      inspectionStartedAt: null,
      falseStartSeat: null,
      interruptReason: null,
      lanes: {
        left: initialLane(match.players.left.inputKind, `${roundId}:left`, generations.left, connected.left),
        right: initialLane(match.players.right.inputKind, `${roundId}:right`, generations.right, connected.right),
      },
      commitPending: false,
      commitError: null,
      commitKey: null,
      canUndoLastRound: match.rounds.some((round) => round.state === 'committed'),
    }
  }

  const activeRoundId = draft?.roundId ?? roundId
  const ordinal = draft?.ordinal ?? match.rounds.length + 1
  const buildRestoredLane = (seat: Seat): LiveLaneState => {
    const base = initialLane(
      match.players[seat].inputKind,
      `${activeRoundId}:${seat}`,
      generations[seat],
      connected[seat],
    )
    const seatResult = draft?.seats[seat] ?? null
    if (!seatResult) {
      return draft?.phase === 'interrupted'
        ? { ...base, phase: 'needs-review', issue: draft.reason ?? 'Round interrupted before completion.' }
        : base
    }
    return {
      ...base,
      phase: seatResult.needsReview ? 'needs-review' : 'finished',
      result: seatResult,
      inspectionPenalty: seatResult.inspectionRuling,
      issue: seatResult.needsReview ? (seatResult.note ?? 'Review required.') : null,
    }
  }

  return {
    match,
    settings,
    phase: draft ? draft.phase : 'scrambling',
    roundId: activeRoundId,
    ordinal,
    scramble: draft?.scramble ?? null,
    scrambleError: null,
    countdownStartedAt: null,
    inspectionStartedAt: null,
    falseStartSeat: null,
    interruptReason: draft?.phase === 'interrupted' ? (draft.reason ?? 'Recovered after reload.') : null,
    lanes: {
      left: buildRestoredLane('left'),
      right: buildRestoredLane('right'),
    },
    commitPending: false,
    commitError: null,
    commitKey: null,
    canUndoLastRound: !draft && match.rounds.some((round) => round.state === 'committed'),
  }
}

export function isAutomaticInput(kind: MatchInputKind): boolean {
  return kind !== 'manual'
}

export function canStartCountdown(state: LiveMatchState): boolean {
  if (state.phase !== 'scrambling') return false
  if (!state.scramble || state.scrambleError) return false
  for (const seat of SEATS) {
    const lane = state.lanes[seat]
    if (!lane.readyAck) return false
    if (!lane.neutral) return false
    if (state.match.players[seat].inputKind !== 'manual' && !lane.connected) return false
  }
  return true
}

function laneStillTimingOrWaiting(lane: LiveLaneState, inputKind: MatchInputKind): boolean {
  if (inputKind === 'manual') return false
  return lane.phase !== 'finished' && lane.phase !== 'needs-review'
}

function maybeAdvanceToReview(state: LiveMatchState): LiveMatchState {
  if (state.phase !== 'active' && state.phase !== 'inspection') return state
  const stillWaiting = SEATS.some((seat) =>
    laneStillTimingOrWaiting(state.lanes[seat], state.match.players[seat].inputKind),
  )
  if (stillWaiting) return state
  const anyNeedsReview = SEATS.some(
    (seat) => state.lanes[seat].phase === 'needs-review' || state.lanes[seat].result?.needsReview,
  )
  return {
    ...state,
    phase: anyNeedsReview ? 'interrupted' : 'review',
  }
}

function cancelCountdownForFalseStart(state: LiveMatchState, seat: Seat): LiveMatchState {
  return {
    ...state,
    phase: 'scrambling',
    countdownStartedAt: null,
    inspectionStartedAt: null,
    falseStartSeat: seat,
    lanes: {
      left: {
        ...state.lanes.left,
        phase: state.match.players.left.inputKind === 'manual' ? 'manual' : 'idle',
        holdStartedAt: null,
        startedAt: null,
        readyAck: false,
        neutral: seat === 'left' ? false : state.lanes.left.neutral,
      },
      right: {
        ...state.lanes.right,
        phase: state.match.players.right.inputKind === 'manual' ? 'manual' : 'idle',
        holdStartedAt: null,
        startedAt: null,
        readyAck: false,
        neutral: seat === 'right' ? false : state.lanes.right.neutral,
      },
    },
  }
}

export function lockedSeatInspectionPenalty(
  result: SeatResult | null | undefined,
): InspectionPenalty | null {
  if (!result || result.source === 'manual') return null
  const ruling = result.originalReading?.inspectionRuling ?? result.inspectionRuling
  return ruling === '+2' || ruling === 'dnf' ? ruling : null
}

function computeInspectionRuling(
  state: LiveMatchState,
  startedAt: number,
): Penalty | null {
  if (!state.match.inspection.enabled) return null
  if (state.inspectionStartedAt === null) return 'none'
  const elapsed = Math.max(0, startedAt - state.inspectionStartedAt)
  return penaltyForInspection(elapsed)
}

function updateLane(
  state: LiveMatchState,
  seat: Seat,
  patch: Partial<LiveLaneState>,
): LiveMatchState {
  return {
    ...state,
    lanes: {
      ...state.lanes,
      [seat]: {
        ...state.lanes[seat],
        ...patch,
      },
    },
  }
}

function roundFromLiveState(
  state: LiveMatchState,
  roundState: MatchRound['state'],
  confirmedAt: number | null,
  extra?: Pick<MatchRound, 'idempotencyKey' | 'voidReason'>,
): MatchRound {
  return {
    id: state.roundId,
    ordinal: state.ordinal,
    scramble: state.scramble ?? '',
    state: roundState,
    seats: {
      left: state.lanes.left.result,
      right: state.lanes.right.result,
    },
    confirmedAt,
    ...(extra?.idempotencyKey ? { idempotencyKey: extra.idempotencyKey } : {}),
    ...(extra?.voidReason ? { voidReason: extra.voidReason } : {}),
  }
}

export function buildMatchDraft(state: LiveMatchState, now: number): MatchDraft | null {
  if (!state.scramble) return null
  if (state.phase === 'setup' || state.phase === 'committed' || state.phase === 'finished') {
    return null
  }
  const hasAnyCaptured = state.lanes.left.result !== null || state.lanes.right.result !== null
  if (state.phase === 'scrambling' && !hasAnyCaptured) return null

  const draftSeats: Record<Seat, SeatResult | null> = {
    left: state.lanes.left.result,
    right: state.lanes.right.result,
  }
  // Never resume a running clock on reload: mark an in-flight automatic lane as needing review.
  for (const seat of SEATS) {
    const lane = state.lanes[seat]
    if (!draftSeats[seat] && lane.phase === 'running') {
      draftSeats[seat] = {
        source: state.match.players[seat].inputKind,
        rawMs: null,
        penalty: 'dnf',
        inspectionRuling: lane.inspectionPenalty,
        originalReading: null,
        manualOverride: false,
        needsReview: true,
        note: 'Page closed or reloaded while timing.',
      }
    }
  }
  const draftPhase: MatchDraft['phase'] =
    state.phase === 'review'
      ? 'review'
      : state.phase === 'scrambling'
        ? 'scrambling'
        : 'interrupted'
  return {
    matchId: state.match.id,
    roundId: state.roundId,
    ordinal: state.ordinal,
    scramble: state.scramble,
    phase: draftPhase,
    seats: draftSeats,
    updatedAt: now,
    ...(state.interruptReason
      ? { reason: state.interruptReason }
      : draftPhase === 'interrupted'
        ? { reason: 'Round was interrupted before both results finished.' }
        : {}),
  }
}

export function isRoundReadyToCommit(state: LiveMatchState): boolean {
  if (state.phase !== 'review' && state.phase !== 'interrupted') return false
  if (!state.scramble || state.commitPending) return false
  const inspectionEnabled = state.match.inspection.enabled
  return (
    isSeatResultResolved(state.lanes.left.result, inspectionEnabled) &&
    isSeatResultResolved(state.lanes.right.result, inspectionEnabled)
  )
}

export function createCommittedMatchCandidate(
  state: LiveMatchState,
  idempotencyKey: string,
  confirmedAt: number,
): MatchRecord | null {
  if (!isRoundReadyToCommit(state)) return null
  const existingIndex = state.match.rounds.findIndex((round) => round.id === state.roundId)
  // Idempotent duplicate check: if the exact idempotencyKey already committed, keep it.
  if (
    existingIndex !== -1 &&
    state.match.rounds[existingIndex]?.state === 'committed' &&
    state.match.rounds[existingIndex]?.idempotencyKey === idempotencyKey
  ) {
    return state.match
  }
  const committedRound = roundFromLiveState(state, 'committed', confirmedAt, { idempotencyKey })
  const rounds =
    existingIndex === -1
      ? [...state.match.rounds, committedRound]
      : state.match.rounds.map((round, index) => (index === existingIndex ? committedRound : round))
  const roundOrder = rounds.map((round) => round.id)
  const derived = deriveMatchScore({ ...state.match, rounds })
  return {
    ...state.match,
    revision: state.match.revision + 1,
    updatedAt: confirmedAt,
    status: derived.winner !== null ? 'completed' : 'in-progress',
    roundOrder,
    rounds,
  }
}

export function transitionLiveMatch(
  state: LiveMatchState,
  event: LiveMatchEvent,
): LiveMatchState {
  switch (event.type) {
    case 'scramble-ready': {
      if (state.phase !== 'scrambling') return state
      return {
        ...state,
        scramble: event.scramble,
        scrambleError: null,
      }
    }

    case 'scramble-error': {
      if (state.phase !== 'scrambling') return state
      return {
        ...state,
        scramble: null,
        scrambleError: event.message,
      }
    }

    case 'scramble-retry': {
      if (state.phase !== 'scrambling') return state
      return {
        ...state,
        scramble: null,
        scrambleError: null,
      }
    }

    case 'set-ready': {
      if (state.phase !== 'scrambling') return state
      const lane = state.lanes[event.seat]
      if (event.ready && !lane.neutral) return state
      if (event.ready && state.match.players[event.seat].inputKind !== 'manual' && !lane.connected) {
        return state
      }
      return updateLane(
        { ...state, falseStartSeat: event.ready ? null : state.falseStartSeat },
        event.seat,
        { readyAck: event.ready },
      )
    }

    case 'set-neutral': {
      const lane = state.lanes[event.seat]
      if (lane.neutral === event.neutral) return state
      return updateLane(state, event.seat, {
        neutral: event.neutral,
        ...(!event.neutral && state.phase === 'scrambling' ? { readyAck: false } : {}),
      })
    }

    case 'set-connection': {
      const lane = state.lanes[event.seat]
      if (event.sourceGeneration < lane.sourceGeneration) return state
      const nextLane: { -readonly [K in keyof LiveLaneState]?: LiveLaneState[K] } = {
        connected: event.connected,
        sourceGeneration: event.sourceGeneration,
      }
      if (!event.connected) {
        if (state.phase === 'scrambling') {
          nextLane.readyAck = false
          nextLane.hands = 'off'
        } else if (state.phase === 'countdown') {
          const cancelled = cancelCountdownForFalseStart(state, event.seat)
          return updateLane(cancelled, event.seat, {
            ...nextLane,
            issue: 'Timer disconnected during countdown.',
          })
        } else if (
          (state.phase === 'active' || state.phase === 'inspection') &&
          lane.phase === 'running'
        ) {
          // Never infer a finish from a disconnect. Preserve running state with warning
          // so a reconnecting device can still deliver its stop, or user can review.
          nextLane.issue = 'Connection lost while timing. Reconnect or review result.'
          return updateLane(state, event.seat, nextLane)
        } else if (state.phase === 'active' || state.phase === 'inspection') {
          if (lane.phase !== 'finished') {
            nextLane.hands = 'off'
            nextLane.issue = 'Connection lost before start.'
          }
        }
      } else {
        nextLane.issue = null
      }
      return updateLane(state, event.seat, nextLane)
    }

    case 'start-countdown': {
      if (!canStartCountdown(state)) return state
      // Manual + manual: skip false-start countdown and go straight to active/review
      // OR run the silent visual countdown if any lane is automatic.
      const bothManual =
        state.match.players.left.inputKind === 'manual' &&
        state.match.players.right.inputKind === 'manual'
      if (bothManual) {
        return {
          ...state,
          phase: 'review',
          countdownStartedAt: null,
          inspectionStartedAt: null,
          falseStartSeat: null,
          canUndoLastRound: false,
          lanes: {
            left: { ...state.lanes.left, phase: 'manual', readyAck: false },
            right: { ...state.lanes.right, phase: 'manual', readyAck: false },
          },
        }
      }
      return {
        ...state,
        phase: 'countdown',
        countdownStartedAt: event.at,
        inspectionStartedAt: null,
        falseStartSeat: null,
        canUndoLastRound: false,
      }
    }

    case 'tick': {
      if (state.phase === 'countdown' && state.countdownStartedAt !== null) {
        const elapsed = event.at - state.countdownStartedAt
        if (elapsed >= COUNTDOWN_DURATION_MS) {
          const goAt = state.countdownStartedAt + COUNTDOWN_DURATION_MS
          const inspect = state.match.inspection.enabled
          const nextLanePhase = (seat: Seat): LanePhase => {
            if (state.match.players[seat].inputKind === 'manual') return 'manual'
            return inspect ? 'inspecting' : 'idle'
          }
          return {
            ...state,
            phase: inspect ? 'inspection' : 'active',
            countdownStartedAt: null,
            inspectionStartedAt: inspect ? goAt : null,
            lanes: {
              left: { ...state.lanes.left, phase: nextLanePhase('left'), readyAck: false },
              right: { ...state.lanes.right, phase: nextLanePhase('right'), readyAck: false },
            },
          }
        }
        return state
      }

      if (state.phase === 'inspection' || state.phase === 'active') {
        const holdMs = state.settings.holdDurationMs ?? HOLD_TO_ARM_MS
        let next = state
        for (const seat of SEATS) {
          const lane = next.lanes[seat]
          if (
            lane.phase === 'holding' &&
            lane.holdStartedAt !== null &&
            event.at - lane.holdStartedAt >= holdMs
          ) {
            next = updateLane(next, seat, { phase: 'ready' })
          }
        }
        return next
      }

      return state
    }

    case 'keyboard-down': {
      if (state.match.players[event.seat].inputKind !== 'keyboard') return state
      const lane = state.lanes[event.seat]
      if (event.sourceGeneration !== lane.sourceGeneration) return state

      if (state.phase === 'countdown') {
        return cancelCountdownForFalseStart(state, event.seat)
      }

      if (state.phase !== 'inspection' && state.phase !== 'active') return state

      // Stop on the first eligible fresh keydown while running.
      if (lane.phase === 'running' && lane.startedAt !== null) {
        const rawMs = Math.max(0, Math.floor(event.at - lane.startedAt))
        const penalty = lane.inspectionPenalty ?? 'none'
        const result: SeatResult = {
          source: 'keyboard',
          rawMs,
          penalty,
          inspectionRuling: lane.inspectionPenalty,
          originalReading: null,
          manualOverride: false,
        }
        const stopped = updateLane(state, event.seat, {
          phase: 'finished',
          result,
          holdStartedAt: null,
          neutral: false,
        })
        return maybeAdvanceToReview(stopped)
      }

      // Only the player's own start key can arm.
      if (event.kind !== 'start-key') return state

      if (lane.phase === 'idle' || lane.phase === 'inspecting') {
        const holdMs = state.settings.holdDurationMs ?? HOLD_TO_ARM_MS
        return updateLane(state, event.seat, {
          phase: holdMs <= 0 ? 'ready' : 'holding',
          holdStartedAt: event.at,
          neutral: false,
        })
      }

      return state
    }

    case 'keyboard-up': {
      if (state.match.players[event.seat].inputKind !== 'keyboard') return state
      const lane = state.lanes[event.seat]
      if (event.sourceGeneration !== lane.sourceGeneration) return state

      if (state.phase === 'scrambling') {
        return updateLane(state, event.seat, { neutral: true })
      }
      if (state.phase !== 'inspection' && state.phase !== 'active') return state

      if (lane.phase === 'holding' || lane.phase === 'ready') {
        const holdMs = state.settings.holdDurationMs ?? HOLD_TO_ARM_MS
        const armed =
          lane.phase === 'ready' ||
          (lane.holdStartedAt !== null && event.at - lane.holdStartedAt >= holdMs)
        if (!armed) {
          return updateLane(state, event.seat, {
            phase: state.match.inspection.enabled ? 'inspecting' : 'idle',
            holdStartedAt: null,
            neutral: true,
          })
        }
        const inspectionPenalty = computeInspectionRuling(state, event.at)
        const next = updateLane(state, event.seat, {
          phase: 'running',
          startedAt: event.at,
          holdStartedAt: null,
          inspectionPenalty,
          neutral: true,
        })
        return { ...next, phase: 'active' }
      }

      return state
    }

    case 'external-hands': {
      const kind = state.match.players[event.seat].inputKind
      if (kind !== 'gan' && kind !== 'stackmat') return state
      const lane = state.lanes[event.seat]
      if (event.sourceGeneration !== lane.sourceGeneration) return state
      if (state.phase === 'countdown' && event.on) {
        return updateLane(state, event.seat, { hands: 'on' })
      }
      if (lane.phase === 'finished' || lane.phase === 'running') return state
      return updateLane(state, event.seat, {
        hands: event.on ? 'on' : 'off',
        ...(state.phase === 'scrambling' && event.on ? { neutral: false, readyAck: false } : {}),
        ...(state.phase === 'scrambling' && !event.on ? { neutral: true } : {}),
      })
    }

    case 'external-ready': {
      const kind = state.match.players[event.seat].inputKind
      if (kind !== 'gan' && kind !== 'stackmat') return state
      const lane = state.lanes[event.seat]
      if (event.sourceGeneration !== lane.sourceGeneration) return state
      if (lane.phase === 'finished' || lane.phase === 'running') return state
      return updateLane(state, event.seat, { hands: 'ready' })
    }

    case 'external-start': {
      const kind = state.match.players[event.seat].inputKind
      if (kind !== 'gan' && kind !== 'stackmat') return state
      const lane = state.lanes[event.seat]
      if (event.sourceGeneration !== lane.sourceGeneration) return state

      if (state.phase === 'countdown') {
        return cancelCountdownForFalseStart(state, event.seat)
      }
      if (state.phase !== 'inspection' && state.phase !== 'active') return state
      // Already running or already finished this round — require a new round for another start.
      if (lane.phase === 'running' || lane.phase === 'finished' || lane.phase === 'needs-review') {
        return state
      }
      const inspectionPenalty = computeInspectionRuling(state, event.at)
      const next = updateLane(state, event.seat, {
        phase: 'running',
        startedAt: event.at,
        hands: 'off',
        inspectionPenalty,
        issue: null,
        neutral: false,
      })
      return { ...next, phase: 'active' }
    }

    case 'external-stop': {
      const kind = state.match.players[event.seat].inputKind
      if (kind !== 'gan' && kind !== 'stackmat') return state
      const lane = state.lanes[event.seat]
      if (event.sourceGeneration !== lane.sourceGeneration) return state
      if (state.phase !== 'inspection' && state.phase !== 'active') return state
      // Require an accepted running start; ignore duplicate or stray final frames.
      if (lane.phase !== 'running') return state
      if (!Number.isFinite(event.rawMs) || event.rawMs <= 0) return state
      const rawMs = Math.floor(event.rawMs)
      const penalty = lane.inspectionPenalty ?? 'none'
      const result: SeatResult = {
        source: kind,
        rawMs,
        penalty,
        inspectionRuling: lane.inspectionPenalty,
        originalReading: null,
        manualOverride: false,
      }
      const stopped = updateLane(state, event.seat, {
        phase: 'finished',
        hands: 'off',
        result,
        issue: null,
      })
      return maybeAdvanceToReview(stopped)
    }

    case 'external-reset': {
      const kind = state.match.players[event.seat].inputKind
      if (kind !== 'gan' && kind !== 'stackmat') return state
      const lane = state.lanes[event.seat]
      if (event.sourceGeneration !== lane.sourceGeneration) return state

      if (state.phase === 'scrambling') {
        return updateLane(state, event.seat, { hands: 'off', neutral: true })
      }
      // Keep an already-captured stop through subsequent device resets!
      if (lane.phase === 'finished') {
        return updateLane(state, event.seat, { hands: 'off', neutral: true })
      }
      if (
        (state.phase === 'inspection' || state.phase === 'active') &&
        lane.phase === 'running'
      ) {
        const result: SeatResult = {
          source: kind,
          rawMs: null,
          penalty: 'dnf',
          inspectionRuling: lane.inspectionPenalty,
          originalReading: null,
          manualOverride: false,
          needsReview: true,
          note: 'Timer was reset before a stop was recorded.',
        }
        const flagged = updateLane(state, event.seat, {
          phase: 'needs-review',
          hands: 'off',
          neutral: true,
          result,
          issue: 'Timer was reset before stopping. Review, correct or mark DNF.',
        })
        return maybeAdvanceToReview(flagged)
      }
      return updateLane(state, event.seat, { hands: 'off', neutral: true })
    }

    case 'manual-submit': {
      if (state.match.players[event.seat].inputKind !== 'manual') return state
      if (
        state.phase !== 'inspection' &&
        state.phase !== 'active' &&
        state.phase !== 'review' &&
        state.phase !== 'interrupted'
      ) {
        return state
      }
      const inspectionRuling = state.match.inspection.enabled ? event.inspectionRuling : null
      const result: SeatResult = {
        source: 'manual',
        rawMs: event.rawMs === null ? null : Math.floor(event.rawMs),
        penalty: event.penalty,
        inspectionRuling,
        originalReading: null,
        manualOverride: false,
      }
      const updated = updateLane(state, event.seat, {
        phase: 'finished',
        result,
        issue: null,
      })
      return maybeAdvanceToReview(updated)
    }

    case 'review-edit': {
      if (state.phase !== 'review' && state.phase !== 'interrupted') return state
      const lane = state.lanes[event.seat]
      const current = lane.result
      const source = current?.source ?? state.match.players[event.seat].inputKind
      const preservedOriginal =
        current?.originalReading ??
        (current && source !== 'manual'
          ? {
              source: current.source,
              rawMs: current.rawMs,
              penalty: current.penalty,
              inspectionRuling: current.inspectionRuling,
            }
          : null)
      const lockedInspection = lockedSeatInspectionPenalty(current)
      const effectivePenalty = lockedInspection ?? event.penalty
      const effectiveInspectionRuling = lockedInspection
        ? lockedInspection
        : state.match.inspection.enabled
          ? event.inspectionRuling
          : null
      const rawChanged =
        preservedOriginal !== null &&
        (preservedOriginal.rawMs !== event.rawMs ||
          preservedOriginal.penalty !== effectivePenalty ||
          preservedOriginal.inspectionRuling !== effectiveInspectionRuling)
      const result: SeatResult = {
        source,
        rawMs: event.rawMs === null ? null : Math.floor(event.rawMs),
        penalty: effectivePenalty,
        inspectionRuling: effectiveInspectionRuling,
        originalReading: preservedOriginal,
        manualOverride: current?.manualOverride === true || rawChanged || (source !== 'manual' && current === null),
        ...(event.clearNeedsReview === true
          ? {}
          : current?.needsReview
            ? { needsReview: true }
            : {}),
        ...(event.note ? { note: event.note.slice(0, 200) } : {}),
      }
      const updated = updateLane(state, event.seat, {
        phase: result.needsReview ? 'needs-review' : 'finished',
        result,
        issue: result.needsReview ? lane.issue : null,
      })
      const stillInterrupted = SEATS.some(
        (seat) => updated.lanes[seat].phase === 'needs-review' || updated.lanes[seat].result?.needsReview,
      )
      return {
        ...updated,
        phase: stillInterrupted ? 'interrupted' : 'review',
        commitError: null,
      }
    }

    case 'window-blur': {
      if (state.phase === 'countdown') {
        let next = state
        for (const seat of SEATS) {
          if (state.match.players[seat].inputKind === 'keyboard') {
            next = cancelCountdownForFalseStart(next, seat)
            next = updateLane(next, seat, {
              neutral: false,
              issue: 'Window lost focus during countdown. Release keys to continue.',
            })
            break
          }
        }
        return next
      }
      if (state.phase !== 'inspection' && state.phase !== 'active') return state
      let next = state
      for (const seat of SEATS) {
        if (next.match.players[seat].inputKind !== 'keyboard') continue
        const lane = next.lanes[seat]
        if (lane.phase === 'holding' || lane.phase === 'ready') {
          next = updateLane(next, seat, {
            phase: next.match.inspection.enabled ? 'inspecting' : 'idle',
            holdStartedAt: null,
            neutral: false,
            issue: 'Focus was lost while arming. Release keys to resume.',
          })
        } else if (lane.phase === 'running') {
          // Do not fabricate a start, stop or elapsed result. Flag for review and preserve opponent.
          const flaggedResult: SeatResult = {
            source: 'keyboard',
            rawMs: null,
            penalty: 'dnf',
            inspectionRuling: lane.inspectionPenalty,
            originalReading: null,
            manualOverride: false,
            needsReview: true,
            note: 'Window lost focus while keyboard timer was running.',
          }
          next = updateLane(next, seat, {
            phase: 'needs-review',
            result: flaggedResult,
            holdStartedAt: null,
            neutral: false,
            issue: 'Focus lost while timing. Enter a verified time, mark DNF, or void the round.',
          })
        }
      }
      return maybeAdvanceToReview(next)
    }

    case 'interrupt': {
      if (
        state.phase !== 'countdown' &&
        state.phase !== 'inspection' &&
        state.phase !== 'active'
      ) {
        return state
      }
      if (state.phase === 'countdown') {
        return {
          ...state,
          phase: 'scrambling',
          countdownStartedAt: null,
          inspectionStartedAt: null,
          lanes: {
            left: { ...state.lanes.left, readyAck: false },
            right: { ...state.lanes.right, readyAck: false },
          },
        }
      }
      let next: LiveMatchState = {
        ...state,
        phase: 'interrupted',
        interruptReason: event.reason,
      }
      for (const seat of SEATS) {
        const lane = next.lanes[seat]
        if (lane.phase === 'finished' || lane.result) continue
        if (next.match.players[seat].inputKind === 'manual') continue
        next = updateLane(next, seat, {
          phase: 'needs-review',
          holdStartedAt: null,
          result: {
            source: next.match.players[seat].inputKind,
            rawMs: null,
            penalty: 'dnf',
            inspectionRuling: lane.inspectionPenalty,
            originalReading: null,
            manualOverride: false,
            needsReview: true,
            note: event.reason,
          },
          issue: event.reason,
        })
      }
      return next
    }

    case 'resume-to-review': {
      if (state.phase !== 'interrupted') return state
      return { ...state, phase: 'review' }
    }

    case 'void-round': {
      if (state.phase !== 'review' && state.phase !== 'interrupted') return state
      const voidRound = roundFromLiveState(state, 'void', null, { voidReason: event.reason })
      const rounds = [...state.match.rounds.filter((r) => r.id !== state.roundId), voidRound]
      const updatedMatch: MatchRecord = {
        ...state.match,
        revision: state.match.revision + 1,
        updatedAt: Date.now(),
        roundOrder: rounds.map((r) => r.id),
        rounds,
      }
      return {
        ...state,
        match: updatedMatch,
        phase: 'scrambling',
        roundId: event.nextRoundId,
        ordinal: rounds.length + 1,
        scramble: null,
        scrambleError: null,
        countdownStartedAt: null,
        inspectionStartedAt: null,
        falseStartSeat: null,
        interruptReason: null,
        commitPending: false,
        commitError: null,
        commitKey: null,
        lanes: {
          left: initialLane(
            updatedMatch.players.left.inputKind,
            `${event.nextRoundId}:left`,
            state.lanes.left.sourceGeneration,
            state.lanes.left.connected,
          ),
          right: initialLane(
            updatedMatch.players.right.inputKind,
            `${event.nextRoundId}:right`,
            state.lanes.right.sourceGeneration,
            state.lanes.right.connected,
          ),
        },
      }
    }

    case 'commit-start': {
      if (!isRoundReadyToCommit(state)) return state
      return {
        ...state,
        commitPending: true,
        commitError: null,
        commitKey: event.idempotencyKey,
      }
    }

    case 'commit-success': {
      const derived = deriveMatchScore(event.match)
      return {
        ...state,
        match: event.match,
        phase: derived.winner !== null ? 'finished' : 'committed',
        commitPending: false,
        commitError: null,
        canUndoLastRound: true,
      }
    }

    case 'commit-error': {
      return {
        ...state,
        commitPending: false,
        commitError: event.message,
      }
    }

    case 'next-round': {
      if (state.phase !== 'committed') return state
      return {
        ...state,
        phase: 'scrambling',
        roundId: event.nextRoundId,
        ordinal: state.match.rounds.length + 1,
        scramble: null,
        scrambleError: null,
        countdownStartedAt: null,
        inspectionStartedAt: null,
        falseStartSeat: null,
        interruptReason: null,
        commitPending: false,
        commitError: null,
        commitKey: null,
        canUndoLastRound: state.match.rounds.some((round) => round.state === 'committed'),
        lanes: {
          left: initialLane(
            state.match.players.left.inputKind,
            `${event.nextRoundId}:left`,
            state.lanes.left.sourceGeneration,
            state.lanes.left.connected,
          ),
          right: initialLane(
            state.match.players.right.inputKind,
            `${event.nextRoundId}:right`,
            state.lanes.right.sourceGeneration,
            state.lanes.right.connected,
          ),
        },
      }
    }

    case 'undo-last-round': {
      if (
        !state.canUndoLastRound ||
        (state.phase !== 'committed' && state.phase !== 'scrambling' && state.phase !== 'finished')
      ) {
        return state
      }
      const reopened = event.reopenedRound
      return {
        ...state,
        match: event.match,
        phase: 'review',
        roundId: reopened.id,
        ordinal: reopened.ordinal,
        scramble: reopened.scramble,
        scrambleError: null,
        countdownStartedAt: null,
        inspectionStartedAt: null,
        falseStartSeat: null,
        interruptReason: null,
        commitPending: false,
        commitError: null,
        commitKey: null,
        canUndoLastRound: false,
        lanes: {
          left: {
            ...initialLane(
              event.match.players.left.inputKind,
              `${reopened.id}:left`,
              state.lanes.left.sourceGeneration,
              state.lanes.left.connected,
            ),
            phase: reopened.seats.left ? 'finished' : 'needs-review',
            result: reopened.seats.left,
            inspectionPenalty: reopened.seats.left?.inspectionRuling ?? null,
          },
          right: {
            ...initialLane(
              event.match.players.right.inputKind,
              `${reopened.id}:right`,
              state.lanes.right.sourceGeneration,
              state.lanes.right.connected,
            ),
            phase: reopened.seats.right ? 'finished' : 'needs-review',
            result: reopened.seats.right,
            inspectionPenalty: reopened.seats.right?.inspectionRuling ?? null,
          },
        },
      }
    }
  }
}

export function countdownDigit(state: LiveMatchState, now: number): 3 | 2 | 1 | null {
  if (state.phase !== 'countdown' || state.countdownStartedAt === null) return null
  const remaining = COUNTDOWN_DURATION_MS - (now - state.countdownStartedAt)
  if (remaining > 2_000) return 3
  if (remaining > 1_000) return 2
  if (remaining > 0) return 1
  return null
}

export { otherSeat }
