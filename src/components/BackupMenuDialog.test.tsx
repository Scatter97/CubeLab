import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { BackupMenuDialog } from './BackupMenuDialog'

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})
afterEach(cleanup)

it('offers separate cloud and local actions without triggering either on open', () => {
  const onClose = vi.fn()
  const onOpenDrive = vi.fn()
  const onOpenLocal = vi.fn()
  render(<BackupMenuDialog open connected={false} onClose={onClose} onOpenDrive={onOpenDrive} onOpenLocal={onOpenLocal} />)
  expect(screen.getByRole('dialog', { name: 'Backup & restore' })).toBeVisible()
  expect(onOpenDrive).not.toHaveBeenCalled()
  expect(onOpenLocal).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('backup-menu-drive'))
  expect(onOpenDrive).toHaveBeenCalledOnce()
  expect(onOpenLocal).not.toHaveBeenCalled()
  fireEvent.click(screen.getByTestId('backup-menu-local'))
  expect(onOpenLocal).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Close' }))
  expect(onClose).toHaveBeenCalledOnce()
})
