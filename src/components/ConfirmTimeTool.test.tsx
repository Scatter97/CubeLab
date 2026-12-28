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
const commentBox = () => screen.getByRole('textbox', { name: 'Comment on the latest solve' })

describe('ConfirmTimeTool', () => {
  afterEach(cleanup)

  it('shows OK, +2, DNF and a comment box for the latest solve', () => {
    render(<ConfirmTimeTool solve={solve} onSetPenalty={vi.fn()} />)

    expect(buttons().map((button) => button.textContent)).toEqual(['OK', '+2', 'DNF'])
    expect(screen.getByTestId('confirm-time-tool')).toHaveTextContent(/^OK\+2DNF$/)
    expect(
      screen.getByRole('group', { name: 'Result of the latest solve, 12.34' }),
    ).toBeInTheDocument()
    expect(commentBox()).toHaveValue('')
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
    expect(commentBox()).toBeDisabled()
    expect(screen.queryByRole('button', { pressed: true })).toBeNull()
  })

  it('locks the buttons and comment while timing', () => {
    render(<ConfirmTimeTool solve={solve} disabled onSetPenalty={vi.fn()} />)

    for (const button of buttons()) expect(button).toBeDisabled()
    expect(commentBox()).toBeDisabled()
  })

  it('hides the comment box when asked', () => {
    render(<ConfirmTimeTool solve={solve} showComment={false} onSetPenalty={vi.fn()} />)

    expect(buttons().map((button) => button.textContent)).toEqual(['OK', '+2', 'DNF'])
    expect(screen.queryByRole('textbox', { name: 'Comment on the latest solve' })).toBeNull()
  })

  it.each(['Enter', 'Escape'])('saves the comment and leaves the box on %s', (key) => {
    const onSetComment = vi.fn(() => true)
    render(<ConfirmTimeTool solve={solve} onSetComment={onSetComment} />)

    commentBox().focus()
    fireEvent.change(commentBox(), { target: { value: 'Good cross' } })
    fireEvent.keyDown(commentBox(), { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(commentBox(), { key: 'Enter', isComposing: true })
    expect(commentBox()).toHaveFocus()
    expect(onSetComment).not.toHaveBeenCalled()

    fireEvent.keyDown(commentBox(), { key })
    expect(commentBox()).not.toHaveFocus()
    expect(onSetComment.mock.calls).toEqual([[solve.id, 'Good cross']])
  })

  it('keeps a draft with its own solve when a newer one arrives', () => {
    const onSetComment = vi.fn(() => true)
    const { rerender } = render(<ConfirmTimeTool solve={solve} onSetComment={onSetComment} />)

    fireEvent.change(commentBox(), { target: { value: 'Lucky skip' } })
    rerender(<ConfirmTimeTool solve={{ ...solve, id: 'solve-2' }} onSetComment={onSetComment} />)
    expect(onSetComment.mock.calls).toEqual([[solve.id, 'Lucky skip']])
    expect(commentBox()).toHaveValue('')
  })

  it('keeps the draft and offers a retry when the comment cannot be saved', () => {
    const onSetComment = vi.fn(() => false)
    render(<ConfirmTimeTool solve={solve} onSetComment={onSetComment} />)

    fireEvent.change(commentBox(), { target: { value: 'Keep me' } })
    fireEvent.blur(commentBox())
    expect(screen.getByRole('alert')).toHaveTextContent('Comment not saved.')
    expect(commentBox()).toHaveValue('Keep me')
    onSetComment.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
