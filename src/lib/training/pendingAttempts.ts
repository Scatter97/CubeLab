/**
 * Recovery copies of attempts whose database save has not finished.
 *
 * An attempt is on screen before IndexedDB commits it, so a reload or closed
 * tab in between would lose it. Each copy has its own key and is replayed by
 * attempt ID at startup.
 */
import { getApplicationRepository } from '../repository/authority'
import { isSiteResetInProgress } from '../siteReset'
import type { StorageLike } from '../storage'
import { isTrainingRecordDeleted, loadTrainingDeletions } from '../trainingDeletion'
import { appendTrainingAttempt } from './records'
import { validateTrainingAttempt } from './schema'
import { saveTraining, TRAINING_STORAGE_KEY } from './storage'
import type { TrainingAttempt, TrainingData } from './types'

export const PENDING_TRAINING_ATTEMPT_PREFIX = 'cubelab:training-pending-attempt:v1:'
export const PENDING_TRAINING_ATTEMPT_VERSION = 1

interface PendingAttempt { readonly key: string; readonly raw: string; readonly attempt: TrainingAttempt }

function browserStorage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

/** Unknown versions and damaged copies are left where they are. */
function parsePending(raw: string): TrainingAttempt | null {
  try {
    const value = JSON.parse(raw) as { version?: unknown; attempt?: unknown } | null
    if (value?.version !== PENDING_TRAINING_ATTEMPT_VERSION) return null
    validateTrainingAttempt(value.attempt)
    const attempt = value.attempt as TrainingAttempt
    // Algorithm tracking is retired, so only case-only attempts are ever kept.
    return attempt.algorithmTracking === false ? attempt : null
  } catch {
    return null
  }
}

function pendingAttempts(storage: Storage): PendingAttempt[] {
  const found: PendingAttempt[] = []
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index)
    if (!key?.startsWith(PENDING_TRAINING_ATTEMPT_PREFIX)) continue
    const raw = storage.getItem(key)
    const attempt = raw === null ? null : parsePending(raw)
    if (attempt) found.push({ key, raw: raw!, attempt })
  }
  return found.sort((a, b) => a.attempt.createdAt - b.attempt.createdAt)
}

/** Call in the same task as the stop. The normal save continues either way. */
export function bufferTrainingAttempt(attempt: TrainingAttempt): void {
  if (isSiteResetInProgress()) return
  try {
    browserStorage()?.setItem(PENDING_TRAINING_ATTEMPT_PREFIX + attempt.id,
      JSON.stringify({ version: PENDING_TRAINING_ATTEMPT_VERSION, attempt }))
  } catch {
    // Storage is full or blocked: the attempt is only as safe as its normal save.
  }
}

/** A correction made before the attempt itself is saved belongs in the attempt's copy. */
export function correctBufferedTrainingAttempt(attempt: TrainingAttempt): void {
  try {
    if (browserStorage()?.getItem(PENDING_TRAINING_ATTEMPT_PREFIX + attempt.id)) bufferTrainingAttempt(attempt)
  } catch { /* The normal save continues. */ }
}

/** Drops the copies of attempts the committed history now holds. */
export function releaseTrainingAttempts(committed: TrainingData): void {
  const storage = browserStorage()
  if (!storage) return
  try {
    const pending = pendingAttempts(storage)
    if (!pending.length) return
    const saved = new Set(committed.attempts.map(attempt => attempt.id))
    for (const { key, attempt } of pending) if (saved.has(attempt.id)) storage.removeItem(key)
  } catch {
    // Startup finds the attempt in the history and drops the copy then.
  }
}

function scratch(raw: string | null): StorageLike {
  return { getItem: key => key === TRAINING_STORAGE_KEY ? raw : null, setItem: () => undefined }
}

/**
 * Adds kept attempts to the saved history before Training opens. An attempt that
 * was saved or deleted meanwhile is not added. One that no longer fits, such as
 * an attempt of a session another tab ended, stays in its key; it never blocks
 * startup or changes other history.
 */
export async function applyPendingTrainingAttempts(): Promise<void> {
  const repository = getApplicationRepository()
  const storage = browserStorage()
  if (!repository || !storage || isSiteResetInProgress()) return
  try {
    // Another tab's save changes the revision; read everything again then.
    for (let tries = 0; tries < 5; tries++) {
      const pending = pendingAttempts(storage)
      const deletions = pending.length ? loadTrainingDeletions(storage) : null
      if (!deletions) return
      const revision = repository.contentRevision()
      const loaded = repository.readTrainingLoad()
      if (!loaded.ok) return
      let next = loaded.data
      const settled: PendingAttempt[] = []
      for (const entry of pending) {
        if (!isTrainingRecordDeleted(deletions, 'attempt', entry.attempt.id) &&
          !next.attempts.some(attempt => attempt.id === entry.attempt.id)) {
          try { next = appendTrainingAttempt(next, entry.attempt) } catch { continue }
        }
        settled.push(entry)
      }
      if (next !== loaded.data) {
        const checked = saveTraining(next, loaded.raw, scratch(loaded.raw))
        if (!checked.ok) return
        if (!await repository.saveTrainingIfRevision(next, checked.raw, revision)) {
          if (repository.contentRevision() === revision) return
          continue
        }
      }
      for (const { key, raw } of settled) if (storage.getItem(key) === raw) storage.removeItem(key)
      return
    }
  } catch {
    // The copies stay for the next start.
  }
}
