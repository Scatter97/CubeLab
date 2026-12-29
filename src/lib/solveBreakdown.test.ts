import { describe, expect, it } from 'vitest'
import type { PuzzleEvent, Session, Solve } from '../types'
import { createAnalyticsFilters, filterAnalyticsSolves } from './analytics'
import { breakdownGroups, practiceTip, rollingMeans, summarizeBreakdown } from './solveBreakdown'

let clock = 0

/** Each solve is its step times in seconds, oldest first. */
function session(
  name: string,
  phases: string[] | null,
  solves: { steps: number[]; penalty?: Solve['penalty'] }[],
  event: PuzzleEvent = '333',
): Session {
  const records = solves.map(({ steps, penalty = 'none' }): Solve => {
    clock += 1_000
    const ends: number[] = []
    for (const step of steps) ends.push((ends.at(-1) ?? 0) + Math.round(step * 1_000))
    return {
      id: `s${clock}`, event, rawMs: ends.at(-1)!, penalty, scramble: '', comment: '', createdAt: clock,
      ...(ends.length > 1 ? { phaseSplitsMs: ends.slice(0, -1) } : {}),
    }
  })
  return {
    id: name, name, event, createdAt: 1, updatedAt: 1, solves: records.reverse(),
    ...(phases ? { kind: 'phased' as const, phases } : {}),
  }
}

const groupsOf = (...sessions: Session[]) =>
  breakdownGroups(filterAnalyticsSolves(sessions, createAnalyticsFilters('all')))
const repeat = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index))
const CFOP = ['Cross', 'F2L', 'OLL', 'PLL']

describe('solve breakdown groups', () => {
  it('joins sessions with the same event and step names, and lists the latest group first', () => {
    const groups = groupsOf(
      session('Home', CFOP, [{ steps: [2, 7, 3, 2] }]),
      session('Ordinary', null, [{ steps: [12] }]),
      session('One-handed', CFOP, [{ steps: [4, 12, 4, 4] }], '333oh'),
      session('Blocks', ['First block', 'Second block', 'CMLL', 'LSE'], [{ steps: [3, 4, 2, 3] }]),
      session('Club', ['cross', 'f2l', 'OLL', 'PLL'], [{ steps: [1, 6, 2, 1] }]),
    )
    expect(groups.map(({ event, steps, solves }) => [event, steps.join(), solves.length])).toEqual([
      ['333', 'cross,f2l,OLL,PLL', 2],
      ['333', 'First block,Second block,CMLL,LSE', 1],
      ['333oh', 'Cross,F2L,OLL,PLL', 1],
    ])
    expect(groups[0]!.times).toEqual([[2_000, 1_000], [7_000, 6_000], [3_000, 2_000], [2_000, 1_000]])
  })

  it('leaves out DNFs, solves without step times and the extra seconds of a +2', () => {
    const [group, ...others] = groupsOf(session('Home', ['Memo', 'Execution'], [
      { steps: [20, 30] },
      { steps: [20, 31], penalty: 'dnf' },
      { steps: [50] },
      { steps: [22, 34], penalty: '+2' },
    ], '333bf'))
    expect(others).toEqual([])
    expect(group!.times).toEqual([[20_000, 22_000], [30_000, 34_000]])
    expect(summarizeBreakdown(group!).meanMs).toBe(53_000)
    expect(groupsOf(session('Only DNFs', CFOP, [{ steps: [1, 1, 1, 1], penalty: 'dnf' }]))).toEqual([])
  })
})

describe('solve breakdown summary', () => {
  it('compares the latest half with the solves before it and finds what to practice', () => {
    // F2L varies the most. PLL slowed down by half a second, and Cross sped up.
    const [group] = groupsOf(session('Home', CFOP, repeat(40, (index) => ({
      steps: [
        (index < 20 ? 2.5 : 2) + (index % 2) * 0.1,
        6 + (index % 4),
        3 + (index % 2) * 0.1,
        (index < 20 ? 2 : 2.5) + (index % 2) * 0.1,
      ],
    }))))
    const summary = summarizeBreakdown(group!)
    expect(summary).toMatchObject({ latestCount: 20, beforeCount: 20, change: 'same', practice: 1, slower: 3 })
    expect(summary.steps.map((step) => step.change)).toEqual(['faster', 'same', 'same', 'slower'])
    expect(summary.steps.map((step) => Math.round(step.meanMs))).toEqual([2_050, 7_500, 3_050, 2_550])
    expect(summary.steps[1]).toMatchObject({ medianMs: 7_500, fastMs: 6_750, gainMs: 750, beforeMs: 7_500 })
    expect(summary.steps.reduce((sum, step) => sum + step.meanMs, 0)).toBeCloseTo(summary.meanMs)
    expect(summary.steps.reduce((sum, step) => sum + step.share, 0)).toBeCloseTo(1)
  })

  it('keeps the latest side at 50 solves and compares it with every earlier one', () => {
    const [group] = groupsOf(session('Home', ['A', 'B'], repeat(300, (index) => ({ steps: [index < 250 ? 5 : 4, 5] }))))
    expect(summarizeBreakdown(group!)).toMatchObject({
      latestCount: 50, beforeCount: 250, meanMs: 9_000, beforeMs: 10_000, change: 'faster', slower: null,
    })
  })

  it('needs 12 solves for a suggestion and 24 for a comparison', () => {
    const steps = (count: number) => summarizeBreakdown(
      groupsOf(session('Home', ['A', 'B'], repeat(count, (index) => ({ steps: [3, 5 + (index % 3)] }))))[0]!,
    )
    expect(steps(1)).toMatchObject({ latestCount: 1, beforeCount: 0, beforeMs: null, change: null, practice: null, slower: null })
    expect(steps(11)).toMatchObject({ latestCount: 11, practice: null })
    expect(steps(12)).toMatchObject({ latestCount: 12, beforeCount: 0, practice: 1 })
    expect(steps(23)).toMatchObject({ latestCount: 23, beforeCount: 0, change: null })
    expect(steps(24)).toMatchObject({ latestCount: 12, beforeCount: 12, change: 'same' })
  })

  it('does not call ordinary spread a change, or suggest a step with nothing to gain', () => {
    const [spread] = groupsOf(session('Home', ['A', 'B'], repeat(24, (index) => ({
      steps: [index < 12 ? 3 + (index % 4) : 3.2 + (index % 4), 5],
    }))))
    expect(summarizeBreakdown(spread!).steps.map((step) => step.change)).toEqual(['same', 'same'])
    const [even] = groupsOf(session('Home', ['A', 'B'], repeat(24, () => ({ steps: [3, 5] }))))
    expect(summarizeBreakdown(even!)).toMatchObject({ practice: null, slower: null })
  })

  it('is not led to a step by one very slow solve', () => {
    const [group] = groupsOf(session('Home', ['A', 'B'], repeat(20, (index) => ({
      steps: [index === 15 ? 90 : 3, 5 + (index % 4) / 2],
    }))))
    expect(summarizeBreakdown(group!).practice).toBe(1)
  })

  it('handles a step that takes no time', () => {
    const [group] = groupsOf(session('Home', ['A', 'B'], repeat(12, () => ({ steps: [0, 0] }))))
    expect(summarizeBreakdown(group!).steps.map((step) => step.share)).toEqual([0, 0])
  })
})

it('starts a rolling mean at its first full window', () => {
  expect(rollingMeans([1, 2, 3, 4, 8], 3)).toEqual([null, null, 2, 3, 5])
  expect(rollingMeans([1, 2], 3)).toEqual([null, null])
})

it('gives tips for well-known steps, and inspection tips only for a 3×3', () => {
  expect(practiceTip('pll', '444')).toMatchObject({ training: true })
  // Training has no cases for these.
  expect(practiceTip('PLL', 'minx')).toEqual({ text: 'Drill the cases you hesitate on.' })
  expect(practiceTip('OLL', '222')!.training).toBeUndefined()
  expect(practiceTip('F2L', '333')).toMatchObject({ training: true })
  expect(practiceTip('Cross', '333oh')!.text).toContain('Cross Solver')
  expect(practiceTip('Cross', '555')).toBeNull()
  expect(practiceTip('Phase 1', '333')).toBeNull()
})
