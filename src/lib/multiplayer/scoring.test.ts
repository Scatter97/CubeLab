import { describe, expect, it } from 'vitest'
import {
  deriveMatchScore,
  effectiveSeatTimeMs,
  previewRoundCorrection,
  scoreRound,
} from './scoring'
import type { MatchRecord, MatchRound, SeatResult } from './types'

function seat(overrides: Partial<SeatResult> = {}): SeatResult {
  return {
    source: 'keyboard',
    rawMs: 12_345,
    penalty: 'none',
    inspectionRuling: null,
    originalReading: null,
    manualOverride: false,
    ...overrides,
  }
}

function round(id: string, ordinal: number, left: SeatResult | null, right: SeatResult | null, state: MatchRound['state'] = 'committed'): MatchRound {
  return {
    id,
    ordinal,
    scramble: "R U R' U'",
    state,
    seats: { left, right },
    confirmedAt: state === 'committed' ? 1_700_000_000_000 + ordinal * 1000 : null,
  }
}

function makeMatch(rounds: MatchRound[], targetWins = 2, inspectionEnabled = false): MatchRecord {
  return {
    id: 'm1',
    version: 1,
    revision: 1,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_005_000,
    event: '333',
    players: {
      left: { name: 'Alex', inputKind: 'keyboard' },
      right: { name: 'Jordan', inputKind: 'keyboard' },
    },
    targetWins,
    inspection: {
      enabled: inspectionEnabled,
      countDirection: 'down',
      warning8s: true,
      warning12s: true,
    },
    status: 'in-progress',
    roundOrder: rounds.map((r) => r.id),
    rounds,
  }
}

describe('multiplayer scoring', () => {
  it('reuses WCA truncation under 10 minutes so 12.438 and 12.439 tie at 12.43', () => {
    expect(effectiveSeatTimeMs(seat({ rawMs: 12_438 }))).toBe(12_430)
    expect(effectiveSeatTimeMs(seat({ rawMs: 12_439 }))).toBe(12_430)
    const tied = scoreRound(
      round('r1', 1, seat({ rawMs: 12_438 }), seat({ rawMs: 12_439 })),
      false,
    )
    expect(tied.outcome).toBe('tie')
    expect(tied.leftMs).toBe(12_430)
    expect(tied.rightMs).toBe(12_430)
  })

  it('rounds to nearest second at 10 minutes or above and applies +2 / DNF correctly', () => {
    expect(effectiveSeatTimeMs(seat({ rawMs: 600_400 }))).toBe(600_000)
    expect(effectiveSeatTimeMs(seat({ rawMs: 600_600 }))).toBe(601_000)
    expect(effectiveSeatTimeMs(seat({ rawMs: 10_000, penalty: '+2' }))).toBe(12_000)
    expect(effectiveSeatTimeMs(seat({ rawMs: 10_000, penalty: 'dnf' }))).toBeNull()
    expect(effectiveSeatTimeMs(seat({ rawMs: null, penalty: 'dnf' }))).toBeNull()

    // +2 flips winner
    expect(
      scoreRound(
        round('r1', 1, seat({ rawMs: 10_500, penalty: '+2' }), seat({ rawMs: 11_900 })),
        false,
      ).outcome,
    ).toBe('right')

    // Valid result beats DNF (including untimed DNF)
    expect(
      scoreRound(
        round('r1', 1, seat({ rawMs: null, penalty: 'dnf' }), seat({ rawMs: 45_000 })),
        false,
      ).outcome,
    ).toBe('right')

    // Double DNF awards no point (tie)
    expect(
      scoreRound(
        round('r1', 1, seat({ rawMs: 10_000, penalty: 'dnf' }), seat({ rawMs: null, penalty: 'dnf' })),
        false,
      ).outcome,
    ).toBe('tie')

    // Void has no point
    expect(
      scoreRound(round('r1', 1, seat({ rawMs: 10_000 }), seat({ rawMs: 12_000 }), 'void'), false).outcome,
    ).toBe('void')
  })

  it('keeps round unresolved if inspection ruling is missing, result is missing, or needsReview is set', () => {
    expect(
      scoreRound(round('r1', 1, seat({ rawMs: 10_000, inspectionRuling: null }), seat({ rawMs: 11_000, inspectionRuling: 'none' })), true).outcome,
    ).toBe('unresolved')
    expect(
      scoreRound(round('r1', 1, seat({ rawMs: 10_000, needsReview: true }), seat({ rawMs: 11_000 })), false).outcome,
    ).toBe('unresolved')
    expect(
      scoreRound(round('r1', 1, null, seat({ rawMs: 11_000 })), false).outcome,
    ).toBe('unresolved')
  })

  it('derives totals, winner, ties, voids and previews post-match winner-changing corrections', () => {
    const match = makeMatch([
      round('r1', 1, seat({ rawMs: 10_000 }), seat({ rawMs: 11_000 })), // left 1-0
      round('r2', 2, seat({ rawMs: 10_438 }), seat({ rawMs: 10_439 })), // tie 1-0
      round('r3', 3, seat({ rawMs: 9_000 }), seat({ rawMs: 12_000 }), 'void'), // void 1-0
      round('r4', 4, seat({ rawMs: 10_100 }), seat({ rawMs: 10_500 })), // left 2-0 (wins)
    ])
    const derived = deriveMatchScore(match)
    expect(derived).toMatchObject({
      left: 2,
      right: 0,
      ties: 1,
      voids: 1,
      committedRounds: 3,
      winner: 'left',
      decisiveRoundId: 'r4',
      roundsAfterDecision: [],
    })

    // Correcting r4 left to +2 flips winner from left to none (1-1)
    const impact = previewRoundCorrection(
      match,
      'r4',
      'left',
      seat({ rawMs: 10_100, penalty: '+2', manualOverride: true }),
    )
    expect(impact).not.toBeNull()
    expect(impact!.winnerChanged).toBe(true)
    expect(impact!.previousOutcome).toBe('left')
    expect(impact!.nextOutcome).toBe('right')
    expect(impact!.nextScore).toMatchObject({ left: 1, right: 1, winner: null })
  })
})
