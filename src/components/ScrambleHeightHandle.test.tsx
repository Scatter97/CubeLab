import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { ScrambleHeightHandle } from './ScrambleHeightHandle'
import {
  CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY,
  CSTIMER_TRAINING_SCRAMBLE_HEIGHT_STORAGE_KEY,
  INLINE_SCRAMBLE_HEIGHT,
  TRAINING_SCRAMBLE_HEIGHT_MIN,
} from '../lib/cstimerLayout'

function mockPanelGeometry(panel: HTMLElement, height: number) {
  Object.defineProperty(panel, 'offsetHeight', { configurable: true, value: height })
  panel.getBoundingClientRect = () =>
    ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 900,
      bottom: height,
      width: 900,
      height,
      toJSON: () => ({}),
    }) as DOMRect
}

function renderInWorkspace(options?: {
  locked?: boolean
  panelHeight?: number
  workspaceHeight?: number
  storageKey?: string
  minHeight?: number
  label?: string
}) {
  const {
    locked = false,
    panelHeight = 140,
    workspaceHeight = 900,
    storageKey,
    minHeight,
    label,
  } = options ?? {}

  const view = render(
    <div className="workspace is-cstimer" data-testid="ws">
      <section className="panel scramble-panel timer-scramble" data-testid="panel">
        <ScrambleHeightHandle
          locked={locked}
          storageKey={storageKey}
          minHeight={minHeight}
          label={label}
        />
      </section>
    </div>,
  )

  const workspace = screen.getByTestId('ws')
  const panel = screen.getByTestId('panel')
  Object.defineProperty(workspace, 'clientHeight', { configurable: true, value: workspaceHeight })
  mockPanelGeometry(panel, panelHeight)

  return { ...view, workspace, panel, handle: screen.getByTestId('scramble-height-handle') }
}

afterEach(() => {
  cleanup()
  localStorage.clear()
})

describe('ScrambleHeightHandle', () => {
  it('starts in auto mode without setting inline height or scale until dragged', () => {
    const { panel, handle } = renderInWorkspace()
    expect(handle).toHaveAttribute('role', 'separator')
    expect(handle).toHaveAttribute('aria-orientation', 'horizontal')
    expect(handle).toHaveAttribute('aria-label', 'Resize Scramble panel')
    expect(handle).toHaveAttribute('data-sidebar-divider')
    expect(handle).toHaveAttribute('data-timer-space-ignore')
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('')
    expect(panel.style.getPropertyValue('--scramble-scale')).toBe('')
    expect(panel.getAttribute('data-scramble-resized')).toBeNull()
  })

  it('drags vertically to update height and proportional text scale, persists, and resets on double-click', () => {
    const { panel, handle } = renderInWorkspace({ panelHeight: 140 })

    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientY: 140 })
    expect(handle).toHaveClass('resizing')
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 210 })
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('210px')
    expect(panel.style.getPropertyValue('--scramble-scale')).toBe('1.5')
    expect(panel.getAttribute('data-scramble-resized')).toBe('true')

    fireEvent.pointerUp(handle, { pointerId: 1, clientY: 210 })
    expect(handle).not.toHaveClass('resizing')
    expect(JSON.parse(localStorage.getItem(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY)!)).toEqual({
      height: 210,
      baseHeight: 140,
    })

    fireEvent.doubleClick(handle)
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('')
    expect(panel.style.getPropertyValue('--scramble-scale')).toBe('')
    expect(panel.getAttribute('data-scramble-resized')).toBeNull()
    expect(localStorage.getItem(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY)).toBeNull()
  })

  it('does not save when clicked without vertical movement', () => {
    const { panel, handle } = renderInWorkspace({ panelHeight: 140 })
    fireEvent.pointerDown(handle, { pointerId: 2, button: 0, clientY: 140 })
    fireEvent.pointerUp(handle, { pointerId: 2, clientY: 140 })
    expect(localStorage.getItem(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY)).toBeNull()
    expect(panel.getAttribute('data-scramble-resized')).toBeNull()
  })

  it('supports keyboard ArrowDown, Shift+ArrowDown, ArrowUp, Home, End, and Enter reset', () => {
    const { panel, handle } = renderInWorkspace({ panelHeight: 150 })

    fireEvent.keyDown(handle, { key: 'ArrowDown' })
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('158px')

    fireEvent.keyDown(handle, { key: 'ArrowDown', shiftKey: true })
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('198px')

    fireEvent.keyDown(handle, { key: 'ArrowUp' })
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('190px')

    fireEvent.keyDown(handle, { key: 'Home' })
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('88px')

    fireEvent.keyDown(handle, { key: 'End' })
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('560px')

    fireEvent.keyDown(handle, { key: 'Enter' })
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('')
    expect(panel.getAttribute('data-scramble-resized')).toBeNull()
  })

  it('locks interactions, cancels an active drag when locked, and cleans up panel styles on unmount', () => {
    const { panel, handle, rerender, unmount } = renderInWorkspace({ panelHeight: 140 })

    fireEvent.pointerDown(handle, { pointerId: 3, button: 0, clientY: 140 })
    fireEvent.pointerMove(handle, { pointerId: 3, clientY: 200 })
    expect(handle).toHaveClass('resizing')

    rerender(
      <div className="workspace is-cstimer" data-testid="ws">
        <section className="panel scramble-panel timer-scramble" data-testid="panel">
          <ScrambleHeightHandle locked />
        </section>
      </div>,
    )

    expect(handle).not.toHaveClass('resizing')
    expect(handle).toHaveAttribute('aria-disabled', 'true')
    expect(handle).toHaveAttribute('tabindex', '-1')
    expect(panel.getAttribute('data-scramble-resized')).toBeNull()

    fireEvent.keyDown(handle, { key: 'ArrowDown' })
    expect(panel.getAttribute('data-scramble-resized')).toBeNull()

    localStorage.setItem(
      CSTIMER_TRAINING_SCRAMBLE_HEIGHT_STORAGE_KEY,
      JSON.stringify({ height: 220, baseHeight: 140 }),
    )
    rerender(
      <div className="workspace is-cstimer" data-testid="ws">
        <section className="panel scramble-panel training-scramble" data-testid="panel">
          <ScrambleHeightHandle
            key="training"
            locked={false}
            storageKey={CSTIMER_TRAINING_SCRAMBLE_HEIGHT_STORAGE_KEY}
            minHeight={TRAINING_SCRAMBLE_HEIGHT_MIN}
            label="Resize Setup panel"
          />
        </section>
      </div>,
    )
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('220px')
    expect(panel.getAttribute('data-scramble-resized')).toBe('true')

    unmount()
    expect(panel.style.getPropertyValue('--scramble-height')).toBe('')
    expect(panel.getAttribute('data-scramble-resized')).toBeNull()
  })

  it('fits a resized Separate or Merged scramble and refits when the scramble changes', async () => {
    localStorage.setItem(INLINE_SCRAMBLE_HEIGHT.storageKey, JSON.stringify({ height: 120, baseHeight: 60 }))
    const tree = (scramble: string) => (
      <div className="workspace">
        <section className="panel scramble-panel timer-scramble" data-testid="panel">
          <div className="scramble-body" data-testid="body"><p className="scramble-text">{scramble}</p></div>
          <ScrambleHeightHandle locked={false} {...INLINE_SCRAMBLE_HEIGHT} />
        </section>
      </div>
    )
    // Ten characters fit the 120 px panel at scale 2; twenty fit at scale 1.
    const scrollHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')!
    const clientHeight = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight')!
    Object.defineProperty(Element.prototype, 'clientHeight', {
      configurable: true, get(this: Element) { return /^scramble-(body|text)$/.test(this.className) ? 100 : 0 },
    })
    Object.defineProperty(Element.prototype, 'scrollHeight', {
      configurable: true,
      get(this: Element) {
        const scale = Number(this.closest<HTMLElement>('.scramble-panel')?.style.getPropertyValue('--scramble-scale'))
        return (this.textContent ?? '').length * scale * 5
      },
    })
    try {
      const { rerender } = render(tree('R'.repeat(10)))
      const scale = () => Number(screen.getByTestId('panel').style.getPropertyValue('--scramble-scale'))
      expect(scale()).toBe(2)
      rerender(tree('R'.repeat(20)))
      await waitFor(() => expect(scale()).toBeLessThanOrEqual(1))
      expect(scale()).toBeGreaterThan(0.98)
      rerender(tree('R'.repeat(10)))
      await waitFor(() => expect(scale()).toBe(2))
    } finally {
      Object.defineProperty(Element.prototype, 'scrollHeight', scrollHeight)
      Object.defineProperty(Element.prototype, 'clientHeight', clientHeight)
    }
  })
})
