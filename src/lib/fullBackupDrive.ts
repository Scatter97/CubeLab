/**
 * Complete-backup upload, listing, verification and retention.
 * Legacy solve and Training snapshot names are never selected or deleted.
 */
import { BackupWorkerUnavailableError, runBackupJob } from './backupWorkerClient'
import { DriveTransferError, type DriveFile, type DriveTransferOptions, type DriveTransport } from './driveTransport'
import { MAX_PORTABLE_BACKUP_BYTES } from './backupLimits'
import {
  backupSummary,
  fullBackupFileName,
  openSealedFullBackup,
  publicationProperties,
  readPublication,
  renamedProperties,
  sanitizeBackupName,
  sanitizeDeviceLabel,
  sealFullBackup,
  selectFullBackupDeletions,
  sha256Hex,
  sortFullBackups,
  splitRenamed,
  type FullBackupSummary,
  type ListedFullBackup,
  type OpenedFullBackup,
} from './fullBackup'
import { applyPendingCompletion, acknowledgePendingCompletionForData, loadPendingCompletion } from './pendingCompletion'
import { capturePresentation } from './presentationBackup'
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
  opened: FullBackupSummary
  sha256: string
  /** The saved data revision it was made from. Absent for a copy kept from an earlier page load. */
  revision?: number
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

/**
 * Prepares the backup in a worker so the page keeps running. Null means the
 * page has to do it. The writer lock is held only while the worker reads.
 */
async function sealInWorker(
  repository: ApplicationRepository,
  deviceLabel: string,
): Promise<Awaited<ReturnType<typeof createSealedBackup>> | null> {
  const captured = capturePresentation()
  if (!captured.ok) return { ok: false, error: captured.error, retryable: false }
  let sealToken: number | undefined
  const release = () => repository.changeSchedule(store => abortOpenBackupSeal(sealToken, store))
  try {
    const job = await repository.captureStored(async (generation) => {
      const running = runBackupJob('seal', { generation, presentation: captured.presentation, deviceLabel })
      await running.read
      return running
    }, true)
    if (!job.ok) return { ok: false, error: job.error, retryable: false }
    sealToken = job.sealToken
    const sealed = await job.value.result
    if (sealed.ok) return { ok: true, sealed: { ...sealed.sealed, revision: job.revision } }
    await release()
    return { ok: false, error: sealed.error, retryable: !sealed.error.includes('too large') }
  } catch (error) {
    if (sealToken !== undefined) await release()
    if (error instanceof BackupWorkerUnavailableError) return null
    return {
      ok: false,
      error: `${error instanceof Error ? error.message : 'Saved history could not be read for backup.'} No backup was uploaded.`,
      retryable: false,
    }
  }
}

/** Reads a backup in a worker, or on the page when there is none. */
async function openBackup(bytes: Uint8Array): ReturnType<typeof openSealedFullBackup> {
  try {
    return await runBackupJob('open', { bytes }).result
  } catch {
    return openSealedFullBackup(bytes)
  }
}

async function inspectBackup(bytes: Uint8Array) {
  try {
    return await runBackupJob('inspect', { bytes }).result
  } catch {
    return openSealedFullBackup(bytes)
  }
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
  if (pending.status !== 'ok') {
    const sealed = await sealInWorker(repository, deviceLabel)
    if (sealed) return sealed
  }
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
  return { ok: true, sealed: { ...sealed, opened: backupSummary(sealed.opened), revision: captured.revision } }
}

function publishedFiles(files: readonly DriveFile[]): ListedFullBackup[] {
  return files.flatMap((file) => {
    const published = readPublication(file)
    return published ? [published] : []
  })
}

/** A named copy whose rename stopped before it was checked. */
function isUnfinishedRename(file: DriveFile): boolean {
  return file.appProperties?.renamedAt !== undefined && file.appProperties.status === 'pending'
}

async function findSealedFile(
  transport: BinaryTransport,
  sealed: SealedCloudBackup,
): Promise<DriveFile | null> {
  const name = fullBackupFileName(sealed.opened.id)
  const files = await transport.listAppData()
  const found = files.filter(
    (file) => (file.name === name || file.appProperties?.backupId?.toLowerCase() === sealed.opened.id) &&
      !isUnfinishedRename(file),
  )
  // A backup renamed elsewhere can still have its original beside it.
  const { replaced } = splitRenamed(publishedFiles(found))
  const matches = found.filter((file) => !replaced.some(({ backup }) => backup.fileId === file.id))
  if (matches.length > 1) {
    throw new Error(
      'More than one Google Drive file matches this backup. CubeLab did not overwrite either file.',
    )
  }
  return matches[0] ?? null
}

/**
 * Ends the count of solves saved during an attempt that did not succeed. Left
 * open, it would stop the solve-count schedule. Call inside the Drive lock.
 */
async function releaseSeal(repository: ApplicationRepository): Promise<void> {
  try {
    if ((await repository.readSchedule()).sealing) {
      await repository.changeSchedule(store => abortOpenBackupSeal(undefined, store))
    }
  } catch {
    // Device-local count only. The next inspection or backup releases it.
  }
}

/** True while this prepared backup is still the stored retry copy. Another tab can replace it. */
export async function isStoredInflight(
  repository: ApplicationRepository,
  sealed: SealedCloudBackup,
): Promise<boolean> {
  const stored = await repository.readMeta(FULL_BACKUP_INFLIGHT_KEY)
  return isRecord(stored) && stored.backupId === sealed.opened.id
}

export interface PublishOptions {
  /** Sealed in this same call, so no uploaded file can carry its ID yet. */
  fresh?: boolean
  onStep?: (step: 'upload' | 'check') => void
  /** Cancels and measures the upload only. */
  transfer?: DriveTransferOptions
  /** The backup is complete on Google Drive. Only the cleanup of older files remains. */
  onSaved?: () => void
  /** Leaves the cleanup to the caller, so it can happen after the locks are free. */
  skipCleanup?: boolean
}

export type PublishResult =
  | {
      ok: true
      fileId: string
      cleanupWarning: string | null
      /** The complete backups left after cleanup, or null when they could not be listed. */
      backups: ListedFullBackup[] | null
      saved: ListedFullBackup | null
    }
  | { ok: false; error: string; retryable: boolean }

async function publishVerified(
  transport: BinaryTransport,
  repository: ApplicationRepository,
  sealed: SealedCloudBackup,
  { fresh = false, onStep, transfer, onSaved, skipCleanup = false }: PublishOptions = {},
): Promise<PublishResult> {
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
    if (!fresh) file = await findSealedFile(transport, sealed)
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'The backup list could not be read.',
      retryable: true,
    }
  }
  if (!file) {
    onStep?.('upload')
    try {
      file = await transport.uploadImmutableFile({
        name: fullBackupFileName(sealed.opened.id),
        bytes: sealed.bytes,
        mimeType: 'application/gzip',
        appProperties: properties('pending'),
      }, transfer)
    } catch (error) {
      // Nothing is reachable, or nothing more is wanted. A retry lists first.
      if (error instanceof DriveTransferError) return { ok: false, error: error.message, retryable: true }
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
  onStep?.('check')
  // Google's checksum of the stored bytes proves the upload. Without a match,
  // the downloaded bytes decide.
  if (file.sha256Checksum !== sealed.sha256 || file.size !== sealed.bytes.byteLength) {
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
  // From here the backup is saved, and nothing below may report a failure.
  coverSealedPersonalBests()
  try {
    await repository.changeSchedule(completeOpenBackupSeal)
  } catch {
    // The solves stay counted, which only makes the next backup earlier.
  }
  onSaved?.()
  const saved = readPublication(file)
  if (skipCleanup) return { ok: true, fileId: file.id, cleanupWarning: null, backups: null, saved }
  const pruned = await pruneFullBackups(transport, file.id).catch(() => ({
    ok: false as const,
    error: 'The new backup is saved. Older backups could not be checked.',
  }))
  return {
    ok: true,
    fileId: file.id,
    cleanupWarning: pruned.ok ? pruned.warning : pruned.error,
    backups: pruned.ok ? pruned.backups : null,
    saved,
  }
}

export async function publishSealedBackup(
  transport: DriveTransport,
  repository: ApplicationRepository,
  sealed: SealedCloudBackup,
  options?: PublishOptions,
): Promise<PublishResult> {
  let result: PublishResult
  try {
    result = await publishVerified(binaryTransport(transport), repository, sealed, options)
  } catch (error) {
    result = {
      ok: false,
      error: error instanceof Error ? error.message : 'The backup could not be uploaded.',
      retryable: true,
    }
  }
  if (!result.ok) await releaseSeal(repository)
  return result
}

export async function listFullBackups(
  transport: DriveTransport,
): Promise<{ ok: true; backups: ListedFullBackup[] } | { ok: false; error: string }> {
  try {
    const files = await binaryTransport(transport).listAppData()
    const backups = sortFullBackups(splitRenamed(publishedFiles(files)).current)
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
  options: DriveTransferOptions & { onDownloaded?: () => void } = {},
): Promise<{ ok: true; backup: OpenedFullBackup } | { ok: false; error: string }> {
  try {
    const bytes = await binaryTransport(transport).downloadFileBytes(
      backup.fileId,
      MAX_PORTABLE_BACKUP_BYTES,
      {
        signal: options.signal,
        // The listing knows the size even when the answer does not state it.
        onProgress: (loaded, total) => options.onProgress?.(loaded, total || backup.byteSize || 0),
      },
    )
    options.onDownloaded?.()
    if ((await sha256Hex(bytes)) !== backup.sha256) {
      return {
        ok: false,
        error: 'The downloaded backup does not match its integrity record. Local data was not changed.',
      }
    }
    const opened = await openBackup(bytes)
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
): Promise<{ ok: true; warning: string | null; backups: ListedFullBackup[] } | { ok: false; error: string }> {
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
  const { current: eligible, replaced } = splitRenamed(publishedFiles(files))
  const victims = selectFullBackupDeletions(eligible, protectedFileId)
  const failed: string[] = []
  const removed = new Set<string>()
  const drive = binaryTransport(transport)
  for (const victim of victims) {
    try {
      const current = await drive.readFile(victim.fileId)
      if (!current) {
        removed.add(victim.fileId)
        continue
      }
      const stillEligible = readPublication(current)
      if (!stillEligible || stillEligible.fileId === protectedFileId) continue
      await drive.deleteBackup(victim.fileId)
      removed.add(victim.fileId)
    } catch {
      failed.push(victim.backupId)
    }
  }
  // Originals that a rename could not delete. Each still has its named copy.
  for (const { backup, by } of replaced) {
    try {
      await deleteReplaced(drive, backup.fileId, by)
    } catch {
      failed.push(backup.backupId)
    }
  }
  // Copies left by a rename that was cut off. A day leaves room for one still running elsewhere.
  for (const file of files) {
    if (!isUnfinishedRename(file) || !(Date.parse(file.appProperties!.renamedAt!) < Date.now() - 86_400_000)) continue
    await drive.deleteBackup(file.id).catch(() => undefined)
  }
  const backups = sortFullBackups(eligible.filter(backup => !removed.has(backup.fileId)))
  if (failed.length === 0) return { ok: true, warning: null, backups }
  return {
    ok: true,
    backups,
    warning: `The new backup is saved. ${failed.length} older backup${failed.length === 1 ? '' : 's'} could not be removed and will be retried after the next successful backup.`,
  }
}

/** Deletes a file only while its named copy is complete on Google Drive. */
async function deleteReplaced(drive: BinaryTransport, fileId: string, by: ListedFullBackup): Promise<void> {
  const kept = await drive.readFile(by.fileId)
  const copy = kept && readPublication(kept)
  if (!copy || copy.backupId !== by.backupId || copy.sha256 !== by.sha256) {
    throw new Error('The renamed backup could not be confirmed.')
  }
  await drive.deleteBackup(fileId)
}

const NOT_RENAMED = 'The name was not saved, and the original backup was kept.'

/**
 * Saves the same backup again under a new name, checks it, and only then
 * deletes the original. An empty name removes the name. Local data is neither
 * read nor changed. Call inside the Drive lock.
 */
export async function renameFullBackup(
  transport: DriveTransport,
  backup: ListedFullBackup,
  name: string,
): Promise<{ ok: true; backup: ListedFullBackup; warning: string | null } | { ok: false; error: string }> {
  const label = sanitizeBackupName(name)
  let drive: BinaryTransport
  let copy: DriveFile | null = null
  let saved: ListedFullBackup | null
  let leftovers: DriveFile[]
  try {
    drive = binaryTransport(transport)
    const files = await drive.listAppData()
    const original = files.find((file) => file.id === backup.fileId)
    const published = original && readPublication(original)
    if (!original?.appProperties || published?.backupId !== backup.backupId || published.sha256 !== backup.sha256) {
      return { ok: false, error: 'That backup is no longer on Google Drive, so it was not renamed.' }
    }
    const sameBackup = files.filter((file) =>
      file.appProperties?.backupId?.toLowerCase() === backup.backupId &&
      file.appProperties.sha256?.toLowerCase() === backup.sha256)
    leftovers = sameBackup.filter((file) => readPublication(file) || isUnfinishedRename(file))
    // Later than every earlier rename, also when this device's clock is behind.
    const renamedAt = new Date(Math.max(
      Date.now(),
      ...sameBackup.map((file) => (Date.parse(file.appProperties?.renamedAt ?? '') || 0) + 1),
    )).toISOString()
    const properties = (status: 'pending' | 'complete') => renamedProperties(original.appProperties!, {
      label, renamedAt, status, createdTime: published.createdTime,
    })
    const bytes = await drive.downloadFileBytes(backup.fileId, MAX_PORTABLE_BACKUP_BYTES)
    if ((await sha256Hex(bytes)) !== backup.sha256) {
      return { ok: false, error: `This backup does not match its integrity record. ${NOT_RENAMED}` }
    }
    copy = await drive.uploadImmutableFile({
      name: backup.name,
      bytes,
      mimeType: 'application/gzip',
      appProperties: properties('pending'),
      // Older builds sort and clean up by this date.
      createdTime: published.createdTime,
    })
    if (copy.sha256Checksum !== backup.sha256 || copy.size !== bytes.byteLength) {
      if (!sameBytes(await drive.downloadFileBytes(copy.id, MAX_PORTABLE_BACKUP_BYTES), bytes)) {
        throw new Error('The renamed copy did not match the original.')
      }
    }
    saved = readPublication(await drive.updateFileAppProperties(copy.id, properties('complete')))
    if (!saved || (saved.label ?? '') !== label) throw new Error('Google Drive did not keep the name.')
  } catch (error) {
    // The original is untouched. An unfinished copy is never listed or restored.
    if (copy) await drive!.deleteBackup(copy.id).catch(() => undefined)
    return { ok: false, error: `${error instanceof Error ? error.message : 'Google Drive could not be reached.'} ${NOT_RENAMED}` }
  }
  let warning: string | null = null
  for (const file of leftovers) {
    try {
      await deleteReplaced(drive, file.id, saved)
    } catch {
      warning = 'The name is saved. The original copy could not be removed yet and will be retried after the next successful backup.'
    }
  }
  return { ok: true, backup: saved, warning }
}

export type InflightInspection =
  | { status: 'none' }
  | { status: 'waiting'; sealed: SealedCloudBackup }
  | { status: 'invalid' }
  | { status: 'recovered'; fileId: string; backup: FullBackupSummary; cleanupWarning: string | null }
  | { status: 'error'; message: string }

export async function inspectInflight(
  transport: DriveTransport,
  repository: ApplicationRepository,
): Promise<InflightInspection> {
  const result = await inspectStored(transport, repository)
  // A reload or failure can leave the count of an unfinished attempt open.
  if (result.status !== 'recovered') await releaseSeal(repository)
  return result
}

async function inspectStored(
  transport: DriveTransport,
  repository: ApplicationRepository,
): Promise<InflightInspection> {
  const stored = readInflight(await repository.readMeta(FULL_BACKUP_INFLIGHT_KEY))
  if (stored === null) return { status: 'none' }
  if (stored === 'invalid') return { status: 'invalid' }
  const opened = await inspectBackup(stored.bytes)
  if (!opened.ok || opened.backup.id !== stored.backupId || (await sha256Hex(stored.bytes)) !== stored.sha256) {
    return { status: 'invalid' }
  }
  const sealed: SealedCloudBackup = {
    bytes: stored.bytes,
    opened: backupSummary(opened.backup),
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
      backup: sealed.opened,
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
