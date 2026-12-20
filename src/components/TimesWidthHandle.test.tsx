import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimesWidthHandle } from './TimesWidthHandle'

const KEY = 'cubelab:cstimer-times-width:v1'
let observed: Array<() => void> = []

beforeEach(() => {
  observed = []
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly callback: () => void) {}
    observe() { observed.push(this.callback) }
    disconnect() {}
  })
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

function renderInWorkspace(locked = false) {
  const view = render(<div className="workspace is-cstimer" data-testid="ws"><TimesWidthHandle locked={locked} /></div>)
  const workspace = screen.getByTestId('ws')
  // A 1440px workspace allows the full 560px maximum.
  Object.defineProperty(workspace, 'clientWidth', { configurable: true, value: 1440 })
  act(() => { for (const update of observed) update() })
  const handle = screen.getByRole('separator', { name: 'Resize Sessions, Statistics and Solves' })
  // jsdom has no pointer capture.
  const captured = new Set<number>()
  handle.setPointerCapture = (id: number) => { captured.add(id) }
  handle.hasPointerCapture = (id: number) => captured.has(id)
  handle.releasePointerCapture = (id: number) => { captured.delete(id) }
  return { ...view, workspace, handle }
}

/** Dispatch outside act(): only work done inside the event handler is visible afterwards. */
function moveWithoutRender(handle: HTMLElement, clientX: number, pointerId = 1) {
  handle.dispatchEvent(new PointerEvent('pointermove', { pointerId, clientX, bubbles: true }))
}

describe('TimesWidthHandle', () => {
  it('applies the dragged width within the pointer event and saves it on release', () => {
    const { workspace, handle } = renderInWorkspace()
    expect(workspace.style.getPropertyValue('--tray')).toBe('296px')

    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    expect(handle).toHaveClass('resizing')
    moveWithoutRender(handle, 360)
    expect(workspace.style.getPropertyValue('--tray')).toBe('356px')
    expect(handle).toHaveAttribute('aria-valuenow', '356')
    expect(handle).toHaveAttribute('aria-valuetext', '356 pixels')
    expect(localStorage.getItem(KEY)).toBeNull()

    moveWithoutRender(handle, 2000)
    expect(workspace.style.getPropertyValue('--tray')).toBe('560px')

    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 380 })
    expect(handle).not.toHaveClass('resizing')
    expect(workspace.style.getPropertyValue('--tray')).toBe('376px')
    expect(handle).toHaveAttribute('aria-valuenow', '376')
    expect(localStorage.getItem(KEY)).toBe('376')
  })

  it('ignores moves from another pointer', () => {
    const { workspace, handle } = renderInWorkspace()
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    moveWithoutRender(handle, 400, 2)
    expect(workspace.style.getPropertyValue('--tray')).toBe('296px')
  })

  it.each(['pointerCancel', 'lostPointerCapture'] as const)('restores the saved width without saving after %s', (type) => {
    localStorage.setItem(KEY, '320')
    const { workspace, handle } = renderInWorkspace()
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    moveWithoutRender(handle, 400)
    expect(workspace.style.getPropertyValue('--tray')).toBe('420px')

    fireEvent[type](handle, { pointerId: 1 })
    expect(handle).not.toHaveClass('resizing')
    expect(workspace.style.getPropertyValue('--tray')).toBe('320px')
    expect(handle).toHaveAttribute('aria-valuenow', '320')
    expect(localStorage.getItem(KEY)).toBe('320')
  })

  it('keeps keyboard resizing, double-click reset and the locked state', () => {
    const { workspace, handle, rerender } = renderInWorkspace()
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(workspace.style.getPropertyValue('--tray')).toBe('304px')
    expect(handle).toHaveAttribute('aria-valuenow', '304')
    expect(localStorage.getItem(KEY)).toBe('304')
    fireEvent.keyDown(handle, { key: 'End' })
    expect(workspace.style.getPropertyValue('--tray')).toBe('560px')
    fireEvent.doubleClick(handle)
    expect(workspace.style.getPropertyValue('--tray')).toBe('296px')

    rerender(<div className="workspace is-cstimer" data-testid="ws"><TimesWidthHandle locked /></div>)
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    moveWithoutRender(handle, 400)
    expect(handle).not.toHaveClass('resizing')
    expect(workspace.style.getPropertyValue('--tray')).toBe('296px')
  })

  it('removes the width from the workspace on unmount', () => {
    const { workspace, unmount } = renderInWorkspace()
    unmount()
    expect(workspace.style.getPropertyValue('--tray')).toBe('')
  })
})
