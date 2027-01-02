/**
 * Complete cloud backup format, version 1 (2026-12-07).
 *
 * Distinct from native `cubelab-backup` and from `cubelab-backup-*` /
 * `cubelab-training-*` Drive files. A file is gzip JSON named
 * `cubelab-full-backup-<uuid>.json.gz`. Unknown versions are rejected.
 *
 * Portable contents are the IndexedDB sessions (every solve, order, transfers,
 * competition metadata), settings, the complete Training store, and portable
 * presentation preferences: the selected tool, whether the tool panel is open,
 * timer and Training panel positions, the scramble view, and Training
 * statistics layout. Training is required even when empty. Domain checks reuse
 * the native backup parsers.
 *
 * Excluded as device-local or non-portable: OAuth tokens, retired sync
 * ledgers, device IDs, backup schedule counters, this file's inflight record,
 * undo/replacement journals, recovery copies of unsaved solves, Training
 * attempts and edits, the theme cache,
 * onboarding drafts, and sessionStorage. The device label is display metadata
 * for the file list and is not restored as an identity.
 *
 * Downgrade: an older build does not read this format. Restoring it requires
 * this generation of CubeLab. Native file backup and csTimer import are
 * unchanged. Limits match the checked gzip path: 16 MiB encoded, 64 MiB JSON.
 */
import type { SessionsData, Settings } from '../types'
import { DEFAULT_SUB_X_TARGETS_MS } from './analyticsSettings'
import { createBackup, parseBackupValue, BACKUP_APP, BACKUP_FORMAT, BACKUP_VERSION } from './backup'
import { canonicalJson, sameJson } from './repository/blocks'
import {
  MAX_PORTABLE_BACKUP_BYTES,
  MAX_PORTABLE_JSON_BYTES,
} from './backupLimits'
import { gunzipBytes, gzipBytes, isGzipBytes } from './portableBackup'
import { countSolves } from './sessions'
import { parseSetting, parseSettingsData, SETTINGS_FIELD_KEYS } from './settingsDefinitions'
import { parseSessionsData } from './storage'
import {
  createTrainingBackupSection,
  parseTrainingBackupSection,
} from './training/backupSection'
import type { TrainingData } from './training/types'
import {
  createEmptyMatchesData,
  createMatchesBackupSection,
  parseMatchesBackupSection,
} from './multiplayer/storage'
import type { MatchesData } from './multiplayer/types'
import type { DriveFile } from './driveTransport'
import {
  capturePresentation,
  isFullBackupPresentation,
  type FullBackupPresentation,
} from './presentationBackup'

export const FULL_BACKUP_APP = 'CubeLab'
export const FULL_BACKUP_FORMAT = 'cubelab-full-backup'
export const MIN_FULL_BACKUP_VERSION = 1
export const FULL_BACKUP_VERSION = 2
export const FULL_BACKUP_KEEP = 10
export const FULL_BACKUP_FILE_PREFIX = 'cubelab-full-backup-'
/** Google allows 124 bytes for a property's key and value together. Forty characters always fit beside `name`. */
export const MAX_BACKUP_NAME_LENGTH = 40

export interface FullBackupCounts {
  sessions: number
  solves: number
  trainingAttempts: number
  matches: number
}

export interface FullBackupPortable {
  sessions: SessionsData
  settings: Settings
  training: TrainingData
  presentation: FullBackupPresentation
  matches: MatchesData
}

export interface OpenedFullBackup extends FullBackupPortable {
  id: string
  createdAt: string
  deviceLabel: string
  counts: FullBackupCounts
}

export type FullBackupSummary = Pick<OpenedFullBackup, 'id' | 'createdAt' | 'deviceLabel' | 'counts'>

export function backupSummary({ id, createdAt, deviceLabel, counts }: FullBackupSummary): FullBackupSummary {
  return { id, createdAt, deviceLabel, counts }
}

export interface ListedFullBackup {
  fileId: string
  name: string
  createdTime: string
  byteSize: number | null
  backupId: string
  /** The name a person gave it. */
  label?: string
  /** Set on the copy a rename saved, so it wins over the file it replaces. */
  renamedAt?: string
  deviceLabel: string
  sessions: number
  solves: number
  trainingAttempts: number
  matches: number
  sha256: string
}

export type FullBackupFailure = { ok: false; error: string }

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sameKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value)
  return actual.length === keys.length && keys.every((key) => actual.includes(key))
}

export function isFullBackupFileName(name: string): boolean {
  const match = new RegExp(
    `^${FULL_BACKUP_FILE_PREFIX}([0-9a-f-]{36})\\.json\\.gz$`,
    'i',
  ).exec(name)
  return match !== null && UUID_PATTERN.test(match[1] ?? '')
}

export function fullBackupFileName(id: string): string {
  return `${FULL_BACKUP_FILE_PREFIX}${id}.json.gz`
}

export function backupIdFromFileName(name: string): string | null {
  const match = new RegExp(
    `^${FULL_BACKUP_FILE_PREFIX}([0-9a-f-]{36})\\.json\\.gz$`,
    'i',
  ).exec(name)
  if (!match || !UUID_PATTERN.test(match[1] ?? '')) return null
  return (match[1] ?? '').toLowerCase()
}

function withoutControlCharacters(value: string): string {
  let cleaned = ''
  for (const character of value) {
    const code = character.charCodeAt(0)
    cleaned += code <= 31 || code === 127 ? ' ' : character
  }
  return cleaned
}

export function sanitizeDeviceLabel(value: string): string {
  const cleaned = withoutControlCharacters(value).replace(/\s+/g, ' ').trim()
  return (cleaned.length > 0 ? cleaned : 'This browser').slice(0, 80)
}

/** An empty result means no name. */
export function sanitizeBackupName(value: string): string {
  let name = ''
  for (const character of withoutControlCharacters(value).replace(/\s+/g, ' ').trim()) {
    if (name.length + character.length > MAX_BACKUP_NAME_LENGTH) break
    name += character
  }
  return name.trim()
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const digest = await crypto.subtle.digest('SHA-256', copy)
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/** Lets input and painting run between stages. A hidden tab can delay a timer by a minute. */
function pause(): Promise<void> {
  if (typeof document === 'undefined' || document.hidden) return Promise.resolve()
  return new Promise((resolve) => { setTimeout(resolve, 0) })
}

function countsFor(data: FullBackupPortable): FullBackupCounts {
  return {
    sessions: data.sessions.sessions.length,
    solves: countSolves(data.sessions.sessions),
    trainingAttempts: data.training.attempts.length,
    matches: data.matches.matches.length,
  }
}

/**
 * Settings that existed when complete backups began (2026-12-09). Every backup
 * holds them, so one missing here means a damaged file. Do not add to this list:
 * a setting added later is absent from older backups.
 */
const SETTINGS_IN_EVERY_BACKUP: ReadonlySet<keyof Settings> = new Set([
  'inspectionEnabled',
  'inspectionCountDirection',
  'timerUpdateMode',
  'holdDurationMs',
  'stopWithAnyKey',
  'showTimerDecimalSmall',
  'hideEvenTimerSeconds',
  'uiZoomPercent',
  'statsPanelHeightPercent',
  'scrambleAlignment',
  'scrambleLimitHeight',
  'scrambleAction',
  'alertChannel',
  'alertVolume',
  'inspectionWarning8s',
  'inspectionWarning12s',
  'inspectionWarningVisualScope',
  'accentColor',
  'theme',
  'appearance',
  'averageTrimBetter',
  'averageTrimWorse',
  'showSessionSolveProgress',
  'showSessionTotalTime',
  'statVisibility',
  'customAverages',
  'statMetricVisibility',
  'statTargetsMs',
  'statPrecision',
  'timeTrendScale',
  'timeTrendCutoff',
  'analytics',
])

/** Fill in settings newer than the backup, as the parser does, so the rest can be compared. */
function settingsComparable(original: Record<string, unknown>): Record<string, unknown> {
  const filled: Record<string, unknown> = { ...original }
  for (const key of SETTINGS_FIELD_KEYS) {
    if (!(key in original) && !SETTINGS_IN_EVERY_BACKUP.has(key)) {
      filled[key] = parseSetting(key, original)
    }
  }
  // Three settings were replaced. The parser has already read their old values.
  if (typeof original.showTimerProgressBars === 'boolean') delete filled.showTimerProgressBars
  if (typeof original.mergedWorkspace === 'boolean') delete filled.mergedWorkspace
  if (original.practiceGoal === null || (isRecord(original.practiceGoal) &&
    sameJson(filled.practiceGoals, [{ ...original.practiceGoal, pinned: true }]))) delete filled.practiceGoal
  // An event added after the backup has no Sub-X target in it; the parser
  // supplies the default. Every target the file does contain stays compared.
  if (isRecord(original.analytics) && isRecord(original.analytics.subXTargetsMs)) {
    filled.analytics = {
      ...original.analytics,
      subXTargetsMs: { ...DEFAULT_SUB_X_TARGETS_MS, ...original.analytics.subXTargetsMs },
    }
  }
  // Solve breakdown came after backups. The parser adds it last. Any other
  // missing section still counts as damage.
  if (
    isRecord(filled.analytics) && Array.isArray(filled.analytics.sections) &&
    !filled.analytics.sections.some((section) => isRecord(section) && section.id === 'breakdown')
  ) {
    filled.analytics = {
      ...filled.analytics,
      sections: [...filled.analytics.sections, { id: 'breakdown', visible: true, wide: false }],
    }
  }
  return filled
}

function nonNegativeInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : null
}

export async function sealFullBackup(
  input: {
    sessions: SessionsData
    settings: Settings
    training: TrainingData
    matches?: MatchesData
    presentation?: FullBackupPresentation
    deviceLabel: string
    id?: string
    createdAt?: string
  },
  limits: { encodedBytes?: number; decodedJsonBytes?: number } = {},
): Promise<
  | { ok: true; bytes: Uint8Array; opened: OpenedFullBackup; sha256: string }
  | FullBackupFailure
> {
  const native = createBackup(input.sessions, input.settings, new Date(input.createdAt ?? Date.now()))
  let trainingSection: ReturnType<typeof createTrainingBackupSection>
  try {
    trainingSection = createTrainingBackupSection(input.training)
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `Training history could not be backed up: ${error.message}`
          : 'Training history could not be backed up.',
    }
  }
  let matchesSection: ReturnType<typeof createMatchesBackupSection>
  try {
    matchesSection = createMatchesBackupSection(input.matches ?? createEmptyMatchesData())
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `Match history could not be backed up: ${error.message}`
          : 'Match history could not be backed up.',
    }
  }
  await pause()
  const checkedTraining = parseTrainingBackupSection(trainingSection)
  if (!checkedTraining.ok) return { ok: false, error: checkedTraining.error }
  const checkedMatches = parseMatchesBackupSection(matchesSection)
  if (!checkedMatches.ok) return { ok: false, error: checkedMatches.error }
  const capturedPresentation = input.presentation
    ? { ok: true as const, presentation: input.presentation }
    : capturePresentation()
  if (!capturedPresentation.ok) return { ok: false, error: capturedPresentation.error }
  if (!isFullBackupPresentation(capturedPresentation.presentation)) {
    return { ok: false, error: 'Display preferences could not be backed up. No backup was uploaded.' }
  }
  const sessions = parseSessionsData(native.sessions)
  const settings = parseSettingsData(native.settings)
  if (!sessions || !settings) {
    return {
      ok: false,
      error: 'Local sessions or settings could not be prepared for backup. No file was created.',
    }
  }
  const portable: FullBackupPortable = {
    sessions,
    settings,
    training: checkedTraining.section.data,
    presentation: capturedPresentation.presentation,
    matches: checkedMatches.section.data,
  }
  const id = (input.id ?? crypto.randomUUID()).toLowerCase()
  if (!UUID_PATTERN.test(id)) {
    return { ok: false, error: 'The backup id is not valid. No file was created.' }
  }
  const createdAt = input.createdAt ?? new Date().toISOString()
  if (!Number.isFinite(Date.parse(createdAt))) {
    return { ok: false, error: 'The backup date is not valid. No file was created.' }
  }
  const deviceLabel = sanitizeDeviceLabel(input.deviceLabel)
  const counts = countsFor(portable)
  const data = {
    sessions: portable.sessions,
    settings: portable.settings,
    training: checkedTraining.section,
    presentation: portable.presentation,
    matches: checkedMatches.section,
  }
  await pause()
  const dataBytes = new TextEncoder().encode(canonicalJson(data))
  const digest = await sha256Hex(dataBytes)
  const header = JSON.stringify({
    app: FULL_BACKUP_APP,
    format: FULL_BACKUP_FORMAT,
    version: FULL_BACKUP_VERSION,
    id,
    createdAt,
    deviceLabel,
    counts,
    integrity: { algorithm: 'SHA-256', digest },
  })
  // The digested bytes are the file's `data` member, so they are built once.
  const start = new TextEncoder().encode(`${header.slice(0, -1)},"data":`)
  const decodedBytes = start.byteLength + dataBytes.byteLength + 1
  const decodedLimit = limits.decodedJsonBytes ?? MAX_PORTABLE_JSON_BYTES
  if (decodedBytes > decodedLimit) {
    return {
      ok: false,
      error: `The complete backup is too large to upload (${decodedBytes} bytes of JSON; limit ${decodedLimit}). Local data was not changed.`,
    }
  }
  let bytes: Uint8Array
  try {
    const body = new Uint8Array(decodedBytes)
    body.set(start)
    body.set(dataBytes, start.byteLength)
    body[decodedBytes - 1] = 0x7d // }
    bytes = await gzipBytes(body)
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'This browser could not compress the backup. Local data was not changed.',
    }
  }
  const encodedLimit = limits.encodedBytes ?? MAX_PORTABLE_BACKUP_BYTES
  if (bytes.byteLength > encodedLimit) {
    return {
      ok: false,
      error: `The compressed backup is too large to upload (${bytes.byteLength} bytes; limit ${encodedLimit}). Local data was not changed.`,
    }
  }
  const opened = await openSealedFullBackup(bytes, limits)
  if (!opened.ok) {
    return {
      ok: false,
      error: `${opened.error} No file was created.`,
    }
  }
  await pause()
  if (opened.backup.id !== id || !sameJson(opened.backup, {
    ...portable,
    id,
    createdAt,
    deviceLabel,
    counts,
  })) {
    return {
      ok: false,
      error: 'The compressed backup did not match the data just read. No file was created.',
    }
  }
  return { ok: true, bytes, opened: opened.backup, sha256: await sha256Hex(bytes) }
}

export async function openSealedFullBackup(
  bytes: Uint8Array,
  limits: { encodedBytes?: number; decodedJsonBytes?: number } = {},
): Promise<{ ok: true; backup: OpenedFullBackup } | FullBackupFailure> {
  const encodedLimit = limits.encodedBytes ?? MAX_PORTABLE_BACKUP_BYTES
  if (bytes.byteLength > encodedLimit) {
    return {
      ok: false,
      error: `That backup is larger than CubeLab's ${encodedLimit} byte compressed limit. Local data was not changed.`,
    }
  }
  if (!isGzipBytes(bytes)) {
    return {
      ok: false,
      error: 'That Google Drive backup is not a compressed CubeLab backup. Local data was not changed.',
    }
  }
  let jsonBytes: Uint8Array
  try {
    jsonBytes = await gunzipBytes(bytes, limits.decodedJsonBytes ?? MAX_PORTABLE_JSON_BYTES)
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `${error.message} Local data was not changed.`
          : 'That compressed backup could not be read. Local data was not changed.',
    }
  }
  let raw: string
  try {
    raw = new TextDecoder('utf-8', { fatal: true }).decode(jsonBytes)
  } catch {
    return { ok: false, error: 'That backup is not valid text. Local data was not changed.' }
  }
  return parseFullBackup(raw)
}

export async function parseFullBackup(
  raw: string,
): Promise<{ ok: true; backup: OpenedFullBackup } | FullBackupFailure> {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false, error: 'That backup is not valid JSON. Local data was not changed.' }
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'That file is not a CubeLab backup. Local data was not changed.' }
  }
  if (parsed.app !== FULL_BACKUP_APP || parsed.format !== FULL_BACKUP_FORMAT) {
    return { ok: false, error: 'That file is not a complete CubeLab backup. Local data was not changed.' }
  }
  if (parsed.version !== MIN_FULL_BACKUP_VERSION && parsed.version !== FULL_BACKUP_VERSION) {
    return {
      ok: false,
      error: 'This complete backup version is not supported. Local data was not changed.',
    }
  }
  const version = parsed.version as 1 | 2
  const isV2 = version === 2
  if (
    !sameKeys(parsed, [
      'app',
      'format',
      'version',
      'id',
      'createdAt',
      'deviceLabel',
      'counts',
      'integrity',
      'data',
    ])
  ) {
    return {
      ok: false,
      error: 'This complete backup contains fields this version does not support. Local data was not changed.',
    }
  }
  if (typeof parsed.id !== 'string' || !UUID_PATTERN.test(parsed.id)) {
    return { ok: false, error: 'The backup id is not valid. Local data was not changed.' }
  }
  if (typeof parsed.createdAt !== 'string' || !Number.isFinite(Date.parse(parsed.createdAt))) {
    return { ok: false, error: 'The backup date is not valid. Local data was not changed.' }
  }
  if (typeof parsed.deviceLabel !== 'string' || sanitizeDeviceLabel(parsed.deviceLabel) !== parsed.deviceLabel) {
    return { ok: false, error: 'The backup device label is not valid. Local data was not changed.' }
  }
  const expectedCountKeys = isV2
    ? ['sessions', 'solves', 'trainingAttempts', 'matches']
    : ['sessions', 'solves', 'trainingAttempts']
  if (!isRecord(parsed.counts) || !sameKeys(parsed.counts, expectedCountKeys)) {
    return { ok: false, error: 'The backup counts are not valid. Local data was not changed.' }
  }
  const sessions = nonNegativeInt(parsed.counts.sessions)
  const solves = nonNegativeInt(parsed.counts.solves)
  const trainingAttempts = nonNegativeInt(parsed.counts.trainingAttempts)
  const matches = isV2 ? nonNegativeInt(parsed.counts.matches) : 0
  if (sessions === null || solves === null || trainingAttempts === null || matches === null) {
    return { ok: false, error: 'The backup counts are not valid. Local data was not changed.' }
  }
  if (
    !isRecord(parsed.integrity) ||
    !sameKeys(parsed.integrity, ['algorithm', 'digest']) ||
    parsed.integrity.algorithm !== 'SHA-256' ||
    typeof parsed.integrity.digest !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(parsed.integrity.digest)
  ) {
    return { ok: false, error: 'The backup integrity record is not valid. Local data was not changed.' }
  }
  const expectedDataKeys = isV2
    ? ['sessions', 'settings', 'training', 'presentation', 'matches']
    : ['sessions', 'settings', 'training', 'presentation']
  if (
    !isRecord(parsed.data) ||
    !sameKeys(parsed.data, expectedDataKeys)
  ) {
    return {
      ok: false,
      error: 'The backup is missing sessions, settings, or Training history. Local data was not changed.',
    }
  }
  await pause()
  const digest = await sha256Hex(new TextEncoder().encode(canonicalJson(parsed.data)))
  if (digest !== parsed.integrity.digest.toLowerCase()) {
    return {
      ok: false,
      error: 'The backup contents do not match its integrity record. Local data was not changed.',
    }
  }
  await pause()
  // Only after verifying the original digest, migrate the two retired
  // event fields on this private JSON copy. Keep importSource and all
  // other fields intact for the strict comparison below.
  const history = parsed.data.sessions
  if (isRecord(history) && Array.isArray(history.sessions)) {
    for (const session of history.sessions) {
      if (!isRecord(session) || session.event !== 'ufo') continue
      session.event = 'misc'
      if (!Array.isArray(session.solves)) continue
      for (const solve of session.solves) {
        if (isRecord(solve) && solve.event === 'ufo') solve.event = 'misc'
      }
    }
  }
  const native = parseBackupValue({
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: parsed.createdAt,
    sessions: parsed.data.sessions,
    settings: parsed.data.settings,
    training: parsed.data.training,
    ...(isV2 ? { matches: parsed.data.matches } : {}),
  })
  if (!native.ok) return { ok: false, error: `${native.error} Local data was not changed.` }
  if (!native.backup.training) {
    return {
      ok: false,
      error: 'The backup is missing Training history. Local data was not changed.',
    }
  }
  if (isV2 && !native.backup.matches) {
    return {
      ok: false,
      error: 'The backup is missing match history. Local data was not changed.',
    }
  }
  if (!isFullBackupPresentation(parsed.data.presentation)) {
    return {
      ok: false,
      error: 'The backup display preferences are not valid. Local data was not changed.',
    }
  }
  await pause()
  const emptyMatchesSection = createMatchesBackupSection(createEmptyMatchesData())
  const normalized = {
    sessions: native.backup.sessions,
    settings: native.backup.settings,
    training: native.backup.training,
    presentation: parsed.data.presentation,
    matches: native.backup.matches ?? emptyMatchesSection,
  }
  // Older snapshots may lack newer preferences. Compare after verifying
  // the original digest, preserving every supplied value (including invalid ones).
  const original = parsed.data
  const comparable = isRecord(original.settings)
    ? { ...original, settings: settingsComparable(original.settings) }
    : original
  const checkedSections = isV2
    ? (['sessions', 'settings', 'training', 'presentation', 'matches'] as const)
    : (['sessions', 'settings', 'training', 'presentation'] as const)
  const changedSection = checkedSections.find(
    (section) => !sameJson(normalized[section], comparable[section]),
  )
  if (changedSection) {
    return {
      ok: false,
      error: `This backup's ${changedSection} includes data this version cannot preserve unchanged. Local data was not changed.`,
    }
  }
  const portable: FullBackupPortable = {
    sessions: normalized.sessions,
    settings: normalized.settings,
    training: normalized.training.data,
    presentation: normalized.presentation,
    matches: normalized.matches.data,
  }
  const actual = countsFor(portable)
  if (
    actual.sessions !== sessions ||
    actual.solves !== solves ||
    actual.trainingAttempts !== trainingAttempts ||
    actual.matches !== matches
  ) {
    return { ok: false, error: 'The backup counts do not match its contents. Local data was not changed.' }
  }
  return {
    ok: true,
    backup: {
      ...portable,
      id: parsed.id.toLowerCase(),
      createdAt: parsed.createdAt,
      deviceLabel: parsed.deviceLabel,
      counts: actual,
    },
  }
}

export function publicationProperties(input: {
  id: string
  createdAt: string
  deviceLabel: string
  counts: FullBackupCounts
  sha256: string
  status: 'pending' | 'complete'
}): Record<string, string> {
  return {
    app: FULL_BACKUP_APP,
    format: FULL_BACKUP_FORMAT,
    version: String(FULL_BACKUP_VERSION),
    backupId: input.id,
    status: input.status,
    createdAt: input.createdAt,
    deviceLabel: input.deviceLabel,
    sessions: String(input.counts.sessions),
    solves: String(input.counts.solves),
    trainingAttempts: String(input.counts.trainingAttempts),
    matches: String(input.counts.matches),
    sha256: input.sha256,
  }
}

/**
 * Properties for the named copy of an existing backup. They live beside the
 * file, so its bytes, ID and checksum stay those of the original. An older
 * build ignores the three extra fields.
 */
export function renamedProperties(
  original: Record<string, string>,
  rename: { label: string; createdTime: string; renamedAt: string; status: 'pending' | 'complete' },
): Record<string, string> {
  const { name: _previous, ...kept } = original
  return {
    ...kept,
    ...(rename.label ? { name: rename.label } : {}),
    status: rename.status,
    originalCreatedTime: rename.createdTime,
    renamedAt: rename.renamedAt,
  }
}

function validTime(value: string | null | undefined): string | undefined {
  return value && Number.isFinite(Date.parse(value)) ? value : undefined
}

export function readPublication(file: DriveFile): ListedFullBackup | null {
  const backupId = backupIdFromFileName(file.name)
  const properties = file.appProperties
  if (!backupId || !properties) return null
  if (properties.app !== FULL_BACKUP_APP || properties.format !== FULL_BACKUP_FORMAT) return null
  if (
    (properties.version !== String(MIN_FULL_BACKUP_VERSION) && properties.version !== String(FULL_BACKUP_VERSION)) ||
    properties.status !== 'complete'
  ) {
    return null
  }
  if (properties.backupId?.toLowerCase() !== backupId) return null
  if (!properties.sha256 || !/^[0-9a-f]{64}$/i.test(properties.sha256)) return null
  const renamedAt = validTime(properties.renamedAt)
  // A renamed copy keeps its place in the list, even if Google dated it today.
  const createdTime = (renamedAt && validTime(properties.originalCreatedTime)) ?? validTime(file.createdTime)
  if (!createdTime) return null
  const sessions = Number(properties.sessions)
  const solves = Number(properties.solves)
  const trainingAttempts = Number(properties.trainingAttempts)
  const matches = properties.version === '1' && properties.matches === undefined ? 0 : Number(properties.matches)
  if (
    !Number.isInteger(sessions) ||
    !Number.isInteger(solves) ||
    !Number.isInteger(trainingAttempts) ||
    !Number.isInteger(matches) ||
    sessions < 0 ||
    solves < 0 ||
    trainingAttempts < 0 ||
    matches < 0
  ) {
    return null
  }
  const deviceLabel = properties.deviceLabel ?? ''
  if (sanitizeDeviceLabel(deviceLabel) !== deviceLabel) return null
  const label = sanitizeBackupName(properties.name ?? '')
  return {
    fileId: file.id,
    name: file.name,
    createdTime,
    byteSize: file.size ?? null,
    backupId,
    ...(label ? { label } : {}),
    ...(renamedAt ? { renamedAt } : {}),
    deviceLabel,
    sessions,
    solves,
    trainingAttempts,
    matches,
    sha256: properties.sha256.toLowerCase(),
  }
}

export function sortFullBackups(backups: readonly ListedFullBackup[]): ListedFullBackup[] {
  return [...backups].sort((left, right) => {
    const byTime = Date.parse(right.createdTime) - Date.parse(left.createdTime)
    if (byTime !== 0) return byTime
    return left.fileId.localeCompare(right.fileId)
  })
}

/**
 * A rename saves a named copy, then deletes the original. If that deletion did
 * not happen, both files hold the same backup: only the last rename counts.
 */
export function splitRenamed(backups: readonly ListedFullBackup[]): {
  current: ListedFullBackup[]
  replaced: Array<{ backup: ListedFullBackup; by: ListedFullBackup }>
} {
  const winners = new Map<string, ListedFullBackup>()
  const key = (backup: ListedFullBackup) => `${backup.backupId}:${backup.sha256}`
  for (const backup of backups) {
    if (!backup.renamedAt) continue
    const best = winners.get(key(backup))
    const order = best ? Date.parse(backup.renamedAt) - Date.parse(best.renamedAt!) : 1
    if (order > 0 || (order === 0 && backup.fileId < best!.fileId)) winners.set(key(backup), backup)
  }
  const current: ListedFullBackup[] = []
  const replaced: Array<{ backup: ListedFullBackup; by: ListedFullBackup }> = []
  for (const backup of backups) {
    const by = winners.get(key(backup))
    if (by && by.fileId !== backup.fileId) replaced.push({ backup, by })
    else current.push(backup)
  }
  return { current, replaced }
}

/** Newest 10 stay. The protected upload stays even when that temporarily exceeds 10. */
export function selectFullBackupDeletions(
  backups: readonly ListedFullBackup[],
  protectedFileId: string,
): ListedFullBackup[] {
  const counts = new Map<string, number>()
  for (const backup of backups) {
    counts.set(backup.backupId, (counts.get(backup.backupId) ?? 0) + 1)
  }
  const unique = backups.filter((backup) => counts.get(backup.backupId) === 1)
  const sorted = sortFullBackups(unique)
  const keep = new Set(sorted.slice(0, FULL_BACKUP_KEEP).map((backup) => backup.fileId))
  keep.add(protectedFileId)
  return sorted.filter((backup) => !keep.has(backup.fileId))
}
