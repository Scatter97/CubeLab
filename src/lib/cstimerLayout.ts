import { readPanelSize, savePanelSize } from './panelSizes'
import { isSiteResetInProgress } from './siteReset'

/** Device-local open state for the csTimer Timer layout. Excluded from backups. */
export const CSTIMER_PANELS_STORAGE_KEY = 'cubelab:cstimer-panels:v1'

/** Device-local scramble panel height & baseline once shared in the csTimer Timer layout; now only a session's starting height. Excluded from backups. */
export const CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY = 'cubelab:cstimer-scramble-height:v1'

/** Device-local setup panel height & baseline for active Training in csTimer layout. Excluded from backups. */
export const CSTIMER_TRAINING_SCRAMBLE_HEIGHT_STORAGE_KEY = 'cubelab:cstimer-training-scramble-height:v1'

/** Device-local scramble panel height & baseline once shared by the Separate and Merged layouts; now only a session's starting height. Excluded from backups. */
export const SCRAMBLE_HEIGHT_STORAGE_KEY = 'cubelab:scramble-height:v1'

export const SCRAMBLE_HEIGHT_MIN = 88
/** Separate and Merged put the badge, moves and buttons on one row. */
export const INLINE_SCRAMBLE_HEIGHT_MIN = 58
export const TRAINING_SCRAMBLE_HEIGHT_MIN = 96
export const SCRAMBLE_HEIGHT_MAX = 560
export const SCRAMBLE_TEXT_SCALE_MIN = 0.5
export const SCRAMBLE_TEXT_SCALE_MAX = 2.2
/** Low enough that fitted text reaches the stylesheet's 12 px floor in every layout. */
export const SCRAMBLE_FIT_SCALE_MIN = 0.25

/** Handle props for the Separate and Merged layouts. */
export const INLINE_SCRAMBLE_HEIGHT = {
  storageKey: SCRAMBLE_HEIGHT_STORAGE_KEY,
  minHeight: INLINE_SCRAMBLE_HEIGHT_MIN,
} as const

export interface CsTimerPanels {
  scramble: boolean
  times: boolean
}

export interface ScrambleHeightPreference {
  height: number
  baseHeight: number
}

export function clampScrambleHeight(value: number, min: number, max: number): number {
  const upper = Math.max(min, max)
  return Math.round(Math.max(min, Math.min(upper, value)))
}

export function maxScrambleHeightForWorkspace(workspaceHeight: number, min: number): number {
  if (!Number.isFinite(workspaceHeight) || workspaceHeight <= 0) return SCRAMBLE_HEIGHT_MAX
  return Math.max(min, Math.min(SCRAMBLE_HEIGHT_MAX, Math.floor(workspaceHeight * 0.55)))
}

export function scrambleTextScale(height: number, baseHeight: number): number {
  if (!Number.isFinite(height) || !Number.isFinite(baseHeight) || baseHeight <= 0) return 1
  const clamped = Math.max(SCRAMBLE_TEXT_SCALE_MIN, Math.min(SCRAMBLE_TEXT_SCALE_MAX, height / baseHeight))
  return Math.round(clamped * 1000) / 1000
}

/** Largest text scale up to `max` that passes `fits`, or the smallest allowed scale when none does. */
export function largestFittingScale(max: number, fits: (scale: number) => boolean): number {
  if (max <= SCRAMBLE_FIT_SCALE_MIN || fits(max)) return max
  let low = SCRAMBLE_FIT_SCALE_MIN
  let high = max
  while (high - low > 0.01) {
    const middle = (low + high) / 2
    if (fits(middle)) low = middle
    else high = middle
  }
  return Math.floor(low * 1000) / 1000
}

/** With a scope, reads that session and layout's own height and starts from the shared one. */
export function loadScrambleHeight(
  storageKey: string,
  min = SCRAMBLE_HEIGHT_MIN,
  scope?: string,
): ScrambleHeightPreference | null {
  try {
    const own = scope === undefined ? undefined : readPanelSize(scope, 'scramble')
    const raw = own === undefined ? localStorage.getItem(storageKey) : null
    const parsed = (own ?? (raw ? JSON.parse(raw) : null)) as Partial<ScrambleHeightPreference> | null
    if (
      !parsed ||
      typeof parsed.height !== 'number' ||
      typeof parsed.baseHeight !== 'number' ||
      !Number.isInteger(parsed.height) ||
      !Number.isInteger(parsed.baseHeight) ||
      parsed.height < min ||
      parsed.height > SCRAMBLE_HEIGHT_MAX ||
      parsed.baseHeight < min ||
      parsed.baseHeight > SCRAMBLE_HEIGHT_MAX
    ) {
      return null
    }
    return { height: parsed.height, baseHeight: parsed.baseHeight }
  } catch {
    return null
  }
}

export function saveScrambleHeight(
  storageKey: string,
  value: ScrambleHeightPreference | null,
  scope?: string,
): void {
  if (scope !== undefined) return savePanelSize(scope, 'scramble', value)
  try {
    if (isSiteResetInProgress()) return
    if (value === null) {
      localStorage.removeItem(storageKey)
    } else {
      localStorage.setItem(storageKey, JSON.stringify(value))
    }
  } catch {
    // Retain the in-memory height if storage is unavailable.
  }
}

export function loadCsTimerPanels(): CsTimerPanels {
  try {
    const raw = localStorage.getItem(CSTIMER_PANELS_STORAGE_KEY)
    if (!raw) return { scramble: true, times: true }
    const parsed = JSON.parse(raw) as Partial<CsTimerPanels>
    return {
      scramble: parsed.scramble !== false,
      times: parsed.times !== false,
    }
  } catch {
    return { scramble: true, times: true }
  }
}

export function saveCsTimerPanels(panels: CsTimerPanels): void {
  try {
    if (isSiteResetInProgress()) return
    localStorage.setItem(CSTIMER_PANELS_STORAGE_KEY, JSON.stringify(panels))
  } catch {
    // A failed write keeps the choice for this visit.
  }
}

/** csTimer scrolls a message for `(characters + 15) / 10` seconds. */
export function logoHintDurationMs(message: string): number {
  return (Array.from(message).length + 15) * 100
}

type LogoHintListener = (message: string) => void

let logoHintListener: LogoHintListener | null = null

export function subscribeLogoHint(listener: LogoHintListener): () => void {
  logoHintListener = listener
  return () => {
    if (logoHintListener === listener) logoHintListener = null
  }
}

/** Returns false when the csTimer brand badge is not mounted. */
export function publishLogoHint(message: string): boolean {
  const text = message.trim()
  if (!text || !logoHintListener) return false
  logoHintListener(text)
  return true
}
