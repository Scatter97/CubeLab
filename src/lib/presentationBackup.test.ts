import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  COMPUTER_PANELS_KEY,
  CURRENT_TOOL_STORAGE_KEY,
  TOOL_PANEL_LAYOUT_STORAGE_KEY,
  TOOL_PANEL_OPEN_STORAGE_KEY,
  TRAINING_RESULT_LAYOUT_KEY,
  applyPresentation,
  capturePresentation,
  emptyPresentation,
  isFullBackupPresentation,
} from './presentationBackup'
import type { StorageLike } from './storage'

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
  removeItem(key: string): void {
    this.values.delete(key)
  }
}

describe('retired tool selections', () => {
  it('backs up a device that still stores the removed Online Battle tool', () => {
    const storage = new MemoryStorage()
    storage.setItem(CURRENT_TOOL_STORAGE_KEY, 'battle')
    const captured = capturePresentation(storage)
    expect(captured).toMatchObject({
      ok: true,
      presentation: { currentTool: 'drawScramble' },
    })
  })

  it('still refuses an unknown stored tool', () => {
    const storage = new MemoryStorage()
    storage.setItem(CURRENT_TOOL_STORAGE_KEY, 'not-a-tool')
    expect(capturePresentation(storage).ok).toBe(false)
  })

  it('accepts an older backup that selected Online Battle and restores the default tool', () => {
    const presentation = { ...emptyPresentation(), currentTool: 'battle', toolPanelOpen: true }
    expect(isFullBackupPresentation(presentation)).toBe(true)
    if (!isFullBackupPresentation(presentation)) return
    const storage = new MemoryStorage()
    expect(applyPresentation(presentation, storage)).toBe(true)
    expect(storage.getItem(CURRENT_TOOL_STORAGE_KEY)).toBe('drawScramble')
  })

  it.each(['heatMap', 'scrambleSheet', 'crossSolver', 'seededScrambles', 'memoCheck', 'letterPairs', 'today', 'comment', 'tags', 'algHelper'])('carries the %s tool through a backup and restore', (tool) => {
    const source = new MemoryStorage()
    source.setItem(CURRENT_TOOL_STORAGE_KEY, tool)
    const captured = capturePresentation(source)
    expect(captured.ok).toBe(true)
    if (!captured.ok) return
    expect(isFullBackupPresentation(captured.presentation)).toBe(true)
    const target = new MemoryStorage()
    expect(applyPresentation(captured.presentation, target)).toBe(true)
    expect(target.getItem(CURRENT_TOOL_STORAGE_KEY)).toBe(tool)
  })

  it('rejects a backup with an unknown tool', () => {
    expect(
      isFullBackupPresentation({ ...emptyPresentation(), currentTool: 'not-a-tool' }),
    ).toBe(false)
  })
})

describe('tool panels on a phone', () => {
  const PHONE = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
  const asPhone = () => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(PHONE)
  const asComputer = () => vi.restoreAllMocks()
  const computer = {
    currentTool: 'statistics' as const,
    toolPanelOpen: true,
    toolPanelLayout: { x: 900, y: 20, width: 320, height: 300 },
    trainingLastResultLayout: { x: 700, y: 40, width: 260, height: 240 },
  }
  const backup = { ...emptyPresentation(), ...computer, drawScrambleMode: '3d' as const, showUpcomingCase: false }
  const capture = (storage: StorageLike) => {
    const captured = capturePresentation(storage)
    if (!captured.ok) throw new Error(captured.error)
    return captured.presentation
  }

  afterEach(asComputer)

  it('leaves a phone without panels as it was, and restores everything else', () => {
    asPhone()
    const phone = new MemoryStorage()
    expect(applyPresentation(backup, phone)).toBe(true)
    for (const key of [
      CURRENT_TOOL_STORAGE_KEY, TOOL_PANEL_OPEN_STORAGE_KEY, TOOL_PANEL_LAYOUT_STORAGE_KEY, TRAINING_RESULT_LAYOUT_KEY,
    ]) expect(phone.getItem(key)).toBeNull()
    expect(capture(phone)).toMatchObject({ drawScrambleMode: '3d', showUpcomingCase: false })
  })

  it('keeps the panel a phone has open, and carries the computer panels to the next computer', () => {
    asPhone()
    const phone = new MemoryStorage()
    phone.setItem(CURRENT_TOOL_STORAGE_KEY, 'metronome')
    phone.setItem(TOOL_PANEL_OPEN_STORAGE_KEY, 'true')
    phone.setItem(TOOL_PANEL_LAYOUT_STORAGE_KEY, '{"x":5,"y":6,"width":200,"height":220}')
    expect(applyPresentation(backup, phone)).toBe(true)
    expect(phone.getItem(CURRENT_TOOL_STORAGE_KEY)).toBe('metronome')
    expect(phone.getItem(TOOL_PANEL_OPEN_STORAGE_KEY)).toBe('true')
    expect(phone.getItem(TOOL_PANEL_LAYOUT_STORAGE_KEY)).toBe('{"x":5,"y":6,"width":200,"height":220}')

    const fromPhone = capture(phone)
    expect(fromPhone).toMatchObject(computer)
    asComputer()
    const other = new MemoryStorage()
    expect(applyPresentation(fromPhone, other)).toBe(true)
    expect(capture(other)).toMatchObject(computer)
    expect(other.getItem(COMPUTER_PANELS_KEY)).toBeNull()
  })

  it('does not close or move the panels of a computer when the phone never had them', () => {
    asPhone()
    const phone = new MemoryStorage()
    phone.setItem(CURRENT_TOOL_STORAGE_KEY, 'metronome')
    phone.setItem(TOOL_PANEL_OPEN_STORAGE_KEY, 'true')
    const fromPhone = capture(phone)
    expect(fromPhone).toEqual(emptyPresentation())
    asComputer()
    const desk = new MemoryStorage()
    applyPresentation(backup, desk)
    expect(applyPresentation(fromPhone, desk)).toBe(true)
    expect(capture(desk)).toMatchObject(computer)
  })

  it('keeps the computer panels when the phone restores a backup without any', () => {
    asPhone()
    const phone = new MemoryStorage()
    applyPresentation(backup, phone)
    applyPresentation(emptyPresentation(), phone)
    expect(capture(phone)).toMatchObject(computer)
  })

  it.each(['{', '[]', '{"currentTool":"unknown"}'])('still backs up a phone whose kept copy is damaged: %s', (raw) => {
    asPhone()
    const phone = new MemoryStorage()
    phone.setItem(COMPUTER_PANELS_KEY, raw)
    expect(capture(phone)).toEqual(emptyPresentation())
  })

  it('closes the panel of a computer when the backup had moved it and closed it', () => {
    const desk = new MemoryStorage()
    desk.setItem(TOOL_PANEL_OPEN_STORAGE_KEY, 'true')
    applyPresentation({ ...backup, toolPanelOpen: false }, desk)
    expect(desk.getItem(TOOL_PANEL_OPEN_STORAGE_KEY)).toBe('false')
  })
})
