import { describe, expect, it } from 'vitest'
import type { PuzzleEvent, Session, Solve } from '../types'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import { canHaveGoal, goalBelongsOn, goalEvents, goalLabel, goalProgress, goalSolves, parsePracticeGoals, pinGoal, pinnedFirst, removeGoal, saveGoal, type PracticeGoal } from './practiceGoal'
import { cloneDefaultSettings, parseSettingsData } from './settingsDefinitions'

const TODAY = new Date(2026, 11, 29).getTime()
const DAY = 86_400_000
const GOAL: PracticeGoal = { event: '333', average: 'ao5', targetMs: 15_000, minutes: 30, setAt: TODAY - 10 * DAY, pinned: true }

const solve = (rawMs: number, createdAt: number, extra: Partial<Solve> = {}): Solve =>
  ({ id: `s-${createdAt}-${rawMs}`, event: '333', rawMs, penalty: 'none', scramble: '', comment: '', createdAt, ...extra })
/** Newest first, a minute apart, ending at `end`. */
const run = (times: readonly number[], end: number) => times.map((ms, index) => solve(ms, end - index * 60_000))
const session = (id: string, solves: Solve[], extra: Partial<Session> = {}) =>
  ({ id, name: id, solves, createdAt: 0, updatedAt: 0, ...extra }) as Session
const progress = (solves: readonly Solve[], goal: Partial<PracticeGoal> = {}) =>
  goalProgress(solves, { ...GOAL, ...goal }, DEFAULT_AVERAGE_TRIMMING, TODAY)

const SECOND: PracticeGoal = { ...GOAL, event: '222', pinned: false }

describe('the saved goals', () => {
  it('round-trip through settings and default to none', () => {
    expect(cloneDefaultSettings().practiceGoals).toEqual([])
    expect(parseSettingsData({ ...cloneDefaultSettings(), practiceGoals: [SECOND, GOAL] })?.practiceGoals).toEqual([SECOND, GOAL])
    expect(parseSettingsData({ inspectionEnabled: true })?.practiceGoals).toEqual([])
  })

  it('carry over the one goal of settings v37 to v41, pinned', () => {
    const { pinned: _pinned, ...older } = GOAL
    const read = (saved: object) => parseSettingsData({ inspectionEnabled: true, ...saved })?.practiceGoals
    expect(read({ practiceGoal: older })).toEqual([GOAL])
    expect(read({ practiceGoal: null })).toEqual([])
    expect(read({ practiceGoal: { ...older, minutes: 31 } })).toEqual([])
    // Goals saved since then win, even when there are none left.
    expect(read({ practiceGoal: older, practiceGoals: [] })).toEqual([])
  })

  it('keep one goal for each event and average, and one pin', () => {
    const goals = [GOAL, { ...GOAL, targetMs: 12_000 }, { ...SECOND, pinned: true }, { ...GOAL, average: 'ao12', pinned: 'yes' }]
    expect(parsePracticeGoals(goals)).toEqual([GOAL, SECOND, { ...GOAL, average: 'ao12', pinned: false }])
    expect(parsePracticeGoals('goals')).toEqual([])
  })

  it.each([
    ['text', 'ao100'], ['a list', []], ['an unknown event', { ...GOAL, event: 'custom:x' }], ['MISC', { ...GOAL, event: 'misc' }],
    ['multi-blind', { ...GOAL, event: '333mbf' }], ['fewest moves', { ...GOAL, event: '333fm' }],
    ['an unknown average', { ...GOAL, average: 'ao50' }], ['no target', { ...GOAL, targetMs: 0 }],
    ['a target that is not a number', { ...GOAL, targetMs: '15' }], ['a fraction', { ...GOAL, targetMs: 14_999.5 }],
    ['other minutes', { ...GOAL, minutes: 31 }], ['an impossible date', { ...GOAL, setAt: 9e15 }],
  ])('leave out only %s', (_name, value) => {
    expect(parsePracticeGoals([value, SECOND])).toEqual([SECOND])
  })

  it('drop unknown fields', () => {
    expect(parsePracticeGoals([{ ...GOAL, extra: 1 }])).toEqual([GOAL])
  })

  it('pin the first goal by itself, and later only the chosen one', () => {
    const { pinned: _pinned, ...goal } = GOAL
    const first = saveGoal([], null, goal)
    expect(first).toEqual([GOAL])
    const both = saveGoal(first, null, { ...goal, event: '222' })
    expect(both).toEqual([GOAL, SECOND])
    expect(pinGoal(both, '222:ao5').map((item) => item.pinned)).toEqual([false, true])
    expect(pinGoal(both, null).map((item) => item.pinned)).toEqual([false, false])
    // An edited goal keeps its place and its pin, also with another event.
    expect(saveGoal(both, GOAL, { ...goal, event: '444' })).toEqual([{ ...GOAL, event: '444' }, SECOND])
  })

  it('show the pinned goal first and the others as they were added', () => {
    const third: PracticeGoal = { ...SECOND, event: '444' }
    expect(pinnedFirst([SECOND, third, GOAL])).toEqual([GOAL, SECOND, third])
    expect(pinnedFirst([SECOND, third])).toEqual([SECOND, third])
  })

  it('pin the only goal left, unless nothing was pinned', () => {
    const third: PracticeGoal = { ...SECOND, event: '444' }
    expect(removeGoal([GOAL, SECOND], '333:ao5')).toEqual([{ ...SECOND, pinned: true }])
    expect(removeGoal([GOAL, SECOND], '222:ao5')).toEqual([GOAL])
    // With more than one left, choosing is up to the user, and so is an empty top bar.
    expect(removeGoal([GOAL, SECOND, third], '333:ao5')).toEqual([SECOND, third])
    expect(removeGoal([SECOND, third], '444:ao5')).toEqual([SECOND])
    expect(removeGoal([GOAL], '333:ao5')).toEqual([])
  })

  it('offer events that are scored by time', () => {
    const ids = goalEvents().map((event) => event.id)
    expect(ids).toEqual(expect.arrayContaining(['333', '333oh', '333bf', 'r3']))
    expect(ids.every((id) => canHaveGoal(id as PuzzleEvent))).toBe(true)
    expect(ids).not.toEqual(expect.arrayContaining(['333mbf']))
    expect(goalLabel(GOAL)).toBe('3×3 ao5 under 15.00')
  })
})

it('merges official sessions of the event by date', () => {
  const sessions = [
    session('a', [solve(1, 400), solve(2, 100)]),
    session('b', [solve(3, 300), solve(4, 200, { event: '222' })]),
    session('unofficial', [solve(5, 500)], { unofficial: true }),
  ]
  expect(goalSolves(sessions, '333').map((item) => item.rawMs)).toEqual([1, 3, 2])
})

describe('progress', () => {
  it('needs a full average first', () => {
    expect(progress(run([16_000, 16_000], TODAY))).toEqual({ current: null, solvesNeeded: 3, toGoMs: null, changeMs: null, reachedAt: null })
  })

  it('shows the time to go, strictly under the target', () => {
    expect(progress(run(Array(5).fill(15_620), TODAY)).toGoMs).toBe(620)
    // Exactly 15.00 is not under 15.
    const equal = progress(run(Array(5).fill(15_000), TODAY))
    expect(equal.toGoMs).toBe(10)
    expect(equal.reachedAt).toBeNull()
  })

  it('compares with the average of 30 days ago', () => {
    const solves = [...run(Array(5).fill(16_000), TODAY), ...run(Array(5).fill(17_500), TODAY - 31 * DAY)]
    expect(progress(solves).changeMs).toBe(-1_500)
    expect(progress(solves.slice(0, 5)).changeMs).toBeNull()
  })

  it('is reached by the first average that beats the target after the goal was set', () => {
    expect(progress(run(Array(5).fill(14_000), GOAL.setAt - DAY)).reachedAt).toBeNull()
    // A later slow average does not take it back.
    const reached = [...run(Array(5).fill(18_000), TODAY), ...run([14_000, 14_000, 14_000, 14_000, 14_000], TODAY - DAY)]
    expect(progress(reached).reachedAt).toBe(TODAY - DAY)
    expect(progress(reached).toGoMs).toBe(3_000)
  })

  it('lets the first new solve complete an average that began before the goal', () => {
    const solves = [solve(13_000, GOAL.setAt + 1), ...run([15_100, 14_900, 14_900, 30_000], GOAL.setAt - DAY)]
    expect(progress(solves).reachedAt).toBe(GOAL.setAt + 1)
  })

  it('measures a single by the best one and ignores a DNF', () => {
    const solves = [solve(9_000, TODAY, { penalty: 'dnf' }), solve(12_000, TODAY - 1), solve(11_000, TODAY - 40 * DAY)]
    expect(progress(solves, { average: 'single', targetMs: 10_000 })).toEqual({
      current: { status: 'value', ms: 11_000 }, solvesNeeded: 0, toGoMs: 1_000, changeMs: 0, reachedAt: null,
    })
  })

  it('shows a DNF average without a distance', () => {
    const solves = run(Array(5).fill(14_000), TODAY).map((item, index) => index < 2 ? { ...item, penalty: 'dnf' as const } : item)
    expect(progress(solves)).toMatchObject({ current: { status: 'dnf' }, toGoMs: null, reachedAt: null })
  })
})

it('belongs on the pages where practice counts toward it', () => {
  const pages = (event: PracticeGoal['event']) => (['timer', 'analytics', 'training', 'blind'] as const).filter((view) => goalBelongsOn({ event }, view))
  expect(pages('333')).toEqual(['timer', 'training'])
  expect(pages('333oh')).toEqual(['timer', 'training'])
  expect(pages('333bf')).toEqual(['timer', 'blind'])
  expect(pages('222')).toEqual(['timer'])
})
