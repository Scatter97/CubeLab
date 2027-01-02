import { describe, expect, it } from 'vitest'
import { DEFAULT_MULTIPLAYER_START_KEYS } from './keyboard'
import {
  buildMatchDraft,
  canStartCountdown,
  COUNTDOWN_DURATION_MS,
  createCommittedMatchCandidate,
  createLiveMatchState,
  isRoundReadyToCommit,
  transitionLiveMatch,
  type LiveMatchState,
} from './machine'
import { deriveMatchScore } from './scoring'
import type { MatchInputKind, MatchRecord } from './types'

function matchConfig(
  leftKind: MatchInputKind = 'keyboard',
  rightKind: MatchInputKind = 'keyboard',
  inspectionEnabled = false,
  targetWins = 2,
): MatchRecord {
  return {
    id: 'match-1',
    version: 1,
    revision: 0,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    event: '333',
    players: {
      left: { name: 'Player 1', inputKind: leftKind },
      right: { name: 'Player 2', inputKind: rightKind },
    },
    targetWins,
    inspection: {
      enabled: inspectionEnabled,
      countDirection: 'down',
      warning8s: true,
      warning12s: true,
    },
    status: 'in-progress',
    roundOrder: [],
    rounds: [],
  }
}

function startActiveRound(
  leftKind: MatchInputKind = 'keyboard',
  rightKind: MatchInputKind = 'keyboard',
  inspectionEnabled = false,
  holdDurationMs = 300,
  targetWins = 2,
): LiveMatchState {
  let state = createLiveMatchState(
    matchConfig(leftKind, rightKind, inspectionEnabled, targetWins),
    { startKeys: DEFAULT_MULTIPLAYER_START_KEYS, stopWithAnyKey: false, holdDurationMs },
    'round-1',
  )
  state = transitionLiveMatch(state, { type: 'scramble-ready', scramble: "R U R' U' F2 D L2" })
  state = transitionLiveMatch(state, { type: 'set-ready', seat: 'left', ready: true })
  state = transitionLiveMatch(state, { type: 'set-ready', seat: 'right', ready: true })
  expect(canStartCountdown(state)).toBe(true)
  state = transitionLiveMatch(state, { type: 'start-countdown', at: 1_000 })
  if (leftKind !== 'manual' || rightKind !== 'manual') {
    state = transitionLiveMatch(state, { type: 'tick', at: 1_000 + COUNTDOWN_DURATION_MS })
  }
  return state
}

describe('multiplayer live match state machine', () => {
  it('handles overlapping Ctrl holds, staggered releases in both orders, and short tap without affecting opponent', () => {
    let state = startActiveRound('keyboard', 'keyboard', false, 300)
    // Both Ctrl down on the same frame (t = 4000)
    state = transitionLiveMatch(state, { type: 'keyboard-down', seat: 'left', code: 'ControlLeft', kind: 'start-key', at: 4_000, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'keyboard-down', seat: 'right', code: 'ControlRight', kind: 'start-key', at: 4_000, sourceGeneration: 1 })
    expect(state.lanes.left.phase).toBe('holding')
    expect(state.lanes.right.phase).toBe('holding')

    // Short tap by left at 4100 cancels left only; right remains holding!
    state = transitionLiveMatch(state, { type: 'keyboard-up', seat: 'left', code: 'ControlLeft', at: 4_100, sourceGeneration: 1 })
    expect(state.lanes.left.phase).toBe('idle')
    expect(state.lanes.right.phase).toBe('holding')

    // Left re-holds at 4150; right reaches ready at 4300 and releases at 4350
    state = transitionLiveMatch(state, { type: 'keyboard-down', seat: 'left', code: 'ControlLeft', kind: 'start-key', at: 4_150, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'tick', at: 4_300 })
    expect(state.lanes.right.phase).toBe('ready')
    expect(state.lanes.left.phase).toBe('holding')
    state = transitionLiveMatch(state, { type: 'keyboard-up', seat: 'right', code: 'ControlRight', at: 4_350, sourceGeneration: 1 })
    expect(state.lanes.right.phase).toBe('running')
    expect(state.lanes.right.startedAt).toBe(4_350)

    // Left releases at 4500 (elapsed hold 350 >= 300)
    state = transitionLiveMatch(state, { type: 'keyboard-up', seat: 'left', code: 'ControlLeft', at: 4_500, sourceGeneration: 1 })
    expect(state.lanes.left.phase).toBe('running')
    expect(state.lanes.left.startedAt).toBe(4_500)

    // Same-tick stops at t = 14500 (left = 10000ms, right = 10150ms)
    state = transitionLiveMatch(state, { type: 'keyboard-down', seat: 'right', code: 'ControlRight', kind: 'start-key', at: 14_500, sourceGeneration: 1 })
    expect(state.phase).toBe('active') // first finish never advances scramble or leaves active
    expect(state.lanes.right.result?.rawMs).toBe(10_150)

    state = transitionLiveMatch(state, { type: 'keyboard-down', seat: 'left', code: 'ControlLeft', kind: 'start-key', at: 14_500, sourceGeneration: 1 })
    expect(state.phase).toBe('review')
    expect(state.lanes.left.result?.rawMs).toBe(10_000)

    // Releasing stop keys neither restarts nor submits
    const beforeUp = state
    state = transitionLiveMatch(state, { type: 'keyboard-up', seat: 'left', code: 'ControlLeft', at: 14_600, sourceGeneration: 1 })
    expect(state).toBe(beforeUp)
  })

  it('enforces exact WCA inspection boundaries 15,000 / 15,001 / 17,000 / 17,001 ms independently per seat', () => {
    const checkBoundary = (leftDelay: number, rightDelay: number, expectedLeft: string, expectedRight: string) => {
      let state = startActiveRound('gan', 'gan', true)
      const goAt = state.inspectionStartedAt!
      expect(goAt).toBe(1_000 + COUNTDOWN_DURATION_MS)
      state = transitionLiveMatch(state, { type: 'external-start', seat: 'left', at: goAt + leftDelay, sourceGeneration: 1 })
      state = transitionLiveMatch(state, { type: 'external-start', seat: 'right', at: goAt + rightDelay, sourceGeneration: 1 })
      state = transitionLiveMatch(state, { type: 'external-stop', seat: 'left', rawMs: 9_500, at: goAt + leftDelay + 9_500, sourceGeneration: 1 })
      state = transitionLiveMatch(state, { type: 'external-stop', seat: 'right', rawMs: 9_800, at: goAt + rightDelay + 9_800, sourceGeneration: 1 })
      expect(state.lanes.left.result?.penalty).toBe(expectedLeft)
      expect(state.lanes.left.result?.inspectionRuling).toBe(expectedLeft)
      expect(state.lanes.right.result?.penalty).toBe(expectedRight)
      expect(state.lanes.right.result?.inspectionRuling).toBe(expectedRight)
      // Raw device times stay intact!
      expect(state.lanes.left.result?.rawMs).toBe(9_500)
      expect(state.lanes.right.result?.rawMs).toBe(9_800)
    }

    checkBoundary(15_000, 15_001, 'none', '+2')
    checkBoundary(17_000, 17_001, '+2', 'dnf')

    // Over-inspection penalties cannot be overridden in round review.
    let review = startActiveRound('gan', 'gan', true)
    const goAt = review.inspectionStartedAt!
    review = transitionLiveMatch(review, { type: 'external-start', seat: 'left', at: goAt + 15_001, sourceGeneration: 1 })
    review = transitionLiveMatch(review, { type: 'external-start', seat: 'right', at: goAt + 17_001, sourceGeneration: 1 })
    review = transitionLiveMatch(review, { type: 'external-stop', seat: 'left', rawMs: 9_500, at: goAt + 24_501, sourceGeneration: 1 })
    review = transitionLiveMatch(review, { type: 'external-stop', seat: 'right', rawMs: 9_800, at: goAt + 26_801, sourceGeneration: 1 })
    review = transitionLiveMatch(review, { type: 'review-edit', seat: 'left', rawMs: 9_500, penalty: 'none', inspectionRuling: 'none' })
    review = transitionLiveMatch(review, { type: 'review-edit', seat: 'right', rawMs: 9_800, penalty: 'none', inspectionRuling: 'none' })
    expect(review.lanes.left.result?.penalty).toBe('+2')
    expect(review.lanes.left.result?.inspectionRuling).toBe('+2')
    expect(review.lanes.right.result?.penalty).toBe('dnf')
    expect(review.lanes.right.result?.inspectionRuling).toBe('dnf')
  })

  it('cancels countdown on early start without scoring a false start and requires reset/neutral', () => {
    let state = createLiveMatchState(
      matchConfig('gan', 'keyboard'),
      { startKeys: DEFAULT_MULTIPLAYER_START_KEYS, stopWithAnyKey: false, holdDurationMs: 300 },
      'round-1',
    )
    state = transitionLiveMatch(state, { type: 'scramble-ready', scramble: "R U R' U'" })
    state = transitionLiveMatch(state, { type: 'set-ready', seat: 'left', ready: true })
    state = transitionLiveMatch(state, { type: 'set-ready', seat: 'right', ready: true })
    state = transitionLiveMatch(state, { type: 'start-countdown', at: 1_000 })
    expect(state.phase).toBe('countdown')

    state = transitionLiveMatch(state, { type: 'external-start', seat: 'left', at: 2_200, sourceGeneration: 1 })
    expect(state.phase).toBe('scrambling')
    expect(state.falseStartSeat).toBe('left')
    expect(state.lanes.left.neutral).toBe(false)
    expect(state.lanes.left.readyAck).toBe(false)
    expect(state.lanes.right.readyAck).toBe(false)
    expect(state.match.rounds).toHaveLength(0)
    expect(canStartCountdown(state)).toBe(false)

    // Left resets hardware -> neutral becomes true again
    state = transitionLiveMatch(state, { type: 'external-reset', seat: 'left', at: 2_500, sourceGeneration: 1 })
    expect(state.lanes.left.neutral).toBe(true)
  })

  it('rejects duplicate stops, stray stops without start, stale generations, and keeps captured stop through reset', () => {
    let state = startActiveRound('gan', 'stackmat', false)
    // Stray stop without start ignored
    state = transitionLiveMatch(state, { type: 'external-stop', seat: 'left', rawMs: 8_000, at: 5_000, sourceGeneration: 1 })
    expect(state.lanes.left.result).toBeNull()

    // Stale generation ignored
    state = transitionLiveMatch(state, { type: 'external-start', seat: 'left', at: 5_000, sourceGeneration: 0 })
    expect(state.lanes.left.phase).toBe('idle')

    // Valid start/stop on left, then duplicate stop and reset while right still runs
    state = transitionLiveMatch(state, { type: 'external-start', seat: 'left', at: 5_000, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'external-start', seat: 'right', at: 5_100, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'external-stop', seat: 'left', rawMs: 11_234, at: 16_234, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'external-stop', seat: 'left', rawMs: 99_999, at: 16_300, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'external-reset', seat: 'left', at: 16_400, sourceGeneration: 1 })
    expect(state.lanes.left.result?.rawMs).toBe(11_234)
    expect(state.lanes.right.phase).toBe('running')

    // Right stops with faster device time arriving LAST -> right wins!
    state = transitionLiveMatch(state, { type: 'external-stop', seat: 'right', rawMs: 10_500, at: 16_600, sourceGeneration: 1 })
    expect(state.phase).toBe('review')
    expect(state.lanes.right.result?.rawMs).toBe(10_500)
  })

  it('flags blur on running keyboard lane without fabricating time and preserves opponent', () => {
    let state = startActiveRound('keyboard', 'gan', false, 0)
    state = transitionLiveMatch(state, { type: 'keyboard-down', seat: 'left', code: 'ControlLeft', kind: 'start-key', at: 5_000, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'keyboard-up', seat: 'left', code: 'ControlLeft', at: 5_010, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'external-start', seat: 'right', at: 5_020, sourceGeneration: 1 })
    state = transitionLiveMatch(state, { type: 'external-stop', seat: 'right', rawMs: 9_123, at: 14_143, sourceGeneration: 1 })

    state = transitionLiveMatch(state, { type: 'window-blur', at: 15_000 })
    expect(state.phase).toBe('interrupted')
    expect(state.lanes.left.phase).toBe('needs-review')
    expect(state.lanes.left.result?.rawMs).toBeNull()
    expect(state.lanes.left.result?.needsReview).toBe(true)
    expect(state.lanes.right.result?.rawMs).toBe(9_123)
    expect(isRoundReadyToCommit(state)).toBe(false)

    // Resolving left (explicit untimed DNF) clears needsReview and allows commit
    state = transitionLiveMatch(state, {
      type: 'review-edit',
      seat: 'left',
      rawMs: null,
      penalty: 'dnf',
      inspectionRuling: null,
      clearNeedsReview: true,
    })
    expect(state.phase).toBe('review')
    expect(isRoundReadyToCommit(state)).toBe(true)
  })

  it('requires explicit inspection ruling for manual seat, supports commit/undo of winning round, and builds reload draft without running clock', () => {
    let state = startActiveRound('gan', 'manual', true, 300, 1)
    const goAt = state.inspectionStartedAt!
    state = transitionLiveMatch(state, { type: 'external-start', seat: 'left', at: goAt + 3_000, sourceGeneration: 1 })

    // Draft mid-flight converts running clock to needsReview on reload
    const midDraft = buildMatchDraft(state, 1_700_000_010_000)
    expect(midDraft?.phase).toBe('interrupted')
    expect(midDraft?.seats.left?.needsReview).toBe(true)

    // Left finishes -> advances to review while manual awaits entry
    state = transitionLiveMatch(state, { type: 'external-stop', seat: 'left', rawMs: 11_000, at: goAt + 14_000, sourceGeneration: 1 })
    expect(state.phase).toBe('review')
    expect(isRoundReadyToCommit(state)).toBe(false)

    // Manual submits time without inspection ruling -> still unresolved
    state = transitionLiveMatch(state, { type: 'manual-submit', seat: 'right', rawMs: 10_500, penalty: 'none', inspectionRuling: null })
    expect(isRoundReadyToCommit(state)).toBe(false)

    // Manual sets explicit inspection ruling -> now committable
    state = transitionLiveMatch(state, { type: 'review-edit', seat: 'right', rawMs: 10_500, penalty: 'none', inspectionRuling: 'none' })
    expect(isRoundReadyToCommit(state)).toBe(true)

    const committed = createCommittedMatchCandidate(state, 'idem-1', 1_700_000_020_000)!
    expect(committed.status).toBe('completed')
    expect(deriveMatchScore(committed).winner).toBe('right')

    // Duplicate commit with same idempotencyKey is idempotent
    state = transitionLiveMatch(state, { type: 'commit-success', match: committed })
    expect(state.phase).toBe('finished')
    expect(state.canUndoLastRound).toBe(true)

    // Undo winning round reopens exact same pair in review and recomputes score
    const reopened = committed.rounds[0]!
    const undoneMatch: MatchRecord = {
      ...committed,
      status: 'in-progress',
      rounds: [],
      roundOrder: [],
    }
    state = transitionLiveMatch(state, { type: 'undo-last-round', match: undoneMatch, reopenedRound: reopened })
    expect(state.phase).toBe('review')
    expect(state.lanes.left.result?.rawMs).toBe(11_000)
    expect(state.lanes.right.result?.rawMs).toBe(10_500)
    expect(deriveMatchScore(state.match).winner).toBeNull()
  })
})
