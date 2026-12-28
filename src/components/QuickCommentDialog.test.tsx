import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { QuickCommentDialog } from './QuickCommentDialog'
import type { Solve } from '../types'

const baseSolve: Solve = {
  id: 'solve-1',
  event: '333',
  rawMs: 12340,
  scramble: 'R U R\' U\'',
  penalty: 'none',
  comment: 'OLL',
  createdAt: 100,
}

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = true
    }),
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = false
    }),
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('QuickCommentDialog', () => {
  it('opens with the comment textarea focused at the end and saves and closes on Enter', async () => {
    const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const close = vi.fn()
    render(
      <QuickCommentDialog
        solve={baseSolve}
        solveNumber={7}
        onSetComment={save}
        onNotify={vi.fn()}
        onClose={close}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Comment · Solve #7' })).toBeVisible()
    expect(screen.getByText('12.34')).toBeVisible()
    const input = screen.getByRole('textbox', { name: 'Solve comment' }) as HTMLTextAreaElement
    expect(input).toHaveFocus()
    expect(input.selectionStart).toBe(3)
    expect(input.selectionEnd).toBe(3)

    fireEvent.change(input, { target: { value: 'OLL skip' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(save).not.toHaveBeenCalled()
    expect(close).not.toHaveBeenCalled()

    // A failed save keeps the modal open with the draft intact.
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(await screen.findByRole('status')).toHaveTextContent('Could not save')
    expect(close).not.toHaveBeenCalled()
    expect(input).toHaveValue('OLL skip')

    // Retrying via Enter closes once durable.
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(close).toHaveBeenCalledOnce())
    expect(save).toHaveBeenLastCalledWith('solve-1', 'OLL skip')
  })

  it('dismisses on outside click and ignores clicks started inside the modal', async () => {
    const save = vi.fn().mockResolvedValue(true)
    const close = vi.fn()
    render(
      <QuickCommentDialog
        solve={{ ...baseSolve, penalty: '+2' }}
        solveNumber={3}
        onSetComment={save}
        onNotify={vi.fn()}
        onClose={close}
      />,
    )

    expect(screen.getByText('14.34+')).toBeVisible()
    const dialog = screen.getByTestId('quick-comment-dialog')
    const input = screen.getByRole('textbox', { name: 'Solve comment' })
    fireEvent.change(input, { target: { value: 'OLL +2' } })

    // A pointer drag starting inside the modal and releasing on the backdrop must not dismiss.
    fireEvent.pointerDown(input)
    fireEvent.click(dialog)
    expect(close).not.toHaveBeenCalled()

    // Clicking directly on the backdrop flushes and dismisses the modal.
    fireEvent.pointerDown(dialog)
    fireEvent.click(dialog)
    await waitFor(() => expect(close).toHaveBeenCalledOnce())
    expect(save).toHaveBeenCalledWith('solve-1', 'OLL +2')
  })

  it('does not leave focus on a background control after closing via Enter or outside click', async () => {
    let previouslyFocused: HTMLElement | null = null
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
        this.open = true
      },
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: function (this: HTMLDialogElement) {
        this.open = false
        previouslyFocused?.focus()
        previouslyFocused = null
      },
    })

    function Harness() {
      const [open, setOpen] = useState(false)
      return (
        <>
          <button type="button" onClick={(event) => { event.currentTarget.focus(); setOpen(true) }}>
            Background control
          </button>
          <QuickCommentDialog
            solve={open ? { ...baseSolve, comment: '' } : null}
            solveNumber={1}
            onSetComment={vi.fn().mockResolvedValue(true)}
            onNotify={vi.fn()}
            onClose={() => setOpen(false)}
          />
        </>
      )
    }

    render(<Harness />)
    const trigger = screen.getByRole('button', { name: 'Background control' })

    fireEvent.click(trigger)
    const input = screen.getByRole('textbox', { name: 'Solve comment' })
    fireEvent.change(input, { target: { value: 'fast f2l' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Solve comment' })).toBeNull())
    expect(trigger).not.toHaveFocus()

    fireEvent.click(trigger)
    const dialog = screen.getByTestId('quick-comment-dialog')
    fireEvent.pointerDown(dialog)
    fireEvent.click(dialog)
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Solve comment' })).toBeNull())
    expect(trigger).not.toHaveFocus()
  })

  it('allows dismissing via Escape after a failed save so the user is never trapped', async () => {
    const save = vi.fn().mockResolvedValue(false)
    const close = vi.fn()
    render(
      <QuickCommentDialog
        solve={{ ...baseSolve, penalty: 'dnf', comment: '' }}
        solveNumber={2}
        onSetComment={save}
        onNotify={vi.fn()}
        onClose={close}
      />,
    )

    expect(screen.getByText('DNF (12.34)')).toBeVisible()
    const dialog = screen.getByTestId('quick-comment-dialog')
    const input = screen.getByRole('textbox', { name: 'Solve comment' })
    fireEvent.change(input, { target: { value: 'pop' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(await screen.findByRole('status')).toHaveTextContent('Could not save')
    expect(close).not.toHaveBeenCalled()

    // Pressing Escape after a failure lets the user abandon and close.
    fireEvent(dialog, new Event('cancel', { cancelable: true }))
    expect(close).toHaveBeenCalledOnce()
  })
})
