import { describe, expect, it } from 'vitest'
import type { Penalty, Solve } from '../types'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import { findStatWindow } from './statWindows'

/** Builds newest-first history from times listed oldest first; null is a DNF. */
function history(...times: (number | null)[]): Solve[] {
  return times.map((time, index): Solve => ({
    id: `s${index + 1}`,
    event: '333',
    rawMs: time ?? 1_000,
    penalty: (time === null ? 'dnf' : 'none') as Penalty,
    scramble: '',
    comment: '',
    createdAt: index,
  })).reverse()
}

const find = (
  solves: Solve[],
  which: 'current' | 'best',
  kind: 'single' | 'mo3' | 'average',
  size: number | null = null,
) => findStatWindow(solves, which, kind, size, DEFAULT_AVERAGE_TRIMMING)

describe('findStatWindow', () => {
  it('finds the current windows, including a DNF', () => {
    const solves = history(10_000, 11_000, 12_000, 13_000, null)
    expect(find(solves, 'current', 'single')).toEqual({ id: 's5', size: 1, mean: false })
    expect(find(solves, 'current', 'mo3', 3)).toEqual({ id: 's5', size: 3, mean: true })
    expect(find(solves, 'current', 'average', 5)).toEqual({ id: 's5', size: 5, mean: false })
  })

  it('finds the best windows and skips DNFs', () => {
    const solves = history(20_000, null, 9_000, 10_000, 11_000, 12_000, 30_000, 31_000)
    expect(find(solves, 'best', 'single')?.id).toBe('s3')
    expect(find(solves, 'best', 'mo3', 3)?.id).toBe('s5')
    expect(find(solves, 'best', 'average', 5)?.id).toBe('s6')
  })

  it('prefers the earliest of tied results', () => {
    const solves = history(...Array<number>(8).fill(10_000))
    expect(find(solves, 'best', 'single')?.id).toBe('s1')
    expect(find(solves, 'best', 'mo3', 3)?.id).toBe('s3')
    expect(find(solves, 'best', 'average', 5)?.id).toBe('s5')
  })

  it('returns nothing without a complete or valid window', () => {
    expect(find([], 'current', 'single')).toBeNull()
    expect(find(history(1_000, 2_000), 'current', 'mo3', 3)).toBeNull()
    expect(find(history(null, null, null), 'best', 'mo3', 3)).toBeNull()
    expect(find(history(null), 'best', 'single')).toBeNull()
  })
})
