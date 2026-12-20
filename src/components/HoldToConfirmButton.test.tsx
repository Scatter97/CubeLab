import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HOLD_TO_CONFIRM_MS, HoldToConfirmButton } from './HoldToConfirmButton'

const pointer = { pointerId: 1, button: 0, isPrimary: true }

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms)
  })
}

function renderButton(props: { disabled?: boolean } = {}) {
  const onConfirm = vi.fn()
  render(
    <HoldToConfirmButton onConfirm={onConfirm} {...props}>
      Delete session
    </HoldToConfirmButton>,
  )
  return { onConfirm, button: screen.getByRole('button', { name: 'Delete session' }) }
}

describe('HoldToConfirmButton', () => {
  it('never confirms from a plain click', () => {
    const { onConfirm, button } = renderButton()
    fireEvent.click(button)
    advance(HOLD_TO_CONFIRM_MS * 2)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(button).toHaveAccessibleDescription(
      'Press and hold to confirm. Release before it fills to cancel.',
    )
  })

  it('confirms once after a full pointer hold and cancels an early release', () => {
    const { onConfirm, button } = renderButton()

    fireEvent.pointerDown(button, pointer)
    expect(button).toHaveAttribute('data-hold-phase', 'holding')
    advance(HOLD_TO_CONFIRM_MS - 1)
    fireEvent.pointerUp(button, pointer)
    advance(HOLD_TO_CONFIRM_MS)
    expect(onConfirm).not.toHaveBeenCalled()
    expect(button).toHaveAttribute('data-hold-phase', 'idle')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Released too soon. Nothing changed.',
    )

    fireEvent.pointerDown(button, pointer)
    advance(HOLD_TO_CONFIRM_MS)
    expect(onConfirm).toHaveBeenCalledOnce()
    expect(button).toHaveAttribute('data-hold-phase', 'complete')
    fireEvent.pointerUp(button, pointer)
    advance(0)
    expect(button).toHaveAttribute('data-hold-phase', 'idle')
    expect(onConfirm).toHaveBeenCalledOnce()
  })

  it('cancels when the pointer leaves, is cancelled or is not primary', () => {
    const { onConfirm, button } = renderButton()

    fireEvent.pointerDown(button, pointer)
    fireEvent.pointerLeave(button, pointer)
    fireEvent.pointerDown(button, pointer)
    fireEvent.pointerCancel(button, pointer)
    fireEvent.pointerDown(button, { ...pointer, button: 2 })
    fireEvent.pointerDown(button, { ...pointer, pointerId: 2, isPrimary: false })
    advance(HOLD_TO_CONFIRM_MS * 2)

    expect(onConfirm).not.toHaveBeenCalled()
  })

  it.each([' ', 'Enter'])('confirms a held %j key and ignores key repeat', (key) => {
    const { onConfirm, button } = renderButton()
    button.focus()

    // The native activation (Enter keydown, Space keyup) is always suppressed.
    expect(fireEvent.keyDown(button, { key })).toBe(false)
    advance(HOLD_TO_CONFIRM_MS / 2)
    fireEvent.keyDown(button, { key, repeat: true })
    advance(HOLD_TO_CONFIRM_MS / 2 - 1)
    expect(onConfirm).not.toHaveBeenCalled()
    advance(1)
    expect(onConfirm).toHaveBeenCalledOnce()
    expect(fireEvent.keyUp(button, { key })).toBe(false)
  })

  it('cancels a keyboard hold on early key release or blur', () => {
    const { onConfirm, button } = renderButton()
    button.focus()

    fireEvent.keyDown(button, { key: ' ' })
    advance(HOLD_TO_CONFIRM_MS - 1)
    fireEvent.keyUp(button, { key: ' ' })
    fireEvent.keyDown(button, { key: 'Enter' })
    act(() => button.blur())
    advance(HOLD_TO_CONFIRM_MS * 2)

    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('does not start while disabled and cancels when disabled mid-hold', () => {
    const onConfirm = vi.fn()
    function Harness() {
      const [disabled, setDisabled] = useState(false)
      return (
        <>
          <HoldToConfirmButton onConfirm={onConfirm} disabled={disabled}>
            Merge sessions
          </HoldToConfirmButton>
          <button type="button" onClick={() => setDisabled((value) => !value)}>
            Toggle
          </button>
        </>
      )
    }
    render(<Harness />)
    const button = screen.getByRole('button', { name: 'Merge sessions' })
    const toggle = screen.getByRole('button', { name: 'Toggle' })

    fireEvent.pointerDown(button, pointer)
    advance(HOLD_TO_CONFIRM_MS / 2)
    fireEvent.click(toggle)
    advance(HOLD_TO_CONFIRM_MS)
    expect(button).toBeDisabled()
    expect(button).toHaveAttribute('data-hold-phase', 'idle')

    fireEvent.pointerDown(button, pointer)
    advance(HOLD_TO_CONFIRM_MS * 2)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('does not confirm after unmounting mid-hold', () => {
    const { onConfirm, button } = renderButton()
    fireEvent.pointerDown(button, pointer)
    cleanup()
    advance(HOLD_TO_CONFIRM_MS * 2)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('keeps a still-held key from reaching the next focus target', () => {
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    window.addEventListener('keyup', outside)
    const opener = document.createElement('button')
    document.body.append(opener)
    try {
      const { onConfirm, button } = renderButton()
      button.focus()
      fireEvent.keyDown(button, { key: 'Enter' })
      advance(HOLD_TO_CONFIRM_MS)
      expect(onConfirm).toHaveBeenCalledOnce()
      outside.mockClear()

      // The dialog closes and focus returns to its opener while Enter is held.
      cleanup()
      opener.focus()
      expect(fireEvent.keyDown(opener, { key: 'Enter', repeat: true })).toBe(false)
      expect(fireEvent.keyUp(opener, { key: 'Enter' })).toBe(false)
      expect(outside).not.toHaveBeenCalled()

      // The guard ends at the release: the next press reaches the page.
      fireEvent.keyDown(opener, { key: 'Enter' })
      fireEvent.keyUp(opener, { key: 'Enter' })
      expect(outside).toHaveBeenCalledTimes(2)
    } finally {
      window.removeEventListener('keydown', outside)
      window.removeEventListener('keyup', outside)
      opener.remove()
    }
  })

  it('ends the held-key guard at a fresh press when the release was missed', () => {
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    try {
      const { button } = renderButton()
      button.focus()
      fireEvent.keyDown(button, { key: ' ' })
      advance(HOLD_TO_CONFIRM_MS)
      cleanup()
      outside.mockClear()

      fireEvent.keyDown(document.body, { key: ' ' })
      fireEvent.keyDown(document.body, { key: ' ', repeat: true })
      expect(outside).toHaveBeenCalledTimes(2)
    } finally {
      window.removeEventListener('keydown', outside)
    }
  })

  it('keeps the release and click of a completed pointer hold from the page', () => {
    const outside = vi.fn()
    window.addEventListener('pointerup', outside)
    window.addEventListener('click', outside)
    try {
      const { onConfirm, button } = renderButton()
      fireEvent.pointerDown(button, pointer)
      advance(HOLD_TO_CONFIRM_MS)
      expect(onConfirm).toHaveBeenCalledOnce()
      cleanup()

      fireEvent.pointerUp(document.body, pointer)
      fireEvent.click(document.body)
      advance(0)
      expect(outside).not.toHaveBeenCalled()

      fireEvent.pointerUp(document.body, pointer)
      fireEvent.click(document.body)
      expect(outside).toHaveBeenCalledTimes(2)
    } finally {
      window.removeEventListener('pointerup', outside)
      window.removeEventListener('click', outside)
    }
  })
})
