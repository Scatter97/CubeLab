import { describe, expect, it } from 'vitest'
import type { Penalty, Session, Solve } from '../types'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import { bestHistory, bestsLabel, chosenBests, personalBests, solveWindows, type PersonalBest } from './personalBests'

const HOUR = 3_600_000
const NOW = 1_766_000_000_000

/** Times in the order they were solved, one hour apart. The last one is `<name>-0`. */
function session(name: string, times: readonly (number | [number, Penalty])[], options: { event?: string; end?: number; scramble?: string } = {}): Session {
  const solves = times.toReversed().map((time, index): Solve => ({
    id: `${name}-${index}`,
    event: options.event ?? '333',
    rawMs: Array.isArray(time) ? time[0] : time,
    penalty: Array.isArray(time) ? time[1] : 'none',
    scramble: options.scramble ?? "R U R'",
    comment: '',
    createdAt: (options.end ?? NOW) - index * HOUR,
  }))
  return { id: name, name, event: options.event ?? '333', createdAt: 0, updatedAt: 0, solves }
}

const single = (id: string) => [{ id, size: 1, mean: false }]
const found = (sessions: Session[], sessionId: string, windows = solveWindows(`${sessionId}-0`)) =>
  personalBests(sessions, sessionId, windows, DEFAULT_AVERAGE_TRIMMING).map(({ size, ms, previousMs }) => ({ size, ms, previousMs }))

describe('personalBests', () => {
  it('finds each kind that a solve set, with the best it replaced', () => {
    expect(found([session('a', [12_000, 13_000, 14_000, 15_000, 16_000, 10_000])], 'a'))
      .toEqual([{ size: 1, ms: 10_000, previousMs: 12_000 }])
    expect(found([session('a', [16_000, 15_000, 14_000, 13_000, 12_000, 10_000])], 'a')).toEqual([
      { size: 1, ms: 10_000, previousMs: 12_000 },
      { size: 5, ms: 13_000, previousMs: 14_000 },
    ])
  })

  it('does not count a tie or a DNF', () => {
    expect(found([session('a', [12_000, 12_000])], 'a')).toEqual([])
    expect(found([session('a', [12_000, [9_000, 'dnf']])], 'a')).toEqual([])
  })

  it('counts the +2', () => {
    expect(found([session('a', [12_000, [9_500, '+2']])], 'a')).toEqual([{ size: 1, ms: 11_500, previousMs: 12_000 }])
    expect(found([session('a', [11_000, [9_500, '+2']])], 'a')).toEqual([])
  })

  it('reports a first result without a previous best', () => {
    expect(found([session('a', [[9_000, 'dnf'], 12_000])], 'a')).toEqual([{ size: 1, ms: 12_000, previousMs: null }])
  })

  it('compares with every session of the event, but only with earlier results', () => {
    const current = session('a', [12_000, 11_000])
    const older = session('b', [10_500], { end: NOW - 100 * HOUR })
    const later = session('c', [9_000], { end: NOW + HOUR })
    const other = session('d', [5_000], { event: '222', end: NOW - 100 * HOUR })
    expect(found([current, other], 'a')).toEqual([{ size: 1, ms: 11_000, previousMs: 12_000 }])
    expect(found([current, later], 'a')).toEqual([{ size: 1, ms: 11_000, previousMs: 12_000 }])
    expect(found([current, older], 'a')).toEqual([])
    expect(found([older, current, later], 'c')).toEqual([{ size: 1, ms: 9_000, previousMs: 10_500 }])
  })

  it('still knows an old best after a faster one', () => {
    const sessions = [session('a', [12_000, 11_000, 13_000, 10_000])]
    expect(found(sessions, 'a', single('a-2'))).toEqual([{ size: 1, ms: 11_000, previousMs: 12_000 }])
    expect(found(sessions, 'a', single('a-1'))).toEqual([])
  })

  it('is not hidden by a copy of its own session', () => {
    const original = session('a', [16_000, 15_000, 14_000, 13_000, 12_000, 11_000])
    const copy = { ...original, id: 'b', solves: original.solves.map(solve => ({ ...solve, id: `copy-${solve.id}` })) }
    expect(found([original, copy], 'a')).toEqual(found([original], 'a'))
    expect(found([original, copy], 'a')).toHaveLength(2)
    // Another solve with the same time and date is still a tie.
    copy.solves[0]!.scramble = 'U R U'
    expect(found([original, copy], 'a', single('a-0'))).toEqual([])
  })

  it('treats a result without a date as earlier', () => {
    const undated = session('b', [8_000])
    undated.solves[0]!.createdAt = Number.NaN
    expect(found([session('a', [12_000, 11_000]), undated], 'a')).toEqual([])
  })

  it('never joins solves from two sessions or two events into an average', () => {
    const first = session('a', [9_000, 9_000, 9_000], { end: NOW - 100 * HOUR })
    expect(found([first, session('b', [9_000, 9_000])], 'b')).toEqual([])
    const mixed = session('a', [20_000, 12_000, 12_000, 12_000, 12_000, 12_000])
    mixed.solves[2]!.event = '222'
    expect(found([mixed], 'a', [{ id: 'a-0', size: 5, mean: false }])).toEqual([])
  })

  it('keeps each N×N size apart', () => {
    const big = session('a', [600_000], { event: 'cubennn', scramble: '12×12 Rw U' })
    const small = session('b', [300_000], { event: 'cubennn', scramble: '8×8 Rw U', end: NOW - HOUR })
    expect(found([big, small], 'a')).toEqual([{ size: 1, ms: 600_000, previousMs: null }])
  })

  it('checks a mean of 3, where a DNF is not dropped', () => {
    const mo3 = [{ id: 'a-0', size: 3, mean: true }]
    expect(found([session('a', [12_000, 12_000, 12_000, 9_000])], 'a', mo3)).toEqual([{ size: 3, ms: 11_000, previousMs: 12_000 }])
    expect(found([session('a', [12_000, 12_000, 12_000, [9_000, 'dnf']])], 'a', mo3)).toEqual([])
  })

  it('finds nothing for a solve that is gone', () => {
    expect(found([session('a', [12_000])], 'a', single('gone'))).toEqual([])
    expect(found([session('a', [12_000])], 'gone')).toEqual([])
  })
})

describe('chosenBests', () => {
  const all = { enabled: true, single: true, ao5: true, ao12: true }
  const best = (size: number, mean = false): PersonalBest => ({ id: 'a-0', size, mean, ms: 9_000, previousMs: 9_430 })
  const bests = [best(1), best(5), best(12)]
  const sizes = (choice: Partial<typeof all>) => chosenBests(bests, { ...all, ...choice }).map(({ size }) => size)

  it('keeps every combination of the kinds, and none while it is off', () => {
    expect(sizes({})).toEqual([1, 5, 12])
    expect(sizes({ single: false })).toEqual([5, 12])
    expect(sizes({ ao5: false })).toEqual([1, 12])
    expect(sizes({ single: false, ao5: false })).toEqual([12])
    expect(sizes({ enabled: false })).toEqual([])
  })

  it('has no choice for a mean', () => {
    expect(chosenBests([best(3, true), best(5, true)], all)).toEqual([])
  })
})

describe('bestsLabel', () => {
  const best = (size: number, previousMs: number | null): PersonalBest => ({ id: 'a-0', size, mean: false, ms: 9_000, previousMs })

  it('says how much faster each best is, and only breaks after a comma', () => {
    expect(bestsLabel([best(1, 9_430)])).toBe('PB\u00a0single\u00a0by\u00a00.43')
    expect(bestsLabel([best(1, 75_000), best(5, 9_110), best(12, 9_010)]).split(' '))
      .toEqual(['PB\u00a0single\u00a0by\u00a01:06.00,', 'ao5\u00a0by\u00a00.11,', 'ao12\u00a0by\u00a00.01'])
  })

  it('has no difference for a first result', () => {
    expect(bestsLabel([best(12, null)])).toBe('PB\u00a0ao12')
  })
})

describe('bestHistory', () => {
  const times = (sessions: Session[], id: string, window = { id: `${id}-0`, size: 1, mean: false }) =>
    bestHistory(sessions, id, window, DEFAULT_AVERAGE_TRIMMING).map(point => point.ms)

  it('merges the sessions by date and ends at the result', () => {
    const a = session('a', [15_000, 14_000, 11_000])
    const b = session('b', [16_000, [1_000, 'dnf']], { end: NOW - 90 * 60_000 })
    const later = session('c', [9_000], { end: NOW + HOUR })
    expect(times([a, b, later], 'a')).toEqual([16_000, 15_000, null, 14_000, 11_000])
  })

  it('leaves out what came after an older best', () => {
    expect(times([session('a', [15_000, 14_000, 11_000])], 'a', { id: 'a-1', size: 1, mean: false })).toEqual([15_000, 14_000])
  })

  it('keeps the order of a session when a date in it is wrong', () => {
    const a = session('a', [15_000, 14_000, 13_000, 11_000])
    a.solves[2]!.createdAt = NOW - 1_000 * HOUR
    expect(times([a], 'a')).toEqual([15_000, 14_000, 13_000, 11_000])
  })

  it('has one point for each complete average', () => {
    expect(times([session('a', [15_000, 14_000, 13_000, 12_000, 11_000, 10_000])], 'a', { id: 'a-0', size: 5, mean: false }))
      .toEqual([13_000, 12_000])
  })
})
