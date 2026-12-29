import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { changeWeeklyRecapNotice, parseWeeklyRecapNotice, WEEKLY_RECAP_KEY } from '../lib/weeklyRecapNotice'
import type { Session } from '../types'
import { useNewWeeklyRecap } from './useWeeklyRecap'

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime()
const history = (...days: number[]): Session[] => [{
  id: 'a', name: '3x3', event: '333', createdAt: 0, updatedAt: 0,
  solves: days.map((day, index) => ({
    id: `s${index}`, event: '333', rawMs: 10_000, penalty: 'none', scramble: '', comment: '', createdAt: at(day),
  })),
}]
const open = (sessions: Session[]) => renderHook((props) => useNewWeeklyRecap(props.sessions), { initialProps: { sessions } })

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  // Tuesday. Last week is December 21 to 27.
  vi.setSystemTime(at(29))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useNewWeeklyRecap', () => {
  it('points at last week until it is opened, then waits for the next week', () => {
    const { result, unmount } = open(history(28, 22, 21))
    expect(result.current.ready).toBe(true)
    act(() => result.current.markSeen())
    expect(result.current.ready).toBe(false)
    unmount()

    const later = open(history(28, 22, 21))
    expect(later.result.current.ready).toBe(false)
    vi.setSystemTime(at(35))
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(later.result.current.ready).toBe(true)
  })

  it('needs solves last week, and can be turned off', () => {
    const { result, rerender } = open(history(28, 15))
    expect(result.current.ready).toBe(false)
    rerender({ sessions: history(28, 22, 15) })
    expect(result.current.ready).toBe(true)
    act(() => changeWeeklyRecapNotice({ show: false }))
    expect(result.current.ready).toBe(false)
  })

  it('follows an opening in another tab', () => {
    const { result } = open(history(22))
    localStorage.setItem(WEEKLY_RECAP_KEY, JSON.stringify({ version: 1, show: true, seen: '2026-12-21' }))
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: WEEKLY_RECAP_KEY })) })
    expect(result.current.ready).toBe(false)
  })
})

describe('the stored record', () => {
  it('falls back to the highlight when it cannot be read', () => {
    const fallback = { show: true, seen: null }
    for (const raw of [null, '', '{', 'null', '[]', '{"version":2,"show":false}']) {
      expect(parseWeeklyRecapNotice(raw)).toEqual(fallback)
    }
    expect(parseWeeklyRecapNotice('{"version":1,"seen":"yesterday"}')).toEqual(fallback)
  })

  it('changes one part and keeps the other', () => {
    changeWeeklyRecapNotice({ seen: '2026-12-21' })
    changeWeeklyRecapNotice({ show: false })
    expect(parseWeeklyRecapNotice(localStorage.getItem(WEEKLY_RECAP_KEY))).toEqual({ show: false, seen: '2026-12-21' })
  })
})
