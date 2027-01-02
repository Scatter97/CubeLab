import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TimesWidthHandle } from './TimesWidthHandle'
import { readPanelSize } from '../lib/panelSizes'

const SHARED_KEY = 'cubelab:cstimer-times-width:v1'
const SCOPE = 'cstimer:a'
const savedWidth = () => readPanelSize(SCOPE, 'times')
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
  const view = render(<div className="workspace is-cstimer" data-testid="ws"><TimesWidthHandle scope={SCOPE} locked={locked} /></div>)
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
    expect(savedWidth()).toBeUndefined()

    moveWithoutRender(handle, 2000)
    expect(workspace.style.getPropertyValue('--tray')).toBe('560px')

    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 380 })
    expect(handle).not.toHaveClass('resizing')
    expect(workspace.style.getPropertyValue('--tray')).toBe('376px')
    expect(handle).toHaveAttribute('aria-valuenow', '376')
    expect(savedWidth()).toBe(376)
  })

  it('ignores moves from another pointer', () => {
    const { workspace, handle } = renderInWorkspace()
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    moveWithoutRender(handle, 400, 2)
    expect(workspace.style.getPropertyValue('--tray')).toBe('296px')
  })

  it.each(['pointerCancel', 'lostPointerCapture'] as const)('restores the saved width without saving after %s', (type) => {
    localStorage.setItem(SHARED_KEY, '320')
    const { workspace, handle } = renderInWorkspace()
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    moveWithoutRender(handle, 400)
    expect(workspace.style.getPropertyValue('--tray')).toBe('420px')

    fireEvent[type](handle, { pointerId: 1 })
    expect(handle).not.toHaveClass('resizing')
    expect(workspace.style.getPropertyValue('--tray')).toBe('320px')
    expect(handle).toHaveAttribute('aria-valuenow', '320')
    expect(savedWidth()).toBeUndefined()
    expect(localStorage.getItem(SHARED_KEY)).toBe('320')
  })

  it('keeps keyboard resizing, double-click reset and the locked state', () => {
    const { workspace, handle, rerender } = renderInWorkspace()
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(workspace.style.getPropertyValue('--tray')).toBe('304px')
    expect(handle).toHaveAttribute('aria-valuenow', '304')
    expect(savedWidth()).toBe(304)
    fireEvent.keyDown(handle, { key: 'End' })
    expect(workspace.style.getPropertyValue('--tray')).toBe('560px')
    fireEvent.doubleClick(handle)
    expect(workspace.style.getPropertyValue('--tray')).toBe('296px')

    rerender(<div className="workspace is-cstimer" data-testid="ws"><TimesWidthHandle scope={SCOPE} locked /></div>)
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    moveWithoutRender(handle, 400)
    expect(handle).not.toHaveClass('resizing')
    expect(workspace.style.getPropertyValue('--tray')).toBe('296px')
  })

  it('restores each scope to its own width', () => {
    const tree = (scope: string) => (
      <div className="workspace is-cstimer" data-testid="ws"><TimesWidthHandle key={scope} scope={scope} locked={false} /></div>
    )
    const { rerender } = render(tree('cstimer:a'))
    const width = () => screen.getByTestId('ws').style.getPropertyValue('--tray')
    fireEvent.keyDown(screen.getByRole('separator'), { key: 'ArrowLeft' })
    expect(width()).toBe('288px')
    rerender(tree('cstimer:b'))
    expect(width()).toBe('296px')
    rerender(tree('cstimer:a'))
    expect(width()).toBe('288px')
  })

  it('removes the width from the workspace on unmount', () => {
    const { workspace, unmount } = renderInWorkspace()
    unmount()
    expect(workspace.style.getPropertyValue('--tray')).toBe('')
  })
})

describe('TimesWidthHandle beside the timer', () => {
  const GRID_SCOPE = 'separate:a'
  function renderGrid(smallWindow = false) {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: smallWindow && query === '(max-width: 1120px)' }))
    render(<div className="workspace" data-testid="ws"><TimesWidthHandle grid scope={GRID_SCOPE} locked={false} /></div>)
    const workspace = screen.getByTestId('ws')
    Object.defineProperty(workspace, 'clientWidth', { configurable: true, value: 1440 })
    act(() => { for (const update of observed) update() })
    return { workspace, handle: screen.getByRole('separator'), width: () => workspace.style.getPropertyValue('--tray') }
  }

  it('starts from the layout default, not the shared csTimer width', () => {
    localStorage.setItem(SHARED_KEY, '400')
    const { workspace, handle, width } = renderGrid()
    expect(width()).toBe('296px')
    expect(workspace).not.toHaveAttribute('data-times-widened')
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(width()).toBe('304px')
    expect(workspace).toHaveAttribute('data-times-widened')
    expect(readPanelSize(GRID_SCOPE, 'times')).toBe(304)
    expect(localStorage.getItem(SHARED_KEY)).toBe('400')
  })

  it.each([[false, '296px'], [true, '270px']])('resets to the default of the window size (small: %s)', (small, initial) => {
    const { workspace, handle, width } = renderGrid(small)
    expect(width()).toBe(initial)
    fireEvent.keyDown(handle, { key: 'End' })
    expect(width()).toBe('560px')
    fireEvent.doubleClick(handle)
    expect(width()).toBe(initial)
    expect(workspace).not.toHaveAttribute('data-times-widened')
    // No width is stored, so a later window size still gets its own default.
    expect(readPanelSize(GRID_SCOPE, 'times')).toBeNull()
  })

  it('leaves the csTimer clock alone', () => {
    const { workspace, handle } = renderInWorkspace()
    fireEvent.keyDown(handle, { key: 'End' })
    expect(workspace).not.toHaveAttribute('data-times-widened')
  })
})

describe('TimesWidthHandle text pinning', () => {
  // The side column's container-scaled text, sized as the browser would at rest.
  // StatisticsPanel's hidden measuring copy is narrower than the visible table.
  function renderWithPanels() {
    const view = render(
      <div className="workspace is-cstimer" data-testid="ws">
        <TimesWidthHandle scope={SCOPE} locked={false} />
        <aside className="side-column" data-testid="side">
          <div className="stats-panel-measure"><div className="stats-table-scroll" data-testid="measure"><table className="stats-table" style={{ fontSize: '11.97px' }} /></div></div>
          <div className="stats-scroll"><div className="stats-table-scroll" data-testid="stats"><table className="stats-table" style={{ fontSize: '12.06px' }} /></div></div>
          <section className="history-panel" data-compact="true" data-testid="history">
            <span className="solve-table-summary" style={{ fontSize: '18.228px' }} />
            <div className="solve-table-head" style={{ fontSize: '15.141px' }} />
          </section>
        </aside>
      </div>,
    )
    const handle = screen.getByRole('separator', { name: 'Resize Sessions, Statistics and Solves' })
    const captured = new Set<number>()
    handle.setPointerCapture = (id: number) => { captured.add(id) }
    handle.hasPointerCapture = (id: number) => captured.has(id)
    handle.releasePointerCapture = (id: number) => { captured.delete(id) }
    return { ...view, side: screen.getByTestId('side'), handle }
  }
  const pins = (side: HTMLElement) => ({
    pinned: side.hasAttribute('data-text-pinned'),
    measure: screen.getByTestId('measure').style.getPropertyValue('--pin-stats-font'),
    stats: screen.getByTestId('stats').style.getPropertyValue('--pin-stats-font'),
    solve: screen.getByTestId('history').style.getPropertyValue('--pin-solve-font'),
    summary: screen.getByTestId('history').style.getPropertyValue('--pin-solve-summary-font'),
  })
  const released = { pinned: false, measure: '', stats: '', solve: '', summary: '' }
  const held = { pinned: true, measure: '11.97px', stats: '12.06px', solve: '15.141px', summary: '18.228px' }

  it('keeps each container at its drag-start text size and releases it on drop', () => {
    const { side, handle } = renderWithPanels()
    expect(pins(side)).toEqual(released)
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    expect(pins(side)).toEqual(held)
    moveWithoutRender(handle, 360)
    expect(pins(side)).toEqual(held)
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 360 })
    expect(pins(side)).toEqual(released)
  })

  it('tells the statistics tables how much room a narrower column leaves', () => {
    const { handle } = renderWithPanels()
    const room = (id: string) => screen.getByTestId(id).style.getPropertyValue('--stats-room')
    Object.defineProperty(screen.getByTestId('measure'), 'clientWidth', { configurable: true, value: 266 })
    Object.defineProperty(screen.getByTestId('stats'), 'clientWidth', { configurable: true, value: 268 })
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    moveWithoutRender(handle, 280)
    expect([room('measure'), room('stats')]).toEqual(['246px', '248px'])
    moveWithoutRender(handle, 340)
    expect([room('measure'), room('stats')]).toEqual(['266px', '268px'])
    fireEvent.pointerUp(handle, { pointerId: 1, clientX: 340 })
    expect([room('measure'), room('stats')]).toEqual(['', ''])
  })

  it.each(['pointerCancel', 'lostPointerCapture'] as const)('releases the text sizes after %s', (type) => {
    const { side, handle } = renderWithPanels()
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    expect(pins(side)).toEqual(held)
    fireEvent[type](handle, { pointerId: 1 })
    expect(pins(side)).toEqual(released)
  })

  it('releases the text sizes when the handle unmounts mid-drag', () => {
    const { side, handle, unmount } = renderWithPanels()
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    const history = screen.getByTestId('history')
    unmount()
    expect(side.hasAttribute('data-text-pinned')).toBe(false)
    expect(history.style.getPropertyValue('--pin-solve-font')).toBe('')
  })

  it('pins only the text a panel shows, and not for keyboard resizing', () => {
    const { side, handle } = renderWithPanels()
    screen.getByTestId('history').querySelector('.solve-table-summary')!.remove()
    fireEvent.keyDown(handle, { key: 'ArrowRight' })
    expect(pins(side)).toEqual(released)
    fireEvent.pointerDown(handle, { pointerId: 1, button: 0, clientX: 300 })
    expect(pins(side)).toEqual({ ...held, summary: '' })
  })
})
