import type { PuzzleEvent, ScrambleAlignment, Settings } from '../types'
import { isPuzzleEventValue } from './events'
import { parsePhases } from './phases'
import { isSiteResetInProgress } from './siteReset'
import { parseSettingsData } from './storage'

/**
 * Presentation-only projection that lets a reload draw the timer layout while
 * startup reads and checks saved data. IndexedDB remains the only authority:
 * this copy is read only before the repository opens, never by editable code,
 * is excluded from backups and is removed by site reset (`cubelab:` prefix).
 * A missing, unreadable or newer copy falls back to the plain themed startup background.
 */
export const STARTUP_SHELL_STORAGE_KEY = 'cubelab:startup-shell:v1'
const STARTUP_SHELL_VERSION = 1

export interface StartupShellHint {
  /** Global settings, for the shell's layout, fonts and colors. */
  readonly settings: Settings
  /** Selects the session's panel sizes. Absent in copies written before 0.08.261223:4. */
  readonly sessionId?: string
  /** The active session's name, event and presentation overrides. */
  readonly sessionName: string
  readonly event: PuzzleEvent
  readonly inspectionEnabled: boolean
  readonly showTimerDecimalSmall: boolean
  readonly scrambleAlignment: ScrambleAlignment
  /** Set for a phased session, which shows its phases and never the typed entry. */
  readonly phases?: readonly string[]
}

const ALIGNMENTS: readonly ScrambleAlignment[] = ['left', 'center', 'right']

export function serializeStartupShellHint(hint: StartupShellHint): string {
  return JSON.stringify({ version: STARTUP_SHELL_VERSION, ...hint })
}

export function parseStartupShellHint(raw: string | null): StartupShellHint | null {
  if (!raw) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  if (record.version !== STARTUP_SHELL_VERSION) return null
  const settings = parseSettingsData(record.settings)
  if (
    !settings ||
    typeof record.sessionName !== 'string' ||
    !isPuzzleEventValue(record.event) ||
    typeof record.inspectionEnabled !== 'boolean' ||
    typeof record.showTimerDecimalSmall !== 'boolean' ||
    !ALIGNMENTS.includes(record.scrambleAlignment as ScrambleAlignment)
  ) {
    return null
  }
  const phases = parsePhases(record.phases)
  return {
    settings,
    ...(typeof record.sessionId === 'string' ? { sessionId: record.sessionId } : {}),
    sessionName: record.sessionName,
    event: record.event,
    inspectionEnabled: record.inspectionEnabled,
    showTimerDecimalSmall: record.showTimerDecimalSmall,
    scrambleAlignment: record.scrambleAlignment as ScrambleAlignment,
    ...(phases ? { phases } : {}),
  }
}

/** The shell mirrors the Timer view only; other restored views keep the plain startup background. */
function restoresTimerView(): boolean {
  try {
    const view = sessionStorage.getItem('cubelab:view:v1')
    return view !== 'training' && view !== 'analytics' && view !== 'blind'
  } catch {
    return true
  }
}

export function loadStartupShellHint(): StartupShellHint | null {
  try {
    if (typeof localStorage === 'undefined' || !restoresTimerView()) return null
    return parseStartupShellHint(localStorage.getItem(STARTUP_SHELL_STORAGE_KEY))
  } catch {
    return null
  }
}

/** Store the projection, or remove it with `null` (for example during onboarding). */
export function writeStartupShellHint(raw: string | null): void {
  try {
    if (typeof localStorage === 'undefined' || isSiteResetInProgress()) return
    if (raw === null) localStorage.removeItem(STARTUP_SHELL_STORAGE_KEY)
    else if (localStorage.getItem(STARTUP_SHELL_STORAGE_KEY) !== raw) {
      localStorage.setItem(STARTUP_SHELL_STORAGE_KEY, raw)
    }
  } catch {
    // A failed presentation write only means the next reload shows the card.
  }
}
