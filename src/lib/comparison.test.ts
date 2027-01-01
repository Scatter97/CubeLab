import { describe, expect, it } from 'vitest'
import type { Penalty, PuzzleEvent, Session, Solve } from '../types'
import { createAnalyticsFilters, prepareAnalyticsTimes, type AnalyticsFilters } from './analytics'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import {
  buildComparisonSide,
  comparisonChoices,
  comparisonRows,
  comparisonSummary,
  resolveComparisonPair,
  shareUnder,
  solveMatchup,
  type ComparisonMode,
  type ComparisonPair,
} from './comparison'

const at = (month: number, day: number) => new Date(2026, month - 1, day, 12).getTime()
const NOW = at(12, 28)
let nextId = 0

/** Solves given oldest first, a minute apart, stored newest first as sessions are. */
function solves(
  times: readonly number[],
  start: number,
  event: PuzzleEvent = '333',
  penalty: Penalty = 'none',
): Solve[] {
  return times.map((rawMs, index) => ({
    id: `s${nextId++}`, event, rawMs, penalty, scramble: '', comment: '',
    createdAt: start + index * 60_000,
  })).reverse()
}

function session(id: string, list: Solve[], extra: Partial<Session> = {}): Session {
  return { id, name: id.toUpperCase(), event: list[0]?.event ?? '333', createdAt: 0, updatedAt: 0, solves: list, ...extra }
}

const filters = (extra: Partial<AnalyticsFilters> = {}): AnalyticsFilters =>
  ({ ...createAnalyticsFilters('333'), ...extra })

function compare(
  sessions: Session[],
  mode: ComparisonMode,
  { filter = filters(), picked, target = 12_000 }: {
    filter?: AnalyticsFilters
    picked?: ComparisonPair
    target?: number
  } = {},
) {
  const choices = comparisonChoices(sessions, filter, mode, NOW)
  const pair = resolveComparisonPair(choices, mode, picked, mode === 'events' ? ['333'] : filter.sessionIds ?? [])!
  const [left, right] = pair.map((id) => buildComparisonSide(
    choices.find((choice) => choice.id === id)!, filter.solveLimit, DEFAULT_AVERAGE_TRIMMING,
    (event) => (event === '333oh' ? 20_000 : target),
  ))
  const rows = comparisonRows(left!, right!, mode)
  return {
    pair, left: left!, right: right!, rows,
    row: (label: string) => rows.find((entry) => entry.label === label),
    summary: comparisonSummary(left!, right!),
  }
}

describe('comparison choices', () => {
  const data = [
    session('old', solves([12_000, 13_000], at(10, 5))),
    session('new', [...solves([10_000], at(12, 3)), ...solves([11_000, 12_000, 13_000], at(11, 30))]),
    session('idle', []),
    session('oh', solves([20_000], at(12, 20), '333oh')),
    session('comp', solves([9_000], at(9, 1)), { kind: 'competition' }),
  ]

  it('lists every session of the event, with its matching solves', () => {
    const choices = comparisonChoices(data, filters({ datePreset: '30d' }), 'sessions', NOW)
    expect(choices.map((choice) => [choice.id, choice.solves.length])).toEqual([
      ['old', 0], ['new', 4], ['idle', 0], ['comp', 0],
    ])
  })

  it('lists events by practice, whatever event and sessions the page filters', () => {
    const choices = comparisonChoices(data, filters({ sessionIds: ['old'], sessionKind: 'practice' }), 'events', NOW)
    expect(choices.map((choice) => [choice.id, choice.label, choice.solves.length])).toEqual([
      ['333', '3x3', 6], ['333oh', '3x3 OH', 1],
    ].map(([id, , count]) => [id, choices.find((choice) => choice.id === id)!.label, count]))
  })

  it('splits months on local calendar months, newest first, over the whole history', () => {
    const choices = comparisonChoices(data, filters({ datePreset: '7d' }), 'months', NOW)
    expect(choices.map((choice) => [choice.id, choice.solves.length])).toEqual([
      ['2026-12', 1], ['2026-11', 3], ['2026-10', 2], ['2026-09', 1],
    ])
    expect(comparisonChoices(data, filters({ sessionIds: ['old'] }), 'months', NOW)).toHaveLength(1)
  })

  it('splits days at local midnight and keeps a day that the filters empty', () => {
    const edge = [
      session('a', [
        ...solves([10_000], new Date(2026, 11, 1, 0, 0).getTime()),
        ...solves([11_000], new Date(2026, 10, 30, 23, 59).getTime()),
      ]),
      session('b', solves([12_000, 13_000], at(11, 30))),
      session('oh', solves([20_000], at(12, 20), '333oh')),
    ]
    const counts = (extra: Partial<AnalyticsFilters>) =>
      comparisonChoices(edge, filters(extra), 'days', NOW).map((choice) => [choice.id, choice.solves.length])
    expect(counts({ datePreset: '7d' })).toEqual([['2026-12-01', 1], ['2026-11-30', 3]])
    expect(counts({ sessionIds: ['b'] })).toEqual([['2026-12-01', 0], ['2026-11-30', 2]])

    const both = compare(edge, 'days')
    expect(both.pair).toEqual(['2026-11-30', '2026-12-01'])
    expect(both.left.overview.meanMs).toBe(12_000)
    expect(both.row('Active days')).toBeUndefined()
    // A picked day is not swapped for another one when a filter empties it.
    const emptied = compare(edge, 'days', {
      filter: filters({ sessionIds: ['b'] }), picked: ['2026-12-01', '2026-11-30'],
    })
    expect(emptied.pair).toEqual(['2026-12-01', '2026-11-30'])
    expect(emptied.summary).toMatch(/2026 has no solves that match the filters above\.$/)
  })

  it('applies the tag filter to every side', () => {
    const tagged = [
      session('old', solves([12_000, 13_000], at(10, 5)).map((solve, i) => (i === 0 ? { ...solve, tags: ['lockup', 'Lockup'] } : solve))),
      session('new', solves([10_000, 11_000, 12_000], at(11, 5)).map((solve, i) => (i < 2 ? { ...solve, tags: ['lockup', 'pop'] } : solve))),
      session('plain', solves([14_000], at(12, 5))),
    ]
    const counts = (mode: ComparisonMode, extra: Partial<AnalyticsFilters>) =>
      comparisonChoices(tagged, filters(extra), mode, NOW).map((choice) => [choice.id, choice.solves.length])
    expect(counts('sessions', { tags: ['lockup'] })).toEqual([['old', 1], ['new', 2], ['plain', 0]])
    expect(counts('sessions', { tags: ['lockup'], tagMode: 'without' })).toEqual([['old', 1], ['new', 1], ['plain', 1]])
    expect(counts('events', { tags: ['lockup'] })).toEqual([['333', 3]])
    expect(counts('months', { tags: ['lockup'] })).toEqual([['2026-11', 2], ['2026-10', 1]])
    const { left, right } = compare(tagged, 'sessions', { filter: filters({ tags: ['lockup'] }) })
    expect([left.overview.meanMs, right.overview.meanMs]).toEqual([13_000, 11_500])
  })

  it('keeps the last minute of a month in that month', () => {
    const edge = [session('a', [
      ...solves([10_000], new Date(2026, 11, 1, 0, 0).getTime()),
      ...solves([11_000], new Date(2026, 10, 30, 23, 59).getTime()),
    ])]
    expect(comparisonChoices(edge, filters(), 'months', NOW).map((choice) => choice.id))
      .toEqual(['2026-12', '2026-11'])
  })
})

describe('comparison sides', () => {
  const data = [
    session('a', solves([10_000], at(8, 1))),
    session('b', solves([10_000], at(10, 1))),
    session('c', solves([10_000], at(9, 1))),
    session('empty', []),
  ]
  const choices = comparisonChoices(data, filters(), 'sessions', NOW)

  it('starts with the two latest, older on the left', () => {
    expect(resolveComparisonPair(choices, 'sessions', undefined)).toEqual(['c', 'b'])
  })

  it('starts with the sessions the page filters', () => {
    expect(resolveComparisonPair(choices, 'sessions', undefined, ['a', 'c'])).toEqual(['a', 'c'])
    expect(resolveComparisonPair(choices, 'sessions', undefined, ['a'])).toEqual(['a', 'b'])
  })

  it('keeps picked sides, including one without matching solves', () => {
    expect(resolveComparisonPair(choices, 'sessions', ['b', 'empty'])).toEqual(['b', 'empty'])
  })

  it('replaces only the picked side that is gone', () => {
    expect(resolveComparisonPair(choices, 'sessions', ['deleted', 'b'])).toEqual(['c', 'b'])
    expect(resolveComparisonPair(choices, 'sessions', ['a', 'deleted'])).toEqual(['a', 'b'])
    expect(resolveComparisonPair(choices, 'sessions', ['gone', 'deleted'])).toEqual(['c', 'b'])
  })

  it('needs two sides with solves', () => {
    expect(resolveComparisonPair(choices.slice(3), 'sessions', undefined)).toBeNull()
    expect(resolveComparisonPair([choices[0]!, choices[3]!], 'sessions', undefined)).toBeNull()
    expect(resolveComparisonPair([choices[0]!], 'sessions', ['a', 'deleted'])).toBeNull()
  })

  it('puts the page event first, against the most practiced other one', () => {
    const events = comparisonChoices([
      session('x', solves([1, 1, 1].map(() => 5_000), at(1, 1), '222')),
      session('y', solves([1, 1].map(() => 20_000), at(2, 1), '333oh')),
      session('z', solves([10_000], at(3, 1))),
    ], filters(), 'events', NOW)
    expect(resolveComparisonPair(events, 'events', undefined, ['333'])).toEqual(['333', '222'])
  })
})

describe('comparison rows', () => {
  it('marks the better side and shows the gap between the displayed values', () => {
    const { row, left, right } = compare([
      session('a', [
        ...solves([14_000], at(10, 2), '333', 'dnf'),
        ...solves([12_004, 13_004, 12_004], at(10, 1)),
      ]),
      session('b', [...solves([9_000], at(11, 2), '333', '+2'), ...solves([11_990, 11_000], at(11, 1))]),
    ], 'sessions')
    expect([left.id, right.id]).toEqual(['a', 'b'])
    expect(row('Solves')).toEqual({ label: 'Solves', left: '4', right: '3', difference: '1', better: null })
    // 12.333… and 11.33 are cut to hundredths, and so is their gap.
    expect(row('Mean')).toMatchObject({ left: '12.33', right: '11.33', difference: '1.00', better: 'right' })
    expect(row('Best single')).toMatchObject({ left: '12.00', right: '11.00', better: 'right' })
    expect(row('Best ao5')).toMatchObject({ left: '—', right: '—', difference: '—', better: null })
    expect(row('Best ao12')).toBeUndefined()
    expect(row('DNF rate')).toMatchObject({ left: '25.0%', right: '0.0%', difference: '25.0%', better: 'right' })
    expect(row('+2 rate')).toMatchObject({ left: '0.0%', right: '33.3%', better: 'left' })
    // 12.00 is not under 12, and a DNF is a miss.
    expect(row('Sub-12 rate')).toMatchObject({ left: '0.0%', right: '100.0%', better: 'right' })
  })

  it('does not call either side better when they display the same', () => {
    const { row } = compare([
      session('a', solves([10_001], at(10, 1))), session('b', solves([10_009], at(11, 1))),
    ], 'sessions')
    expect(row('Mean')).toMatchObject({ left: '10.00', right: '10.00', difference: '0.00', better: null })
  })

  it('compares different events by ratio, without a better side', () => {
    const { rows, row, summary } = compare([
      session('three', solves([10_000, 10_000], at(10, 1))),
      session('hand', solves([18_000, 22_000], at(11, 1), '333oh')),
    ], 'events')
    expect(row('Mean')).toMatchObject({ left: '10.00', right: '20.00', difference: '2.00×' })
    expect(row('SD as % of mean')).toMatchObject({ left: '0.0%', right: '14.1%' })
    expect(row('Sub-X rate')).toMatchObject({ left: '100.0% (sub-12)', right: '50.0% (sub-20)' })
    expect(rows.every((entry) => entry.better === null)).toBe(true)
    expect(summary).toContain('takes 2.00 times as long as')
  })

  it('takes the latest solves of each side', () => {
    const { left, right, row } = compare([
      session('a', solves([20_000, 20_000, 12_000, 12_000], at(10, 1))),
      session('b', solves([30_000, 11_000, 11_000], at(11, 1))),
    ], 'sessions', { filter: filters({ solveLimit: 2 }) })
    expect([left.total, right.total]).toEqual([4, 3])
    expect(row('Solves')).toMatchObject({ left: '2', right: '2' })
    expect(row('Mean')).toMatchObject({ left: '12.00', right: '11.00' })
  })
})

describe('solve matchup', () => {
  const times = (...values: number[]) => prepareAnalyticsTimes(values)

  it('matches a direct count of every pair', () => {
    const a = [9, 10, 10, 12, 15, 15, 40].map((n) => n * 1_000)
    const b = [8, 10, 11, 12, 15, 99].map((n) => n * 1_000)
    const dnfs = [2, 1] as const
    let wins = 0
    const all = (list: number[], count: number) => [...list, ...Array.from({ length: count }, () => Infinity)]
    for (const x of all(a, dnfs[0])) for (const y of all(b, dnfs[1])) wins += y < x ? 1 : y === x ? 0.5 : 0
    expect(solveMatchup(times(...a), dnfs[0], times(...b), dnfs[1])!.rightPercent)
      .toBeCloseTo((wins / (9 * 7)) * 100, 10)
  })

  it('is even for equal sides and mirrors when they swap', () => {
    const a = times(1, 2, 3, 4), b = times(2, 3, 4, 5)
    expect(solveMatchup(a, 1, a, 1)!.rightPercent).toBe(50)
    expect(solveMatchup(a, 0, b, 2)!.rightPercent + solveMatchup(b, 2, a, 0)!.rightPercent).toBeCloseTo(100, 10)
    expect(solveMatchup(times(), 0, a, 0)).toBeNull()
  })

  it('says when a split is close enough to be chance', () => {
    const spread = (from: number, count: number) => times(...Array.from({ length: count }, (_, i) => from + i * 100))
    expect(solveMatchup(spread(10_000, 10), 0, spread(9_900, 10), 0)!.closeToEven).toBe(true)
    expect(solveMatchup(spread(10_000, 10), 0, spread(8_000, 10), 0)!.closeToEven).toBe(false)
    // The exact two-sided odds of a clean split are 10%, 5.6% and 2.9%.
    expect(solveMatchup(spread(10_000, 3), 0, spread(8_000, 3), 0)!.closeToEven).toBe(true)
    expect(solveMatchup(spread(10_000, 2), 0, spread(8_000, 7), 0)!.closeToEven).toBe(true)
    expect(solveMatchup(spread(10_000, 4), 0, spread(8_000, 4), 0)!.closeToEven).toBe(false)
    // Identical results on both sides leave nothing to tell apart.
    expect(solveMatchup(times(5, 5), 0, times(5, 5), 0)!.closeToEven).toBe(true)
  })
})

describe('comparison summary', () => {
  const pair = (a: Solve[], b: Solve[]) =>
    compare([session('a', a), session('b', b)], 'sessions', { picked: ['a', 'b'] }).summary

  it('says which side is faster, by how much and how often', () => {
    const slow = Array.from({ length: 30 }, (_, i) => 12_000 + i * 10)
    const fast = Array.from({ length: 30 }, (_, i) => 11_000 + i * 10)
    expect(pair(solves(slow, at(10, 1)), solves(fast, at(11, 1))))
      .toBe('B is 1.00 s faster on average (8.2%), and wins 100% of the time, solve against solve.')
  })

  it('does not round a rare loss away', () => {
    const slow = Array.from({ length: 30 }, (_, i) => 12_000 + i * 10)
    const fast = [12_005, ...Array.from({ length: 29 }, (_, i) => 11_000 + i * 10)]
    // The one slower solve loses 1 of its 30 pairs: 899 of 900.
    expect(pair(solves(slow, at(10, 1)), solves(fast, at(11, 1)))).toContain('and wins over 99% of the time')
  })

  it('warns when the gap could be chance', () => {
    expect(pair(solves([12_000, 13_000, 14_000], at(10, 1)), solves([12_500, 12_900, 13_000], at(11, 1))))
      .toContain('With this many solves, that could be chance.')
  })

  it('says when the average and the solve count disagree', () => {
    const steady = Array.from({ length: 20 }, () => 12_000)
    const spiky = [...Array.from({ length: 18 }, () => 11_500), 60_000, 60_000]
    expect(pair(solves(steady, at(10, 1)), solves(spiky, at(11, 1))))
      .toContain('but wins only 10% of the time')
  })

  it('handles equal means, no solves and only DNFs', () => {
    expect(pair(solves([10_000], at(10, 1)), solves([10_000], at(11, 1)))).toBe('Both average 10.00.')
    expect(pair(solves([10_000], at(10, 1)), [])).toBe('B has no solves that match the filters above.')
    expect(pair(solves([10_000], at(10, 1), '333', 'dnf'), solves([10_000], at(11, 1))))
      .toBe('A has only DNFs, so there are no times to compare.')
  })
})

describe('solves under each time', () => {
  it('counts strictly faster solves and never a DNF', () => {
    const { left, right } = compare([
      session('a', [...solves([9_000], at(10, 2), '333', 'dnf'), ...solves([10_000, 11_000, 12_000], at(10, 1))]),
      session('b', solves([10_500, 11_500], at(11, 1))),
    ], 'sessions')
    const under = shareUnder(left, right)!
    const read = (time: number) => {
      const index = under.thresholds.indexOf(time)
      return [under.left[index], under.right[index]]
    }
    expect(read(10_000)).toEqual([0, 0])
    expect(read(11_000)).toEqual([25, 50])
    expect([under.left.at(-1), under.right.at(-1)]).toEqual([75, 100])
  })

  it('leaves a few very slow solves off the end', () => {
    const usual = Array.from({ length: 100 }, (_, i) => 10_000 + i * 20)
    const { left, right } = compare([
      session('a', solves([...usual, 600_000], at(10, 1))), session('b', solves(usual, at(11, 1))),
    ], 'sessions')
    const under = shareUnder(left, right)!
    expect(under.thresholds.at(-1)).toBeLessThan(13_000)
    expect(under.thresholds.length).toBeLessThan(100)
  })

  it('handles sides with one equal time or none', () => {
    const { left, right } = compare([
      session('a', solves([10_000], at(10, 1))), session('b', solves([10_000], at(11, 1))),
    ], 'sessions')
    expect(shareUnder(left, right)!.left).toEqual([0, 100])
    const dnf = compare([
      session('a', solves([10_000], at(10, 1), '333', 'dnf')), session('b', solves([10_000], at(11, 1))),
    ], 'sessions')
    expect(shareUnder(dnf.left, dnf.right)).toBeNull()
  })
})
