import type { Penalty } from '../../types'
import { formatTime } from '../format'
import { recordedTimeMs } from '../stats'
import type { MatchRecord, MatchRound, Seat, SeatResult } from './types'

export const SHORT_SOLVE_THRESHOLD_MS = 10 * 60 * 1_000

/**
 * Reuses CubeLab's pure WCA recorded-result precision from `src/lib/stats.ts`:
 * - Under 10 minutes: truncated to hundredths (0.01 s)
 * - At or above 10 minutes: rounded to whole seconds (1 s)
 * - DNF or untimed DNF (`rawMs === null`): `null`
 */
export function effectiveSeatTimeMs(
  result: Pick<SeatResult, 'rawMs' | 'penalty'> | null | undefined,
): number | null {
  if (!result || result.penalty === 'dnf' || result.rawMs === null) return null
  return recordedTimeMs(result.rawMs + (result.penalty === '+2' ? 2_000 : 0))
}

export function isSeatResultResolved(
  result: SeatResult | null | undefined,
  inspectionEnabled: boolean,
): result is SeatResult {
  if (!result) return false
  if (result.needsReview) return false
  if (result.rawMs === null && result.penalty !== 'dnf') return false
  if (result.rawMs !== null && (!Number.isFinite(result.rawMs) || result.rawMs < 0)) return false
  if (inspectionEnabled && result.inspectionRuling === null) return false
  return true
}

export type RoundOutcome = Seat | 'tie' | 'void' | 'unresolved'

export interface RoundScore {
  readonly leftMs: number | null
  readonly rightMs: number | null
  readonly outcome: RoundOutcome
  readonly precisionLabel: string
}

export function scoringPrecisionLabel(
  left: SeatResult | null,
  right: SeatResult | null,
): string {
  const anyLong =
    (left?.rawMs !== null && left !== null && left.rawMs + (left.penalty === '+2' ? 2_000 : 0) >= SHORT_SOLVE_THRESHOLD_MS) ||
    (right?.rawMs !== null && right !== null && right.rawMs + (right.penalty === '+2' ? 2_000 : 0) >= SHORT_SOLVE_THRESHOLD_MS)
  return anyLong
    ? 'Scored to nearest second at 10:00+ (hundredths under 10:00)'
    : 'Scored to hundredths (0.01 s truncated, WCA 9f1)'
}

export function scoreRound(
  round: Pick<MatchRound, 'state' | 'seats'>,
  inspectionEnabled: boolean,
): RoundScore {
  const left = round.seats.left
  const right = round.seats.right
  const precisionLabel = scoringPrecisionLabel(left, right)
  if (round.state === 'void') {
    return { leftMs: null, rightMs: null, outcome: 'void', precisionLabel }
  }
  if (!isSeatResultResolved(left, inspectionEnabled) || !isSeatResultResolved(right, inspectionEnabled)) {
    return {
      leftMs: effectiveSeatTimeMs(left),
      rightMs: effectiveSeatTimeMs(right),
      outcome: 'unresolved',
      precisionLabel,
    }
  }
  const leftMs = effectiveSeatTimeMs(left)
  const rightMs = effectiveSeatTimeMs(right)
  if (leftMs === null && rightMs === null) {
    return { leftMs, rightMs, outcome: 'tie', precisionLabel }
  }
  if (leftMs === null) return { leftMs, rightMs, outcome: 'right', precisionLabel }
  if (rightMs === null) return { leftMs, rightMs, outcome: 'left', precisionLabel }
  if (leftMs === rightMs) return { leftMs, rightMs, outcome: 'tie', precisionLabel }
  return { leftMs, rightMs, outcome: leftMs < rightMs ? 'left' : 'right', precisionLabel }
}

export interface DerivedMatchScore {
  readonly left: number
  readonly right: number
  readonly ties: number
  readonly voids: number
  readonly committedRounds: number
  readonly winner: Seat | null
  readonly decisiveRoundId: string | null
  /** Rounds committed after a player already reached targetWins (e.g. after a post-match edit). */
  readonly roundsAfterDecision: readonly string[]
}

/**
 * Purely derives totals and match winner from confirmed rounds in order.
 * Never trusts mutable incremental counters.
 */
export function deriveMatchScore(
  match: Pick<MatchRecord, 'rounds' | 'targetWins' | 'inspection'>,
): DerivedMatchScore {
  let left = 0
  let right = 0
  let ties = 0
  let voids = 0
  let committedRounds = 0
  let winner: Seat | null = null
  let decisiveRoundId: string | null = null
  const roundsAfterDecision: string[] = []

  for (const round of match.rounds) {
    if (round.state === 'void') {
      voids += 1
      continue
    }
    if (round.state !== 'committed') continue
    committedRounds += 1
    if (winner !== null) {
      roundsAfterDecision.push(round.id)
    }
    const { outcome } = scoreRound(round, match.inspection.enabled)
    if (outcome === 'left') {
      left += 1
      if (winner === null && left >= match.targetWins) {
        winner = 'left'
        decisiveRoundId = round.id
      }
    } else if (outcome === 'right') {
      right += 1
      if (winner === null && right >= match.targetWins) {
        winner = 'right'
        decisiveRoundId = round.id
      }
    } else if (outcome === 'tie') {
      ties += 1
    }
  }

  return {
    left,
    right,
    ties,
    voids,
    committedRounds,
    winner,
    decisiveRoundId,
    roundsAfterDecision,
  }
}

export interface CorrectionReviewImpact {
  readonly roundId: string
  readonly previousOutcome: RoundOutcome
  readonly nextOutcome: RoundOutcome
  readonly previousScore: DerivedMatchScore
  readonly nextScore: DerivedMatchScore
  readonly winnerChanged: boolean
  readonly affectedRoundIds: readonly string[]
}

/**
 * Computes the exact scoring and winner impact of editing a committed round
 * so the UI can require explicit review before applying a winner-changing edit.
 */
export function previewRoundCorrection(
  match: MatchRecord,
  roundId: string,
  seat: Seat,
  nextResult: SeatResult,
): CorrectionReviewImpact | null {
  const index = match.rounds.findIndex((round) => round.id === roundId)
  if (index === -1) return null
  const target = match.rounds[index]!
  const previousScore = deriveMatchScore(match)
  const previousOutcome = scoreRound(target, match.inspection.enabled).outcome
  const nextRound: MatchRound = {
    ...target,
    seats: {
      ...target.seats,
      [seat]: nextResult,
    },
  }
  const nextRounds = match.rounds.map((round, i) => (i === index ? nextRound : round))
  const nextScore = deriveMatchScore({ ...match, rounds: nextRounds })
  const nextOutcome = scoreRound(nextRound, match.inspection.enabled).outcome
  const affectedRoundIds = nextRounds.slice(index).map((round) => round.id)
  return {
    roundId,
    previousOutcome,
    nextOutcome,
    previousScore,
    nextScore,
    winnerChanged: previousScore.winner !== nextScore.winner,
    affectedRoundIds,
  }
}

/** Formats a seat's scored result for display, respecting untimed DNFs and penalties. */
export function formatSeatScoredTime(result: SeatResult | null): string {
  if (!result) return '—'
  if (result.penalty === 'dnf') {
    return result.rawMs === null ? 'DNF' : `DNF (${formatTime(result.rawMs)})`
  }
  const ms = effectiveSeatTimeMs(result)
  if (ms === null) return '—'
  return `${formatTime(ms)}${result.penalty === '+2' ? '+' : ''}`
}

/** Formats a seat's raw reading (with milliseconds) before penalties. */
export function formatSeatRawTime(result: SeatResult | null, useMilliseconds = true): string {
  if (!result) return '—'
  if (result.rawMs === null) return 'No time'
  return formatTime(result.rawMs, useMilliseconds)
}

/** Applies a single CubeLab penalty consistently without double-applying +2. */
export function combinePenalty(
  inspectionRuling: Penalty | null,
  solvePenalty: Penalty,
): Penalty {
  if (inspectionRuling === 'dnf' || solvePenalty === 'dnf') return 'dnf'
  if (inspectionRuling === '+2' || solvePenalty === '+2') return '+2'
  return 'none'
}
