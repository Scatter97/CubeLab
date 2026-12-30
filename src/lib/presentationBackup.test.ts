import { describe, expect, it } from 'vitest'

import {
  CURRENT_TOOL_STORAGE_KEY,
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
    const presentation = { ...emptyPresentation(), currentTool: 'battle' }
    expect(isFullBackupPresentation(presentation)).toBe(true)
    if (!isFullBackupPresentation(presentation)) return
    const storage = new MemoryStorage()
    expect(applyPresentation(presentation, storage)).toBe(true)
    expect(storage.getItem(CURRENT_TOOL_STORAGE_KEY)).toBe('drawScramble')
  })

  it.each(['heatMap', 'scrambleSheet', 'crossSolver', 'seededScrambles', 'memoCheck', 'letterPairs', 'today', 'comment', 'tags'])('carries the %s tool through a backup and restore', (tool) => {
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
