import { describe, expect, it } from 'vitest'
import type { Session, Solve } from '../types'
import { buildDailyMix, mixCaseSet, mixSessionToContinue, pickWeakCases, practicePaceMs, sessionForGoal } from './dailyMix'
import type { PracticeGoal } from './practiceGoal'
import { closedTrainingHistory, setup } from './training/persistenceFixtures.test-support'
import { createTrainingAttempt } from './training/records'
import { trainingSetPreferences, withSetPreferences } from './training/setPreferences'
import { createEmptyTrainingData } from './training/storage'
import type { TrainingAttempt, TrainingCaseId, TrainingData } from './training/types'

const TODAY = new Date(2026, 11, 29).getTime()
const DAY = 86_400_000
const GOAL: PracticeGoal = { event: '333', average: 'ao100', targetMs: 15_000, minutes: 30, setAt: 0, pinned: true }
const SET = mixCaseSet(TODAY)

let serial = 0
function attempt(caseId: string, rawMs: number, createdAt: number, dnf = false): TrainingAttempt {
  const base = createTrainingAttempt({
    id: `a-${++serial}`, setup: setup('oll'), visitId: 'v', preferredAlgorithm: null, calibration: null, algorithmTracking: false, rawMs, createdAt,
  })
  const setId = caseId.split(':')[0]
  return { ...base, setId, caseId, categoryId: `${setId}:execution`, result: dnf ? { ...base.result, penalty: 'dnf' } : base.result } as unknown as TrainingAttempt
}
const times = (caseId: string, ms: readonly number[], end = TODAY - DAY) => ms.map((rawMs, index) => attempt(caseId, rawMs, end - index * 1_000))
const solves = (count: number, end: number, gap: number): Solve[] => Array.from({ length: count }, (_, index) =>
  ({ id: `s-${end}-${index}`, event: '333', rawMs: 15_000, penalty: 'none', scramble: '', comment: '', createdAt: end - index * gap }))
const withAttempts = (attempts: TrainingAttempt[], data: TrainingData = createEmptyTrainingData()): TrainingData => ({ ...data, attempts })

describe('pace', () => {
  it('uses the usual gap and leaves out breaks, today and old practice', () => {
    const steady = Array.from({ length: 12 }, (_, index) => TODAY - DAY + index * 40_000)
    expect(practicePaceMs(steady, TODAY, 1)).toBe(40_000)
    expect(practicePaceMs([...steady, TODAY - DAY + 3_600_000], TODAY, 1)).toBe(40_000)
    expect(practicePaceMs(steady.slice(0, 9), TODAY, 1)).toBe(1)
    expect(practicePaceMs(steady.map((time) => time + DAY), TODAY, 1)).toBe(1)
    expect(practicePaceMs(steady.map((time) => time - 40 * DAY), TODAY, 1)).toBe(1)
  })
})

describe('weak cases', () => {
  const selected = ['pll:ua', 'pll:ub', 'pll:t', 'pll:na', 'pll:f', 'pll:v', 'pll:y'] as TrainingCaseId[]
  const measured = selected.flatMap((id) => times(id, Array(5).fill(2_000)))

  it('puts starred cases first, longest unpractised first', () => {
    const attempts = [...measured, attempt('pll:ub', 2_000, TODAY - 5 * DAY + 1)].filter((item) => item.caseId !== 'pll:ub' || item.createdAt < TODAY - 2 * DAY)
    expect(pickWeakCases(selected, ['pll:ua', 'pll:ub'], attempts).slice(0, 2)).toEqual(['pll:ub', 'pll:ua'])
  })

  it('takes at most three starred cases and never one outside the selection', () => {
    const picked = pickWeakCases(selected.slice(0, 6), ['pll:ua', 'pll:ub', 'pll:t', 'pll:na', 'pll:y'], measured)
    expect(picked).toHaveLength(5)
    expect(picked.slice(0, 3)).toEqual(['pll:ua', 'pll:ub', 'pll:t'])
    expect(picked).not.toContain('pll:y')
  })

  it('then takes frequent DNFs, and cases by what they cost per solve', () => {
    const attempts = [
      ...times('pll:ua', Array(5).fill(1_500)), ...times('pll:ub', Array(5).fill(1_500)), ...times('pll:t', Array(5).fill(3_000)),
      // Slower than the T perm, but it comes up a quarter as often.
      ...times('pll:na', Array(5).fill(3_800)), ...times('pll:f', Array(5).fill(1_800)), ...times('pll:y', Array(5).fill(1_700)),
      ...times('pll:v', Array(3).fill(1_500)), attempt('pll:v', 1_500, TODAY - DAY, true), attempt('pll:v', 1_500, TODAY - DAY, true),
    ]
    expect(pickWeakCases(selected, [], attempts).slice(0, 3)).toEqual(['pll:v', 'pll:t', 'pll:na'])
  })

  it('uses every selected case while there is no data', () => {
    expect(pickWeakCases(selected, [], [])).toEqual(selected)
    expect(pickWeakCases(selected, ['pll:y'], [])).toEqual(selected)
    // Attempts at a case outside the selection say nothing about these.
    expect(pickWeakCases(selected, [], times('pll:z', [2_000]))).toEqual(selected)
  })

  it('then takes the least-tried cases until each has five attempts, starred ones first', () => {
    const tried = [5, 2, 0, 4, 1, 3, 9]
    const attempts = selected.flatMap((id, index) => times(id, Array(tried[index]).fill(2_000)))
    expect(pickWeakCases(selected, [], attempts)).toEqual(['pll:t', 'pll:f', 'pll:ub', 'pll:v', 'pll:na'])
    expect(pickWeakCases(selected, ['pll:y'], attempts)).toEqual(['pll:y', 'pll:t', 'pll:f', 'pll:ub', 'pll:v'])
  })

  it('gives places that new cases leave over to the weak ones', () => {
    const attempts = [...measured.filter((item) => item.caseId !== 'pll:y' && item.caseId !== 'pll:v'), ...times('pll:v', Array(5).fill(9_000))]
    const picked = pickWeakCases(selected, [], attempts)
    expect(picked).toHaveLength(5)
    expect(picked.slice(0, 2)).toEqual(['pll:y', 'pll:v'])
    expect(pickWeakCases(selected.slice(0, 2), [], measured)).toHaveLength(2)
  })

  it('measures all 21 PLL cases within six days of 30 attempts', () => {
    const all = trainingSetPreferences(createEmptyTrainingData().preferences, 'pll').enabledCaseIds
    const attempts: TrainingAttempt[] = []
    const count = (id: string) => attempts.filter((item) => item.caseId === id).length
    let days = 0
    while (all.some((id) => count(id) < 5) && days < 50) {
      const cases = pickWeakCases(all, [], attempts)
      for (let index = 0; index < 30; index += 1) attempts.push(attempt(cases[index % cases.length]!, 2_000, TODAY + days * DAY + index))
      days += 1
    }
    expect(all).toHaveLength(21)
    expect(days).toBeLessThanOrEqual(6)
  })

  it('looks at the latest 20 attempts, so an improved case stops being weak', () => {
    const attempts = [...measured.filter((item) => item.caseId !== 'pll:y'),
      ...times('pll:y', [...Array(20).fill(1_000), ...Array(30).fill(9_000)])]
    expect(pickWeakCases(selected, [], attempts)).not.toContain('pll:y')
  })
})

describe('the mix', () => {
  it('sizes 30 minutes at the default pace', () => {
    const mix = buildDailyMix(GOAL, [], createEmptyTrainingData(), TODAY)
    expect(mix.cross).toMatchObject({ categoryId: 'cross:execution', caseIds: ['cross:u'], target: 10, done: 0 })
    expect(mix.cases).toMatchObject({ categoryId: `${SET}:execution`, target: 30, done: 0 })
    expect(mix.cases!.caseIds).toEqual(trainingSetPreferences(createEmptyTrainingData().preferences, SET).enabledCaseIds)
    expect(mix.solves).toEqual({ target: 20, done: 0 })
  })

  it('gives every minute to solves for other events and without Training data', () => {
    expect(buildDailyMix({ ...GOAL, event: '222' }, [], createEmptyTrainingData(), TODAY)).toEqual({ cross: null, cases: null, solves: { target: 40, done: 0 } })
    expect(buildDailyMix(GOAL, [], null, TODAY).solves.target).toBe(40)
  })

  it('leaves out cases when none are selected', () => {
    const data = createEmptyTrainingData()
    const none = { ...data, preferences: withSetPreferences(data.preferences, SET, { enabledCaseIds: [] }) }
    const mix = buildDailyMix(GOAL, [], none, TODAY)
    expect(mix.cases).toBeNull()
    expect(mix.solves.target).toBe(33)
  })

  it('keeps recognition apart from execution', () => {
    const data = createEmptyTrainingData()
    const recognition = { ...data, preferences: withSetPreferences(data.preferences, SET, { includeSetupMoves: true }) }
    expect(buildDailyMix(GOAL, [], recognition, TODAY).cases!.categoryId).toBe(`${SET}:recognition`)
  })

  it('counts today without letting it change the mix', () => {
    const outside = SET === 'oll' ? 'oll:57' : 'pll:z'
    const empty = createEmptyTrainingData()
    const enabledCaseIds = trainingSetPreferences(empty.preferences, SET).enabledCaseIds.filter((id) => id !== outside)
    const data = { ...empty, preferences: withSetPreferences(empty.preferences, SET, { enabledCaseIds }) }
    const before = buildDailyMix(GOAL, solves(40, TODAY - DAY, 90_000), data, TODAY)
    expect(before.solves.target).toBe(10)
    const weak = before.cases!.caseIds
    const attempts = [...times(weak[0]!, [9_000, 9_000], TODAY + 60_000), attempt(outside, 1, TODAY + 1), attempt('cross:udlr', 1, TODAY + 1)]
    const during = buildDailyMix(GOAL, [...solves(3, TODAY + 600_000, 5_000), ...solves(40, TODAY - DAY, 90_000)], withAttempts(attempts, data), TODAY)
    expect(during.solves).toEqual({ target: 10, done: 3 })
    expect(during.cases).toEqual({ ...before.cases, done: 2 })
    // A cross in any color counts.
    expect(during.cross).toMatchObject({ done: 1, target: 10 })
  })

  it('takes turns between OLL and PLL, also over a clock change', () => {
    const days = Array.from({ length: 370 }, (_, index) => mixCaseSet(new Date(2026, 0, 1 + index).getTime()))
    expect(days.every((set, index) => !index || set !== days[index - 1])).toBe(true)
  })
})

it('continues only the latest session of the same block from today', () => {
  const data = closedTrainingHistory('cross')
  const visit = data.visits.find((item) => item.session)!
  const block = { categoryId: visit.startedCategoryId, caseIds: visit.session!.cases.map((item) => item.caseId), target: 10, done: 1 }
  expect(mixSessionToContinue(data, block, visit.startedAt)).toBe(visit.id)
  expect(mixSessionToContinue(data, block, visit.startedAt + 1)).toBeNull()
  expect(mixSessionToContinue(data, { ...block, caseIds: ['cross:lr'] }, visit.startedAt)).toBeNull()
  expect(mixSessionToContinue(data, { ...block, categoryId: 'oll:execution' }, visit.startedAt)).toBeNull()
})

it('finds the session for the goal’s solves', () => {
  const session = (id: string, extra: Partial<Session> = {}) => ({ id, name: id, event: '333', solves: [], createdAt: 0, updatedAt: 0, ...extra }) as Session
  const old = session('old', { solves: solves(1, 10, 1) }), recent = session('recent', { solves: solves(1, 20, 1) })
  const other = session('other', { event: '222' }), unofficial = session('unofficial', { unofficial: true, createdAt: 99 })
  const competition = session('competition', { kind: 'competition', createdAt: 99 })
  const all = [old, recent, other, unofficial, competition]
  expect(sessionForGoal(all, old, GOAL)).toBe(old)
  expect(sessionForGoal(all, other, GOAL)).toBe(recent)
  expect(sessionForGoal(all, unofficial, GOAL)).toBe(recent)
  expect(sessionForGoal([other, unofficial, competition], other, GOAL)).toBeNull()
})
