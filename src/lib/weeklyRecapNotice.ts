import { isSiteResetInProgress } from './siteReset'

/**
 * Device-local record of the weekly recap row: whether it is wanted, and the
 * newest week it was opened or dismissed for. It is not part of a backup.
 */
export const WEEKLY_RECAP_KEY = 'cubelab:weekly-recap:v1'
const CHANGED = 'cubelab:weekly-recap'

export interface WeeklyRecapNoticeState {
  readonly show: boolean
  /** Local date of that week's Monday, so it survives a change of time zone. */
  readonly seen: string | null
}

const DEFAULT: WeeklyRecapNoticeState = { show: true, seen: null }

export function weekKey(start: number): string {
  const date = new Date(start)
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

/** The stored text. It is the external-store snapshot, so it must compare by value. */
export function readWeeklyRecapNotice(): string | null {
  try {
    return localStorage.getItem(WEEKLY_RECAP_KEY)
  } catch {
    return null
  }
}

export function parseWeeklyRecapNotice(raw: string | null): WeeklyRecapNoticeState {
  try {
    const value = JSON.parse(raw ?? 'null')
    if (value?.version !== 1) return DEFAULT
    return {
      show: value.show !== false,
      seen: typeof value.seen === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.seen) ? value.seen : null,
    }
  } catch {
    return DEFAULT
  }
}

export function changeWeeklyRecapNotice(patch: Partial<WeeklyRecapNoticeState>): void {
  if (isSiteResetInProgress()) return
  try {
    localStorage.setItem(WEEKLY_RECAP_KEY, JSON.stringify({
      version: 1, ...parseWeeklyRecapNotice(readWeeklyRecapNotice()), ...patch,
    }))
  } catch {
    return
  }
  window.dispatchEvent(new Event(CHANGED))
}

export function subscribeWeeklyRecapNotice(notify: () => void): () => void {
  // `storage` reports a change made in another tab.
  window.addEventListener('storage', notify)
  window.addEventListener(CHANGED, notify)
  return () => {
    window.removeEventListener('storage', notify)
    window.removeEventListener(CHANGED, notify)
  }
}
