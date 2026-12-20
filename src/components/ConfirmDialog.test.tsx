import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'
import { HOLD_TO_CONFIRM_MS } from './HoldToConfirmButton'
import { holdToConfirm } from '../test/holdToConfirm'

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

describe('ConfirmDialog hold-to-confirm', () => {
  it('confirms only after a completed hold', () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <ConfirmDialog
        open
        eyebrow="Developer · Danger zone"
        title="Reset all solve data?"
        description="This cannot be undone without a backup."
        cancelLabel="Cancel reset"
        confirmLabel="Reset all solve data"
        holdToConfirm
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    )

    const cancel = screen.getByRole('button', { name: 'Cancel reset' })
    const confirm = screen.getByRole('button', { name: 'Reset all solve data' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(confirm).toHaveAccessibleDescription(/Press and hold to confirm/)

    fireEvent.click(confirm)
    expect(onConfirm).not.toHaveBeenCalled()

    holdToConfirm(confirm)
    expect(onConfirm).toHaveBeenCalledOnce()

    fireEvent.click(cancel)
    expect(onCancel).toHaveBeenCalledOnce()
  })

  it('renders reset details and keeps an early release from confirming', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        open
        eyebrow="Developer · Danger zone"
        title="Reset all site data?"
        description="This action cannot be undone."
        details={
          <ul>
            <li>All locally stored solves and sessions</li>
            <li>All settings and preferences</li>
          </ul>
        }
        cancelLabel="Cancel"
        confirmLabel="Reset All Data"
        holdToConfirm
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    )

    expect(screen.getByRole('heading', { name: 'Reset all site data?' }))
      .toBeInTheDocument()
    expect(screen.getByText('All settings and preferences')).toBeVisible()

    const confirm = screen.getByRole('button', { name: 'Reset All Data' })
    holdToConfirm(confirm, HOLD_TO_CONFIRM_MS - 1)
    expect(onConfirm).not.toHaveBeenCalled()
    holdToConfirm(confirm)
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('keeps a plain confirm button for non-destructive prompts', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        open
        eyebrow="Import backup"
        title="Add imported sessions?"
        description="Existing sessions remain untouched."
        cancelLabel="Cancel import"
        confirmLabel="Import sessions"
        onCancel={vi.fn()}
        onConfirm={onConfirm}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Import sessions' }))
    expect(onConfirm).toHaveBeenCalledOnce()
  })
})
