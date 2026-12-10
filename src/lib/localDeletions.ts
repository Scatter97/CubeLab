/**
 * Local deletion provenance for Undo, pending-solve replay and session
 * deletion. This is not a cloud ledger: conflicts, redirects, field stamps
 * and remote revisions are not stored here.
 *
 * An existing `cubelab:sync:v1` record is read once for its device id and
 * tombstones. The old key is left in place and is never written again.
 */
import type { Session } from '../types'
import type { StorageLike } from './storage'
import { isSiteResetInProgress } from './siteReset'

export const LOCAL_DELETIONS_KEY = 'cubelab:local-deletions:v1'
export const LEGACY_SYNC_STORAGE_KEY = 'cubelab:sync:v1'
export const LEGACY_DRIVE_STORAGE_KEY = 'cubelab:drive:v1'
export const LEGACY_TRAINING_SYNC_STORAGE_KEY = 'cubelab:training-sync:v1'

export interface Tombstone {
  kind: 'solve' | 'session' | 'event'
  id: string
  sessionId?: string
  deletedAt: number
  deletedByDeviceId: string
  /** Set when Undo revoked the deletion. Inactive when newer than `deletedAt`. */
  restoredAt?: number
  revision?: number
  /** Solve ids known when a session was deleted. */
  knownSolveIds?: string[]
}

export interface LocalDeletions {
  version: 1
  deviceId: string
  tombstones: Tombstone[]
}

export type LocalDeletionFailureReason =
  | 'unavailable'
  | 'read-error'
  | 'invalid-json'
  | 'invalid-schema'
  | 'unsupported-version'

export type CheckedLocalDeletions =
  | { ok: true; data: LocalDeletions; raw: string | null }
  | {
      ok: false
      reason: LocalDeletionFailureReason
      raw: string | null | undefined
      message: string
    }

let cachedDeviceId: string | null = null

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isActiveTombstone(tombstone: Tombstone): boolean {
  return tombstone.restoredAt === undefined || tombstone.restoredAt <= tombstone.deletedAt
}

export function isTombstone(value: unknown): value is Tombstone {
  if (!isRecord(value)) return false
  if (value.kind !== 'solve' && value.kind !== 'session' && value.kind !== 'event') return false
  if (typeof value.id !== 'string' || value.id.length === 0) return false
  if (typeof value.deletedAt !== 'number' || !Number.isFinite(value.deletedAt) || value.deletedAt < 0) {
    return false
  }
  if (typeof value.deletedByDeviceId !== 'string' || value.deletedByDeviceId.length === 0) {
    return false
  }
  if (
    value.restoredAt !== undefined &&
    (typeof value.restoredAt !== 'number' || !Number.isFinite(value.restoredAt) || value.restoredAt < 0)
  ) {
    return false
  }
  if (value.sessionId !== undefined && typeof value.sessionId !== 'string') return false
  if (
    value.revision !== undefined &&
    (typeof value.revision !== 'number' || !Number.isFinite(value.revision))
  ) {
    return false
  }
  if (
    value.knownSolveIds !== undefined &&
    (!Array.isArray(value.knownSolveIds) ||
      !value.knownSolveIds.every((id) => typeof id === 'string' && id.length > 0))
  ) {
    return false
  }
  return true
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

function createDeviceId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `device-${Date.now()}-${Math.random().toString(36).slice(2)}`
  }
}

function emptyRecord(deviceId = createDeviceId()): LocalDeletions {
  return { version: 1, deviceId, tombstones: [] }
}

function cloneTombstone(tombstone: Tombstone): Tombstone {
  return {
    kind: tombstone.kind,
    id: tombstone.id,
    deletedAt: tombstone.deletedAt,
    deletedByDeviceId: tombstone.deletedByDeviceId,
    ...(tombstone.sessionId !== undefined ? { sessionId: tombstone.sessionId } : {}),
    ...(tombstone.restoredAt !== undefined ? { restoredAt: tombstone.restoredAt } : {}),
    ...(tombstone.revision !== undefined ? { revision: tombstone.revision } : {}),
    ...(tombstone.knownSolveIds ? { knownSolveIds: [...tombstone.knownSolveIds] } : {}),
  }
}

function parseRecord(value: unknown): LocalDeletions | null {
  if (!isRecord(value) || value.version !== 1) return null
  if (typeof value.deviceId !== 'string' || value.deviceId.length === 0) return null
  if (!Array.isArray(value.tombstones) || !value.tombstones.every(isTombstone)) return null
  return {
    version: 1,
    deviceId: value.deviceId,
    tombstones: value.tombstones.map(cloneTombstone),
  }
}

/** Reads a retired sync ledger only for the local device id and tombstones. */
function parseLegacy(value: unknown): LocalDeletions | null {
  if (!isRecord(value) || value.version !== 1 || !isRecord(value.runtime)) return null
  const deviceId = value.runtime.deviceId
  if (typeof deviceId !== 'string' || deviceId.length === 0) return null
  const tombstones = value.runtime.tombstones
  if (tombstones === undefined) return { version: 1, deviceId, tombstones: [] }
  if (!Array.isArray(tombstones) || !tombstones.every(isTombstone)) return null
  return {
    version: 1,
    deviceId,
    tombstones: tombstones.map(cloneTombstone),
  }
}

function failure(
  reason: LocalDeletionFailureReason,
  raw: string | null | undefined,
  message: string,
): CheckedLocalDeletions {
  return { ok: false, reason, raw, message }
}

/**
 * Strict reader. It never writes. A missing record is valid and empty until
 * the first save. Malformed current or legacy bytes stay untouched.
 */
export function loadLocalDeletionsChecked(
  storage?: StorageLike | null,
): CheckedLocalDeletions {
  const target = storageOrNull(storage)
  if (!target) {
    return failure(
      'unavailable',
      undefined,
      'Deletion records could not be read because browser storage is unavailable.',
    )
  }
  let raw: string | null
  try {
    raw = target.getItem(LOCAL_DELETIONS_KEY)
  } catch {
    return failure(
      'read-error',
      undefined,
      'Deletion records could not be read. The original record has been kept.',
    )
  }
  if (raw !== null) {
    let parsedJson: unknown
    try {
      parsedJson = JSON.parse(raw)
    } catch {
      return failure('invalid-json', raw, 'Deletion records are not valid JSON. They were not replaced.')
    }
    const parsed = parseRecord(parsedJson)
    if (!parsed) {
      if (isRecord(parsedJson) && parsedJson.version !== 1) {
        return failure(
          'unsupported-version',
          raw,
          'Deletion records use a version this CubeLab cannot read. They were not replaced.',
        )
      }
      return failure('invalid-schema', raw, 'Deletion records are damaged. They were not replaced.')
    }
    return { ok: true, data: parsed, raw }
  }

  let legacy: string | null
  try {
    legacy = target.getItem(LEGACY_SYNC_STORAGE_KEY)
  } catch {
    return failure(
      'read-error',
      undefined,
      'Older deletion records could not be read. They were not replaced.',
    )
  }
  if (legacy === null) return { ok: true, data: emptyRecord(), raw: null }
  try {
    const parsed = parseLegacy(JSON.parse(legacy))
    if (!parsed) {
      return failure(
        'invalid-schema',
        legacy,
        'Older deletion records are damaged. They were not replaced.',
      )
    }
    return { ok: true, data: parsed, raw: null }
  } catch {
    return failure(
      'invalid-json',
      legacy,
      'Older deletion records are not valid JSON. They were not replaced.',
    )
  }
}

export function saveLocalDeletions(
  data: LocalDeletions,
  storage?: StorageLike | null,
): boolean {
  const target = storageOrNull(storage)
  if (!target || isSiteResetInProgress()) return false
  const current = loadLocalDeletionsChecked(target)
  if (!current.ok) return false
  try {
    target.setItem(LOCAL_DELETIONS_KEY, JSON.stringify(data))
    cachedDeviceId = data.deviceId
    return true
  } catch {
    return false
  }
}

export function getLocalDeviceId(storage?: StorageLike | null): string {
  if (cachedDeviceId) return cachedDeviceId
  const loaded = loadLocalDeletionsChecked(storage)
  if (!loaded.ok) return createDeviceId()
  cachedDeviceId = loaded.data.deviceId
  if (loaded.raw === null) saveLocalDeletions(loaded.data, storage)
  return cachedDeviceId
}

export function resetLocalDeviceIdCacheForTests(): void {
  cachedDeviceId = null
}

export function createTombstone(
  kind: Tombstone['kind'],
  id: string,
  sessionId: string | undefined,
  deviceId: string,
  knownSolveIds?: readonly string[],
): Tombstone {
  return {
    kind,
    id,
    deletedAt: Date.now(),
    deletedByDeviceId: deviceId,
    ...(sessionId ? { sessionId } : {}),
    ...(knownSolveIds ? { knownSolveIds: [...new Set(knownSolveIds)] } : {}),
  }
}

function mutate(
  storage: StorageLike | null | undefined,
  update: (current: LocalDeletions) => LocalDeletions | null,
): boolean {
  const loaded = loadLocalDeletionsChecked(storage)
  if (!loaded.ok) return false
  const next = update(loaded.data)
  if (!next) return true
  return saveLocalDeletions(next, storage)
}

export function recordDeletion(
  kind: Tombstone['kind'],
  id: string,
  sessionId?: string,
  storage?: StorageLike | null,
): boolean {
  return mutate(storage, (current) => {
    const existing = current.tombstones.find(
      (tombstone) => tombstone.kind === kind && tombstone.id === id,
    )
    if (existing && isActiveTombstone(existing)) return null
    return {
      ...current,
      tombstones: [
        ...current.tombstones.filter(
          (tombstone) => !(tombstone.kind === kind && tombstone.id === id),
        ),
        createTombstone(kind, id, sessionId, current.deviceId),
      ],
    }
  })
}

export function recordSolveDeletions(
  entries: readonly { id: string; sessionId?: string }[],
  storage?: StorageLike | null,
): boolean {
  if (entries.length === 0) return true
  return mutate(storage, (current) => {
    const byId = new Map(entries.map((entry) => [entry.id, entry]))
    const tombstones = current.tombstones.filter(
      (tombstone) => !(tombstone.kind === 'solve' && byId.has(tombstone.id)),
    )
    for (const entry of byId.values()) {
      tombstones.push(createTombstone('solve', entry.id, entry.sessionId, current.deviceId))
    }
    return { ...current, tombstones }
  })
}

export function recordSessionDeletion(session: Session, storage?: StorageLike | null): boolean {
  if (!session.id) return true
  return mutate(storage, (current) => {
    const solveIds = new Set(session.solves.map((solve) => solve.id))
    const tombstones = current.tombstones.filter(
      (tombstone) =>
        !(tombstone.kind === 'session' && tombstone.id === session.id) &&
        !(tombstone.kind === 'solve' && solveIds.has(tombstone.id)),
    )
    tombstones.push(
      createTombstone('session', session.id, undefined, current.deviceId, [...solveIds]),
    )
    for (const solve of session.solves) {
      tombstones.push(createTombstone('solve', solve.id, session.id, current.deviceId))
    }
    return { ...current, tombstones }
  })
}

export function recordAllSessionDeletions(
  sessions: readonly Session[],
  storage?: StorageLike | null,
): boolean {
  if (sessions.length === 0) return true
  return mutate(storage, (current) => {
    const sessionIds = new Set(sessions.map((session) => session.id))
    const solveIds = new Set(sessions.flatMap((session) => session.solves.map((solve) => solve.id)))
    const tombstones = current.tombstones.filter(
      (tombstone) =>
        !(tombstone.kind === 'session' && sessionIds.has(tombstone.id)) &&
        !(tombstone.kind === 'solve' && solveIds.has(tombstone.id)),
    )
    for (const session of sessions) {
      tombstones.push(
        createTombstone(
          'session',
          session.id,
          undefined,
          current.deviceId,
          session.solves.map((solve) => solve.id),
        ),
      )
      for (const solve of session.solves) {
        tombstones.push(createTombstone('solve', solve.id, session.id, current.deviceId))
      }
    }
    return { ...current, tombstones }
  })
}

export function restoreDeletions(
  entries: readonly {
    kind: Tombstone['kind']
    id: string
    knownSolveIds?: readonly string[]
  }[],
  storage?: StorageLike | null,
): boolean {
  if (entries.length === 0) return true
  return mutate(storage, (current) => {
    const now = Date.now()
    const direct = new Set(entries.map((entry) => `${entry.kind}\u0000${entry.id}`))
    const sessionSolveIds = new Set<string>()
    for (const entry of entries) {
      if (entry.kind !== 'session') continue
      for (const solveId of entry.knownSolveIds ?? []) sessionSolveIds.add(solveId)
      const sessionTombstone = current.tombstones.find(
        (tombstone) => tombstone.kind === 'session' && tombstone.id === entry.id,
      )
      for (const solveId of sessionTombstone?.knownSolveIds ?? []) sessionSolveIds.add(solveId)
    }
    let changed = false
    const tombstones = current.tombstones.map((tombstone) => {
      const matches =
        direct.has(`${tombstone.kind}\u0000${tombstone.id}`) ||
        (tombstone.kind === 'solve' && sessionSolveIds.has(tombstone.id))
      if (!matches) return tombstone
      if (tombstone.restoredAt !== undefined && tombstone.restoredAt >= now) return tombstone
      changed = true
      return { ...tombstone, restoredAt: Math.max(now, tombstone.deletedAt + 1) }
    })
    return changed ? { ...current, tombstones } : null
  })
}

/** Drops tombstones after a confirmed replacement. The device id stays. */
export function clearLocalDeletionTombstones(storage?: StorageLike | null): boolean {
  return mutate(storage, (current) =>
    current.tombstones.length === 0 ? null : { ...current, tombstones: [] },
  )
}
