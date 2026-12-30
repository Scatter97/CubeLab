import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Solve } from '../types'
import { ConfirmTimeTool } from './ConfirmTimeTool'

const solve: Solve = {
  id: 'solve-1',
  event: '333',
  rawMs: 12_340,
  penalty: 'none',
  scramble: "R U R' U' F2 D L2 B' R2 U2",
  comment: '',
  createdAt: Date.UTC(2026, 10, 21, 13, 18),
}

const buttons = () => screen.getAllByRole('button')

describe('ConfirmTimeTool', () => {
  afterEach(cleanup)

  it('shows only OK, +2 and DNF for the latest solve', () => {
    render(<ConfirmTimeTool solve={solve} onSetPenalty={vi.fn()} />)

    expect(buttons().map((button) => button.textContent)).toEqual(['OK', '+2', 'DNF'])
    expect(screen.getByTestId('confirm-time-tool')).toHaveTextContent(/^OK\+2DNF$/)
    expect(
      screen.getByRole('group', { name: 'Result of the latest solve, 12.34' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('sets OK, +2 and DNF through the supplied handler', () => {
    const onSetPenalty = vi.fn()
    render(<ConfirmTimeTool solve={solve} onSetPenalty={onSetPenalty} />)

    fireEvent.click(screen.getByTestId('confirm-time-plus-two'))
    fireEvent.click(screen.getByTestId('confirm-time-dnf'))
    fireEvent.click(screen.getByTestId('confirm-time-ok'))

    expect(onSetPenalty.mock.calls).toEqual([
      [solve.id, '+2'],
      [solve.id, 'dnf'],
      [solve.id, 'none'],
    ])
  })

  it.each([
    ['none', 'confirm-time-ok'],
    ['+2', 'confirm-time-plus-two'],
    ['dnf', 'confirm-time-dnf'],
  ] as const)('marks only the current result (%s)', (penalty, testId) => {
    render(<ConfirmTimeTool solve={{ ...solve, penalty }} onSetPenalty={vi.fn()} />)

    expect(screen.getAllByRole('button', { pressed: true })).toEqual([
      screen.getByTestId(testId),
    ])
  })

  it('disables the buttons when the session has no solves', () => {
    render(<ConfirmTimeTool solve={null} onSetPenalty={vi.fn()} />)

    expect(screen.getByRole('group', { name: 'No solves to confirm yet' })).toBeInTheDocument()
    for (const button of buttons()) expect(button).toBeDisabled()
    expect(screen.queryByRole('button', { pressed: true })).toBeNull()
  })

  it('locks the buttons while timing', () => {
    render(<ConfirmTimeTool solve={solve} disabled onSetPenalty={vi.fn()} />)

    for (const button of buttons()) expect(button).toBeDisabled()
  })
})
