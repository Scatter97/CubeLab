import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Solve } from '../types'
import { SolveHistory } from './SolveHistory'

const solve: Solve = {
  id: 'solve-a',
  event: '333',
  rawMs: 12_340,
  penalty: 'none',
  scramble: "R U R' U' F2 D L2 B' R2 U2",
  comment: '',
  createdAt: 1_700_000_000_000,
}

function renderHistory(onSetComment: (id: string, comment: string) => boolean) {
  const onNotify = vi.fn()
  render(
    <SolveHistory
      solves={[solve]}
      onSetPenalty={vi.fn()}
      onDelete={vi.fn()}
      onSetComment={onSetComment}
      onNotify={onNotify}
    />,
  )
  fireEvent.click(screen.getByTestId('history-main'))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Add comment' }))
  const input = screen.getByRole('textbox', { name: 'Solve comment' })
  fireEvent.change(input, { target: { value: '  Draft note  ' } })
  return { input, onNotify }
}

describe('SolveHistory comment editing', () => {
  afterEach(cleanup)

  it('closes the editor and reports success after the comment is saved', () => {
    const onSetComment = vi.fn().mockReturnValue(true)
    const { onNotify } = renderHistory(onSetComment)

    fireEvent.click(screen.getByRole('button', { name: 'Save comment' }))

    expect(onSetComment).toHaveBeenCalledWith('solve-a', 'Draft note')
    expect(onNotify).toHaveBeenCalledWith('Solve comment saved')
    expect(
      screen.queryByRole('textbox', { name: 'Solve comment' }),
    ).not.toBeInTheDocument()
  })

  it('keeps the draft and editor open when the comment is not durable', () => {
    const onSetComment = vi.fn().mockReturnValue(false)
    const { input, onNotify } = renderHistory(onSetComment)

    fireEvent.click(screen.getByRole('button', { name: 'Save comment' }))

    expect(onSetComment).toHaveBeenCalledWith('solve-a', 'Draft note')
    expect(onNotify).toHaveBeenCalledWith('Could not save solve comment')
    expect(onNotify).not.toHaveBeenCalledWith('Solve comment saved')
    expect(input).toHaveValue('  Draft note  ')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The comment was not saved',
    )
    expect(
      screen.getByRole('textbox', { name: 'Solve comment' }),
    ).toBeInTheDocument()
  })
})

describe('csTimer Solves', () => {
  afterEach(cleanup)
  const solves = Array.from({ length: 13 }, (_, i) => ({
    ...solve, id: String(13 - i), rawMs: (13 - i) * 1000,
  }))
  const props = {
    solves, onSetPenalty: vi.fn(), onDelete: vi.fn(), onSetComment: () => true,
    onNotify: vi.fn(), onOpenDetails: vi.fn(),
  }

  it.each([false, true])('uses the menu preference independently of compact=%s', compact => {
    const details = vi.fn()
    const { rerender } = render(<SolveHistory {...props} compact={compact} onOpenDetails={details} />)
    const trigger = screen.getAllByTestId('history-main')[0]!
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    fireEvent.click(trigger)
    expect(screen.getByRole('menu', { name: 'Solve 13 actions' })).toBeVisible()
    expect(details).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    rerender(<SolveHistory {...props} compact={compact} onOpenDetails={details} csTimerSolveMenu />)
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
    fireEvent.click(trigger)
    expect(details).toHaveBeenCalledWith('13', 1)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('ends each window at its own solve and leaves incomplete averages inactive', () => {
    const { rerender } = render(<SolveHistory {...props} compact />)
    fireEvent.click(screen.getByRole('button', { name: 'Solve 12, ao5 10.00' }))
    expect(props.onOpenDetails).toHaveBeenCalledWith('12', 5)
    fireEvent.click(screen.getByRole('button', { name: 'Solve 12, ao12 6.50' }))
    expect(props.onOpenDetails).toHaveBeenCalledWith('12', 12)
    expect(screen.queryByRole('button', { name: /Solve 11, ao12/ })).toBeNull()
    rerender(<SolveHistory {...props} compact showAo5={false} />)
    expect(screen.queryByText('ao5')).toBeNull()
    expect(screen.getByText('ao12')).toBeVisible()
    rerender(<SolveHistory {...props} compact showAo12={false} />)
    expect(screen.queryByText('ao12')).toBeNull()
    expect(screen.getByText('ao5')).toBeVisible()
  })

  it('applies penalties, custom trimming and precision, and reuses the dialog on classic rows', () => {
    const changed = solves.map((item, i) => i < 2 ? { ...item, penalty: 'dnf' as const } : item)
    const { rerender } = render(<SolveHistory {...props} compact solves={changed} />)
    expect(screen.getByRole('button', { name: 'Solve 13, ao5 DNF' })).toBeVisible()
    rerender(<SolveHistory {...props} compact solves={changed} precision="tenths"
      trimming={{ better: 'median', worse: 'auto' }} />)
    expect(screen.getByRole('button', { name: 'Solve 13, ao5 11.0' })).toBeVisible()
    rerender(<SolveHistory {...props} csTimerSolveMenu />)
    fireEvent.click(screen.getAllByTestId('history-main')[0]!)
    expect(props.onOpenDetails).toHaveBeenCalledWith('13', 1)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getAllByTestId('solve-plus-two')).toHaveLength(13)
  })
})
