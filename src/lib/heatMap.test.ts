import { describe, expect, it } from 'vitest'
import type { Session, Solve } from '../types'
import { heatLevel, heatMonths } from './heatMap'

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

describe('heat map months', () => {
  it('combines attempts across selected sessions in active months only', () => {
    const months = heatMonths(sessions)
    expect(months.map(m => [m.year, m.month, m.total])).toEqual([[2024, 1, 1], [2026, 0, 3]])
    expect(months[0]!.days[28]).toBe(1)
    expect(months[1]!.days[0]).toBe(3)
    expect([0, 1, 9, 10, 29, 30, 99, 100].map(heatLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4])
  })
})
