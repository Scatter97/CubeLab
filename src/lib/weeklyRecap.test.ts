import { describe, expect, it, vi } from 'vitest'
import type { Session, Solve } from '../types'
import { DEFAULT_AVERAGE_TRIMMING } from './averageTrimming'
import { hasSolvesBetween, recapSteps, runInTurns, weekStart, weeksAround, type WeeklyRecap } from './weeklyRecap'

// Local times, so the tests hold in every time zone.
const at = (day: number, hour = 12, month = 11) => new Date(2026, month, day, hour).getTime()
/** Monday, December 21, 2026. */
const WEEK = at(21, 0)

let id = 0
function solve(createdAt: number, rawMs: number, more: Partial<Solve> = {}): Solve {
  return { id: `s${id++}`, event: '333', rawMs, penalty: 'none', scramble: '', comment: '', createdAt, ...more }
}
/** Takes solves oldest first and stores them newest first, as sessions do. */
function session(solves: Solve[], more: Partial<Session> = {}): Session {
  return { id: `session${id++}`, name: 'Session', event: '333', createdAt: 0, updatedAt: 0, solves: solves.toReversed(), ...more }
}
function recap(sessions: Session[], start = WEEK, sizes = [5, 12], mo3 = true): WeeklyRecap {
  const steps = recapSteps(sessions, start, sizes, DEFAULT_AVERAGE_TRIMMING, mo3)
  let step = steps.next()
  while (!step.done) step = steps.next()
  return step.value
}
const times = (day: number, list: number[], more?: Partial<Solve>) =>
  list.map((ms, index) => solve(at(day, 8) + index * 60_000, ms, more))
const labels = (result: WeeklyRecap) => result.bests.map(({ event, label, ms, previousMs }) => [event, label, ms, previousMs])

describe('weekly recap', () => {
  it('starts weeks on Monday at local midnight, also across a clock change', () => {
    expect(weekStart(at(21, 0))).toBe(WEEK)
    expect(weekStart(at(27, 23))).toBe(WEEK)
    expect(weekStart(at(28, 0))).toBe(at(28, 0))
    // Clocks change on November 1, 2026 in Toronto.
    expect(weekStart(new Date(2026, 10, 1, 23).getTime())).toBe(new Date(2026, 9, 26).getTime())
  })

  it('counts each day of the week and nothing outside it', () => {
    const result = recap([session([
      solve(at(20, 23), 10_000), solve(at(21, 0), 10_000), solve(at(23), 10_000), solve(at(23), 10_000, { penalty: 'dnf' }),
      solve(at(27, 23), 10_000), solve(at(28, 0), 10_000),
    ])])
    expect(result).toMatchObject({ start: WEEK, solves: 4, previousSolves: 1, days: [1, 0, 2, 0, 0, 0, 1] })
  })

  it('leaves out unofficial sessions', () => {
    const sessions = [session(times(15, [12_000])), session([...times(16, [11_000]), ...times(22, [9_000])], { unofficial: true })]
    expect(recap(sessions)).toMatchObject({ solves: 0, previousSolves: 1, bests: [] })
    expect(hasSolvesBetween(sessions, WEEK, at(28, 0))).toBe(false)
    expect(hasSolvesBetween(sessions, at(14, 0), WEEK)).toBe(true)
  })

  it('lists a best only when it beats every earlier week, in any session', () => {
    const old = session(times(1, [10_000, 14_000, 14_000, 14_000, 14_000]))
    // 9.50 beats the single. The ao5 of 13.00 beats 14.00.
    const now = session(times(22, [13_000, 13_000, 13_000, 13_000, 9_500]))
    expect(labels(recap([old, now]))).toEqual([
      ['333', 'single', 9_500, 10_000],
      ['333', 'mo3', 11_830, 12_670],
      ['333', 'ao5', 13_000, 14_000],
    ])
    expect(labels(recap([old, now], WEEK, [5], false)).map(([, label]) => label)).toEqual(['single', 'ao5'])
    // A tie is not a new best.
    expect(labels(recap([old, session(times(22, [10_000]))]))).toEqual([])
  })

  it('does not call the first result of an event a best', () => {
    expect(recap([session(times(22, [9_000, 9_000, 9_000, 9_000, 9_000]))]).bests).toEqual([])
  })

  it('ignores later weeks when looking back', () => {
    const history = session([...times(8, [12_000]), ...times(22, [11_000]), ...times(28, [10_000])])
    expect(labels(recap([history]))).toEqual([['333', 'single', 11_000, 12_000]])
  })

  it('dates an average by its newest solve and never joins two sessions', () => {
    const first = session([...times(8, [15_000, 15_000, 15_000, 15_000, 15_000]), ...times(18, [11_000, 11_000, 11_000]), ...times(22, [11_000])])
    expect(labels(recap([first], WEEK, [5], false))).toEqual([['333', 'ao5', 11_000, 12_330]])
    const split = [session(times(8, [15_000, 15_000, 15_000, 15_000, 15_000])), session(times(18, [11_000, 11_000])), session(times(22, [11_000, 11_000, 11_000]))]
    expect(labels(recap(split, WEEK, [5], false))).toEqual([])
  })

  it('finds a best in a merged session whose solves are not in date order', () => {
    const mixed = session([...times(22, [9_000]), ...times(8, [12_000]), ...times(23, [10_000])])
    expect(labels(recap([mixed], WEEK, []))).toEqual([['333', 'single', 9_000, 12_000]])
  })

  it('uses the penalty and splits a session with several events', () => {
    const mixed = session([
      ...times(8, [12_000]), ...times(8, [4_000], { event: '222' }),
      ...times(22, [11_000], { penalty: '+2' }), ...times(22, [3_000], { event: '222' }),
    ])
    expect(labels(recap([mixed], WEEK, []))).toEqual([['222', 'single', 3_000, 4_000]])
  })

  it('names the new best that took off the most time', () => {
    const result = recap([
      session([...times(8, [12_000, 12_000, 12_000]), ...times(22, [11_500, 11_500, 11_500])]),
      session([...times(8, [60_000], { event: '444' }), ...times(22, [59_100], { event: '444' })]),
      session([...times(8, [4_000], { event: '222' }), ...times(22, [3_200], { event: '222' })]),
    ])
    expect(labels(result)).toHaveLength(4)
    expect(result.biggestDrop).toEqual({ event: '444', label: 'single', ms: 59_100, previousMs: 60_000 })
    expect(recap([session([...times(8, [9_000]), ...times(22, [9_500])])]).biggestDrop).toBeNull()
  })

  it('compares the average of the most solved event, faster or slower', () => {
    const steady = (count: number, ms: number) => Array.from({ length: count }, () => ms)
    const small = session([...times(15, steady(12, 5_000), { event: '222' }), ...times(22, steady(12, 4_000), { event: '222' })])
    const main = (before: number, now: number) =>
      session([...times(15, steady(before, 17_170)), ...times(22, steady(now, 17_210))])
    const slower = recap([small, main(12, 13)])
    expect(slower.averageChange).toEqual({ event: '333', label: 'average', ms: 17_210, previousMs: 17_170 })
    expect(slower.events.map(({ event, solves }) => [event, solves])).toEqual([['333', 13], ['222', 12]])
    // A slower week can still hold a best.
    expect(slower.biggestDrop).toMatchObject({ event: '222', ms: 4_000 })
    // The most solved event needs twelve solves in both weeks too.
    expect(recap([small, main(11, 13)]).averageChange).toMatchObject({ event: '222', ms: 4_000, previousMs: 5_000 })
  })

  it('compares only events with twelve completed solves in both weeks and comparable times', () => {
    const steady = (count: number, ms: number) => Array.from({ length: count }, () => ms)
    const few = session([...times(15, steady(11, 20_000)), ...times(15, [20_000], { penalty: 'dnf' }), ...times(22, steady(12, 10_000))])
    expect(recap([few])).toMatchObject({ averageChange: null, events: [{ averageMs: 10_000, previousMs: null }] })
    for (const event of ['333mbf', '333fm', 'cubennn', 'misc']) {
      expect(recap([session([...times(15, steady(12, 20_000), { event }), ...times(22, steady(12, 10_000), { event })])]).averageChange).toBeNull()
    }
  })

  it('has no average for a week of DNFs', () => {
    expect(recap([session(times(22, [9_000, 9_000, 9_000], { penalty: 'dnf' }))])).toMatchObject({
      solves: 3, bests: [], biggestDrop: null, averageChange: null, events: [{ averageMs: null }],
    })
  })

  it('finds the nearest weeks with solves', () => {
    const sessions = [session([...times(1, [9_000]), ...times(22, [9_000])]), session(times(16, [9_000]), { unofficial: true })]
    expect(weeksAround(sessions, WEEK)).toEqual({ previous: at(30, 0, 10), next: null })
    expect(weeksAround(sessions, at(7, 0))).toEqual({ previous: at(30, 0, 10), next: WEEK })
    expect(weeksAround(sessions, at(30, 0, 10))).toEqual({ previous: null, next: WEEK })
  })

  it('gives the same answer for a history longer than one piece of work', () => {
    const long = Array.from({ length: 4_500 }, (_, index) => solve(at(1) - (4_500 - index) * 60_000, 20_000 - index))
    expect(labels(recap([session([...long, ...times(22, [15_000])])], WEEK, [], false))).toEqual([['333', 'single', 15_000, 15_500]])
  })
})

describe('runInTurns', () => {
  function* steps(count: number): Generator<void, string> {
    for (let index = 0; index < count; index += 1) yield
    return 'done'
  }
  it('finishes short work at once, spreads long work out, and stops when cancelled', () => {
    vi.useFakeTimers()
    const done = vi.fn()
    runInTurns(steps(3), done)
    expect(done).toHaveBeenCalledWith('done')

    done.mockClear()
    runInTurns(steps(3), done, 0)
    expect(done).not.toHaveBeenCalled()
    vi.runAllTimers()
    expect(done).toHaveBeenCalledOnce()

    done.mockClear()
    runInTurns(steps(3), done, 0)()
    vi.runAllTimers()
    expect(done).not.toHaveBeenCalled()
    vi.useRealTimers()
  })
})
