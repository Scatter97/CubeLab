import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BluetoothTimerDialog } from './BluetoothTimerDialog'
import type { BluetoothTimer } from '../hooks/useBluetoothTimer'

afterEach(cleanup)

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
  configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', '') },
})
Object.defineProperty(HTMLDialogElement.prototype, 'close', {
  configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open') },
})

function timer(overrides: Partial<BluetoothTimer> = {}): BluetoothTimer {
  return {
    status: 'connected',
    name: 'GAN-STA90',
    deviceId: 'gan-sta90',
    hands: 'off',
    problem: null,
    solving: false,
    connect: vi.fn(),
    reconnect: vi.fn(),
    disconnect: vi.fn(),
    detachForMatch: vi.fn(() => null),
    discard: vi.fn(),
    refused: vi.fn(),
    ...overrides,
  }
}

describe('BluetoothTimerDialog', () => {
  it('says which timer is connected and can disconnect it', () => {
    const connected = timer()
    const onClose = vi.fn()
    const onUseKeyboard = vi.fn()
    render(<BluetoothTimerDialog open timer={connected} onClose={onClose} onUseKeyboard={onUseKeyboard} />)
    expect(screen.getByRole('heading', { name: 'GAN-STA90 is connected' })).toBeVisible()
    expect(screen.getByText('Your timer starts and stops each solve.')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(onUseKeyboard).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect' }))
    expect(connected.disconnect).toHaveBeenCalledOnce()
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
