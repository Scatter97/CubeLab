import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Session, Solve } from '../types'
import { DailyStatistics } from './DailyStatistics'

const now = new Date(2026, 0, 1, 12)
const solve: Solve = { id: 'a', event: '333', rawMs: 12000, createdAt: +now, penalty: 'none', scramble: '', comment: '' }
const main: Session = { id: '1', name: 'Main', event: '333', createdAt: 1, updatedAt: 1, solves: [solve, { ...solve, id: 'b', penalty: 'dnf' }] }
const other: Session = { ...main, id: '2', name: 'Other', event: '222', solves: [{ ...solve, id: 'c', event: '222' }] }
const props = { sessions: [main, other], activeSessionId: '1', disabled: false }
const button = (name: string) => screen.getByRole('button', { name })
const select = (name: string, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } })

describe('Daily Statistics panel', () => {
  afterEach(() => { cleanup(); vi.useRealTimers() })

  it('navigates from the current period, adjusts columns and changes boundaries', () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    render(<DailyStatistics {...props} />)
    const headers = () => screen.getAllByRole('columnheader')
    expect(headers()).toHaveLength(4)
    expect(screen.getByRole('cell', { name: /1\s*\/2/ })).toBeVisible()
    expect(button('Newer period')).toBeDisabled()
    fireEvent.click(button('Older period'))
    expect(screen.queryByRole('cell', { name: /1\s*\/2/ })).toBeNull()
    fireEvent.click(button('Newer period'))
    fireEvent.click(button('Add column'))
    expect(headers()).toHaveLength(5)
    for (let i = 0; i < 3; i++) fireEvent.click(button('Remove column'))
    expect(button('Remove column')).toBeDisabled()
    select('Period', 'year')
    expect(headers()[1]).toHaveTextContent('2026')
    fireEvent.click(button('Period settings'))
    expect(within(screen.getByLabelText('Day starts at')).getAllByRole('option')).toHaveLength(24)
    select('Day starts at', '13')
    select('Week starts on', '1')
    fireEvent.click(button('Done'))
    expect(headers()[1]).toHaveTextContent('2025')
    expect(screen.getByRole('cell', { name: /1\s*\/2/ })).toBeVisible()
    act(() => vi.advanceTimersByTime(3600000))
    expect(headers()[1]).toHaveTextContent('2026')
    expect(screen.queryByRole('cell', { name: /1\s*\/2/ })).toBeNull()
  })

  it('inspects daily and monthly totals, filters by event/session, and keeps Times', () => {
    render(<DailyStatistics {...props} />)
    fireEvent.click(button('Heat map'))
    fireEvent.mouseEnter(button('Jan 1, 2026 · 2 solves'))
    expect(screen.getByRole('status')).toHaveTextContent('Jan 1, 2026 · 2 solves')
    select('Heat map scope', 'all')
    fireEvent.click(button('Jan 2026 · 3 solves'))
    expect(screen.getByRole('status')).toHaveTextContent('Jan 2026 · 3 solves')
    select('Heat map scope', 'event:222')
    expect(button('Jan 1, 2026 · 1 solve')).toBeVisible()
    select('Heat map scope', 'session:1')
    expect(button('Jan 1, 2026 · 2 solves')).toBeVisible()
    fireEvent.click(button('Times'))
    expect(screen.getByText('Mean')).toBeVisible()
    expect(screen.getAllByText('12.00')).toHaveLength(2)
  })
})
