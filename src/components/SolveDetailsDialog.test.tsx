import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as clipboard from '../lib/clipboard'
import { DEFAULT_AVERAGE_TRIMMING } from '../lib/averageTrimming'
import { SolveDetailsDialog } from './SolveDetailsDialog'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.open = true },
  })
})

it('routes time, scramble and report copy feedback to notifications without adding inline text', async () => {
  const copy = vi.spyOn(clipboard, 'copyText').mockResolvedValue(true)
  const notify = vi.fn()
  render(<SolveDetailsDialog
    solves={[{ id: 'a', event: '333', rawMs: 16340, scramble: 'R U', penalty: 'none', comment: '', createdAt: 100 }]}
    index={0} size={1} event="333" trimming={DEFAULT_AVERAGE_TRIMMING} precision="centiseconds"
    onNotify={notify} onSetPenalty={vi.fn()} onSetComment={vi.fn()} onDelete={vi.fn()} onReplay={vi.fn()} onClose={vi.fn()}
  />)
  const time = screen.getByRole('button', { name: 'Copy solve time' })
  expect(time).toHaveTextContent('16.34')
  expect(time.querySelector('svg')).toBeNull()
  expect(screen.queryByRole('button', { name: 'Copy solve text' })).toBeNull()
  expect(screen.getByRole('button', { name: 'Copy scramble' })).toBeVisible()
  fireEvent.click(time)
  expect(copy).toHaveBeenCalledWith('16.34', expect.any(HTMLElement))
  await waitFor(() => expect(notify).toHaveBeenLastCalledWith('Solve time copied'))
  fireEvent.click(screen.getByRole('button', { name: 'Copy scramble' }))
  await waitFor(() => expect(notify).toHaveBeenLastCalledWith(clipboard.SCRAMBLE_COPIED))
  fireEvent.click(screen.getByRole('button', { name: '1-solve stat.' }))
  const reportCopy = screen.getByRole('button', { name: 'Copy' })
  fireEvent.click(reportCopy)
  await waitFor(() => expect(notify).toHaveBeenLastCalledWith('Solve copied to clipboard'))
  copy.mockResolvedValueOnce(false)
  fireEvent.click(reportCopy)
  await waitFor(() => expect(notify).toHaveBeenLastCalledWith('Could not copy to the clipboard'))
  expect(screen.queryByRole('status')).toBeNull()
})

it('shows a penalty save error but clears it silently on successful retry', async () => {
  const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  render(<SolveDetailsDialog
    solves={[{ id: 'a', event: '333', rawMs: 16340, scramble: 'R U', penalty: 'none', comment: '', createdAt: 100 }]}
    index={0} size={1} event="333" trimming={DEFAULT_AVERAGE_TRIMMING} precision="centiseconds"
    onNotify={vi.fn()} onSetPenalty={save} onSetComment={vi.fn()} onDelete={vi.fn()} onReplay={vi.fn()} onClose={vi.fn()}
  />)
  const penalty = screen.getByRole('button', { name: '+2' })
  fireEvent.click(penalty)
  expect(await screen.findByRole('status')).toHaveTextContent('Could not save')
  fireEvent.click(penalty)
  await waitFor(() => expect(penalty).toBeEnabled())
  expect(save).toHaveBeenLastCalledWith('a', '+2')
  expect(screen.queryByRole('status')).toBeNull()
})

it('retains an unsaved draft on failure and only retries the scramble after a durable save', async () => {
  const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const replay = vi.fn()
  const close = vi.fn()
  render(<SolveDetailsDialog
    solves={[{ id: 'a', event: '333', rawMs: 12340, scramble: 'R U', penalty: 'none', comment: '', createdAt: 100 }]}
    index={0} size={1} event="333" trimming={DEFAULT_AVERAGE_TRIMMING} precision="centiseconds"
    onNotify={vi.fn()} onSetPenalty={vi.fn()} onSetComment={save} onDelete={vi.fn()} onReplay={replay} onClose={close}
  />)
  const comment = screen.getByRole('textbox', { name: 'Comment' })
  fireEvent.change(comment, { target: { value: 'Try again' } })
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Could not save')
  expect(comment).toHaveValue('Try again')
  expect(replay).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await vi.waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(save).toHaveBeenLastCalledWith('a', 'Try again')
  expect(replay).toHaveBeenCalledWith('R U')
})

it('focuses the comment box on typing and saves and closes on Enter', async () => {
  const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const close = vi.fn()
  render(<SolveDetailsDialog
    solves={[{ id: 'a', event: '333', rawMs: 12340, scramble: 'R U', penalty: 'none', comment: 'OLL', createdAt: 100 }]}
    index={0} size={1} event="333" trimming={DEFAULT_AVERAGE_TRIMMING} precision="centiseconds"
    onNotify={vi.fn()} onSetPenalty={vi.fn()} onSetComment={save} onDelete={vi.fn()} onReplay={vi.fn()} onClose={close}
  />)
  const comment = screen.getByRole('textbox', { name: 'Comment' }) as HTMLTextAreaElement
  expect(comment).not.toHaveFocus()

  fireEvent.keyDown(document, { key: ' ' })
  fireEvent.keyDown(document, { key: 'a', ctrlKey: true })
  expect(comment).not.toHaveFocus()

  fireEvent.keyDown(document, { key: '!' })
  expect(comment).toHaveFocus()
  expect(comment.selectionStart).toBe(3)
  expect(comment.selectionEnd).toBe(3)

  fireEvent.change(comment, { target: { value: 'OLL skip' } })
  fireEvent.keyDown(comment, { key: 'Enter', shiftKey: true })
  fireEvent.keyDown(comment, { key: 'Enter', isComposing: true })
  expect(save).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()

  // Failed save leaves the dialog open with the draft intact.
  fireEvent.keyDown(comment, { key: 'Enter' })
  expect(await screen.findByRole('status')).toHaveTextContent('Could not save')
  expect(close).not.toHaveBeenCalled()
  expect(comment).toHaveValue('OLL skip')

  // Retry via Enter closes once durable.
  fireEvent.keyDown(comment, { key: 'Enter' })
  await waitFor(() => expect(close).toHaveBeenCalledOnce())
  expect(save).toHaveBeenLastCalledWith('a', 'OLL skip')
})

it('does not leave focus on the trigger after closing via Enter in the comment box', async () => {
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
        <button type="button" onClick={event => { event.currentTarget.focus(); setOpen(true) }}>
          Open solve
        </button>
        <SolveDetailsDialog
          solves={[{ id: 'a', event: '333', rawMs: 12340, scramble: 'R U', penalty: 'none', comment: '', createdAt: 100 }]}
          index={open ? 0 : -1} size={1} event="333" trimming={DEFAULT_AVERAGE_TRIMMING} precision="centiseconds"
          onNotify={vi.fn()} onSetPenalty={vi.fn()} onSetComment={vi.fn().mockResolvedValue(true)}
          onDelete={vi.fn()} onReplay={vi.fn()} onClose={() => setOpen(false)}
        />
      </>
    )
  }

  render(<Harness />)
  const trigger = screen.getByRole('button', { name: 'Open solve' })
  fireEvent.click(trigger)
  fireEvent.keyDown(document, { key: 'g' })
  const comment = screen.getByRole('textbox', { name: 'Comment' })
  expect(comment).toHaveFocus()
  fireEvent.change(comment, { target: { value: 'good' } })
  fireEvent.keyDown(comment, { key: 'Enter' })
  // The focus moves when the window closes, just after its content goes away.
  const closed = () => waitFor(() => expect(document.querySelector('dialog')).not.toHaveAttribute('open'))
  await closed()
  expect(trigger).not.toHaveFocus()

  // Closing via the Close button still restores focus to the trigger.
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  await closed()
  expect(trigger).toHaveFocus()
})

it('opens a single and a mean on the report, without trimming, and exports only those solves', () => {
  const solves = [13_000, 12_000, 11_000, 10_000].map((rawMs, i) => ({
    id: `s${4 - i}`, event: '333' as const, rawMs, scramble: 'R U', penalty: 'none' as const, comment: '', createdAt: 100 - i,
  }))
  const onExportCsv = vi.fn()
  const props = {
    solves, event: '333' as const, trimming: DEFAULT_AVERAGE_TRIMMING, precision: 'centiseconds' as const, startWithReport: true, onExportCsv,
    onNotify: vi.fn(), onSetPenalty: vi.fn(), onSetComment: vi.fn(), onDelete: vi.fn(), onReplay: vi.fn(), onClose: vi.fn(),
  }
  const { unmount } = render(<SolveDetailsDialog {...props} index={1} size={3} mean />)
  expect(screen.getByRole('heading')).toHaveTextContent('mo3 · Solves #1–3')
  const report = screen.getByRole('textbox', { name: 'Solve statistics' })
  expect(report).not.toHaveFocus()
  expect(report).toHaveValue('mo3  11.00\n\n#1  10.00  R U\n#2  11.00  R U\n#3  12.00  R U')
  expect(screen.queryByText(/Parentheses/)).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }))
  expect(onExportCsv).toHaveBeenCalledWith(solves.slice(1))
  unmount()

  render(<SolveDetailsDialog {...props} index={0} size={1} />)
  expect(screen.getByRole('textbox', { name: 'Solve statistics' })).toHaveValue('Single\n\n#4  13.00  R U')
  expect(screen.queryByRole('button', { name: 'Back' })).toBeNull()
})

it('offers a PB card on a personal best, in the details and in the report', () => {
  const solves = [13_000, 12_000, 11_000].map((rawMs, i) => ({
    id: `s${3 - i}`, event: '333' as const, rawMs, scramble: 'R U', penalty: 'none' as const, comment: '', createdAt: 100 - i,
  }))
  const onOpenPbCard = vi.fn()
  const props = {
    solves, event: '333' as const, trimming: DEFAULT_AVERAGE_TRIMMING, precision: 'centiseconds' as const, index: 0,
    onNotify: vi.fn(), onSetPenalty: vi.fn(), onSetComment: vi.fn(), onDelete: vi.fn(), onReplay: vi.fn(), onClose: vi.fn(),
  }
  const { rerender } = render(<SolveDetailsDialog {...props} size={1} />)
  expect(screen.queryByRole('button', { name: 'PB card' })).toBeNull()
  rerender(<SolveDetailsDialog {...props} size={1} onOpenPbCard={onOpenPbCard} />)
  fireEvent.click(screen.getByRole('button', { name: 'PB card' }))
  // The one-solve report has a Back button to the details, which already offer it.
  fireEvent.click(screen.getByRole('button', { name: '1-solve stat.' }))
  expect(screen.queryByRole('button', { name: 'PB card' })).toBeNull()
  cleanup()
  render(<SolveDetailsDialog {...props} size={3} mean onOpenPbCard={onOpenPbCard} />)
  fireEvent.click(screen.getByRole('button', { name: 'PB card' }))
  expect(onOpenPbCard).toHaveBeenCalledTimes(2)
})

it('toggles the scramble diagram using drawScrambleMode and unmounts it on report view', () => {
  const props = {
    solves: [{ id: 'a', event: '333' as const, rawMs: 12340, scramble: "R U R' U'", penalty: 'none' as const, comment: '', createdAt: 100 }],
    index: 0, size: 1, event: '333' as const, trimming: DEFAULT_AVERAGE_TRIMMING, precision: 'centiseconds' as const,
    onNotify: vi.fn(), onSetPenalty: vi.fn(), onSetComment: vi.fn().mockResolvedValue(true), onDelete: vi.fn(), onReplay: vi.fn(), onClose: vi.fn(),
  }
  const { rerender } = render(<SolveDetailsDialog {...props} drawScrambleMode="net" />)
  const toggle = screen.getByRole('button', { name: 'Show 2D net' })
  expect(toggle).toHaveAttribute('aria-expanded', 'false')
  fireEvent.click(toggle)
  expect(screen.getByRole('button', { name: 'Hide 2D net' })).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByTestId('solve-scramble-diagram')).toHaveAttribute('data-mode', 'net')
  expect(screen.getByTestId('scramble-net')).toHaveAttribute('data-size', '3')

  // Switching to 1-solve stat. unmounts the diagram.
  fireEvent.click(screen.getByRole('button', { name: '1-solve stat.' }))
  expect(screen.queryByTestId('solve-scramble-diagram')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.queryByTestId('solve-scramble-diagram')).toBeNull()
  expect(screen.getByRole('button', { name: 'Show 2D net' })).toHaveAttribute('aria-expanded', 'false')

  // 3D mode switches button label and diagram mode.
  rerender(<SolveDetailsDialog {...props} drawScrambleMode="3d" />)
  fireEvent.click(screen.getByRole('button', { name: 'Show 3D' }))
  expect(screen.getByTestId('solve-scramble-diagram')).toHaveAttribute('data-mode', '3d')

  // Empty or MISC scrambles hide the toggle.
  rerender(<SolveDetailsDialog {...props} solves={[{ ...props.solves[0]!, scramble: '   ' }]} />)
  expect(screen.queryByRole('button', { name: /Show (2D net|3D)/ })).toBeNull()
  rerender(<SolveDetailsDialog {...props} event="misc" solves={[{ ...props.solves[0]!, event: 'misc' }]} />)
  expect(screen.queryByRole('button', { name: /Show (2D net|3D)/ })).toBeNull()
})

it('disables penalty controls and explains why for inspection-locked solves', () => {
  render(<SolveDetailsDialog
    solves={[{ id: 'a', event: '333', rawMs: 12340, scramble: 'R U', penalty: 'dnf', inspectionPenalty: 'dnf', comment: '', createdAt: 100 }]}
    index={0} size={1} event="333" trimming={DEFAULT_AVERAGE_TRIMMING} precision="centiseconds"
    onNotify={vi.fn()} onSetPenalty={vi.fn()} onSetComment={vi.fn()} onDelete={vi.fn()} onReplay={vi.fn()} onClose={vi.fn()}
  />)
  expect(screen.getByRole('button', { name: 'No penalty' })).toBeDisabled()
  expect(screen.getByRole('button', { name: '+2' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'DNF' })).toBeDisabled()
  expect(screen.getByText('Applied from inspection and cannot be changed.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Delete solve' })).toBeEnabled()
})
