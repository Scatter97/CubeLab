import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_AVERAGE_TRIMMING } from '../lib/averageTrimming'
import { SolveDetailsDialog } from './SolveDetailsDialog'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

it('retains an unsaved draft on failure and only retries the scramble after a durable save', async () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function (this: HTMLDialogElement) { this.open = true },
  })
  const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const replay = vi.fn()
  const close = vi.fn()
  render(<SolveDetailsDialog
    solves={[{ id: 'a', event: '333', rawMs: 12340, scramble: 'R U', penalty: 'none', comment: '', createdAt: 100 }]}
    index={0} size={1} event="333" trimming={DEFAULT_AVERAGE_TRIMMING} precision="centiseconds"
    onSetPenalty={vi.fn()} onSetComment={save} onDelete={vi.fn()} onReplay={replay} onClose={close}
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
