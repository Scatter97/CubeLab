import type { InspectionCountDirection, Penalty, PuzzleEvent } from '../../types'

export type Seat = 'left' | 'right'

export const SEATS: readonly Seat[] = ['left', 'right']

export function otherSeat(seat: Seat): Seat {
  return seat === 'left' ? 'right' : 'left'
}

export type MatchInputKind = 'gan' | 'stackmat' | 'keyboard' | 'manual'

export const MATCH_INPUT_KINDS: readonly MatchInputKind[] = [
  'gan',
  'stackmat',
  'keyboard',
  'manual',
]

export interface MultiplayerStartKeys {
  left: string
  right: string
}

export interface MatchInspectionConfig {
  enabled: boolean
  countDirection: InspectionCountDirection
  warning8s: boolean
  warning12s: boolean
}

export interface MatchPlayerConfig {
  name: string
  inputKind: MatchInputKind
}

export interface OriginalReading {
  source: MatchInputKind
  rawMs: number | null
  penalty: Penalty
  inspectionRuling: Penalty | null
}

/**
 * One player's result for a single round.
 *
 * `rawMs` is the pre-penalty duration in whole milliseconds, or `null` ONLY
 * for an explicit untimed DNF (`penalty === 'dnf'`). `originalReading` stays
 * intact when a user manually overrides or corrects an automatic reading.
 */
export interface SeatResult {
  source: MatchInputKind
  rawMs: number | null
  penalty: Penalty
  /** When inspection is enabled, must be explicitly set before confirmation. */
  inspectionRuling: Penalty | null
  originalReading: OriginalReading | null
  manualOverride: boolean
  /** True when capture was interrupted or uncertain (blur, disconnect, reset). */
  needsReview?: boolean
  note?: string
}

export interface RoundCorrectionEntry {
  at: number
  seat: Seat
  previousRawMs: number | null
  previousPenalty: Penalty
  nextRawMs: number | null
  nextPenalty: Penalty
  reason?: string
}

export type PersistedRoundState =
  | 'scrambling'
  | 'review'
  | 'committed'
  | 'interrupted'
  | 'void'

export interface MatchRound {
  id: string
  ordinal: number
  scramble: string
  state: PersistedRoundState
  seats: Record<Seat, SeatResult | null>
  confirmedAt: number | null
  idempotencyKey?: string
  voidReason?: string
  correctionHistory?: RoundCorrectionEntry[]
}

export type MatchStatus = 'in-progress' | 'completed' | 'abandoned'

export interface MatchEventOptions {
  cubeSize?: number
}

export interface MatchRecord {
  id: string
  version: 1
  revision: number
  createdAt: number
  updatedAt: number
  event: PuzzleEvent
  eventOptions?: MatchEventOptions
  players: Record<Seat, MatchPlayerConfig>
  targetWins: number
  inspection: MatchInspectionConfig
  status: MatchStatus
  /** Exact ordered IDs of `rounds`. */
  roundOrder: string[]
  rounds: MatchRound[]
}

/**
 * Active round recovery draft persisted inside the matches store.
 * Reload restores this draft without ever resuming a running clock.
 */
export interface MatchDraft {
  matchId: string
  roundId: string
  ordinal: number
  scramble: string
  phase: 'scrambling' | 'review' | 'interrupted'
  seats: Record<Seat, SeatResult | null>
  updatedAt: number
  reason?: string
}

export const MATCHES_VERSION = 1

export interface MatchesData {
  version: typeof MATCHES_VERSION
  matches: MatchRecord[]
  draft: MatchDraft | null
}

/** Every accepted live input event binds explicit identity at the adapter boundary. */
export interface MatchEventIdentity {
  matchId: string
  roundId: string
  attemptId: string
  seat: Seat
  sourceGeneration: number
  at: number
}

export type LanePhase =
  | 'idle'
  | 'hands'
  | 'holding'
  | 'ready'
  | 'inspecting'
  | 'running'
  | 'finished'
  | 'manual'
  | 'needs-review'

export type LiveMatchPhase =
  | 'setup'
  | 'scrambling'
  | 'countdown'
  | 'inspection'
  | 'active'
  | 'review'
  | 'committed'
  | 'interrupted'
  | 'finished'
