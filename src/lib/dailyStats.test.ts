import { describe, expect, it } from 'vitest'
import type { Session, Solve } from '../types'
import { countPeriods, heatLevel, heatMonths, periodDate, periodIndex } from './dailyStats'

function solve(date: string, penalty: Solve['penalty'] = 'none'): Solve {
  return { id: date, event: '333', rawMs: 11000, penalty, createdAt: new Date(date).getTime(), scramble: '', comment: '' }
}

const sessions: Session[] = [
  { id: 'one', name: 'Main', createdAt: 1, updatedAt: 1, solves: [
    solve('2026-01-01T02:59', 'dnf'), solve('2026-01-01T03:00', '+2'), solve('invalid'),
  ] },
  { id: 'empty', name: 'Empty', createdAt: 1, updatedAt: 1, solves: [] },
  { id: 'two', name: 'Other', event: '222', createdAt: 1, updatedAt: 1, solves: [
    solve('2026-01-01T12:00'), solve('2024-02-29T12:00'), solve('1999-12-01T12:00'),
  ] },
]

describe('daily statistics', () => {
  it('uses local civil boundaries across years, leap days and clock changes', () => {
    const stamp = new Date(2026, 0, 1, 2, 59).getTime()
    for (const period of ['day', 'week', 'month', 'year'] as const) {
      const index = periodIndex(stamp, period, 3, 1)
      const date = periodDate(index, period, 1).toISOString().slice(0, 10)
      expect(date).toBe({ day: '2025-12-31', week: '2025-12-29', month: '2025-12-01', year: '2025-01-01' }[period])
    }
    for (const date of ['2024-03-01', '2026-03-08', '2026-11-01']) {
      const before = new Date(date + 'T03:59').getTime()
      expect(periodIndex(before, 'day', 4, 0) + 1).toBe(periodIndex(before + 60000, 'day', 4, 0))
    }
    for (let start = 0; start < 7; start++) {
      expect(periodDate(periodIndex(stamp, 'week', 0, start), 'week', start).getUTCDay()).toBe(start)
    }
  })

  it('keeps session order, excludes empty rows and counts DNFs only in attempts', () => {
    const rows = countPeriods(sessions, 'year', 3, 0)
    expect(rows.map(row => row.id)).toEqual(['one', 'two'])
    expect(rows[0]!.counts.get(2025)).toEqual({ valid: 0, total: 1 })
    expect(rows[0]!.counts.get(2026)).toEqual({ valid: 1, total: 1 })
    expect(countPeriods(sessions, 'year', 0, 0)[0]!.counts.get(2026)).toEqual({ valid: 1, total: 2 })
  })

  it('combines attempts across selected sessions in active months only', () => {
    const months = heatMonths(sessions)
    expect(months.map(m => [m.year, m.month, m.total])).toEqual([[2024, 1, 1], [2026, 0, 3]])
    expect(months[0]!.days[28]).toBe(1)
    expect(months[1]!.days[0]).toBe(3)
    expect([0, 1, 9, 10, 29, 30, 99, 100].map(heatLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4])
  })
})
