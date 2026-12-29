import { expect, it } from 'vitest'
import type { Solve } from '../types'
import { solvePace, solveTableData } from './solveTable'

const solves = (times: (number | null)[]): Solve[] => times.map((rawMs, i) => ({
  id: String(i), event: '333', rawMs: rawMs ?? 1, penalty: rawMs === null ? 'dnf' : 'none',
  scramble: '', comment: '', createdAt: i,
}))

it('measures each completed solve from the session mean and skips DNFs', () => {
  const pace = solvePace(solves([12_000, null, 10_000, 14_000]))
  expect(pace.meanMs).toBe(12_000)
  expect(pace.deltas).toEqual([0, null, -2_000, 2_000])
  expect(pace.share(-2_000)).toBe(1)
  expect(pace.share(500)).toBe(0.25)
})

it('counts +2 and keeps one outlier from flattening the other bars', () => {
  const sample = solves([...Array.from({ length: 19 }, (_, i) => i % 2 ? 10_000 : 12_000), 200_000])
  expect(solvePace(sample).share(1_000)).toBeGreaterThan(0.05)
  expect(solvePace(sample).share(180_000)).toBe(1)
  expect(solvePace([{ ...sample[0]!, penalty: '+2' }]).meanMs).toBe(14_000)
})

it('is defined for empty, all-DNF and identical histories', () => {
  expect(solvePace([]).meanMs).toBeNull()
  expect(solvePace(solves([null, null])).deltas).toEqual([null, null])
  const flat = solvePace(solves([10_000, 10_000]))
  expect(flat.share(flat.deltas[0]!)).toBe(0)
})

it('finds a solve by its tag', () => {
  const [first, second] = solves([10_000, 12_000])
  const table = solveTableData([{ ...first!, tags: ['Lockup'] }, second!], [])
  expect(table.matches(2, 'lock')).toBe(true)
  expect(table.matches(1, 'lock')).toBe(false)
})
