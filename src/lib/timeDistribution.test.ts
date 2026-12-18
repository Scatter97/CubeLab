import { describe, expect, it } from 'vitest'
import type { Solve } from '../types'
import { effectiveTimeMs } from './stats'
import { timeDistribution } from './timeDistribution'

function solve(rawMs: number, penalty: Solve['penalty'] = 'none'): Solve {
  return { id: String(rawMs), event: '333', rawMs, penalty, scramble: '', comment: '', createdAt: 1 }
}

describe('session time distribution', () => {
  it('counts boundaries after penalties and stops streaks at a DNF', () => {
    const solves = [solve(12_999), solve(10_000), solve(15_000, 'dnf'), solve(11_000, '+2'), solve(16_900)]
    const { rows, validCount, peak } = timeDistribution(solves)
    expect(validCount).toBe(4)
    expect(peak).toBe(1)
    expect(rows.map(r => [r.startMs, r.total, r.streak])).toEqual([
      [10_000, 1, 0], [12_000, 2, 2], [13_000, 3, 2], [16_000, 4, 2],
    ])
    expect(timeDistribution([solve(11_000, '+2'), ...solves]).rows[1]?.streak).toBe(0)
  })

  it('keeps slow outliers without changing the central ranges', () => {
    const solves = Array.from({ length: 80 }, (_, i) => solve(10_000 + 100 * i))
    const { rows } = timeDistribution([solve(86_400_000), ...solves])
    expect(rows).toHaveLength(9)
    expect(rows[0]).toMatchObject({ startMs: 10_000, endMs: 11_000, count: 10, streak: 0 })
    expect(rows.at(-1)).toMatchObject({ startMs: 86_400_000, count: 1, total: 81, streak: 81 })
  })

  it('handles zero, repeated times, ten-minute rounding and all DNFs', () => {
    expect(timeDistribution([solve(0)]).rows[0]?.startMs).toBe(0)
    expect(timeDistribution([solve(600_502), solve(601_310)]).rows).toEqual([
      { startMs: 601_000, endMs: 602_000, count: 2, streak: 2, total: 2 },
    ])
    expect(timeDistribution([solve(0, 'dnf')]).rows).toEqual([])
  })

  it('matches a direct count and consecutive prefix after edits and reordering', () => {
    const history = Array.from({ length: 101 }, (_, i) =>
      solve(8000 + (i * 7919) % 13000, i % 17 === 3 ? 'dnf' : i % 5 === 1 ? '+2' : 'none'))
    for (const solves of [history, history.slice(4), [...history].reverse(), [solve(0, 'dnf'), ...history]]) {
      const times = solves.map(effectiveTimeMs)
      const { rows, validCount } = timeDistribution(solves)
      expect(rows.reduce((sum, r) => sum + r.count, 0)).toBe(validCount)
      for (const row of rows) {
        const miss = times.findIndex(t => t === null || t >= row.endMs)
        expect(row.streak).toBe(miss < 0 ? times.length : miss)
        expect(row.total).toBe(times.filter(t => t !== null && t < row.endMs).length)
        expect(row.count).toBe(times.filter(t => t !== null && t >= row.startMs && t < row.endMs).length)
      }
    }
  })
})
