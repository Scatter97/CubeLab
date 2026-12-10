import type { Settings } from '../../types'
import { THEME_CACHE_KEY } from './schema'
import type { ApplicationRepository } from './repository'

let active: ApplicationRepository | null = null

export function installApplicationRepository(
  repository: ApplicationRepository | null,
): void {
  active = repository
}

export function getApplicationRepository(): ApplicationRepository | null {
  return active
}

export function closeApplicationRepository(): void {
  active?.close()
  active = null
}

/** Old cloud merge/backup schedulers must not read or write this authority. */
export function repositoryBlocksCloudSync(): boolean {
  return active !== null
}

export const CLOUD_SYNC_BLOCKED_MESSAGE =
  'The previous Google Drive synchronization is turned off. Use Settings → Data → Google Drive backup for a complete backup.'

export function projectThemePreference(theme: Settings['theme'] | undefined): void {
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return
  try {
    if (typeof localStorage === 'undefined') return
    localStorage.setItem(THEME_CACHE_KEY, theme)
  } catch {
    // The theme cache is a presentation projection. A failed write does not
    // affect the authoritative settings record.
  }
}
