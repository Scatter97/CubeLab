import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CURRENT_TOOL_STORAGE_KEY,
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
})
