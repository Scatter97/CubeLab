import { isSiteResetInProgress } from './siteReset'

/** Device-local open state for the csTimer Timer layout. Excluded from backups. */
export const CSTIMER_PANELS_STORAGE_KEY = 'cubelab:cstimer-panels:v1'

export interface CsTimerPanels {
  scramble: boolean
  times: boolean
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
