import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { AnalyticsSolve } from '../lib/analytics'
import type { Session } from '../types'
import { SolveBreakdown } from './SolveBreakdown'

afterEach(cleanup)

const CFOP = ['Cross', 'F2L', 'OLL', 'PLL']

/** Oldest first, with step times in seconds. */
function solves(count: number, steps: (index: number) => number[], phases: readonly string[] = CFOP, start = 0): AnalyticsSolve[] {
  return Array.from({ length: count }, (_, index) => {
    let end = 0
    const ends = steps(index).map((step) => (end += step * 1_000))
    return {
      id: `${phases[0]}-${index}`, event: '333', rawMs: end, penalty: 'none', scramble: '', comment: '',
      createdAt: start + index, phaseSplitsMs: ends.slice(0, -1), phases, sessionId: 's', sessionName: 'Steps',
    }
  })
}

function show(data: readonly AnalyticsSolve[], props: Partial<Parameters<typeof SolveBreakdown>[0]> = {}) {
  render(<SolveBreakdown solves={data} sessions={[]} onSelectSolve={() => {}} {...props} />)
}
const row = (name: string) =>
  within(screen.getByRole('row', { name: new RegExp(`^${name}`) })).getAllByRole('cell').map((cell) => cell.textContent)

it('shows where the time goes, what changed and what to practice', () => {
  // F2L varies the most. OLL is a second slower in the latest 20 solves.
  show(solves(40, (index) => [2, 6 + (index % 4), index < 20 ? 2 : 3, 2]))
  const advice = screen.getByTestId('solve-breakdown-practice')
  expect(within(advice).getByRole('heading')).toHaveTextContent('Practice F2L')
  expect(advice).toHaveTextContent('It has the most to gain: 0.75 s a solve. You usually take 7.50, and 6.75 or less in your fastest quarter.')
  expect(advice).toHaveTextContent('OLL got slower: 3.00 on average, up from 2.00.')
  expect(row('F2L')).toEqual(['7.50', '7.50', '0.00 About the same as before', '52%', '0.75'])
  expect(row('OLL')).toEqual(['3.00', '2.00', '+1.00 Slower than before', '21%', '0.00'])
  expect(row('Solve')).toEqual(['14.50', '13.50', '+1.00 Slower than before', '100%', ''])
  expect(screen.getByRole('img', { name: /^Latest 20, 14\.50\. Cross: 2\.00 \(14%\), F2L: 7\.50 \(52%\)/ })).toBeVisible()
  expect(screen.getByRole('img', { name: /^20 before, 13\.50\./ })).toBeVisible()
  expect(screen.getByTestId('solve-breakdown-chart')).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Open Training' })).toBeNull()
  expect(screen.queryByTestId('solve-breakdown-steps')).toBeNull()
})

it('opens Training for a step it can drill', () => {
  const onStartTraining = vi.fn()
  show(solves(12, (index) => [2, 7, 2, 2 + (index % 3)]), { onStartTraining })
  expect(screen.getByRole('heading', { name: 'Practice PLL' })).toBeVisible()
  fireEvent.click(screen.getByRole('button', { name: 'Open Training' }))
  expect(onStartTraining).toHaveBeenCalledOnce()
  expect(screen.queryByTestId('solve-breakdown-chart')).toBeNull()
})

it('says how many solves a suggestion and a comparison need', () => {
  show(solves(1, () => [2, 7, 2, 2]))
  expect(screen.getByTestId('solve-breakdown-practice')).toHaveTextContent('A suggestion needs 12 solves. After 24 solves')
  expect(screen.queryByRole('heading')).toBeNull()
  expect(row('F2L')).toEqual(['7.00', '54%', '—'])
  expect(screen.getByRole('img', { name: /^1 solve, 13\.00/ })).toBeVisible()
})

it('switches between sets of steps, starting with the latest', () => {
  show([
    ...solves(3, () => [2, 7, 2, 2]),
    ...solves(2, () => [4, 5, 2, 4], ['First block', 'Second block', 'CMLL', 'LSE'], 100),
  ])
  expect(screen.getByRole('row', { name: /^First block/ })).toBeVisible()
  fireEvent.click(screen.getByTestId('solve-breakdown-steps'))
  fireEvent.click(screen.getByRole('option', { name: 'Cross, F2L, OLL, PLL' }))
  expect(screen.getByRole('row', { name: /^Cross/ })).toBeVisible()
  expect(screen.queryByRole('row', { name: /^First block/ })).toBeNull()
})

it('explains how to get step times, or why there are none', () => {
  const phased: Session = {
    id: 's', name: 'Steps', event: '333', kind: 'phased', phases: CFOP, createdAt: 1, updatedAt: 1, solves: [],
  }
  show([])
  expect(screen.getByTestId('solve-breakdown-empty')).toHaveTextContent('choose Phased as its type')
  cleanup()
  show([], { sessions: [{ ...phased, unofficial: true }] })
  expect(screen.getByTestId('solve-breakdown-empty')).toHaveTextContent('Your phased sessions are unofficial')
  cleanup()
  show([], { sessions: [phased, { ...phased, unofficial: true }] })
  expect(screen.getByTestId('solve-breakdown-empty')).toHaveTextContent('No solves with step times match these filters.')
})
