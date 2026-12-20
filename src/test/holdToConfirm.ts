import { act, fireEvent } from '@testing-library/react'
import { vi } from 'vitest'
import { HOLD_TO_CONFIRM_MS } from '../components/HoldToConfirmButton'

/**
 * Holds a HoldToConfirmButton with the primary pointer until it confirms,
 * then releases it. Only setTimeout is faked, and only for the hold, so
 * promises and the surrounding test keep real timers.
 */
export function holdToConfirm(button: HTMLElement, holdMs = HOLD_TO_CONFIRM_MS) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    fireEvent.pointerDown(button, { pointerId: 1, button: 0, isPrimary: true })
    act(() => {
      vi.advanceTimersByTime(holdMs)
    })
    fireEvent.pointerUp(button, { pointerId: 1, button: 0, isPrimary: true })
    // Let the post-confirm click guard expire before real timers return.
    act(() => {
      vi.runOnlyPendingTimers()
    })
  } finally {
    vi.useRealTimers()
  }
}
