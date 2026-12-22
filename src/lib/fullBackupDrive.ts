/**
 * Complete-backup upload, listing, verification and retention.
 * Legacy solve and Training snapshot names are never selected or deleted.
 */
import type { DriveFile, DriveTransport } from './driveTransport'
import { MAX_PORTABLE_BACKUP_BYTES } from './backupLimits'
import {
  fullBackupFileName,
  openSealedFullBackup,
  publicationProperties,
  readPublication,
  sanitizeDeviceLabel,
  sealFullBackup,
  selectFullBackupDeletions,
  sha256Hex,
  sortFullBackups,
  type ListedFullBackup,
  type OpenedFullBackup,
} from './fullBackup'
import { applyPendingCompletion, acknowledgePendingCompletionForData, loadPendingCompletion } from './pendingCompletion'
import { loadReplacementJournal } from './replacement'
import type { ApplicationRepository } from './repository/repository'
import { FULL_BACKUP_INFLIGHT_KEY } from './repository/schema'
import { loadSolveRecoveryChecked } from './solveRecovery'
import { loadLocalDeletionsChecked } from './localDeletions'
import { abortOpenBackupSeal, completeOpenBackupSeal } from './backupSchedule'
import { coverSealedPersonalBests, sealPersonalBests } from './personalBestBackup'
import { isSiteResetInProgress } from './siteReset'

let fullBackupBusy = false

export function isFullBackupBusy(): boolean {
  return fullBackupBusy
}

export function setFullBackupBusy(busy: boolean): void {
  fullBackupBusy = busy
}

export const FULL_BACKUP_STATUS_KEY = 'cubelab:full-backup-status:v1'
export const FULL_BACKUP_LABEL_KEY = 'cubelab:full-backup-label:v1'
const INFLIGHT_FORMAT = 'cubelab-full-backup-inflight'
const INFLIGHT_VERSION = 1

export interface FullBackupStatus {
  version: 1
  lastBackupAt: number | null
  lastBackupId: string | null
  lastRestoreAt: number | null
}

export interface SealedCloudBackup {
  bytes: Uint8Array
  opened: OpenedFullBackup
  sha256: string
}

interface InflightRecord {
  format: typeof INFLIGHT_FORMAT
  version: typeof INFLIGHT_VERSION
  backupId: string
  fileName: string
  createdAt: string
  deviceLabel: string
  sha256: string
  bytes: Uint8Array
}

type BinaryTransport = DriveTransport & {
  listAppData: NonNullable<DriveTransport['listAppData']>
  uploadImmutableFile: NonNullable<DriveTransport['uploadImmutableFile']>
  downloadFileBytes: NonNullable<DriveTransport['downloadFileBytes']>
  updateFileAppProperties: NonNullable<DriveTransport['updateFileAppProperties']>
  readFile: NonNullable<DriveTransport['readFile']>
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function loadFullBackupStatus(): FullBackupStatus {
  const empty: FullBackupStatus = {
    version: 1,
    lastBackupAt: null,
    lastBackupId: null,
    lastRestoreAt: null,
  }
  const raw = storage()?.getItem(FULL_BACKUP_STATUS_KEY)
  if (!raw) return empty
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!isRecord(parsed) || parsed.version !== 1) return empty
    const time = (value: unknown) =>
      typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
    return {
      version: 1,
      lastBackupAt: time(parsed.lastBackupAt),
      lastBackupId: typeof parsed.lastBackupId === 'string' ? parsed.lastBackupId : null,
      lastRestoreAt: time(parsed.lastRestoreAt),
    }
  } catch {
    return empty
  }
}

export function saveFullBackupStatus(next: FullBackupStatus): void {
  if (isSiteResetInProgress()) return
  try {
    storage()?.setItem(FULL_BACKUP_STATUS_KEY, JSON.stringify(next))
  } catch {
    // Status is device-local feedback. The backup itself does not depend on it.
  }
}

export function loadOrCreateDeviceLabel(): string {
  const current = storage()
  const existing = current?.getItem(FULL_BACKUP_LABEL_KEY)
  if (existing && existing === sanitizeDeviceLabel(existing)) {
    return existing
  }
  const suffix = crypto.randomUUID().slice(0, 4)
  const label = `Browser ${suffix}`
  try {
    current?.setItem(FULL_BACKUP_LABEL_KEY, label)
  } catch {
    return 'This browser'
  }
  return label
}

function binaryTransport(transport: DriveTransport): BinaryTransport {
  if (
    !transport.listAppData ||
    !transport.uploadImmutableFile ||
    !transport.downloadFileBytes ||
    !transport.updateFileAppProperties ||
    !transport.readFile
  ) {
    throw new Error(
      'This Google Drive connection cannot store a complete backup. Reload CubeLab and try again.',
    )
  }
  return transport as BinaryTransport
}

function asBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  return null
}

function readInflight(value: unknown): InflightRecord | null | 'invalid' {
  if (value == null) return null
  if (!isRecord(value) || value.format !== INFLIGHT_FORMAT || value.version !== INFLIGHT_VERSION) {
    return 'invalid'
  }
  const bytes = asBytes(value.bytes)
  if (
    !bytes ||
    typeof value.backupId !== 'string' ||
    typeof value.fileName !== 'string' ||
    typeof value.createdAt !== 'string' ||
    typeof value.deviceLabel !== 'string' ||
    typeof value.sha256 !== 'string'
  ) {
    return 'invalid'
  }
  return {
    format: INFLIGHT_FORMAT,
    version: INFLIGHT_VERSION,
    backupId: value.backupId,
    fileName: value.fileName,
    createdAt: value.createdAt,
    deviceLabel: value.deviceLabel,
    sha256: value.sha256,
    bytes,
  }
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.byteLength !== right.byteLength) return false
  let difference = 0
  for (let index = 0; index < left.byteLength; index += 1) {
    difference |= left[index]! ^ right[index]!
  }
  return difference === 0
}

async function rememberInflight(
  repository: ApplicationRepository,
  sealed: SealedCloudBackup,
): Promise<boolean> {
  const record: InflightRecord = {
    format: INFLIGHT_FORMAT,
    version: INFLIGHT_VERSION,
    backupId: sealed.opened.id,
    fileName: fullBackupFileName(sealed.opened.id),
    createdAt: sealed.opened.createdAt,
    deviceLabel: sealed.opened.deviceLabel,
    sha256: sealed.sha256,
    bytes: sealed.bytes,
  }
  return repository.writeMeta(FULL_BACKUP_INFLIGHT_KEY, record)
}

export async function createSealedBackup(
  repository: ApplicationRepository,
  deviceLabel: string,
): Promise<{ ok: true; sealed: SealedCloudBackup } | { ok: false; error: string; retryable: boolean }> {
  if (isSiteResetInProgress()) {
    return { ok: false, error: 'CubeLab is resetting local site data. No backup was uploaded.', retryable: false }
  }
  const journal = loadReplacementJournal()
  if (journal.status === 'invalid') {
    return { ok: false, error: `${journal.message} No backup was uploaded.`, retryable: false }
  }
  if (journal.status === 'ok' && journal.journal.phase === 'prepared') {
    return {
      ok: false,
      error: 'A local restore is still being committed. No backup was uploaded.',
      retryable: true,
    }
  }
  const recovery = loadSolveRecoveryChecked()
  if (!recovery.ok) {
    return { ok: false, error: `${recovery.message} No backup was uploaded.`, retryable: false }
  }
  if (recovery.data.operations.length > 0) {
    return {
      ok: false,
      error: 'A pending Undo is still being saved. No backup was uploaded.',
      retryable: true,
    }
  }
  const pending = loadPendingCompletion()
  if (pending.status === 'invalid') {
    return { ok: false, error: `${pending.message} No backup was uploaded.`, retryable: false }
  }
  const deletions = loadLocalDeletionsChecked()
  if (!deletions.ok) {
    return { ok: false, error: `${deletions.message} No backup was uploaded.`, retryable: false }
  }
  sealPersonalBests()
  let captured = await repository.captureCommitted(true)
  if (!captured.ok) {
    return { ok: false, error: captured.error, retryable: false }
  }
  const sealToken = captured.sealToken
  if (pending.status === 'ok') {
    const merged = applyPendingCompletion(
      captured.data.sessions,
      pending.completion,
      deletions.data.tombstones,
    )
    const saved = await repository.saveSessionsIfRevision(merged, captured.revision)
    if (!saved) {
      await repository.changeSchedule(store => abortOpenBackupSeal(sealToken, store))
      return {
        ok: false,
        error: 'A solve was still waiting to be saved and could not be included. No backup was uploaded.',
        retryable: true,
      }
    }
    if (!acknowledgePendingCompletionForData(merged, { tombstones: deletions.data.tombstones })) {
      await repository.changeSchedule(store => abortOpenBackupSeal(sealToken, store))
      return {
        ok: false,
        error: 'A saved solve could not be cleared from its recovery buffer. No backup was uploaded.',
        retryable: true,
      }
    }
    captured = await repository.captureCommitted()
    if (!captured.ok) {
      await repository.changeSchedule(store => abortOpenBackupSeal(sealToken, store))
      return { ok: false, error: captured.error, retryable: false }
    }
  }
  const sealed = await sealFullBackup({ ...captured.data, deviceLabel })
  if (!sealed.ok) {
    await repository.changeSchedule(store => abortOpenBackupSeal(sealToken, store))
    return { ok: false, error: sealed.error, retryable: !sealed.error.includes('too large') }
  }
  return { ok: true, sealed }
}

async function findSealedFile(
  transport: BinaryTransport,
  sealed: SealedCloudBackup,
): Promise<DriveFile | null> {
  const name = fullBackupFileName(sealed.opened.id)
  const files = await transport.listAppData()
  const matches = files.filter(
    (file) => file.name === name || file.appProperties?.backupId?.toLowerCase() === sealed.opened.id,
  )
  if (matches.length > 1) {
    throw new Error(
      'More than one Google Drive file matches this backup. CubeLab did not overwrite either file.',
    )
  }
  return matches[0] ?? null
}

async function publishVerified(
  transport: BinaryTransport,
  repository: ApplicationRepository,
  sealed: SealedCloudBackup,
  onProgress?: (message: string) => void,
): Promise<{ ok: true; fileId: string; cleanupWarning: string | null } | { ok: false; error: string; retryable: boolean }> {
  onProgress?.('Saving the backup so it can be retried…')
  if (!(await rememberInflight(repository, sealed))) {
    return {
      ok: false,
      error: 'The backup could not be saved locally for retry. No file was uploaded.',
      retryable: true,
    }
  }
  const properties = (status: 'pending' | 'complete') =>
    publicationProperties({
      id: sealed.opened.id,
      createdAt: sealed.opened.createdAt,
      deviceLabel: sealed.opened.deviceLabel,
      counts: sealed.opened.counts,
      sha256: sealed.sha256,
      status,
    })
  let file: DriveFile | null = null
  try {
    file = await findSealedFile(transport, sealed)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The backup list could not be read.',
      retryable: true,
    }
  }
  if (!file) {
    onProgress?.('Uploading the backup…')
    try {
      file = await transport.uploadImmutableFile({
        name: fullBackupFileName(sealed.opened.id),
        bytes: sealed.bytes,
        mimeType: 'application/gzip',
        appProperties: properties('pending'),
      })
    } catch (error) {
      try {
        file = await findSealedFile(transport, sealed)
      } catch {
        file = null
      }
      if (!file) {
        return {
          ok: false,
          error: error instanceof Error ? `${error.message} The backup can be retried.` : 'The upload failed. The backup can be retried.',
          retryable: true,
        }
      }
    }
  }
  onProgress?.('Verifying the uploaded backup…')
  let downloaded: Uint8Array
  try {
    downloaded = await transport.downloadFileBytes(file.id, MAX_PORTABLE_BACKUP_BYTES)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The uploaded backup could not be read back.',
      retryable: true,
    }
  }
  if (!sameBytes(downloaded, sealed.bytes) || (await sha256Hex(downloaded)) !== sealed.sha256) {
    return {
      ok: false,
      error:
        'The uploaded backup does not match the copy CubeLab prepared. It was not replaced. Discard this unfinished upload and create a new backup.',
      retryable: false,
    }
  }
  if (file.appProperties?.status !== 'complete' || file.appProperties.sha256?.toLowerCase() !== sealed.sha256) {
    try {
      file = await transport.updateFileAppProperties(file.id, properties('complete'))
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof Error
            ? `${error.message} The upload can be retried.`
            : 'The backup was uploaded but not marked complete. The upload can be retried.',
        retryable: true,
      }
    }
  }
  if (!(await repository.writeMeta(FULL_BACKUP_INFLIGHT_KEY, null))) {
    return {
      ok: false,
      error: 'The backup is on Google Drive, but its local retry record could not be cleared. Retry to finish.',
      retryable: true,
    }
  }
  onProgress?.('Removing older backups…')
  const pruned = await pruneFullBackups(transport, file.id)
  coverSealedPersonalBests()
  await repository.changeSchedule(completeOpenBackupSeal)
  return {
    ok: true,
    fileId: file.id,
    cleanupWarning: pruned.ok ? pruned.warning : pruned.error,
  }
}

export async function publishSealedBackup(
  transport: DriveTransport,
  repository: ApplicationRepository,
  sealed: SealedCloudBackup,
  onProgress?: (message: string) => void,
): Promise<
  { ok: true; fileId: string; cleanupWarning: string | null } | { ok: false; error: string; retryable: boolean }
> {
  try {
    return await publishVerified(binaryTransport(transport), repository, sealed, onProgress)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The backup could not be uploaded.',
      retryable: true,
    }
  }
}

export async function listFullBackups(
  transport: DriveTransport,
): Promise<{ ok: true; backups: ListedFullBackup[] } | { ok: false; error: string }> {
  try {
    const files = await binaryTransport(transport).listAppData()
    const backups = sortFullBackups(
      files.flatMap((file) => {
        const published = readPublication(file)
        return published ? [published] : []
      }),
    )
    return { ok: true, backups }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Google Drive backups could not be listed.',
    }
  }
}

export async function downloadFullBackup(
  transport: DriveTransport,
  backup: ListedFullBackup,
): Promise<{ ok: true; backup: OpenedFullBackup } | { ok: false; error: string }> {
  try {
    const bytes = await binaryTransport(transport).downloadFileBytes(
      backup.fileId,
      MAX_PORTABLE_BACKUP_BYTES,
    )
    if ((await sha256Hex(bytes)) !== backup.sha256) {
      return {
        ok: false,
        error: 'The downloaded backup does not match its integrity record. Local data was not changed.',
      }
    }
    const opened = await openSealedFullBackup(bytes)
    if (!opened.ok) return opened
    if (opened.backup.id !== backup.backupId) {
      return {
        ok: false,
        error: 'The downloaded backup does not match the selected file. Local data was not changed.',
      }
    }
    // The confirmation uses published metadata to avoid downloading before
    // consent. Never replace local data with a different summary than shown.
    const counts = opened.backup.counts
    if (
      counts.sessions !== backup.sessions ||
      counts.solves !== backup.solves ||
      counts.trainingAttempts !== backup.trainingAttempts ||
      opened.backup.deviceLabel !== backup.deviceLabel
    ) {
      return {
        ok: false,
        error: 'The downloaded backup does not match its listed metadata. Local data was not changed.',
      }
    }
    return opened
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'The backup could not be downloaded. Local data was not changed.',
    }
  }
}

export async function pruneFullBackups(
  transport: DriveTransport,
  protectedFileId: string,
): Promise<{ ok: true; warning: string | null } | { ok: false; error: string }> {
  let files: DriveFile[]
  try {
    files = await binaryTransport(transport).listAppData()
  } catch (error) {
    return {
      ok: false,
      error:
        error instanceof Error
          ? `Older backups were kept because the file list was incomplete. ${error.message}`
          : 'Older backups were kept because the file list was incomplete.',
    }
  }
  const eligible = files.flatMap((file) => {
    const published = readPublication(file)
    return published ? [published] : []
  })
  const victims = selectFullBackupDeletions(eligible, protectedFileId)
  const failed: string[] = []
  const drive = binaryTransport(transport)
  for (const victim of victims) {
    try {
      const current = await drive.readFile(victim.fileId)
      if (!current) continue
      const stillEligible = readPublication(current)
      if (!stillEligible || stillEligible.fileId === protectedFileId) continue
      await drive.deleteBackup(victim.fileId)
    } catch {
      failed.push(victim.backupId)
    }
  }
  if (failed.length === 0) return { ok: true, warning: null }
  return {
    ok: true,
    warning: `The new backup is saved. ${failed.length} older backup${failed.length === 1 ? '' : 's'} could not be removed and will be retried after the next successful backup.`,
  }
}

export type InflightInspection =
  | { status: 'none' }
  | { status: 'waiting'; sealed: SealedCloudBackup }
  | { status: 'invalid' }
  | { status: 'recovered'; fileId: string; backupId: string; cleanupWarning: string | null }
  | { status: 'error'; message: string }

export async function inspectInflight(
  transport: DriveTransport,
  repository: ApplicationRepository,
): Promise<InflightInspection> {
  const stored = readInflight(await repository.readMeta(FULL_BACKUP_INFLIGHT_KEY))
  if (stored === null) return { status: 'none' }
  if (stored === 'invalid') return { status: 'invalid' }
  const opened = await openSealedFullBackup(stored.bytes)
  if (!opened.ok || opened.backup.id !== stored.backupId || (await sha256Hex(stored.bytes)) !== stored.sha256) {
    return { status: 'invalid' }
  }
  const sealed: SealedCloudBackup = {
    bytes: stored.bytes,
    opened: opened.backup,
    sha256: stored.sha256,
  }
  try {
    const existing = await findSealedFile(binaryTransport(transport), sealed)
    if (!existing) return { status: 'waiting', sealed }
    const published = await publishVerified(binaryTransport(transport), repository, sealed)
    if (!published.ok) return { status: 'error', message: published.error }
    return {
      status: 'recovered',
      fileId: published.fileId,
      backupId: stored.backupId,
      cleanupWarning: published.cleanupWarning,
    }
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'The unfinished backup could not be checked.',
    }
  }
}

export async function discardInflight(repository: ApplicationRepository): Promise<boolean> {
  const cleared = await repository.writeMeta(FULL_BACKUP_INFLIGHT_KEY, null)
  if (cleared) await repository.changeSchedule(store => abortOpenBackupSeal(undefined, store))
  return cleared
}
