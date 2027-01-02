/**
 * The solve fingerprints of Google Drive backups. A backup's list entry has
 * only totals, so the file is read once to count its duplicates. Backups never
 * change, so the fingerprints are kept under the file's checksum in a small
 * database of their own. Losing it only means reading the file again. Nothing
 * here restores, changes or uploads anything.
 */
import { MAX_PORTABLE_BACKUP_BYTES } from './backupLimits'
import { runBackupJob } from './backupWorkerClient'
import type { DriveTransport } from './driveTransport'
import { openSealedFullBackup, sha256Hex, type ListedFullBackup } from './fullBackup'
import { isSiteResetInProgress } from './siteReset'
import { solveKeys, type SolveKeys } from './solveKeys'

const DATABASE = 'cubelab-backup-solves'
const STORE = 'keys'
/** Raise when the fingerprints change. Others are read again. */
const KEYS_VERSION = 1
/** Google Drive keeps 10 backups. The rest is room for a second account. */
const KEPT = 20

interface StoredKeys extends SolveKeys {
  version: number
  savedAt: number
}

/** Null marks a file that cannot be read, so it is not downloaded again. */
const known = new Map<string, SolveKeys | null>()
let queue: Promise<unknown> = Promise.resolve()

/** Undefined until the backup was read. */
export function knownBackupSolveKeys(sha256: string): SolveKeys | null | undefined {
  return known.get(sha256)
}

/** Opens, runs once and closes, so Reset All Site Data is never blocked. */
async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE).createIndex('savedAt', 'savedAt') }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = run(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

async function readStored(backup: ListedFullBackup): Promise<SolveKeys | null> {
  if (isSiteResetInProgress()) return null
  const stored = await withStore<StoredKeys | undefined>('readonly', (store) => store.get(backup.sha256))
  if (
    stored?.version !== KEYS_VERSION ||
    !(stored.ids instanceof Float64Array) || !(stored.contents instanceof Float64Array) ||
    stored.ids.length !== backup.solves || stored.contents.length !== backup.solves
  ) return null
  return { ids: stored.ids, contents: stored.contents }
}

async function store(sha256: string, keys: SolveKeys): Promise<void> {
  if (isSiteResetInProgress()) return
  const record: StoredKeys = { version: KEYS_VERSION, savedAt: Date.now(), ...keys }
  await withStore('readwrite', (target) => {
    target.put(record, sha256)
    const count = target.count()
    count.onsuccess = () => {
      let extra = count.result - KEPT
      if (extra <= 0) return
      const oldest = target.index('savedAt').openCursor()
      oldest.onsuccess = () => {
        if (!oldest.result || extra <= 0) return
        oldest.result.delete()
        extra -= 1
        oldest.result.continue()
      }
    }
    return count
  })
}

async function keysOf(bytes: Uint8Array): Promise<SolveKeys | null> {
  try {
    return await runBackupJob('solveKeys', { bytes }).result
  } catch {
    const opened = await openSealedFullBackup(bytes)
    return opened.ok ? solveKeys(opened.backup.sessions.sessions) : null
  }
}

async function load(transport: DriveTransport, backup: ListedFullBackup, signal: AbortSignal): Promise<void> {
  if (signal.aborted || known.has(backup.sha256)) return
  const stored = await readStored(backup).catch(() => null)
  if (stored) {
    known.set(backup.sha256, stored)
    return
  }
  signal.throwIfAborted()
  if (!transport.downloadFileBytes) throw new Error('This connection cannot read a backup.')
  const bytes = await transport.downloadFileBytes(backup.fileId, MAX_PORTABLE_BACKUP_BYTES, { signal })
  const keys = (await sha256Hex(bytes)) === backup.sha256 ? await keysOf(bytes) : null
  const usable = keys?.ids.length === backup.solves ? keys : null
  known.set(backup.sha256, usable)
  // Without the kept copy, the next visit reads the file again.
  if (usable) await store(backup.sha256, usable).catch(() => undefined)
}

/**
 * Makes `knownBackupSolveKeys` answer for this backup. One file is read at a
 * time. Rejects when Google Drive could not be reached, and may be tried again.
 */
export function loadBackupSolveKeys(
  transport: DriveTransport, backup: ListedFullBackup, signal: AbortSignal,
): Promise<void> {
  const turn = queue.then(() => load(transport, backup, signal))
  queue = turn.catch(() => undefined)
  return turn
}
