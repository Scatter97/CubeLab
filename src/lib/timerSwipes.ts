import { isSiteResetInProgress } from './siteReset'

/**
 * Whether swipes on the phone timer are on. They belong to this device's touch
 * screen, so the choice is not in Settings or in backups.
 */
export const TIMER_SWIPES_STORAGE_KEY = 'cubelab:timerSwipes:v1'

export const SWIPE_HELP: readonly { swipe: string; label: string }[] = [
  { swipe: 'Swipe left', label: 'Delete the last solve' },
  { swipe: 'Swipe up', label: 'Add +2 to the last solve, or remove it' },
  { swipe: 'Swipe down', label: 'New scramble' },
]

export function loadTimerSwipes(): boolean {
  try {
    return localStorage.getItem(TIMER_SWIPES_STORAGE_KEY) !== 'off'
  } catch {
    return true
  }
}

export function saveTimerSwipes(on: boolean): void {
  try {
    if (isSiteResetInProgress()) return
    if (on) localStorage.removeItem(TIMER_SWIPES_STORAGE_KEY)
    else localStorage.setItem(TIMER_SWIPES_STORAGE_KEY, 'off')
  } catch {
    // A failed write keeps the choice for this visit.
  }
}
