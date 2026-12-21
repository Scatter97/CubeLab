import { expect, it } from 'vitest'
import type { Session, Settings, Solve } from '../types'
import { getSessionStats } from './stats'
import { recordMessages } from './recordMessages'
import { DEFAULT_SETTINGS } from './storage'

function session(id: string, times: number[], event: Solve['event'] = '333'): Session {
  return {
    id, name: id, createdAt: 1, updatedAt: 2, event,
    solves: times.map((rawMs, index) => ({
      id: id + index, event, rawMs, penalty: 'none', scramble: 'R', createdAt: 20 - index, comment: '',
    })),
  }
}

const prior = [16000, 17000, 15000, 19000, 18000]
function hints(active: Session, others: Session[] = [], options: Partial<Settings> = {}) {
  return recordMessages(getSessionStats(active.solves.slice(1), [5]), getSessionStats(active.solves, [5]),
    active, [active, ...others], { ...DEFAULT_SETTINGS, timerLayout: 'cstimer', ...options })
}

it('reports session-only improvements separately from event-wide PBs', () => {
  const current = session('now', [14000, ...prior])
  expect(hints(session('now', [14000, 16000, 17000, 15000]))).toEqual(['Personal best single, mo3!'])
  const fast = session('fast', [10000, 10000, 10000, 10000, 10000])
  expect(hints(current, [fast])).toEqual(['Session best single, mo3, ao5!'])
  expect(hints(current, [session('two', [1000], '222')])).toEqual(['Personal best single, mo3, ao5!'])
  expect(hints(current, [session('old', [12000])])).toEqual(['Personal best mo3, ao5!', 'Session best single!'])
  expect(hints(current, [], {logoSinglePB: false, logoAveragePB: false})).toEqual(['Session best single, mo3, ao5!'])
  expect(hints(current, [fast], {logoSessionSingle: false, logoSessionAverage: false})).toEqual([])
  expect(hints(current, [], {timerLayout: 'merged'})).toEqual([])
})

it('requires a previous valid mark and honours ties, +2, DNF and session boundaries', () => {
  const first = session('now', [10000])
  expect(hints(first)).toEqual([])
  expect(hints(first, [session('other', [15000])])).toEqual(['Personal best single!'])
  const adjusted = session('now', [13000, 15001])
  adjusted.solves[0]!.penalty = '+2'
  expect(hints(adjusted)).toEqual([])
  adjusted.solves[0]!.penalty = 'dnf'
  expect(hints(adjusted)).toEqual([])
  expect(hints(session('now', [11000, 13000, 14000]), [session('a', [15000, 14000]), session('b', [14000])]))
    .toEqual(['Personal best single!'])
})

it('compares mixed imported sessions by solve event and refreshes edited records', () => {
  const active = session('now', [14000, 2000, 15000])
  active.solves[1]!.event = '222'
  const other = session('other', [1000, 13000], '222')
  other.solves[1]!.event = '333'
  expect(hints(active, [other])).toEqual([])
  other.solves = other.solves.slice(0, 1)
  expect(hints(active, [other])).toEqual(['Personal best single!'])
})

it('still compares against real bests when the earlier stats deferred average windows', () => {
  const current = session('now', [14000, ...prior])
  const settings = { ...DEFAULT_SETTINGS, timerLayout: 'cstimer' as const }
  const deferred = getSessionStats(current.solves.slice(1), [5], undefined, { averageBests: false })
  const fast = session('fast', [10000, 10000, 10000, 10000, 10000])
  expect(recordMessages(deferred, getSessionStats(current.solves, [5]), current, [current, fast], settings))
    .toEqual(['Session best single, mo3, ao5!'])
})
