/**
 * Device-local automatic backup schedule. It is not part of a complete backup,
 * so restoring another device cannot turn uploads on.
 *
 * Newly committed timer solves, including +2 and DNF, advance the counter.
 * Edits, deletions, imports, restores and Training attempts do not. The covered
 * count resets only after a verified upload, and solves saved after that
 * backup's snapshot stay pending.
 */
import type { StorageLike } from './storage'
import { isSiteResetInProgress } from './siteReset'

/** An automatic backup waits for this long without timing, so it never lands on the next solve. */
export const AUTOMATIC_BACKUP_IDLE_MS = 3_000
export const BACKUP_SCHEDULE_KEY = 'cubelab:full-backup-schedule:v1'
export const BACKUP_SCHEDULE_EVENT = 'cubelab:backup-schedule'
export const BACKUP_SCHEDULE_MODES = ['off', '25', '100'] as const
export type BackupScheduleMode = (typeof BACKUP_SCHEDULE_MODES)[number]

export interface BackupScheduleState {
  version: 1
  mode: BackupScheduleMode
  /** Solves committed since the last verified backup, excluding an open seal. */
  pending: number
  /** Solves committed after the snapshot for the open upload. */
  duringSeal: number
  /** Timer solve ids whose durable save has not been counted yet. */
  awaiting: string[]
  sealing: boolean
  sealToken: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function emptyState(): BackupScheduleState {
  return {
    version: 1,
    mode: 'off',
    pending: 0,
    duringSeal: 0,
    awaiting: [],
    sealing: false,
    sealToken: 0,
  }
}

function storageOrNull(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) return storage
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

function isMode(value: unknown): value is BackupScheduleMode {
  return value === 'off' || value === '25' || value === '100'
}

function nonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

export function loadBackupSchedule(storage?: StorageLike | null): BackupScheduleState {
  const target = storageOrNull(storage)
  const fallback = emptyState()
  if (!target) return fallback
  let raw: string | null
  try {
    raw = target.getItem(BACKUP_SCHEDULE_KEY)
  } catch {
    return fallback
  }
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!isRecord(parsed) || parsed.version !== 1 || !isMode(parsed.mode)) return fallback
    const pending = nonNegativeInt(parsed.pending)
    const duringSeal = nonNegativeInt(parsed.duringSeal)
    const sealToken = nonNegativeInt(parsed.sealToken)
    if (
      pending === null ||
      duringSeal === null ||
      sealToken === null ||
      typeof parsed.sealing !== 'boolean' ||
      !Array.isArray(parsed.awaiting) ||
      !parsed.awaiting.every((id) => typeof id === 'string' && id.length > 0)
    ) {
      return fallback
    }
    return {
      version: 1,
      mode: parsed.mode,
      pending,
      duringSeal,
      awaiting: [...parsed.awaiting],
      sealing: parsed.sealing,
      sealToken,
    }
  } catch {
    return fallback
  }
}

function save(state: BackupScheduleState, storage?: StorageLike | null): void {
  const target = storageOrNull(storage)
  if (!target || isSiteResetInProgress()) return
  try {
    target.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify(state))
  } catch {
    // The schedule is device-local feedback. A failed write leaves the last good copy.
    return
  }
  if (storage === undefined && typeof window !== 'undefined') {
    window.dispatchEvent(new Event(BACKUP_SCHEDULE_EVENT))
  }
}

export function setBackupScheduleMode(
  mode: BackupScheduleMode,
  storage?: StorageLike | null,
): BackupScheduleState {
  const current = loadBackupSchedule(storage)
  const next: BackupScheduleState = {
    ...current,
    mode,
    pending: 0,
    duringSeal: 0,
    awaiting: [],
    sealing: false,
    sealToken: current.sealToken + 1,
  }
  save(next, storage)
  return next
}

/** Remembers a timer solve so it can be counted after its save commits. */
export function watchTimerSolve(solveId: string, storage?: StorageLike | null): void {
  if (!solveId) return
  const state = loadBackupSchedule(storage)
  if (state.mode === 'off' || state.awaiting.includes(solveId)) return
  state.awaiting.push(solveId)
  save(state, storage)
}

/**
 * Counts awaited timer solves that are now in the committed collection.
 * Ids still only in the pending-completion buffer stay awaited. Anything else
 * is dropped.
 */
export function settleTimerSolves(
  presentIds: ReadonlySet<string>,
  pendingIds: ReadonlySet<string>,
  storage?: StorageLike | null,
): BackupScheduleState {
  const state = loadBackupSchedule(storage)
  if (state.mode === 'off') {
    if (state.awaiting.length > 0) {
      state.awaiting = []
      save(state, storage)
    }
    return state
  }
  const still: string[] = []
  let added = 0
  for (const id of state.awaiting) {
    if (presentIds.has(id)) added += 1
    else if (pendingIds.has(id)) still.push(id)
  }
  if (added === 0 && still.length === state.awaiting.length) return state
  if (state.sealing) state.duringSeal += added
  else state.pending += added
  state.awaiting = still
  save(state, storage)
  return state
}

export function uncoveredSolveCount(state: BackupScheduleState = loadBackupSchedule()): number {
  return state.pending + state.duringSeal
}

export function automaticBackupDue(state: BackupScheduleState = loadBackupSchedule()): boolean {
  if (state.mode === 'off' || state.sealing) return false
  return state.pending >= Number(state.mode)
}

/** Opens a seal. A seal already in progress is left unchanged. */
export function beginBackupSeal(storage?: StorageLike | null): number {
  const state = loadBackupSchedule(storage)
  if (state.sealing) return state.sealToken
  state.sealing = true
  state.duringSeal = 0
  state.sealToken += 1
  save(state, storage)
  return state.sealToken
}

/** Verified upload: drop the solves included in that snapshot. */
export function completeBackupSeal(token: number, storage?: StorageLike | null): void {
  const state = loadBackupSchedule(storage)
  if (!state.sealing || state.sealToken !== token) return
  state.pending = state.duringSeal
  state.duringSeal = 0
  state.sealing = false
  save(state, storage)
}

/** Failed or discarded upload: keep every solve that was waiting. */
export function abortBackupSeal(token?: number, storage?: StorageLike | null): void {
  const state = loadBackupSchedule(storage)
  if (!state.sealing) return
  if (token !== undefined && state.sealToken !== token) return
  state.pending += state.duringSeal
  state.duringSeal = 0
  state.sealing = false
  save(state, storage)
}

export function completeOpenBackupSeal(storage?: StorageLike | null): void {
  const state = loadBackupSchedule(storage)
  if (!state.sealing) return
  completeBackupSeal(state.sealToken, storage)
}

export function abortOpenBackupSeal(token?: number, storage?: StorageLike | null): void {
  abortBackupSeal(token, storage)
}

/** A confirmed restore starts the count over and does not upload by itself. */
export function resetBackupProgress(storage?: StorageLike | null): void {
  const state = loadBackupSchedule(storage)
  state.pending = 0
  state.duringSeal = 0
  state.awaiting = []
  state.sealing = false
  state.sealToken += 1
  save(state, storage)
}

export function projectSchedule(state: BackupScheduleState) {
  save(state)
}
