import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { calibration, setupFor } from '../../lib/training/persistenceFixtures.test-support'
import { createTrainingAttempt } from '../../lib/training/records'
import { hasRecognition, type TrainingMode, type TrainingSetId } from '../../lib/training/types'
import { TrainingPracticeActivity } from './TrainingPracticeActivity'

function attemptAt(
  year: number,
  month: number,
  day: number,
  options: { id: string; visitId?: string; setId?: TrainingSetId; mode?: TrainingMode },
) {
  const setId = options.setId ?? 'pll'
  const mode = options.mode ?? 'execution'
  const time = new Date(year, month - 1, day, 15, 0, 0).getTime()
  return createTrainingAttempt({
    id: options.id,
    visitId: options.visitId ?? `visit-${options.id}`,
    rawMs: 2200,
    createdAt: time,
    setup: { ...setupFor(setId, mode), generatedAt: time },
    calibration: mode === 'recognition' && hasRecognition(setId) ? calibration(setId) : null,
  })
}

describe('TrainingPracticeActivity', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 19, 18, 0, 0))
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('renders the empty state without scope buttons or subtitle text', () => {
    render(<TrainingPracticeActivity attempts={[]} />)

    expect(screen.getByRole('heading', { name: 'Practice activity' })).toBeVisible()
    expect(screen.queryByText(/all training/i)).toBeNull()
    expect(screen.getByText('No practice yet. Days you train appear here after your first attempt.')).toBeVisible()
    expect(screen.getByText('Current streak').nextElementSibling).toHaveTextContent('0 days')
    expect(screen.getByText('Longest streak').nextElementSibling).toHaveTextContent('0 days')
    expect(screen.getByText('Attempts (7 days)').nextElementSibling).toHaveTextContent('0')
    expect(screen.getByText('Last practiced').nextElementSibling).toHaveTextContent('—')
  })

  it('renders cadence, streak badge, detail rows, hover tooltip, and arrow-key navigation', () => {
    const attempts = [
      attemptAt(2026, 12, 16, { id: 'a1', visitId: 'v1', setId: 'pll', mode: 'recognition' }),
      attemptAt(2026, 12, 16, { id: 'a2', visitId: 'v2', setId: 'pll', mode: 'execution' }),
      attemptAt(2026, 12, 17, { id: 'a3', visitId: 'v3', setId: 'oll', mode: 'execution' }),
      attemptAt(2026, 12, 18, { id: 'a4', visitId: 'v4', setId: 'oll', mode: 'recognition' }),
      attemptAt(2026, 12, 19, { id: 'a5', visitId: 'v5', setId: 'pll', mode: 'execution' }),
    ]

    render(<TrainingPracticeActivity attempts={attempts} />)

    expect(screen.getByText(/of the last 7 days/)).toHaveTextContent('4 of the last 7 days')
    expect(screen.getByText('4-day streak')).toBeVisible()
    expect(screen.getByText('Current streak').nextElementSibling).toHaveTextContent('4 days')
    expect(screen.getByText('Longest streak').nextElementSibling).toHaveTextContent('4 days')
    expect(screen.getByText('Attempts (7 days)').nextElementSibling).toHaveTextContent('5')
    expect(screen.getByText('Last practiced').nextElementSibling).toHaveTextContent('Today')

    const dec16 = document.querySelector<HTMLButtonElement>('[data-activity-date="2026-12-16"]')!
    expect(dec16).toBeTruthy()
    fireEvent.mouseEnter(dec16)
    expect(screen.getByRole('tooltip')).toHaveTextContent('2 attempts · 2 sessions')

    const today = document.querySelector<HTMLButtonElement>('[data-activity-date="2026-12-19"]')!
    expect(today.tabIndex).toBe(0)
    today.focus()
    fireEvent.keyDown(today, { key: 'ArrowUp' })
    const dec18 = document.querySelector<HTMLButtonElement>('[data-activity-date="2026-12-18"]')!
    expect(dec18).toHaveFocus()
    expect(dec18.tabIndex).toBe(0)
    expect(screen.getByRole('tooltip')).toHaveTextContent('1 attempt · 1 session')

    fireEvent.keyDown(dec18, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('refreshes today and last practiced at local midnight', () => {
    vi.setSystemTime(new Date(2026, 11, 19, 23, 59, 30))
    const attempts = [attemptAt(2026, 12, 19, { id: 'a1' })]
    render(<TrainingPracticeActivity attempts={attempts} />)

    expect(screen.getByText('Last practiced').nextElementSibling).toHaveTextContent('Today')

    act(() => {
      vi.setSystemTime(new Date(2026, 11, 20, 0, 0, 1))
      vi.advanceTimersByTime(31_000)
    })

    expect(screen.getByText('Last practiced').nextElementSibling).toHaveTextContent('Yesterday')
    expect(document.querySelector('[data-activity-date="2026-12-20"]')).toHaveClass('is-today')
  })
})
