/**
 * The Google Drive backup this browser's data came from: the last one saved or
 * restored here. Device-local display state, never part of a backup and never
 * used to decide what to upload, restore or delete.
 */
import { isSiteResetInProgress } from './siteReset'

export const CURRENT_BACKUP_KEY = 'cubelab:current-backup:v1'
export const CURRENT_BACKUP_EVENT = 'cubelab:current-backup'
const STATUS_KEY = 'cubelab:full-backup-status:v1'

export interface CurrentBackup {
  backupId: string
  createdAt: string
  deviceLabel: string | null
  /** The saved data revision that equals this backup. Null when it is not known. */
  revision: number | null
}

function readJson(key: string): Record<string, unknown> | null | undefined {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return undefined
    const value = JSON.parse(raw) as unknown
    return typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> | null : null
  } catch {
    return null
  }
}

/** Before this record existed, only the last saved backup and the time of the last restore were kept. */
function fromStatus(): CurrentBackup | null {
  const status = readJson(STATUS_KEY)
  if (status?.version !== 1 || typeof status.lastBackupId !== 'string') return null
  const { lastBackupId, lastBackupAt, lastRestoreAt } = status
  if (typeof lastBackupAt !== 'number' || !Number.isFinite(new Date(lastBackupAt).getTime())) return null
  // The restored backup was not recorded, so it cannot be named.
  if (typeof lastRestoreAt === 'number' && lastRestoreAt >= lastBackupAt) return null
  return { backupId: lastBackupId, createdAt: new Date(lastBackupAt).toISOString(), deviceLabel: null, revision: null }
}

export function loadCurrentBackup(): CurrentBackup | null {
  const stored = readJson(CURRENT_BACKUP_KEY)
  if (stored === undefined) return fromStatus()
  const current = stored?.version === 1 ? stored.current as Partial<CurrentBackup> | null : null
  if (
    !current || typeof current.backupId !== 'string' || typeof current.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(current.createdAt))
  ) return null
  return {
    backupId: current.backupId,
    createdAt: current.createdAt,
    deviceLabel: typeof current.deviceLabel === 'string' ? current.deviceLabel : null,
    revision: Number.isSafeInteger(current.revision) ? current.revision! : null,
  }
}

function write(current: CurrentBackup | null, replacedAt: number | null): void {
  if (isSiteResetInProgress()) return
  try {
    localStorage.setItem(CURRENT_BACKUP_KEY, JSON.stringify({ version: 1, current, replacedAt }))
  } catch {
    // An older name would be wrong now. Removing needs no space.
    try { localStorage.removeItem(CURRENT_BACKUP_KEY) } catch { /* Storage is unavailable. */ }
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CURRENT_BACKUP_EVENT))
}

/** When a restore or import last replaced the data here. */
function replacedAt(): number | null {
  const at = readJson(CURRENT_BACKUP_KEY)?.replacedAt
  return typeof at === 'number' ? at : null
}

/** Revisions that only noted which session is open, each with the revision after it. */
const selectionOnly = new Map<number, number>()

/** All data was replaced, by this backup or, with null, by something that is not a Drive backup. */
export function noteDataReplaced(current: CurrentBackup | null): void {
  write(current, Date.now())
}

/** A backup of this browser is on Google Drive. */
export function noteBackupSaved(saved: CurrentBackup): void {
  const at = replacedAt()
  // The upload was prepared before the data was replaced, so it holds the earlier data.
  if (at !== null && at > Date.parse(saved.createdAt)) return
  let { revision } = saved
  while (revision !== null && selectionOnly.has(revision)) revision = selectionOnly.get(revision)!
  write({ ...saved, revision }, at)
}

/** Opening another session is saved too, but changes nothing a person would call their data. */
export function noteSelectionSaved(before: number, after: number): void {
  selectionOnly.set(before, after)
  const current = loadCurrentBackup()
  if (current?.revision === before) write({ ...current, revision: after }, replacedAt())
}
