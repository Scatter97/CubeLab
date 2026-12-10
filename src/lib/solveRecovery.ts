import type { Session, SessionsData, Solve } from '../types'
import { createId } from './id'
import { createSession, restoreSolve } from './sessions'
import { isActiveTombstone, loadLocalDeletionsChecked, type Tombstone } from './localDeletions'
import { getApplicationRepository } from './repository/authority'
import { parseSolve, type StorageLike } from './storage'
import { isSiteResetInProgress } from './siteReset'

export const SOLVE_RECOVERY_STORAGE_KEY = 'cubelab:recovery:v1'
export const SOLVE_RECOVERY_VERSION = 1

export interface OriginalSolveDeletion {
  deletedAt: number
  deletedByDeviceId: string
}

export interface PendingSolveRestore {
  operationId: string
  sessionId: string
  sessionName?: string
  index: number
  solve: Solve
  createdAt: number
  /** The deletion that this Undo prepared to reverse, when known. */
  originalDeletion?: OriginalSolveDeletion
}

export interface SolveRecoveryData {
  version: typeof SOLVE_RECOVERY_VERSION
  operations: PendingSolveRestore[]
}

export interface PendingRecoveryApplication {
  data: SessionsData
  remaining: PendingSolveRestore[]
  recovered: PendingSolveRestore[]
  discarded: PendingSolveRestore[]
  /** Interrupted before its revocation committed, so the Undo safely aborted. */
  aborted: PendingSolveRestore[]
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function parsePendingSolveRestore(value: unknown): PendingSolveRestore | null {
  if (!isRecord(value)) return null
  if (
    typeof value.operationId !== 'string' ||
    value.operationId.length === 0 ||
    typeof value.sessionId !== 'string' ||
    value.sessionId.length === 0 ||
    typeof value.index !== 'number' ||
    !Number.isInteger(value.index) ||
    value.index < 0 ||
    typeof value.createdAt !== 'number' ||
    !Number.isFinite(value.createdAt) ||
    value.createdAt < 0
  ) {
    return null
  }
  const solve = parseSolve(value.solve)
  if (!solve) return null
  const originalDeletion =
    isRecord(value.originalDeletion) &&
    typeof value.originalDeletion.deletedAt === 'number' &&
    Number.isFinite(value.originalDeletion.deletedAt) &&
    value.originalDeletion.deletedAt >= 0 &&
    typeof value.originalDeletion.deletedByDeviceId === 'string' &&
    value.originalDeletion.deletedByDeviceId.length > 0
      ? {
          deletedAt: value.originalDeletion.deletedAt,
          deletedByDeviceId: value.originalDeletion.deletedByDeviceId,
        }
      : undefined
  return {
    operationId: value.operationId,
    sessionId: value.sessionId,
    ...(typeof value.sessionName === 'string' && value.sessionName.length > 0
      ? { sessionName: value.sessionName }
      : {}),
    index: value.index,
    solve,
    createdAt: value.createdAt,
    ...(originalDeletion ? { originalDeletion } : {}),
  }
}

export function createEmptySolveRecoveryData(): SolveRecoveryData {
  return { version: SOLVE_RECOVERY_VERSION, operations: [] }
}

export type CheckedSolveRecoveryFailureReason =
  | 'unavailable'
  | 'read-error'
  | 'invalid-json'
  | 'invalid-schema'
  | 'unsupported-version'

export type CheckedSolveRecoveryResult =
  | { ok: true; data: SolveRecoveryData; raw: string | null }
  | {
      ok: false
      reason: CheckedSolveRecoveryFailureReason
      raw: string | null | undefined
      message: string
    }

function parseSolveRecoveryValue(value: unknown): SolveRecoveryData | null {
  if (
    !isRecord(value) ||
    value.version !== SOLVE_RECOVERY_VERSION ||
    !Array.isArray(value.operations)
  ) {
    return null
  }
  const operations: PendingSolveRestore[] = []
  const solveIds = new Set<string>()
  for (const candidate of value.operations) {
    const operation = parsePendingSolveRestore(candidate)
    if (!operation || solveIds.has(operation.solve.id)) continue
    solveIds.add(operation.solve.id)
    operations.push(operation)
  }
  // A non-empty journal whose every operation is unusable is kept as
  // unreadable evidence; otherwise the next write would discard it.
  if (value.operations.length > 0 && operations.length === 0) return null
  return { version: SOLVE_RECOVERY_VERSION, operations }
}

/**
 * Strict reader for the local Undo journal. Invalid JSON, read failures and
 * future versions fail closed so a later Undo cannot overwrite the only copy
 * of another pending restoration. A valid v1 record may still salvage its
 * individually parseable operations; that compatibility is intentional.
 */
export function loadSolveRecoveryChecked(
  storage: StorageLike | null = getDefaultStorage(),
): CheckedSolveRecoveryResult {
  if (!storage) {
    return {
      ok: false,
      reason: 'unavailable',
      raw: undefined,
      message:
        'The Undo recovery journal could not be read because browser storage is unavailable.',
    }
  }
  let raw: string | null
  try {
    raw = storage.getItem(SOLVE_RECOVERY_STORAGE_KEY)
  } catch {
    return {
      ok: false,
      reason: 'read-error',
      raw: undefined,
      message:
        'The Undo recovery journal could not be read. The original record has been kept and writes are paused.',
    }
  }
  if (raw === null) {
    return { ok: true, data: createEmptySolveRecoveryData(), raw }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return {
      ok: false,
      reason: 'invalid-json',
      raw,
      message:
        'The Undo recovery journal is not valid JSON. The original record has been kept and writes are paused.',
    }
  }
  if (!isRecord(parsed) || typeof parsed.version !== 'number') {
    return {
      ok: false,
      reason: 'invalid-schema',
      raw,
      message:
        'The Undo recovery journal has an unsupported format. The original record has been kept and writes are paused.',
    }
  }
  if (parsed.version !== SOLVE_RECOVERY_VERSION) {
    return {
      ok: false,
      reason: 'unsupported-version',
      raw,
      message: `The Undo recovery journal uses version ${parsed.version}, which this build cannot safely edit. The original record has been kept and writes are paused.`,
    }
  }
  const data = parseSolveRecoveryValue(parsed)
  if (!data) {
    return {
      ok: false,
      reason: 'invalid-schema',
      raw,
      message:
        'The Undo recovery journal has an unsupported format. The original record has been kept and writes are paused.',
    }
  }
  return { ok: true, data, raw }
}

/** Tolerant read-only convenience. Writable callers must use the checked form. */
export function loadSolveRecovery(
  storage: StorageLike | null = getDefaultStorage(),
): SolveRecoveryData {
  const checked = loadSolveRecoveryChecked(storage)
  return checked.ok ? checked.data : createEmptySolveRecoveryData()
}

export function saveSolveRecovery(
  data: SolveRecoveryData,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage || isSiteResetInProgress()) return false
  try {
    if (storage.getItem(SOLVE_RECOVERY_STORAGE_KEY) !== null) {
      // Never replace unreadable or future bytes with a fresh journal.
      if (!loadSolveRecoveryChecked(storage).ok) return false
    }
    storage.setItem(
      SOLVE_RECOVERY_STORAGE_KEY,
      JSON.stringify({
        version: SOLVE_RECOVERY_VERSION,
        operations: data.operations,
      }),
    )
    return true
  } catch {
    return false
  }
}

export function createPendingSolveRestore(
  solve: Solve,
  index: number,
  sessionId: string,
  sessionName?: string,
  originalDeletion?: OriginalSolveDeletion,
): PendingSolveRestore {
  return {
    operationId: createId(),
    sessionId,
    ...(sessionName ? { sessionName } : {}),
    index,
    solve,
    createdAt: Date.now(),
    ...(originalDeletion ? { originalDeletion } : {}),
  }
}

export function addPendingSolveRestore(
  operation: PendingSolveRestore,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  const checked = loadSolveRecoveryChecked(storage)
  if (!checked.ok) return false
  const recovery = checked.data
  return saveSolveRecovery(
    {
      ...recovery,
      operations: [
        ...recovery.operations.filter(
          (candidate) => candidate.solve.id !== operation.solve.id,
        ),
        operation,
      ],
    },
    storage,
  )
}

export function removePendingSolveRestore(
  operationId: string,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  const checked = loadSolveRecoveryChecked(storage)
  if (!checked.ok) return false
  const operations = checked.data.operations.filter(
    (operation) => operation.operationId !== operationId,
  )
  if (operations.length === checked.data.operations.length) return true
  return saveSolveRecovery({ ...checked.data, operations }, storage)
}

function recoverySessionName(data: SessionsData, base: string): string {
  const root = `${base.trim() || 'Session'} (recovered)`
  let candidate = root
  let counter = 2
  const used = new Set(data.sessions.map((session) => session.name.toLowerCase()))
  while (used.has(candidate.toLowerCase())) {
    candidate = `${root} ${counter}`
    counter += 1
  }
  return candidate
}

function sessionEvent(session: Session): string {
  return session.event ?? '333'
}

function isOriginalDeletion(
  tombstone: Tombstone,
  operation: PendingSolveRestore,
): boolean {
  const original = operation.originalDeletion
  if (!original) {
    // Older journals do not identify the deletion they prepared to reverse.
    // Treat an active tombstone conservatively as an aborted Undo rather than
    // overriding what may be a deliberate deletion.
    return true
  }
  return (
    tombstone.deletedAt === original.deletedAt &&
    tombstone.deletedByDeviceId === original.deletedByDeviceId
  )
}

/**
 * Applies durable Undo operations without touching storage.
 *
 * A journal is written before the revocation. If the original deletion is still
 * active, the Undo never committed and is safely aborted. Once the tombstone is
 * revoked, an incomplete collection restore is finished. A different, newer
 * active deletion supersedes the prepared restoration.
 */
export function applyPendingSolveRestores(input: {
  data: SessionsData
  tombstones: readonly Tombstone[]
  operations: readonly PendingSolveRestore[]
}): PendingRecoveryApplication {
  let data = input.data
  const remaining: PendingSolveRestore[] = []
  const recovered: PendingSolveRestore[] = []
  const discarded: PendingSolveRestore[] = []
  const aborted: PendingSolveRestore[] = []

  for (const operation of input.operations) {
    const alreadyPresent = data.sessions.some((session) =>
      session.solves.some((solve) => solve.id === operation.solve.id),
    )
    if (alreadyPresent) {
      recovered.push(operation)
      continue
    }
    const tombstone = input.tombstones.find(
      (entry) => entry.kind === 'solve' && entry.id === operation.solve.id,
    )
    if (tombstone && isActiveTombstone(tombstone)) {
      if (isOriginalDeletion(tombstone, operation)) {
        aborted.push(operation)
      } else {
        discarded.push(operation)
      }
      continue
    }

    const session = data.sessions.find(
      (candidate) => candidate.id === operation.sessionId,
    )
    if (session && sessionEvent(session) === operation.solve.event) {
      const restored = restoreSolve(
        data,
        operation.sessionId,
        operation.solve,
        operation.index,
      )
      if (!restored) {
        remaining.push(operation)
        continue
      }
      data = restored
      recovered.push(operation)
      continue
    }

    const recoveryId = `recovered:undo:${operation.operationId}`
    const existingRecoverySession = data.sessions.find(
      (candidate) => candidate.id === recoveryId,
    )
    if (
      existingRecoverySession &&
      sessionEvent(existingRecoverySession) !== operation.solve.event
    ) {
      remaining.push(operation)
      continue
    }

    let targetData = data
    let targetSessionId = existingRecoverySession?.id
    if (!targetSessionId) {
      const created = createSession(
        data,
        recoverySessionName(data, operation.sessionName ?? 'Session'),
        {
          id: recoveryId,
          now: operation.createdAt,
          event: operation.solve.event,
          editorId: 'recovery',
        },
      )
      if (!created) {
        remaining.push(operation)
        continue
      }
      targetData = { ...created.data, activeSessionId: data.activeSessionId }
      targetSessionId = created.sessionId
    }

    const restored = restoreSolve(
      targetData,
      targetSessionId,
      operation.solve,
      existingRecoverySession ? operation.index : 0,
    )
    if (!restored) {
      remaining.push(operation)
      continue
    }
    data = restored
    recovered.push(operation)
  }

  return { data, remaining, recovered, discarded, aborted }
}

/**
 * Finishes a pending Undo in the IndexedDB collection.
 * Clearing the journal is best-effort: a failed cleanup leaves the record so
 * the next startup can retry without writing the solve twice.
 */
export async function applyPendingSolveRestoresAtStartup(): Promise<
  { ok: true } | { ok: false; message: string }
> {
  const storage = getDefaultStorage()
  const loaded = loadSolveRecoveryChecked(storage)
  if (!loaded.ok) return { ok: false, message: loaded.message }
  if (loaded.data.operations.length === 0) return { ok: true }
  const repository = getApplicationRepository()
  if (!repository) return { ok: true }
  const deletions = loadLocalDeletionsChecked(storage)
  if (!deletions.ok) {
    // Leave the journal untouched. Export refuses to omit a pending Undo
    // while its deletion record cannot be read.
    return { ok: true }
  }
  const applied = applyPendingSolveRestores({
    data: repository.getSessionsData(),
    tombstones: deletions.data.tombstones,
    operations: loaded.data.operations,
  })
  if (applied.remaining.length > 0) {
    return {
      ok: false,
      message:
        'A pending Undo could not be saved. Editing stays closed until browser storage recovers.',
    }
  }
  if (
    applied.data !== repository.getSessionsData() &&
    !(await repository.saveSessions(applied.data))
  ) {
    return {
      ok: false,
      message: 'A pending Undo could not be saved. Free browser storage, then retry.',
    }
  }
  saveSolveRecovery(
    { version: SOLVE_RECOVERY_VERSION, operations: applied.remaining },
    storage,
  )
  return { ok: true }
}
