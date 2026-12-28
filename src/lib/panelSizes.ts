import type { TimerLayout } from '../types'
import { isSiteResetInProgress } from './siteReset'

/**
 * Device-local panel sizes, kept apart for each session and Timer layout.
 * Excluded from backups. The older shared sizes stay readable as the starting
 * size of a session that has none of its own, and are no longer written by it.
 */
export const PANEL_SIZES_STORAGE_KEY = 'cubelab:panel-sizes:v1'

/** Deleted sessions leave entries behind; the least recently resized go first. */
export const PANEL_SIZES_MAX_ENTRIES = 500

/** Active Training shares one sidebar width across its practice sessions: this one in the csTimer layout. */
export const TRAINING_PANEL_SCOPE = 'training'
/** Its sidebar width beside the timer, in the other layouts. */
export const TRAINING_GRID_PANEL_SCOPE = 'training:grid'

export type PanelSizeName = 'scramble' | 'times'

export function panelSizeScope(layout: TimerLayout, sessionId: string): string {
  return `${layout}:${sessionId}`
}

type Entry = [scope: string, sizes: Record<string, unknown>]

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// An array keeps the resize order for every kind of session ID.
function readEntries(): Entry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(PANEL_SIZES_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is Entry =>
      Array.isArray(entry) && typeof entry[0] === 'string' && isRecord(entry[1]))
  } catch {
    return []
  }
}

/** The unvalidated saved size, or `undefined` when this scope never set one. */
export function readPanelSize(scope: string, name: PanelSizeName): unknown {
  return readEntries().find(([key]) => key === scope)?.[1][name]
}

/** `null` records a reset, so the scope does not fall back to the shared size. */
export function savePanelSize(scope: string, name: PanelSizeName, value: unknown): void {
  try {
    if (isSiteResetInProgress()) return
    const entries = readEntries()
    const sizes = entries.find(([key]) => key === scope)?.[1]
    const next: Entry[] = [
      ...entries.filter(([key]) => key !== scope),
      [scope, { ...sizes, [name]: value }],
    ]
    localStorage.setItem(PANEL_SIZES_STORAGE_KEY, JSON.stringify(next.slice(-PANEL_SIZES_MAX_ENTRIES)))
  } catch {
    // The handle keeps its in-memory size if storage is unavailable.
  }
}
