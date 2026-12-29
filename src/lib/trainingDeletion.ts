/**
 * Durable Training deletion intent. Records are written before local history
 * vanishes and revoked on Undo or a failed local write.
 *
 * Tombstones live in `cubelab:training-deletions:v1`. A previous
 * `cubelab:training-sync:v1` ledger is read once for those tombstones and is
 * not written again.
 */
import type { TrainingAttempt, TrainingPreset, TrainingVisit } from './training/types'
import type { StorageLike } from './storage'
import { getLocalDeviceId } from './localDeletions'
import { isSiteResetInProgress } from './siteReset'

export const TRAINING_DELETIONS_KEY = 'cubelab:training-deletions:v1'
const LEGACY_TRAINING_SYNC_KEY = 'cubelab:training-sync:v1'

export type TrainingTombstoneKind = 'attempt' | 'visit' | 'preset'

export interface TrainingTombstone {
  kind: TrainingTombstoneKind
  id: string
  visitId?: string
  attemptIds?: string[]
  deletedAt: number
  deletedByDeviceId: string
  restoredAt?: number
}

export interface TrainingDeletionState {
  version: 1
  deviceId: string
  tombstones: TrainingTombstone[]
}

export interface TrainingDeletionLedger {
  recordAttemptDeletion(attempt: TrainingAttempt, at?: number): boolean
  revokeAttemptDeletion(attemptId: string, at?: number): boolean
  recordVisitDeletion(visit: TrainingVisit, at?: number): boolean
  revokeVisitDeletion(visitId: string, at?: number): boolean
  recordPresetDeletion(preset: TrainingPreset, at?: number): boolean
  revokePresetDeletion(presetId: string, at?: number): boolean
  recordArchivedSessionDeletion(
    visit: TrainingVisit,
    attempts: readonly TrainingAttempt[],
    at?: number,
  ): boolean
  revokeArchivedSessionDeletion(
    visitId: string,
    attemptIds: readonly string[],
    at?: number,
  ): boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isTombstone(value: unknown): value is TrainingTombstone {
  if (!isRecord(value)) return false
  if (value.kind !== 'attempt' && value.kind !== 'visit' && value.kind !== 'preset') return false
  if (typeof value.id !== 'string' || value.id.length === 0) return false
  if (typeof value.deletedAt !== 'number' || !Number.isFinite(value.deletedAt) || value.deletedAt < 0) {
    return false
  }
  if (typeof value.deletedByDeviceId !== 'string' || value.deletedByDeviceId.length === 0) return false
  if (
    value.restoredAt !== undefined &&
    (typeof value.restoredAt !== 'number' || !Number.isFinite(value.restoredAt) || value.restoredAt < 0)
  ) {
    return false
  }
  if (value.visitId !== undefined && typeof value.visitId !== 'string') return false
  if (
    value.attemptIds !== undefined &&
    (!Array.isArray(value.attemptIds) ||
      !value.attemptIds.every((id) => typeof id === 'string' && id.length > 0))
  ) {
    return false
  }
  return true
}

function cloneTombstone(tombstone: TrainingTombstone): TrainingTombstone {
  return {
    kind: tombstone.kind,
    id: tombstone.id,
    deletedAt: tombstone.deletedAt,
    deletedByDeviceId: tombstone.deletedByDeviceId,
    ...(tombstone.visitId !== undefined ? { visitId: tombstone.visitId } : {}),
    ...(tombstone.attemptIds ? { attemptIds: [...tombstone.attemptIds] } : {}),
    ...(tombstone.restoredAt !== undefined ? { restoredAt: tombstone.restoredAt } : {}),
  }
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

function parseState(value: unknown): TrainingDeletionState | null {
  if (!isRecord(value) || value.version !== 1) return null
  if (typeof value.deviceId !== 'string' || value.deviceId.length === 0) return null
  if (!Array.isArray(value.tombstones) || !value.tombstones.every(isTombstone)) return null
  return {
    version: 1,
    deviceId: value.deviceId,
    tombstones: value.tombstones.map(cloneTombstone),
  }
}

function parseLegacy(value: unknown): TrainingDeletionState | null {
  if (!isRecord(value) || !isRecord(value.runtime)) return null
  const deviceId = value.runtime.deviceId
  if (typeof deviceId !== 'string' || deviceId.length === 0) return null
  const tombstones = value.runtime.tombstones
  if (tombstones === undefined) return { version: 1, deviceId, tombstones: [] }
  if (!Array.isArray(tombstones) || !tombstones.every(isTombstone)) return null
  return { version: 1, deviceId, tombstones: tombstones.map(cloneTombstone) }
}

/**
 * Returns null when the stored bytes are damaged. An absent record is empty.
 * This reader does not write.
 */
export function loadTrainingDeletions(
  storage: StorageLike | null = defaultStorage(),
): TrainingDeletionState | null {
  if (!storage) return { version: 1, deviceId: getLocalDeviceId(storage), tombstones: [] }
  let raw: string | null
  try {
    raw = storage.getItem(TRAINING_DELETIONS_KEY)
  } catch {
    return null
  }
  if (raw) {
    try {
      return parseState(JSON.parse(raw))
    } catch {
      return null
    }
  }
  let legacy: string | null
  try {
    legacy = storage.getItem(LEGACY_TRAINING_SYNC_KEY)
  } catch {
    return null
  }
  if (!legacy) return { version: 1, deviceId: getLocalDeviceId(storage), tombstones: [] }
  try {
    return parseLegacy(JSON.parse(legacy))
  } catch {
    return null
  }
}

export function saveTrainingDeletions(
  data: TrainingDeletionState,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage || isSiteResetInProgress()) return false
  const current = loadTrainingDeletions(storage)
  if (!current && storage.getItem(TRAINING_DELETIONS_KEY)) return false
  if (!current && storage.getItem(LEGACY_TRAINING_SYNC_KEY)) return false
  try {
    storage.setItem(TRAINING_DELETIONS_KEY, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}

export function clearTrainingDeletionTombstones(
  storage: StorageLike | null = defaultStorage(),
): boolean {
  const current = loadTrainingDeletions(storage)
  if (!current) return false
  if (current.tombstones.length === 0) return true
  return saveTrainingDeletions({ ...current, tombstones: [] }, storage)
}

function isActiveTombstone(tombstone: TrainingTombstone): boolean {
  return tombstone.restoredAt === undefined || tombstone.restoredAt <= tombstone.deletedAt
}

export function isTrainingRecordDeleted(state: TrainingDeletionState, kind: TrainingTombstoneKind, id: string): boolean {
  return state.tombstones.some((tombstone) =>
    tombstone.kind === kind && tombstone.id === id && isActiveTombstone(tombstone))
}

function upsertTombstones(
  current: readonly TrainingTombstone[],
  additions: readonly TrainingTombstone[],
): TrainingTombstone[] {
  const next = [...current]
  for (const addition of additions) {
    const index = next.findIndex(
      (candidate) => candidate.kind === addition.kind && candidate.id === addition.id,
    )
    if (index !== -1 && isActiveTombstone(next[index]!)) continue
    if (index !== -1) next.splice(index, 1)
    next.push(addition)
  }
  return next
}

function replaceTombstones(
  storage: StorageLike | null | undefined,
  additions: readonly TrainingTombstone[],
): boolean {
  const current = loadTrainingDeletions(storage)
  if (!current) return false
  return saveTrainingDeletions(
    { ...current, tombstones: upsertTombstones(current.tombstones, additions) },
    storage,
  )
}

function revokeTombstones(
  storage: StorageLike | null | undefined,
  keys: readonly Pick<TrainingTombstone, 'kind' | 'id'>[],
  at: number,
): boolean {
  const current = loadTrainingDeletions(storage)
  if (!current) return false
  const next = current.tombstones.map((tombstone) => {
    if (!keys.some((key) => key.kind === tombstone.kind && key.id === tombstone.id)) return tombstone
    if (!isActiveTombstone(tombstone)) return tombstone
    return { ...tombstone, restoredAt: Math.max(at, tombstone.deletedAt + 1) }
  })
  return saveTrainingDeletions({ ...current, tombstones: next }, storage)
}

function recordDeletion(
  kind: TrainingTombstone['kind'],
  id: string,
  storage: StorageLike | null | undefined,
  at: number,
  extra: Pick<TrainingTombstone, 'visitId' | 'attemptIds'> = {},
): boolean {
  const current = loadTrainingDeletions(storage)
  if (!current) return false
  return replaceTombstones(storage, [
    {
      kind,
      id,
      ...extra,
      deletedAt: at,
      deletedByDeviceId: current.deviceId,
    },
  ])
}

function revokeDeletion(
  kind: TrainingTombstone['kind'],
  id: string,
  storage: StorageLike | null | undefined,
  at: number,
): boolean {
  return revokeTombstones(storage, [{ kind, id }], at)
}

export function createTrainingDeletionLedger(
  storage?: StorageLike | null,
): TrainingDeletionLedger {
  const target = storage
  return {
    recordAttemptDeletion(attempt, at = Date.now()) {
      return recordDeletion('attempt', attempt.id, target, at, { visitId: attempt.visitId })
    },
    revokeAttemptDeletion(attemptId, at = Date.now()) {
      return revokeDeletion('attempt', attemptId, target, at)
    },
    recordVisitDeletion(visit, at = Date.now()) {
      return recordDeletion('visit', visit.id, target, at, { attemptIds: [...visit.attemptIds] })
    },
    revokeVisitDeletion(visitId, at = Date.now()) {
      return revokeDeletion('visit', visitId, target, at)
    },
    recordPresetDeletion(preset, at = Date.now()) {
      return recordDeletion('preset', preset.id, target, at)
    },
    revokePresetDeletion(presetId, at = Date.now()) {
      return revokeDeletion('preset', presetId, target, at)
    },
    recordArchivedSessionDeletion(visit, attempts, at = Date.now()) {
      const current = loadTrainingDeletions(target)
      if (!current) return false
      return replaceTombstones(target, [
        {
          kind: 'visit',
          id: visit.id,
          attemptIds: [...visit.attemptIds],
          deletedAt: at,
          deletedByDeviceId: current.deviceId,
        },
        ...attempts.map((attempt) => ({
          kind: 'attempt' as const,
          id: attempt.id,
          visitId: attempt.visitId,
          deletedAt: at,
          deletedByDeviceId: current.deviceId,
        })),
      ])
    },
    revokeArchivedSessionDeletion(visitId, attemptIds, at = Date.now()) {
      return revokeTombstones(
        target,
        [{ kind: 'visit', id: visitId }, ...attemptIds.map((id) => ({ kind: 'attempt' as const, id }))],
        at,
      )
    },
  }
}

export const browserTrainingDeletionLedger = createTrainingDeletionLedger()
