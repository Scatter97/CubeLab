import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AVERAGE_TRIMMING } from '../lib/averageTrimming'
import { changeWeeklyRecapNotice, parseWeeklyRecapNotice, WEEKLY_RECAP_KEY } from '../lib/weeklyRecapNotice'
import type { Session } from '../types'
import { useWeeklyRecapNotice } from './useWeeklyRecap'

const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).getTime()
const statistics = { averageSizes: [5, 12], mo3: true, trimming: DEFAULT_AVERAGE_TRIMMING }
const history = (...days: number[]): Session[] => [{
  id: 'a', name: '3x3', event: '333', createdAt: 0, updatedAt: 0,
  solves: days.map((day, index) => ({
    id: `s${index}`, event: '333', rawMs: 10_000, penalty: 'none', scramble: '', comment: '', createdAt: at(day),
  })),
}]
const open = (sessions: Session[], paused = false) =>
  renderHook((props) => useWeeklyRecapNotice(props.sessions, statistics, props.paused), { initialProps: { sessions, paused } })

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

describe('useWeeklyRecapNotice', () => {
  it('offers last week until it is dismissed, then waits for the next week', () => {
    const { result, unmount } = open(history(28, 22, 21))
    expect(result.current.recap?.solves).toBe(2)
    act(() => result.current.dismiss())
    expect(result.current.recap).toBeNull()
    unmount()

    const later = open(history(28, 22, 21))
    expect(later.result.current.recap).toBeNull()
    vi.setSystemTime(at(35))
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(later.result.current.recap?.start).toBe(at(28, 0))
  })

  it('stays away without solves last week, and when it is turned off', () => {
    expect(open(history(28, 15)).result.current.recap).toBeNull()
    changeWeeklyRecapNotice({ show: false })
    expect(open(history(22)).result.current.recap).toBeNull()
  })

  it('does not start during a solve, and stays through the next one', () => {
    const sessions = history(22)
    const { result, rerender } = open(sessions, true)
    expect(result.current.recap).toBeNull()
    rerender({ sessions, paused: false })
    const { recap } = result.current
    expect(recap?.solves).toBe(1)
    // A new solve is this week's, so last week is not worked out again.
    rerender({ sessions: history(22, 29), paused: true })
    expect(result.current.recap).toBe(recap)
  })

  it('follows a dismissal in another tab', () => {
    const { result } = open(history(22))
    localStorage.setItem(WEEKLY_RECAP_KEY, JSON.stringify({ version: 1, show: true, seen: '2026-12-21' }))
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: WEEKLY_RECAP_KEY })) })
    expect(result.current.recap).toBeNull()
  })
})

describe('the stored record', () => {
  it('falls back to showing the recap when it cannot be read', () => {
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
