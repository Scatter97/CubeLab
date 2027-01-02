import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CURRENT_TOOL_STORAGE_KEY,
  TOOL_PANEL_LAYOUT_STORAGE_KEY,
  TOOL_PANEL_OPEN_STORAGE_KEY,
  applyPresentation,
  capturePresentation,
  emptyPresentation,
} from '../lib/presentationBackup'
import { beginSiteResetGate, resetSiteResetGateForTests } from '../lib/siteReset'
import { TOOL_OPTIONS } from '../lib/tools'
import { useToolPanels } from './useToolPanels'

describe('floating tool panels', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    cleanup()
    resetSiteResetGateForTests()
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('keeps the original selection and lets each slot close and reopen independently', () => {
    localStorage.setItem(CURRENT_TOOL_STORAGE_KEY, 'statistics')
    localStorage.setItem(TOOL_PANEL_OPEN_STORAGE_KEY, 'true')
    const { result, unmount } = renderHook(() => useToolPanels(true))
    expect(result.current.panels).toEqual([{ slot: 0, tool: 'statistics' }])
    act(() => result.current.add())
    act(() => result.current.select(1, 'metronome'))
    act(() => result.current.close(0))
    expect(result.current.panels).toEqual([{ slot: 1, tool: 'metronome' }])
    expect(localStorage.getItem(TOOL_PANEL_OPEN_STORAGE_KEY)).toBe('false')
    unmount()
    const again = renderHook(() => useToolPanels(true)).result
    expect(again.current.panels).toEqual([{ slot: 1, tool: 'metronome' }])
    act(() => again.current.add())
    expect(again.current.panels).toContainEqual({ slot: 0, tool: 'statistics' })
    act(() => again.current.select(0, 'timeTrend'))
    expect(localStorage.getItem(CURRENT_TOOL_STORAGE_KEY)).toBe('timeTrend')
  })

  it('never opens duplicate tools, even after a conflicting primary panel restore', () => {
    const { result } = renderHook(() => useToolPanels(true))
    for (let i = 0; i <= TOOL_OPTIONS.length; ++i) act(() => result.current.add())
    expect(result.current.allOpen).toBe(true)
    expect(result.current.panels.map(p => p.tool)).toEqual([
      ...TOOL_OPTIONS.map(t => t.id).filter(id => id !== 'seededScrambles'), 'seededScrambles',
    ])
    act(() => result.current.select(1, 'drawScramble'))
    expect(result.current.panels[1]?.tool).toBe('timeTrend')
    expect(capturePresentation(localStorage)).toMatchObject({
      ok: true, presentation: { ...emptyPresentation(), toolPanelOpen: true },
    })
    act(() => {
      expect(applyPresentation({ ...emptyPresentation(), toolPanelOpen: true, currentTool: 'timeTrend' })).toBe(true)
    })
    expect(result.current.panels[0]).toEqual({ slot: 0, tool: 'timeTrend' })
    expect(new Set(result.current.panels.map(p => p.tool)).size).toBe(result.current.panels.length)
  })

  it('keeps a blindfolded tool in its place but only shows it in a blindfolded session', () => {
    localStorage.setItem(CURRENT_TOOL_STORAGE_KEY, 'memoCheck')
    localStorage.setItem(TOOL_PANEL_OPEN_STORAGE_KEY, 'true')
    const { result, rerender } = renderHook(({ blind }) => useToolPanels(blind), { initialProps: { blind: false } })
    expect(result.current.panels).toEqual([])
    expect(result.current.openTools).toEqual([])
    for (let i = 0; i <= TOOL_OPTIONS.length; ++i) act(() => result.current.add())
    expect(result.current.panels.map(p => p.tool)).not.toContain('memoCheck')
    expect(result.current.panels).toHaveLength(TOOL_OPTIONS.length - 1)
    expect(result.current.allOpen).toBe(true)
    expect(localStorage.getItem(CURRENT_TOOL_STORAGE_KEY)).toBe('memoCheck')
    rerender({ blind: true })
    expect(result.current.panels[0]).toEqual({ slot: 0, tool: 'memoCheck' })
    expect(result.current.allOpen).toBe(true)
  })

  it('does not reopen a closed blindfolded tool in another session', () => {
    localStorage.setItem(CURRENT_TOOL_STORAGE_KEY, 'memoCheck')
    const { result } = renderHook(() => useToolPanels(false))
    act(() => result.current.add())
    expect(result.current.panels).toEqual([{ slot: 0, tool: 'drawScramble' }])
  })

  it('opens a chosen tool in the panel that last held it, or brings it forward', () => {
    const { result } = renderHook(() => useToolPanels(false))
    act(() => result.current.add())
    act(() => result.current.add())
    act(() => result.current.select(1, 'metronome'))
    act(() => result.current.close(1))
    act(() => result.current.close(0))
    act(() => result.current.open('metronome'))
    expect(result.current.panels).toEqual([{ slot: 1, tool: 'metronome' }])
    expect(localStorage.getItem(`${TOOL_PANEL_OPEN_STORAGE_KEY}:2`)).toBe('true')
    expect(localStorage.getItem(CURRENT_TOOL_STORAGE_KEY)).toBe('drawScramble')
    act(() => result.current.bringToFront(0))
    act(() => result.current.open('metronome'))
    expect(result.current.panels).toHaveLength(1)
    expect(result.current.front).toBe(1)
  })

  it('gives Alg Helper a place of its own in any panel', () => {
    const saved = { x: 500, y: 300, width: 220, height: 250 }, moved = { x: 40, y: 20, width: 300, height: 160 }
    localStorage.setItem(TOOL_PANEL_LAYOUT_STORAGE_KEY, JSON.stringify(saved))
    const { result, unmount } = renderHook(() => useToolPanels(false))
    act(() => result.current.add())
    expect(result.current.layouts[0]).toEqual(saved)
    act(() => result.current.select(0, 'algHelper'))
    expect(result.current.layouts[0]).toBeNull()
    act(() => result.current.place(0, moved, new Map([[0, moved]])))
    expect(result.current.layouts[0]).toEqual(moved)
    act(() => result.current.select(0, 'drawScramble'))
    expect(result.current.layouts[0]).toEqual(saved)
    expect(JSON.parse(localStorage.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY)!)).toEqual(saved)
    unmount()
    const again = renderHook(() => useToolPanels(false)).result
    act(() => again.current.add())
    act(() => again.current.select(1, 'algHelper'))
    expect(again.current.layouts[1]).toEqual(moved)
  })

  it('falls back for retired IDs and invalid visibility without writing on load', () => {
    localStorage.setItem(CURRENT_TOOL_STORAGE_KEY, 'battle')
    localStorage.setItem(TOOL_PANEL_OPEN_STORAGE_KEY, 'invalid')
    const { result } = renderHook(() => useToolPanels(true))
    expect(result.current.panels).toEqual([])
    expect(localStorage.getItem(CURRENT_TOOL_STORAGE_KEY)).toBe('battle')
    act(() => result.current.add())
    expect(result.current.panels).toEqual([{ slot: 0, tool: 'drawScramble' }])
  })

  it('keeps operating in memory when writes fail and blocks writes during a reset', () => {
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full') })
    const { result } = renderHook(() => useToolPanels(true))
    act(() => result.current.add())
    act(() => result.current.select(0, 'statistics'))
    expect(write).toHaveBeenCalled()
    write.mockClear()
    beginSiteResetGate()
    act(() => result.current.add())
    act(() => result.current.select(1, 'dailyStats'))
    act(() => result.current.close(0))
    expect(result.current.panels).toEqual([{ slot: 1, tool: 'dailyStats' }])
    expect(write).not.toHaveBeenCalled()
  })

  const area = { stage: { width: 500, height: 280 }, start: { x: 12, y: 12, width: 476, height: 256 }, phone: false }
  const layoutKey = 'cubelab:toolPanelLayout:v1'

  it('refuses a panel or a larger tool without room, and leaves the open ones alone', () => {
    const notify = vi.fn()
    const { result } = renderHook(() => useToolPanels(false, notify))
    result.current.areaRef.current = area
    act(() => result.current.add())
    act(() => result.current.add())
    act(() => result.current.add())
    const open = result.current.panels
    expect(open.length).toBeGreaterThanOrEqual(2)
    for (let i = 0; i < 3; ++i) act(() => result.current.add())
    const full = result.current.panels
    expect(notify).toHaveBeenLastCalledWith('No room for another tool panel. Close one or make the window larger.')
    expect(localStorage.getItem(`${TOOL_PANEL_OPEN_STORAGE_KEY}:${full.length + 1}`)).toBeNull()
    result.current.areaRef.current = { ...area, stage: { width: 330, height: 200 }, start: { x: 12, y: 12, width: 306, height: 176 } }
    act(() => result.current.select(0, 'crossSolver'))
    expect(result.current.panels).toEqual(full)
    expect(notify).toHaveBeenLastCalledWith('No room for Cross Solver. Close another tool panel or make the window larger.')
  })

  it('saves only the moved panel unless the others would shift', () => {
    localStorage.setItem(layoutKey, JSON.stringify({ x: 0, y: 0, width: 200, height: 200 }))
    const { result } = renderHook(() => useToolPanels(false))
    result.current.areaRef.current = { stage: { width: 1000, height: 700 }, start: { x: 12, y: 12, width: 976, height: 676 }, phone: false }
    act(() => result.current.add())
    act(() => result.current.add())
    const first = { x: 0, y: 0, width: 200, height: 200 }
    const start = { x: 12, y: 438, width: 220, height: 250 }
    const moved = { x: 300, y: 0, width: 200, height: 200 }
    act(() => result.current.place(0, moved, new Map([[0, first], [1, start]])))
    expect(JSON.parse(localStorage.getItem(layoutKey)!)).toEqual(moved)
    expect(localStorage.getItem(`${layoutKey}:2`)).toBeNull()
    // The second panel is on screen away from its start, so it is saved there.
    const aside = { ...start, x: 400 }
    act(() => result.current.place(0, first, new Map([[0, moved], [1, aside]])))
    expect(JSON.parse(localStorage.getItem(`${layoutKey}:2`)!)).toEqual(aside)
  })

  it('opens every tool and saves only the moved panel where panels may overlap', () => {
    const notify = vi.fn()
    const { result } = renderHook(() => useToolPanels(false, notify, true))
    result.current.areaRef.current = area
    for (let i = 0; i < TOOL_OPTIONS.length; ++i) act(() => result.current.add())
    expect(result.current.allOpen).toBe(true)
    act(() => result.current.close(0))
    act(() => result.current.open('crossSolver'))
    expect(notify).not.toHaveBeenCalled()
    const covering = { x: 20, y: 20, width: 220, height: 250 }
    act(() => result.current.place(1, covering, new Map(result.current.panels.map(({ slot }) =>
      [slot, { x: 0, y: 0, width: 200, height: 200 }]))))
    expect(JSON.parse(localStorage.getItem(`${layoutKey}:2`)!)).toEqual(covering)
    expect(localStorage.getItem(layoutKey)).toBeNull()
    expect(localStorage.getItem(`${layoutKey}:3`)).toBeNull()
  })
})
