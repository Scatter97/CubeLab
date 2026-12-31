import { openSelect } from '../test/select'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOOL_PANEL_LAYOUT_STORAGE_KEY } from '../hooks/useToolPanelLayout'
import * as cubeNet from '../lib/cubeNet'
import { ToolPanel } from './ToolPanel'

const baseProps = {
  scramble: "R U R' U' F2 D L2 B' R2 U2",
  event: '333' as const,
  mode: 'net' as const,
  activeTool: 'drawScramble' as const,
  onSelectTool: vi.fn(),
}

function fakeStage(element: HTMLElement, width: number, height: number) {
  Object.defineProperty(element, 'clientWidth', {
    configurable: true,
    value: width,
  })
  Object.defineProperty(element, 'clientHeight', {
    configurable: true,
    value: height,
  })
}

function dragPointer(
  handle: HTMLElement,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  fireEvent.pointerDown(handle, {
    pointerId: 1,
    pointerType: 'mouse',
    button: 0,
    clientX: from.x,
    clientY: from.y,
  })
  fireEvent.pointerMove(handle, {
    pointerId: 1,
    clientX: to.x,
    clientY: to.y,
  })
  fireEvent.pointerUp(handle, { pointerId: 1, clientX: to.x, clientY: to.y })
}

beforeEach(() => {
  localStorage.clear()
})

describe('ToolPanel', () => {
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('draws the current scramble and shows the selected tool in the footer', () => {
    render(<ToolPanel {...baseProps} />)

    expect(screen.getByTestId('tool-panel')).toHaveAttribute(
      'data-tool',
      'drawScramble',
    )
    expect(screen.getByTestId('scramble-net')).toBeInTheDocument()
    expect(screen.getByTestId('tool-select-button')).toHaveAccessibleName(
      'Function: Draw Scramble',
    )
  })

  it.each([
    ['333', true], ['333oh', true], ['333bf', true], ['333fm', true],
    ['222', false], ['333mbf', false], ['r3', false], ['misc', false],
  ] as const)('opens the cross solver for %s only when it has one 3×3 scramble', (event, supported) => {
    render(<ToolPanel {...baseProps} event={event} activeTool="crossSolver" />)
    const note = screen.queryByText('The cross solver works with single 3×3 scrambles.')
    expect(note === null).toBe(supported)
  })

  it('lists Memo Check only in blindfolded sessions', () => {
    const names = () => {
      if (!screen.queryByTestId('tool-select-menu')) openSelect(screen.getByTestId('tool-select-button'))
      return screen.getAllByRole('menuitemradio').map((item) => item.textContent)
    }
    const { unmount } = render(<ToolPanel {...baseProps} />)
    expect(names()).toContain('Letter Pairs')
    expect(names().some((name) => name?.includes('Memo Check'))).toBe(false)
    unmount()
    for (const event of ['333bf', '444bf', '555bf', '333mbf'] as const) {
      const panel = render(<ToolPanel {...baseProps} event={event} />)
      expect(names()).toContain('Memo Check')
      panel.unmount()
    }
  })

  it('closes from the header without dragging or resizing', () => {
    const onClose = vi.fn()
    const { container } = render(<ToolPanel {...baseProps} onClose={onClose} />)
    fakeStage(container, 800, 500)
    const button = screen.getByRole('button', { name: 'Close Draw Scramble tool panel' })
    fireEvent.pointerDown(button.querySelector('svg')!, { pointerId: 1, button: 0 })
    expect(screen.getByTestId('tool-panel')).not.toHaveAttribute('data-interaction')
    fireEvent.click(button)
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY)).toBeNull()
  })

  it('shows the latest solve in Confirm Time', () => {
    render(
      <ToolPanel
        {...baseProps}
        activeTool="confirmTime"
        solves={[
          {
            id: 'latest-solve',
            event: '333',
            rawMs: 12_340,
            penalty: 'none',
            scramble: 'R U',
            comment: '',
            createdAt: Date.now(),
          },
        ]}
      />,
    )

    expect(
      screen.getByRole('group', { name: 'Result of the latest solve, 12.34' }),
    ).toBeInTheDocument()
  })

  it('opens the Function menu with only functional tools', () => {
    render(<ToolPanel {...baseProps} />)

    openSelect(screen.getByTestId('tool-select-button'))
    const menu = screen.getByTestId('tool-select-menu')
    expect(menu).toHaveAttribute('aria-label', 'Function')

    const options = screen.getAllByRole('menuitemradio')
    expect(options).toHaveLength(15)
    expect(options.map((o) => o.textContent?.trim())).toContain('Draw Scramble')
    expect(options.map((o) => o.textContent?.trim())).toContain('Time Trend')
    expect(options.map((o) => o.textContent?.trim())).toContain('Metronome')
    expect(screen.queryByRole('menuitemradio', { name: 'Online Battle' })).toBeNull()
    expect(
      screen.getByRole('menuitemradio', { name: 'Draw Scramble' }),
    ).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('menuitemradio', { name: 'None' })).toBeNull()
  })

  it('selects a tool without closing the panel', () => {
    const onSelectTool = vi.fn()
    render(<ToolPanel {...baseProps} onSelectTool={onSelectTool} />)

    openSelect(screen.getByTestId('tool-select-button'))
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Draw Scramble' }))

    expect(onSelectTool).toHaveBeenCalledWith('drawScramble')
    expect(screen.queryByTestId('tool-select-menu')).not.toBeInTheDocument()
    expect(screen.getByTestId('tool-panel')).toBeInTheDocument()
  })

  it('closes the Function menu with Escape and restores focus', async () => {
    render(<ToolPanel {...baseProps} />)
    const button = screen.getByTestId('tool-select-button')
    openSelect(button)
    expect(screen.getByTestId('tool-select-menu')).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('tool-select-menu')).not.toBeInTheDocument()
    await waitFor(() => expect(button).toHaveFocus())
  })

  it('reports an unparseable scramble without crashing', () => {
    render(<ToolPanel {...baseProps} scramble="not a scramble" />)

    expect(screen.getByRole('alert')).toHaveTextContent(
      'This scramble cannot be drawn.',
    )
  })

  it('redraws when the session event changes', () => {
    const { rerender } = render(<ToolPanel {...baseProps} />)
    expect(screen.getByTestId('scramble-net')).toHaveAttribute('data-size', '3')

    rerender(<ToolPanel {...baseProps} event="222" />)
    expect(screen.getByTestId('scramble-net')).toHaveAttribute('data-size', '2')
    expect(screen.getByTestId('scramble-net').querySelectorAll('[data-sticker]')).toHaveLength(24)
  })

  it('builds the 2D net only for the visible net view and reuses it', () => {
    const rebuild = vi.spyOn(cubeNet, 'cubeNetForScramble')
    const { rerender } = render(<ToolPanel {...baseProps} mode="3d" />)
    expect(rebuild).not.toHaveBeenCalled()

    rerender(<ToolPanel {...baseProps} activeTool="timeTrend" />)
    expect(rebuild).not.toHaveBeenCalled()

    rerender(<ToolPanel {...baseProps} mode="net" />)
    expect(rebuild).toHaveBeenCalledTimes(1)
    expect(rebuild).toHaveBeenLastCalledWith(baseProps.scramble, 3)

    rerender(<ToolPanel {...baseProps} mode="net" />)
    expect(rebuild).toHaveBeenCalledTimes(1)

    rerender(<ToolPanel {...baseProps} mode="net" scramble="R U" />)
    expect(rebuild).toHaveBeenCalledTimes(2)
    expect(rebuild).toHaveBeenLastCalledWith('R U', 3)
  })

  it('shows an honest 2D unavailable state for puzzles without a net', () => {
    const cases = [
      ['pyram', 'Pyraminx'],
      ['skewb', 'Skewb'],
      ['sq1', 'Square-1'],
      ['clock', 'Clock'],
      ['minx', 'Megaminx'],
    ] as const

    for (const [event, label] of cases) {
      const { unmount } = render(
        <ToolPanel {...baseProps} event={event} scramble="U R L B" />,
      )
      expect(screen.queryByTestId('scramble-net')).toBeNull()
      expect(screen.getByTestId('draw-scramble-unavailable')).toHaveTextContent(
        `2D net is not available for ${label}`,
      )
      expect(screen.getByTestId('tool-panel')).toHaveAttribute(
        'data-tool',
        'drawScramble',
      )
      unmount()
    }
  })

  it('draws the FTO net and reports scrambles it cannot parse', () => {
    const { rerender } = render(<ToolPanel {...baseProps} event="fto" scramble="U BL' BR R" />)
    const net = screen.getByTestId('scramble-net')
    expect(net).toHaveAttribute('data-puzzle', 'fto')
    expect(net.querySelectorAll('[data-sticker]')).toHaveLength(72)
    expect(screen.queryByTestId('draw-scramble-unavailable')).toBeNull()

    rerender(<ToolPanel {...baseProps} event="fto" scramble="U Rw" />)
    expect(screen.getByRole('alert')).toHaveTextContent('This scramble cannot be drawn.')
    rerender(<ToolPanel {...baseProps} event="fto" scramble={null} />)
    expect(screen.getByText('Preparing scramble…')).toBeInTheDocument()
  })

  it('draws an MBLD scramble one cube at a time and restarts with each scramble', () => {
    const { rerender } = render(<ToolPanel {...baseProps} event="333mbf" scramble={'1) x\n2) y\n3) R'} />)
    const front = () => screen.getByTestId('scramble-net').querySelector('[data-face="F"] [data-sticker]')?.getAttribute('data-sticker')
    const picker = screen.getByRole('group', { name: 'Cube to draw' })
    expect(picker).toHaveTextContent('Cube 1 of 3')
    expect(screen.getByRole('button', { name: 'Previous cube' })).toBeDisabled()
    expect(front()).toBe('D')
    fireEvent.click(screen.getByRole('button', { name: 'Next cube' }))
    expect(picker).toHaveTextContent('Cube 2 of 3')
    expect(front()).toBe('R')
    fireEvent.click(screen.getByRole('button', { name: 'Next cube' }))
    expect(screen.getByRole('button', { name: 'Next cube' })).toBeDisabled()

    rerender(<ToolPanel {...baseProps} event="333mbf" scramble={'1) y2\n2) R'} />)
    expect(screen.getByRole('group', { name: 'Cube to draw' })).toHaveTextContent('Cube 1 of 2')
    expect(front()).toBe('B')
    rerender(<ToolPanel {...baseProps} event="333bf" scramble="R Uw" />)
    expect(screen.queryByRole('group', { name: 'Cube to draw' })).toBeNull()
  })

  it('shows that a non-cube 2D net is unavailable while its scramble is loading', () => {
    render(<ToolPanel {...baseProps} event="clock" scramble={null} />)
    expect(screen.getByTestId('draw-scramble-unavailable')).toHaveTextContent('Clock')
  })

  it('drags from the header handle and persists the layout when released', () => {
    const { container } = render(<ToolPanel {...baseProps} />)
    const stage = container
    fakeStage(stage, 420, 520)
    const panel = screen.getByTestId('tool-panel')
    const handle = screen.getByTestId('tool-panel-drag-handle')

    fireEvent.pointerDown(handle, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 100,
      clientY: 100,
    })
    expect(panel).toHaveAttribute('data-interaction', 'drag')

    fireEvent.pointerMove(handle, {
      pointerId: 1,
      clientX: 140,
      clientY: 160,
    })
    expect(panel.style.left).toBe('40px')
    expect(panel.style.top).toBe('60px')
    // Nothing is written mid-drag.
    expect(localStorage.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY)).toBeNull()

    fireEvent.pointerUp(handle, {
      pointerId: 1,
      clientX: 140,
      clientY: 160,
    })

    // Releasing ends the gesture without moving the panel again.
    expect(panel).not.toHaveAttribute('data-interaction')
    expect(panel.style.left).toBe('40px')
    expect(panel.style.top).toBe('60px')
    expect(
      JSON.parse(localStorage.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY) ?? '{}'),
    ).toMatchObject({ x: 40, y: 60 })
  })

  it('leaves a panel released over the timer where it was dropped', () => {
    localStorage.setItem(
      TOOL_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ x: 40, y: 30, width: 220, height: 240 }),
    )
    const { container } = render(<ToolPanel {...baseProps} />)
    fakeStage(container, 800, 500)
    Object.defineProperty(container, 'offsetWidth', { configurable: true, value: 800 })
    const timer = document.createElement('div')
    timer.dataset.testid = 'timer-display'
    container.appendChild(timer)
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue({
      left: 0, top: 0, width: 800, height: 500,
    } as DOMRect)
    vi.spyOn(timer, 'getBoundingClientRect').mockReturnValue({
      left: 300, top: 150, width: 200, height: 120,
    } as DOMRect)
    fireEvent(window, new Event('resize'))

    dragPointer(screen.getByTestId('tool-panel-drag-handle'), { x: 50, y: 40 }, { x: 330, y: 180 })
    fireEvent(window, new Event('resize'))

    const panel = screen.getByTestId('tool-panel')
    expect(panel.style.left).toBe('320px')
    expect(panel.style.top).toBe('170px')
    expect(
      JSON.parse(localStorage.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY) ?? '{}'),
    ).toEqual({ x: 320, y: 170, width: 220, height: 240 })
  })

  it('clamps a dragged panel inside the timer stage', () => {
    const { container } = render(<ToolPanel {...baseProps} />)
    fakeStage(container, 400, 400)
    const panel = screen.getByTestId('tool-panel')
    const handle = screen.getByTestId('tool-panel-drag-handle')

    dragPointer(handle, { x: 10, y: 10 }, { x: 900, y: 900 })

    const left = Number.parseInt(panel.style.left, 10)
    const top = Number.parseInt(panel.style.top, 10)
    const width = Number.parseInt(panel.style.width, 10)
    const height = Number.parseInt(panel.style.height, 10)
    expect(left).toBeGreaterThanOrEqual(0)
    expect(top).toBeGreaterThanOrEqual(0)
    expect(left + width).toBeLessThanOrEqual(400)
    expect(top + height).toBeLessThanOrEqual(400)
  })

  it('resizes a left-side panel from the top right and saves its bottom-left anchor', () => {
    localStorage.setItem(
      TOOL_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ x: 100, y: 100, width: 220, height: 250 }),
    )
    const { container } = render(<ToolPanel {...baseProps} />)
    fakeStage(container, 600, 600)
    const panel = screen.getByTestId('tool-panel')
    const resizeHandle = screen.getByTestId('tool-panel-resize-handle')

    fireEvent(window, new Event('resize'))
    expect(panel).toHaveAttribute('data-resize-edge', 'right')
    dragPointer(resizeHandle, { x: 320, y: 100 }, { x: 360, y: 60 })

    expect(panel.style.left).toBe('100px')
    expect(panel.style.top).toBe('60px')
    expect(panel.style.width).toBe('260px')
    expect(panel.style.height).toBe('290px')
    expect(panel).not.toHaveAttribute('data-interaction')
    expect(
      JSON.parse(localStorage.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY) ?? '{}'),
    ).toMatchObject({
      x: 100,
      y: 60,
      width: 260,
      height: 290,
    })
  })

  it('locks the handle during a resize across the midpoint and switches on release', () => {
    localStorage.setItem(TOOL_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ x: 180, y: 100, width: 220, height: 250 }))
    const { container } = render(<ToolPanel {...baseProps} />)
    fakeStage(container, 600, 600)
    fireEvent(window, new Event('resize'))
    const panel = screen.getByTestId('tool-panel')
    const handle = screen.getByTestId('tool-panel-resize-handle')
    const pointer = { pointerId: 1, pointerType: 'mouse', button: 0, clientY: 100 }
    fireEvent.pointerDown(handle, { ...pointer, clientX: 400 })
    fireEvent.pointerMove(handle, { ...pointer, clientX: 450 })
    expect(panel).toHaveAttribute('data-resize-edge', 'right')
    fireEvent.pointerMove(handle, { ...pointer, clientX: 480 })
    expect(panel.style.width).toBe('300px')
    expect(panel.style.left).toBe('180px')
    fireEvent.pointerUp(handle, { ...pointer, clientX: 480 })
    expect(panel).toHaveAttribute('data-resize-edge', 'left')
  })

  it('reflows content while resizing, before the pointer is released', () => {
    localStorage.setItem(
      TOOL_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ x: 100, y: 100, width: 220, height: 250 }),
    )
    const { container } = render(<ToolPanel {...baseProps} />)
    fakeStage(container, 400, 600)
    fireEvent(window, new Event('resize'))
    const panel = screen.getByTestId('tool-panel')
    const handle = screen.getByTestId('tool-panel-resize-handle')

    fireEvent.pointerDown(handle, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 0,
      clientX: 100,
      clientY: 100,
    })
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      clientX: 80,
      clientY: 80,
    })

    expect(panel).toHaveAttribute('data-interaction', 'resize')
    expect(panel).toHaveClass('is-live-resize')
    expect(panel.style.left).toBe('80px')
    expect(panel.style.top).toBe('80px')
    expect(panel.style.width).toBe('240px')
    expect(panel.style.height).toBe('270px')

    fireEvent.pointerUp(handle, {
      pointerId: 1,
      clientX: 80,
      clientY: 80,
    })
    expect(panel.style.left).toBe('80px')
    expect(panel.style.top).toBe('80px')
    expect(panel.style.width).toBe('240px')
    expect(panel.style.height).toBe('270px')
    expect(
      JSON.parse(localStorage.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY) ?? '{}'),
    ).toMatchObject({
      x: 80,
      y: 80,
      width: 240,
      height: 270,
    })
  })

  it('restores a persisted layout on mount', () => {
    localStorage.setItem(
      TOOL_PANEL_LAYOUT_STORAGE_KEY,
      JSON.stringify({ x: 24, y: 32, width: 210, height: 240 }),
    )
    const { container } = render(<ToolPanel {...baseProps} />)
    fakeStage(container, 420, 520)

    const panel = screen.getByTestId('tool-panel')
    expect(panel.style.left).toBe('24px')
    expect(panel.style.top).toBe('32px')
    expect(panel.style.width).toBe('210px')
    expect(panel.style.height).toBe('240px')
  })

  it('does not drag when a non-primary mouse button is pressed', () => {
    const { container } = render(<ToolPanel {...baseProps} />)
    fakeStage(container, 420, 520)
    const panel = screen.getByTestId('tool-panel')
    const handle = screen.getByTestId('tool-panel-drag-handle')

    fireEvent.pointerDown(handle, {
      pointerId: 1,
      pointerType: 'mouse',
      button: 2,
      clientX: 10,
      clientY: 10,
    })

    expect(panel).not.toHaveAttribute('data-interaction')
    expect(localStorage.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY)).toBeNull()
  })
})
