import type { InspectionCountDirection, Penalty } from '../../types'
import { MAX_CUBE_SIZE } from '../cubeNet'
import { isDateTimestamp } from '../dates'
import { getLocalDeviceId } from '../localDeletions'
import { isSiteResetInProgress } from '../siteReset'
import type { StorageLike } from '../storage'
import { MAX_TYPED_TIME_MS } from '../timeEntry'
import { isEligibleMultiplayerEvent } from './events'
import { MAX_TARGET_WINS, MIN_TARGET_WINS } from './machine'
import {
  MATCH_INPUT_KINDS,
  MATCHES_VERSION,
  type MatchDraft,
  type MatchEventOptions,
  type MatchInputKind,
  type MatchInspectionConfig,
  type MatchPlayerConfig,
  type MatchRecord,
  type MatchRound,
  type MatchStatus,
  type MatchesData,
  type OriginalReading,
  type PersistedRoundState,
  type RoundCorrectionEntry,
  type Seat,
  type SeatResult,
} from './types'

export const MATCHES_STORAGE_KEY = 'cubelab:matches:v1'
export const MATCH_DELETIONS_KEY = 'cubelab:match-deletions:v1'
export const MATCHES_BACKUP_SECTION_VERSION = 1

export const MAX_PLAYER_NAME_LENGTH = 40
export const MAX_SCRAMBLE_LENGTH = 4_000
export const MAX_NOTE_LENGTH = 200

const VALID_INPUT_KINDS: ReadonlySet<string> = new Set(MATCH_INPUT_KINDS)
const VALID_ROUND_STATES: ReadonlySet<string> = new Set([
  'scrambling',
  'review',
  'committed',
  'interrupted',
  'void',
])
const VALID_MATCH_STATUSES: ReadonlySet<string> = new Set([
  'in-progress',
  'completed',
  'abandoned',
])

/** Hardware identifiers or secrets must never be persisted inside match records. */
const FORBIDDEN_PERSISTED_KEYS: ReadonlySet<string> = new Set([
  'bluetoothDeviceId',
  'deviceId',
  'audioDeviceId',
  'token',
  'accessToken',
  'stream',
  'audioData',
  'recording',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasForbiddenKeys(record: Record<string, unknown>): boolean {
  return Object.keys(record).some((key) => FORBIDDEN_PERSISTED_KEYS.has(key))
}

function isPenalty(value: unknown): value is Penalty {
  return value === 'none' || value === '+2' || value === 'dnf'
}

function isInputKind(value: unknown): value is MatchInputKind {
  return typeof value === 'string' && VALID_INPUT_KINDS.has(value)
}

function isPositiveTimestamp(value: unknown): value is number {
  return isDateTimestamp(value) && value > 0
}

function isValidRawMs(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value < MAX_TYPED_TIME_MS
  )
}

function isCountDirection(value: unknown): value is InspectionCountDirection {
  return value === 'down' || value === 'up'
}

export function normalizePlayerName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_PLAYER_NAME_LENGTH)
}

export function arePlayerNamesDistinct(left: string, right: string): boolean {
  const a = normalizePlayerName(left)
  const b = normalizePlayerName(right)
  if (!a || !b) return false
  return a.toLocaleLowerCase() !== b.toLocaleLowerCase()
}

function parseOriginalReading(value: unknown): OriginalReading | null | 'invalid' {
  if (value === null) return null
  if (!isRecord(value) || hasForbiddenKeys(value)) return 'invalid'
  if (!isInputKind(value.source)) return 'invalid'
  if (!isPenalty(value.penalty)) return 'invalid'
  if (value.rawMs !== null && !isValidRawMs(value.rawMs)) return 'invalid'
  if (value.rawMs === null && value.penalty !== 'dnf') return 'invalid'
  if (value.inspectionRuling !== null && !isPenalty(value.inspectionRuling)) return 'invalid'
  return {
    source: value.source,
    rawMs: value.rawMs === null ? null : Math.floor(value.rawMs),
    penalty: value.penalty,
    inspectionRuling: value.inspectionRuling,
  }
}

function parseSeatResult(value: unknown): SeatResult | null | 'invalid' {
  if (value === null) return null
  if (!isRecord(value) || hasForbiddenKeys(value)) return 'invalid'
  if (!isInputKind(value.source)) return 'invalid'
  if (!isPenalty(value.penalty)) return 'invalid'
  if (value.rawMs !== null && !isValidRawMs(value.rawMs)) return 'invalid'
  if (value.rawMs === null && value.penalty !== 'dnf') return 'invalid'
  if (value.inspectionRuling !== null && !isPenalty(value.inspectionRuling)) return 'invalid'
  if (typeof value.manualOverride !== 'boolean') return 'invalid'
  const originalReading = parseOriginalReading(value.originalReading)
  if (originalReading === 'invalid') return 'invalid'
  if (value.needsReview !== undefined && typeof value.needsReview !== 'boolean') return 'invalid'
  if (
    value.note !== undefined &&
    (typeof value.note !== 'string' || value.note.length > MAX_NOTE_LENGTH)
  ) {
    return 'invalid'
  }
  return {
    source: value.source,
    rawMs: value.rawMs === null ? null : Math.floor(value.rawMs),
    penalty: value.penalty,
    inspectionRuling: value.inspectionRuling,
    originalReading,
    manualOverride: value.manualOverride,
    ...(value.needsReview === true ? { needsReview: true } : {}),
    ...(typeof value.note === 'string' && value.note.length > 0 ? { note: value.note } : {}),
  }
}

function parseCorrectionEntry(value: unknown): RoundCorrectionEntry | null {
  if (!isRecord(value) || hasForbiddenKeys(value)) return null
  if (!isPositiveTimestamp(value.at)) return null
  if (value.seat !== 'left' && value.seat !== 'right') return null
  if (value.previousRawMs !== null && !isValidRawMs(value.previousRawMs)) return null
  if (!isPenalty(value.previousPenalty)) return null
  if (value.previousRawMs === null && value.previousPenalty !== 'dnf') return null
  if (value.nextRawMs !== null && !isValidRawMs(value.nextRawMs)) return null
  if (!isPenalty(value.nextPenalty)) return null
  if (value.nextRawMs === null && value.nextPenalty !== 'dnf') return null
  if (
    value.reason !== undefined &&
    (typeof value.reason !== 'string' || value.reason.length > MAX_NOTE_LENGTH)
  ) {
    return null
  }
  return {
    at: value.at,
    seat: value.seat,
    previousRawMs: value.previousRawMs === null ? null : Math.floor(value.previousRawMs),
    previousPenalty: value.previousPenalty,
    nextRawMs: value.nextRawMs === null ? null : Math.floor(value.nextRawMs),
    nextPenalty: value.nextPenalty,
    ...(typeof value.reason === 'string' && value.reason.length > 0 ? { reason: value.reason } : {}),
  }
}

function parseMatchRound(
  value: unknown,
  expectedOrdinal: number,
  inspectionEnabled: boolean,
): MatchRound | null {
  if (!isRecord(value) || hasForbiddenKeys(value)) return null
  if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 128) return null
  if (value.ordinal !== expectedOrdinal) return null
  if (
    typeof value.scramble !== 'string' ||
    value.scramble.trim().length === 0 ||
    value.scramble.length > MAX_SCRAMBLE_LENGTH
  ) {
    return null
  }
  if (typeof value.state !== 'string' || !VALID_ROUND_STATES.has(value.state)) return null
  const state = value.state as PersistedRoundState
  if (!isRecord(value.seats)) return null
  const left = parseSeatResult(value.seats.left)
  const right = parseSeatResult(value.seats.right)
  if (left === 'invalid' || right === 'invalid') return null

  if (state === 'committed') {
    if (!left || !right) return null
    if (left.needsReview || right.needsReview) return null
    if (inspectionEnabled && (left.inspectionRuling === null || right.inspectionRuling === null)) {
      return null
    }
    if (!isPositiveTimestamp(value.confirmedAt)) return null
  } else {
    if (value.confirmedAt !== null && !isPositiveTimestamp(value.confirmedAt)) return null
  }

  if (
    value.idempotencyKey !== undefined &&
    (typeof value.idempotencyKey !== 'string' || value.idempotencyKey.length === 0 || value.idempotencyKey.length > 128)
  ) {
    return null
  }
  if (
    value.voidReason !== undefined &&
    (typeof value.voidReason !== 'string' || value.voidReason.length > MAX_NOTE_LENGTH)
  ) {
    return null
  }

  let correctionHistory: RoundCorrectionEntry[] | undefined
  if (value.correctionHistory !== undefined) {
    if (!Array.isArray(value.correctionHistory)) return null
    correctionHistory = []
    for (const entry of value.correctionHistory) {
      const parsed = parseCorrectionEntry(entry)
      if (!parsed) return null
      correctionHistory.push(parsed)
    }
  }

  return {
    id: value.id,
    ordinal: value.ordinal,
    scramble: value.scramble,
    state,
    seats: { left, right },
    confirmedAt: value.confirmedAt === null ? null : value.confirmedAt,
    ...(value.idempotencyKey ? { idempotencyKey: value.idempotencyKey } : {}),
    ...(value.voidReason ? { voidReason: value.voidReason } : {}),
    ...(correctionHistory && correctionHistory.length > 0 ? { correctionHistory } : {}),
  }
}

function parsePlayerConfig(value: unknown): MatchPlayerConfig | null {
  if (!isRecord(value) || hasForbiddenKeys(value)) return null
  if (typeof value.name !== 'string') return null
  const name = normalizePlayerName(value.name)
  if (!name || name !== value.name.trim()) return null
  if (!isInputKind(value.inputKind)) return null
  return { name, inputKind: value.inputKind }
}

function parseInspectionConfig(value: unknown): MatchInspectionConfig | null {
  if (!isRecord(value) || hasForbiddenKeys(value)) return null
  if (typeof value.enabled !== 'boolean') return null
  if (!isCountDirection(value.countDirection)) return null
  if (typeof value.warning8s !== 'boolean') return null
  if (typeof value.warning12s !== 'boolean') return null
  return {
    enabled: value.enabled,
    countDirection: value.countDirection,
    warning8s: value.warning8s,
    warning12s: value.warning12s,
  }
}

function parseEventOptions(value: unknown, event: string): MatchEventOptions | undefined | 'invalid' {
  if (value === undefined) return undefined
  if (!isRecord(value) || hasForbiddenKeys(value)) return 'invalid'
  if (value.cubeSize !== undefined) {
    if (
      event !== 'cubennn' ||
      typeof value.cubeSize !== 'number' ||
      !Number.isInteger(value.cubeSize) ||
      value.cubeSize < 2 ||
      value.cubeSize > MAX_CUBE_SIZE
    ) {
      return 'invalid'
    }
    return { cubeSize: value.cubeSize }
  }
  return undefined
}

export function parseMatchRecord(value: unknown): MatchRecord | null {
  if (!isRecord(value) || hasForbiddenKeys(value)) return null
  if (typeof value.id !== 'string' || value.id.length === 0 || value.id.length > 128) return null
  if (value.version !== 1) return null
  if (
    typeof value.revision !== 'number' ||
    !Number.isInteger(value.revision) ||
    value.revision < 0
  ) {
    return null
  }
  if (!isPositiveTimestamp(value.createdAt)) return null
  if (!isPositiveTimestamp(value.updatedAt) || value.updatedAt < value.createdAt) return null
  if (typeof value.event !== 'string' || !isEligibleMultiplayerEvent(value.event)) return null
  const eventOptions = parseEventOptions(value.eventOptions, value.event)
  if (eventOptions === 'invalid') return null
  if (!isRecord(value.players)) return null
  const left = parsePlayerConfig(value.players.left)
  const right = parsePlayerConfig(value.players.right)
  if (!left || !right || !arePlayerNamesDistinct(left.name, right.name)) return null
  if (
    typeof value.targetWins !== 'number' ||
    !Number.isInteger(value.targetWins) ||
    value.targetWins < MIN_TARGET_WINS ||
    value.targetWins > MAX_TARGET_WINS
  ) {
    return null
  }
  const inspection = parseInspectionConfig(value.inspection)
  if (!inspection) return null
  if (typeof value.status !== 'string' || !VALID_MATCH_STATUSES.has(value.status)) return null
  if (!Array.isArray(value.roundOrder) || !Array.isArray(value.rounds)) return null
  if (value.roundOrder.length !== value.rounds.length) return null

  const seenRoundIds = new Set<string>()
  const rounds: MatchRound[] = []
  for (let index = 0; index < value.rounds.length; index += 1) {
    const parsed = parseMatchRound(value.rounds[index], index + 1, inspection.enabled)
    if (!parsed) return null
    if (seenRoundIds.has(parsed.id)) return null
    if (value.roundOrder[index] !== parsed.id) return null
    seenRoundIds.add(parsed.id)
    rounds.push(parsed)
  }

  return {
    id: value.id,
    version: 1,
    revision: value.revision,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    event: value.event,
    ...(eventOptions ? { eventOptions } : {}),
    players: { left, right },
    targetWins: value.targetWins,
    inspection,
    status: value.status as MatchStatus,
    roundOrder: rounds.map((round) => round.id),
    rounds,
  }
}

function parseMatchDraft(
  value: unknown,
  matchIds: ReadonlySet<string>,
): MatchDraft | null | 'invalid' {
  if (value === null) return null
  if (!isRecord(value) || hasForbiddenKeys(value)) return 'invalid'
  if (typeof value.matchId !== 'string' || !matchIds.has(value.matchId)) return 'invalid'
  if (typeof value.roundId !== 'string' || value.roundId.length === 0 || value.roundId.length > 128) {
    return 'invalid'
  }
  if (typeof value.ordinal !== 'number' || !Number.isInteger(value.ordinal) || value.ordinal < 1) {
    return 'invalid'
  }
  if (
    typeof value.scramble !== 'string' ||
    value.scramble.trim().length === 0 ||
    value.scramble.length > MAX_SCRAMBLE_LENGTH
  ) {
    return 'invalid'
  }
  if (value.phase !== 'scrambling' && value.phase !== 'review' && value.phase !== 'interrupted') {
    return 'invalid'
  }
  if (!isRecord(value.seats)) return 'invalid'
  const left = parseSeatResult(value.seats.left)
  const right = parseSeatResult(value.seats.right)
  if (left === 'invalid' || right === 'invalid') return 'invalid'
  if (!isPositiveTimestamp(value.updatedAt)) return 'invalid'
  if (
    value.reason !== undefined &&
    (typeof value.reason !== 'string' || value.reason.length > MAX_NOTE_LENGTH)
  ) {
    return 'invalid'
  }
  return {
    matchId: value.matchId,
    roundId: value.roundId,
    ordinal: value.ordinal,
    scramble: value.scramble,
    phase: value.phase,
    seats: { left, right },
    updatedAt: value.updatedAt,
    ...(typeof value.reason === 'string' && value.reason.length > 0 ? { reason: value.reason } : {}),
  }
}

export function createEmptyMatchesData(): MatchesData {
  return {
    version: MATCHES_VERSION,
    matches: [],
    draft: null,
  }
}

export type MatchesParseResult =
  | { readonly ok: true; readonly data: MatchesData }
  | { readonly ok: false; readonly reason: 'invalid-schema' | 'unsupported-version'; readonly error: string }

export function parseMatchesData(value: unknown): MatchesParseResult {
  if (!isRecord(value) || hasForbiddenKeys(value)) {
    return {
      ok: false,
      reason: 'invalid-schema',
      error: 'Saved match history has an invalid format.',
    }
  }
  if (typeof value.version !== 'number' || !Number.isInteger(value.version)) {
    return {
      ok: false,
      reason: 'invalid-schema',
      error: 'Saved match history is missing a valid schema version.',
    }
  }
  if (value.version !== MATCHES_VERSION) {
    return {
      ok: false,
      reason: 'unsupported-version',
      error: `Saved match history uses schema v${value.version}, which this build cannot open safely.`,
    }
  }
  if (!Array.isArray(value.matches)) {
    return {
      ok: false,
      reason: 'invalid-schema',
      error: 'Saved match history is missing its match list.',
    }
  }
  const seenIds = new Set<string>()
  const matches: MatchRecord[] = []
  for (const candidate of value.matches) {
    const match = parseMatchRecord(candidate)
    if (!match || seenIds.has(match.id)) {
      return {
        ok: false,
        reason: 'invalid-schema',
        error: 'Saved match history contains an invalid or duplicate match record.',
      }
    }
    seenIds.add(match.id)
    matches.push(match)
  }
  const draft = parseMatchDraft(value.draft ?? null, seenIds)
  if (draft === 'invalid') {
    return {
      ok: false,
      reason: 'invalid-schema',
      error: 'Saved match history contains an invalid active round draft.',
    }
  }
  return {
    ok: true,
    data: {
      version: MATCHES_VERSION,
      matches,
      draft,
    },
  }
}

export function assertMatchesData(value: unknown): asserts value is MatchesData {
  const parsed = parseMatchesData(value)
  if (!parsed.ok) throw new Error(parsed.error)
}

export function cloneMatchesData(data: MatchesData): MatchesData {
  assertMatchesData(data)
  return JSON.parse(JSON.stringify(data)) as MatchesData
}

export function serializeMatchesData(data: MatchesData): string {
  const checked = parseMatchesData(data)
  if (!checked.ok) throw new Error(checked.error)
  return JSON.stringify(checked.data)
}

export interface MatchesBackupSection {
  readonly version: typeof MATCHES_BACKUP_SECTION_VERSION
  readonly data: MatchesData
}

export function createMatchesBackupSection(data: MatchesData): MatchesBackupSection {
  return {
    version: MATCHES_BACKUP_SECTION_VERSION,
    data: cloneMatchesData(data),
  }
}

export type MatchesBackupSectionParseResult =
  | { readonly ok: true; readonly section: MatchesBackupSection }
  | { readonly ok: false; readonly error: string }

export function parseMatchesBackupSection(value: unknown): MatchesBackupSectionParseResult {
  if (!isRecord(value)) {
    return { ok: false, error: 'The backup match history section is malformed.' }
  }
  if (value.version !== MATCHES_BACKUP_SECTION_VERSION) {
    return {
      ok: false,
      error: 'This backup uses an unsupported match history schema version.',
    }
  }
  const parsed = parseMatchesData(value.data)
  if (!parsed.ok) return { ok: false, error: parsed.error }
  return {
    ok: true,
    section: {
      version: MATCHES_BACKUP_SECTION_VERSION,
      data: parsed.data,
    },
  }
}

export interface MatchesSummary {
  readonly matches: number
  readonly rounds: number
  readonly hasDraft: boolean
}

export function summarizeMatchesData(data: MatchesData): MatchesSummary {
  return {
    matches: data.matches.length,
    rounds: data.matches.reduce((total, match) => total + match.rounds.length, 0),
    hasDraft: data.draft !== null,
  }
}

// Local deletion metadata for Undo and auditability (excluded from portable backups).

export interface MatchDeletionTombstone {
  kind: 'match'
  id: string
  deletedAt: number
  deletedByDeviceId: string
  restoredAt?: number
}

export interface MatchDeletionState {
  version: 1
  deviceId: string
  tombstones: MatchDeletionTombstone[]
}

function defaultStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null
    return window.localStorage
  } catch {
    return null
  }
}

function isMatchTombstone(value: unknown): value is MatchDeletionTombstone {
  if (!isRecord(value)) return false
  if (value.kind !== 'match') return false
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
  return true
}

export function loadMatchDeletions(
  storage: StorageLike | null = defaultStorage(),
): MatchDeletionState | null {
  if (!storage) return { version: 1, deviceId: getLocalDeviceId(storage), tombstones: [] }
  let raw: string | null
  try {
    raw = storage.getItem(MATCH_DELETIONS_KEY)
  } catch {
    return null
  }
  if (!raw) return { version: 1, deviceId: getLocalDeviceId(storage), tombstones: [] }
  try {
    const parsed = JSON.parse(raw) as unknown
    if (
      !isRecord(parsed) ||
      parsed.version !== 1 ||
      typeof parsed.deviceId !== 'string' ||
      parsed.deviceId.length === 0 ||
      !Array.isArray(parsed.tombstones) ||
      !parsed.tombstones.every(isMatchTombstone)
    ) {
      return null
    }
    return {
      version: 1,
      deviceId: parsed.deviceId,
      tombstones: parsed.tombstones.map((t) => ({ ...t })),
    }
  } catch {
    return null
  }
}

export function saveMatchDeletions(
  state: MatchDeletionState,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage || isSiteResetInProgress()) return false
  const current = loadMatchDeletions(storage)
  if (!current && storage.getItem(MATCH_DELETIONS_KEY)) return false
  try {
    storage.setItem(MATCH_DELETIONS_KEY, JSON.stringify(state))
    return true
  } catch {
    return false
  }
}

export function recordMatchDeletion(
  matchId: string,
  storage: StorageLike | null = defaultStorage(),
  at = Date.now(),
): boolean {
  const current = loadMatchDeletions(storage)
  if (!current) return false
  const remaining = current.tombstones.filter((entry) => entry.id !== matchId)
  return saveMatchDeletions(
    {
      ...current,
      tombstones: [
        ...remaining,
        {
          kind: 'match',
          id: matchId,
          deletedAt: at,
          deletedByDeviceId: current.deviceId,
        },
      ],
    },
    storage,
  )
}

export function revokeMatchDeletion(
  matchId: string,
  storage: StorageLike | null = defaultStorage(),
  at = Date.now(),
): boolean {
  const current = loadMatchDeletions(storage)
  if (!current) return false
  const next = current.tombstones.map((entry) =>
    entry.id === matchId
      ? { ...entry, restoredAt: Math.max(at, entry.deletedAt + 1) }
      : entry,
  )
  return saveMatchDeletions({ ...current, tombstones: next }, storage)
}

export function clearMatchDeletionTombstones(
  storage: StorageLike | null = defaultStorage(),
): boolean {
  const current = loadMatchDeletions(storage)
  if (!current) return false
  if (current.tombstones.length === 0) return true
  return saveMatchDeletions({ ...current, tombstones: [] }, storage)
}

export type { Seat }
