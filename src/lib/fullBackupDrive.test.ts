import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { canonicalJson } from './repository/blocks'
import { createMemoryIdb } from './repository/memoryIdb'
import {
  getApplicationRepository,
  installApplicationRepository,
} from './repository/authority'
import { migrateLocalStorageInto, openLocalRepository, type ApplicationRepository } from './repository/repository'
import {
  createMemoryDriveTransport,
  type DriveTransport,
} from './driveTransport'
import {
  createSealedBackup,
  downloadFullBackup,
  inspectInflight,
  isStoredInflight,
  listFullBackups,
  pruneFullBackups,
  publishSealedBackup,
  renameFullBackup,
} from './fullBackupDrive'
import { fullBackupFileName, publicationProperties, type ListedFullBackup } from './fullBackup'
import { BACKUP_SCHEDULE_KEY, loadBackupSchedule } from './backupSchedule'
import { loadPersonalBestBackup, PERSONAL_BEST_BACKUP_KEY, personalBestBackupDue } from './personalBestBackup'
import { SESSIONS_STORAGE_KEY, SETTINGS_STORAGE_KEY, type StorageLike } from './storage'
import { TRAINING_STORAGE_KEY } from './training/storage'
import { addPendingSolveRestore, createPendingSolveRestore } from './solveRecovery'
import { NOW, setup } from './training/persistenceFixtures.test-support'
import {
  appendTrainingAttempt,
  createTrainingAttempt,
  createTrainingVisit,
  finishTrainingVisit,
} from './training/records'
import { serializeTrainingData } from './training/storage'

const FIXTURES = join(process.cwd(), 'tests/fixtures/storage')

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  constructor(seed: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(seed)) this.values.set(key, value)
  }
  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }
  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
  removeItem(key: string): void {
    this.values.delete(key)
  }
}

afterEach(() => {
  installApplicationRepository(null)
  localStorage.clear()
})

async function boot(): Promise<{ idb: IDBFactory; repository: ApplicationRepository }> {
  const idb = createMemoryIdb()
  const storage = new MemoryStorage({
    [SESSIONS_STORAGE_KEY]: readFileSync(join(FIXTURES, 'sessions-v7.json'), 'utf8'),
    [SETTINGS_STORAGE_KEY]: readFileSync(join(FIXTURES, 'settings-v13.json'), 'utf8'),
    [TRAINING_STORAGE_KEY]: readFileSync(join(FIXTURES, 'training-v1.json'), 'utf8'),
  })
  const opened = await openLocalRepository(idb)
  if (opened.status !== 'needs-migration') throw new Error('expected migration')
  const migrated = await migrateLocalStorageInto(opened.database, storage)
  if (!migrated.ok) throw new Error(migrated.message)
  const repository = getApplicationRepository()
  if (!repository) throw new Error('missing repository')
  return { idb, repository }
}

function settingsOf(repository: ApplicationRepository) {
  const snapshot = repository.settingsSnapshot()
  if (!snapshot.ok) throw new Error(snapshot.message)
  return snapshot.settings
}

function trainingOf(repository: ApplicationRepository) {
  const loaded = repository.readTrainingLoad()
  if (!loaded.ok) throw new Error(loaded.error)
  return loaded.data
}

/** A file the retired sync left behind. Current code must neither offer nor delete it. */
function uploadRetiredSyncFile(transport: DriveTransport, name: string) {
  return transport.uploadImmutableFile!({
    name,
    bytes: new TextEncoder().encode('{"legacy":true}'),
    mimeType: 'application/json',
    appProperties: { app: 'CubeLab' },
  })
}

async function retiredSyncFiles(transport: DriveTransport) {
  return (await transport.listAppData!()).map((file) => file.name).filter((name) => /^cubelab-(backup|training)-/.test(name)).sort()
}

const RETIRED_SOLVE_FILE = 'cubelab-backup-device-a-00000000-0000-4000-8000-000000000001.json'
const RETIRED_TRAINING_FILE = 'cubelab-training-device-a-00000000-0000-4000-8000-000000000002.json'

describe('complete Drive backup', () => {
  it('uploads an immutable gzip file, verifies it, and does not restore while listing', async () => {
    const { repository } = await boot()
    const before = canonicalJson(repository.getSessionsData())
    const transport = createMemoryDriveTransport()
    await transport.connect()
    await uploadRetiredSyncFile(transport, RETIRED_SOLVE_FILE)
    const sealed = await createSealedBackup(repository, 'Browser abcd')
    expect(sealed.ok).toBe(true)
    if (!sealed.ok) return
    const published = await publishSealedBackup(transport, repository, sealed.sealed)
    expect(published.ok).toBe(true)
    const listed = await listFullBackups(transport)
    expect(listed.ok).toBe(true)
    if (!listed.ok || !published.ok) return
    expect(listed.backups).toHaveLength(1)
    expect(canonicalJson(repository.getSessionsData())).toBe(before)
    expect(await retiredSyncFiles(transport)).toEqual([RETIRED_SOLVE_FILE])
    expect(listed.backups[0]!.name).toBe(fullBackupFileName(sealed.sealed.opened.id))
    const downloaded = await downloadFullBackup(transport, listed.backups[0]!)
    expect(downloaded.ok).toBe(true)
    if (!downloaded.ok) return
    expect(downloaded.backup.counts).toEqual(sealed.sealed.opened.counts)
    const again = await publishSealedBackup(transport, repository, sealed.sealed)
    expect(again.ok).toBe(true)
    const files = transport.__peekRemote?.() ?? []
    expect(files.filter((file) => file.name === fullBackupFileName(sealed.sealed.opened.id))).toHaveLength(1)
  })

  it('rejects a download whose counts do not match the reviewed backup metadata', async () => {
    const { repository } = await boot()
    const transport = createMemoryDriveTransport()
    await transport.connect()
    const sealed = await createSealedBackup(repository, 'Browser abcd')
    if (!sealed.ok) throw new Error(sealed.error)
    const published = await publishSealedBackup(transport, repository, sealed.sealed)
    if (!published.ok) throw new Error(published.error)
    const listed = await listFullBackups(transport)
    if (!listed.ok) throw new Error(listed.error)
    expect(await downloadFullBackup(transport, {
      ...listed.backups[0]!,
      solves: listed.backups[0]!.solves + 1,
    })).toMatchObject({ ok: false, error: expect.stringContaining('metadata') })
  })

  it('retries the same sealed bytes after the upload response is lost', async () => {
    const { repository } = await boot()
    const transport = createMemoryDriveTransport()
    await transport.connect()
    const sealed = await createSealedBackup(repository, 'Browser abcd')
    if (!sealed.ok) throw new Error(sealed.error)
    const original = transport.uploadImmutableFile!.bind(transport)
    let failed = false
    transport.uploadImmutableFile = async (request) => {
      const file = await original(request)
      if (!failed) {
        failed = true
        throw new Error('network lost')
      }
      return file
    }
    const first = await publishSealedBackup(transport, repository, sealed.sealed)
    expect(first.ok).toBe(true)
    const second = await publishSealedBackup(transport, repository, sealed.sealed)
    expect(second.ok).toBe(true)
    const files = transport.__peekRemote?.() ?? []
    expect(files.filter((file) => file.name.startsWith('cubelab-full-backup-'))).toHaveLength(1)
  })

  it('does not upload while a pending Undo is unresolved', async () => {
    const { repository } = await boot()
    const solve = repository.getSessionsData().sessions[0]?.solves[0]
    const session = repository.getSessionsData().sessions[0]
    if (!solve || !session) throw new Error('fixture has no solve')
    expect(
      addPendingSolveRestore(
        createPendingSolveRestore(solve, 0, session.id, session.name),
      ),
    ).toBe(true)
    const transport = createMemoryDriveTransport()
    await transport.connect()
    const sealed = await createSealedBackup(repository, 'Browser abcd')
    expect(sealed.ok).toBe(false)
    expect(transport.__peekRemote?.() ?? []).toHaveLength(0)
  })

  it('keeps the newest 10 complete backups and never selects legacy files', async () => {
    const transport = createMemoryDriveTransport()
    await transport.connect()
    if (!transport.uploadImmutableFile || !transport.listAppData) {
      throw new Error('missing Drive methods')
    }
    await uploadRetiredSyncFile(transport, RETIRED_SOLVE_FILE)
    await uploadRetiredSyncFile(transport, RETIRED_TRAINING_FILE)
    const ids: string[] = []
    for (let index = 0; index < 12; index += 1) {
      const id = crypto.randomUUID()
      ids.push(id)
      await transport.uploadImmutableFile({
        name: fullBackupFileName(id),
        bytes: new Uint8Array([1, 2, 3]),
        mimeType: 'application/gzip',
        appProperties: publicationProperties({
          id,
          createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(),
          deviceLabel: 'Browser abcd',
          counts: { sessions: 1, solves: index, trainingAttempts: 0, matches: 0 },
          sha256: 'ab'.repeat(32),
          status: 'complete',
        }),
      })
    }
    const protectedId = (await transport.listAppData()).find(
      (file) => file.name === fullBackupFileName(ids[0]!),
    )?.id
    if (!protectedId) throw new Error('missing protected file')
    const pruned = await pruneFullBackups(transport, protectedId)
    expect(pruned.ok).toBe(true)
    const remaining = await transport.listAppData()
    const full = remaining.filter((file) => file.name.startsWith('cubelab-full-backup-'))
    expect(full).toHaveLength(11)
    expect(full.some((file) => file.id === protectedId)).toBe(true)
    expect(await retiredSyncFiles(transport)).toEqual([RETIRED_SOLVE_FILE, RETIRED_TRAINING_FILE])
  })

  it('does not delete anything when the file list fails', async () => {
    const transport = createMemoryDriveTransport()
    await transport.connect()
    await uploadRetiredSyncFile(transport, RETIRED_SOLVE_FILE)
    const failing: DriveTransport = { ...transport }
    failing.listAppData = async () => {
      throw new Error('incomplete list')
    }
    const pruned = await pruneFullBackups(failing, 'missing')
    expect(pruned.ok).toBe(false)
    expect(await retiredSyncFiles(transport)).toHaveLength(1)
  })

  it('round-trips every record between two repositories and survives reload', async () => {
    const first = await boot()
    const captured = await first.repository.captureCommitted()
    if (!captured.ok) throw new Error(captured.error)
    const session = captured.data.sessions.sessions[0]
    const solve = session?.solves[0]
    if (!session || !solve) throw new Error('fixture has no solve')
    expect(
      await first.repository.saveSessions({
        ...captured.data.sessions,
        sessions: captured.data.sessions.sessions.map((item) =>
          item.id === session.id
            ? { ...item, solves: [{ ...solve, id: 'profile-a-solve', comment: 'kept' }, ...item.solves] }
            : item,
        ),
      }),
    ).toBe(true)
    expect(
      await first.repository.saveSettings({ ...settingsOf(first.repository), theme: 'dark' }),
    ).toBe(true)
    const currentTraining = trainingOf(first.repository)
    const visit = createTrainingVisit('oll:execution', NOW, 'cloud-visit')
    const attempt = createTrainingAttempt({
      id: 'cloud-attempt',
      setup: setup(),
      visitId: visit.id,
      rawMs: 3210,
      createdAt: NOW + 100,
    })
    const finished = finishTrainingVisit(
      appendTrainingAttempt(
        {
          ...currentTraining,
          visits: [...currentTraining.visits, visit],
          activeVisitId: visit.id,
        },
        attempt,
      ),
      visit.id,
      NOW + 200,
    )
    expect(
      await first.repository.persistTraining(finished, serializeTrainingData(finished)),
    ).toBe(true)
    const transport = createMemoryDriveTransport()
    await transport.connect()
    const sealed = await createSealedBackup(first.repository, 'Browser abcd')
    if (!sealed.ok) throw new Error(sealed.error)
    const published = await publishSealedBackup(transport, first.repository, sealed.sealed)
    expect(published.ok).toBe(true)
    const source = canonicalJson({
      sessions: first.repository.getSessionsData(),
      settings: settingsOf(first.repository),
      training: trainingOf(first.repository),
    })

    const second = await boot()
    expect(
      await second.repository.saveSettings({
        ...settingsOf(second.repository),
        theme: 'light',
      }),
    ).toBe(true)
    const listed = await listFullBackups(transport)
    if (!listed.ok) throw new Error(listed.error)
    const downloaded = await downloadFullBackup(transport, listed.backups[0] as ListedFullBackup)
    if (!downloaded.ok) throw new Error(downloaded.error)
    const restored = await second.repository.replacePortableData(
      downloaded.backup,
      await second.repository.noteRevision(),
    )
    expect(restored.ok).toBe(true)
    installApplicationRepository(null)
    expect((await openLocalRepository(second.idb)).status).toBe('active')
    const reloaded = getApplicationRepository()
    if (!reloaded) throw new Error('reload failed')
    expect(
      canonicalJson({
        sessions: reloaded.getSessionsData(),
        settings: settingsOf(reloaded),
        training: trainingOf(reloaded),
      }),
    ).toBe(source)
    expect(
      reloaded.getSessionsData().sessions.some((item) =>
        item.solves.some((entry) => entry.id === 'profile-a-solve' && entry.comment === 'kept'),
      ),
    ).toBe(true)
    expect(trainingOf(reloaded).attempts.some((entry) => entry.id === 'cloud-attempt' && entry.rawMs === 3210)).toBe(true)
  })
})

describe('publishing a new backup', () => {
  const METHODS = [
    'listAppData', 'uploadImmutableFile', 'downloadFileBytes', 'updateFileAppProperties', 'readFile', 'deleteBackup',
  ] as const

  async function prepare(older = 0) {
    const { repository } = await boot()
    const transport = createMemoryDriveTransport()
    await transport.connect()
    for (let index = 0; index < older; index += 1) {
      const id = crypto.randomUUID()
      await transport.uploadImmutableFile!({
        name: fullBackupFileName(id), bytes: new Uint8Array([1, 2, 3]), mimeType: 'application/gzip',
        appProperties: publicationProperties({
          id, createdAt: new Date(Date.UTC(2026, 0, index + 1)).toISOString(), deviceLabel: 'Browser abcd',
          counts: { sessions: 1, solves: index, trainingAttempts: 0, matches: 0 }, sha256: 'ab'.repeat(32), status: 'complete',
        }),
      })
    }
    await repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({
      ...loadBackupSchedule(store), mode: '25', pending: 25,
    })))
    const sealed = await createSealedBackup(repository, 'Browser abcd')
    if (!sealed.ok) throw new Error(sealed.error)
    const calls: string[] = []
    for (const method of METHODS) {
      const original = (transport[method] as (...args: unknown[]) => Promise<unknown>).bind(transport)
      Object.assign(transport, { [method]: (...args: unknown[]) => { calls.push(method); return original(...args) } })
    }
    return { repository, transport, sealed: sealed.sealed, calls }
  }
  type Prepared = Awaited<ReturnType<typeof prepare>>

  function changeUpload(transport: DriveTransport, checksum: string | undefined, corrupt = false) {
    const upload = transport.uploadImmutableFile!
    transport.uploadImmutableFile = async request => {
      const file = await upload(corrupt ? { ...request, bytes: request.bytes.map(byte => byte ^ 1) } : request)
      return { ...file, sha256Checksum: checksum ?? (corrupt ? file.sha256Checksum : undefined) }
    }
  }
  const status = ({ transport, sealed }: Prepared) => transport.__peekRemote!()
    .find(file => file.name === fullBackupFileName(sealed.opened.id))?.appProperties?.status

  it('verifies by checksum and reports the save before one listing and the cleanup', async () => {
    const p = await prepare(10)
    const progress: string[] = []
    const result = await publishSealedBackup(p.transport, p.repository, p.sealed, {
      fresh: true,
      onStep: step => progress.push(step),
      onSaved: () => {
        p.calls.push('saved')
        progress.push('saved')
        expect(status(p)).toBe('complete')
        expect(loadBackupSchedule()).toMatchObject({ pending: 0, sealing: false })
      },
    })
    expect(p.calls).toEqual(['uploadImmutableFile', 'updateFileAppProperties', 'saved', 'listAppData', 'readFile', 'deleteBackup'])
    expect(progress).toEqual(['upload', 'check', 'saved'])
    const listed = await listFullBackups(p.transport)
    expect(result).toMatchObject({ ok: true, cleanupWarning: null })
    if (!result.ok || !listed.ok) return
    expect(result.backups).toHaveLength(10)
    expect(result.backups).toEqual(listed.backups)
    expect(result.backups![0]!.backupId).toBe(p.sealed.opened.id)
  })

  it.each([['missing', undefined], ['wrong', 'f'.repeat(64)]])('downloads the file when the checksum is %s', async (_, checksum) => {
    const p = await prepare()
    changeUpload(p.transport, checksum)
    expect((await publishSealedBackup(p.transport, p.repository, p.sealed, { fresh: true })).ok).toBe(true)
    expect(p.calls).toEqual(['uploadImmutableFile', 'downloadFileBytes', 'updateFileAppProperties', 'listAppData'])
    expect(status(p)).toBe('complete')
  })

  it('never completes a corrupt upload and keeps the solves counted', async () => {
    const p = await prepare()
    changeUpload(p.transport, undefined, true)
    let saved = false
    const result = await publishSealedBackup(p.transport, p.repository, p.sealed, { fresh: true, onSaved: () => { saved = true } })
    expect(result).toMatchObject({ ok: false, retryable: false })
    expect(saved).toBe(false)
    expect(status(p)).toBe('pending')
    expect(p.calls).not.toContain('updateFileAppProperties')
    expect(await p.repository.readSchedule()).toMatchObject({ pending: 25, sealing: false })
  })

  it('stays saved when the cleanup list or a deletion fails', async () => {
    const p = await prepare(10)
    p.transport.deleteBackup = async () => { throw new Error('offline') }
    const kept = await publishSealedBackup(p.transport, p.repository, p.sealed, { fresh: true })
    expect(kept).toMatchObject({ ok: true, cleanupWarning: expect.stringContaining('could not be removed') })
    if (kept.ok) expect(kept.backups).toHaveLength(11)

    const q = await prepare()
    q.transport.listAppData = async () => { throw new Error('offline') }
    expect(await publishSealedBackup(q.transport, q.repository, q.sealed, { fresh: true }))
      .toMatchObject({ ok: true, backups: null, cleanupWarning: expect.stringContaining('offline') })
    expect(status(q)).toBe('complete')
  })

  it('keeps solves and personal bests saved during the cleanup due', async () => {
    const p = await prepare()
    localStorage.setItem(PERSONAL_BEST_BACKUP_KEY, JSON.stringify({ ...loadPersonalBestBackup(), solves: 3, sealed: 3, latest: { single: 3, ao5: 0, ao12: 0 } }))
    const list = p.transport.listAppData!
    p.transport.listAppData = async () => {
      await p.repository.changeSchedule(store => store.setItem(BACKUP_SCHEDULE_KEY, JSON.stringify({ ...loadBackupSchedule(store), pending: loadBackupSchedule(store).pending + 1 })))
      localStorage.setItem(PERSONAL_BEST_BACKUP_KEY, JSON.stringify({ ...loadPersonalBestBackup(), solves: 4, latest: { single: 4, ao5: 0, ao12: 0 } }))
      return list()
    }
    expect((await publishSealedBackup(p.transport, p.repository, p.sealed, { fresh: true, onSaved: () => expect(personalBestBackupDue()).toBe(false) })).ok).toBe(true)
    expect((await p.repository.readSchedule()).pending).toBe(1)
    expect(personalBestBackupDue()).toBe(true)
  })

  it('lists before a retry and does not send the file again', async () => {
    const p = await prepare()
    const update = p.transport.updateFileAppProperties!
    p.transport.updateFileAppProperties = async () => { throw new Error('offline') }
    expect((await publishSealedBackup(p.transport, p.repository, p.sealed, { fresh: true })).ok).toBe(false)
    expect(await isStoredInflight(p.repository, p.sealed)).toBe(true)
    p.transport.updateFileAppProperties = update
    p.calls.length = 0
    expect((await publishSealedBackup(p.transport, p.repository, p.sealed)).ok).toBe(true)
    expect(p.calls).toEqual(['listAppData', 'updateFileAppProperties', 'listAppData'])
    expect(await isStoredInflight(p.repository, p.sealed)).toBe(false)
  })

  it('releases the count a reload left open, with or without a retry copy', async () => {
    const p = await prepare()
    expect((await p.repository.readSchedule()).sealing).toBe(true)
    expect(await inspectInflight(p.transport, p.repository)).toEqual({ status: 'none' })
    expect(await p.repository.readSchedule()).toMatchObject({ pending: 25, sealing: false })

    const q = await prepare()
    const stored = { ...q.transport, uploadImmutableFile: () => new Promise<never>(() => {}) }
    void publishSealedBackup(stored, q.repository, q.sealed, { fresh: true })
    await vi.waitFor(async () => expect(await isStoredInflight(q.repository, q.sealed)).toBe(true))
    expect((await inspectInflight(q.transport, q.repository)).status).not.toBe('recovered')
    expect(await q.repository.readSchedule()).toMatchObject({ pending: 25, sealing: false })
  })
})

describe('renaming a backup', () => {
  async function prepare(count = 2) {
    const { repository } = await boot()
    const transport = createMemoryDriveTransport()
    await transport.connect()
    for (let index = 0; index < count; index += 1) {
      const sealed = await createSealedBackup(repository, `Device ${index}`)
      if (!sealed.ok) throw new Error(sealed.error)
      expect((await publishSealedBackup(transport, repository, sealed.sealed)).ok).toBe(true)
    }
    const list = async () => {
      const listed = await listFullBackups(transport)
      if (!listed.ok) throw new Error(listed.error)
      return listed.backups
    }
    return { repository, transport, list, files: () => transport.__peekRemote!() }
  }

  it('saves a named copy with the same contents, date and place, then deletes the original', async () => {
    const p = await prepare()
    const [latest, older] = await p.list()
    const order: string[] = []
    const { updateFileAppProperties: update, deleteBackup: remove } = p.transport
    p.transport.updateFileAppProperties = (...args) => { order.push('complete'); return update!(...args) }
    p.transport.deleteBackup = (id) => { order.push(`delete ${id}`); return remove(id) }
    const renamed = await renameFullBackup(p.transport, older!, '  Before   the comp ')
    expect(order).toEqual(['complete', `delete ${older!.fileId}`])
    if (!renamed.ok) throw new Error(renamed.error)
    expect(renamed.warning).toBeNull()
    expect(renamed.backup).toMatchObject({
      label: 'Before the comp', backupId: older!.backupId, sha256: older!.sha256, createdTime: older!.createdTime,
    })
    expect(renamed.backup.fileId).not.toBe(older!.fileId)
    expect(await p.list()).toEqual([latest, renamed.backup])
    expect(p.files()).toHaveLength(2)
    expect((await downloadFullBackup(p.transport, renamed.backup)).ok).toBe(true)

    const cleared = await renameFullBackup(p.transport, renamed.backup, ' ')
    expect(cleared.ok && cleared.backup.label).toBeUndefined()
    expect((await p.list()).map(backup => backup.backupId)).toEqual([latest!.backupId, older!.backupId])
  })

  it('keeps the place in the list when Google dates the copy today', async () => {
    const p = await prepare()
    const [latest, older] = await p.list()
    const listFiles = p.transport.listAppData!
    const renamed = await renameFullBackup(p.transport, older!, 'Old')
    if (!renamed.ok) throw new Error(renamed.error)
    p.transport.listAppData = async () => (await listFiles()).map(file =>
      file.id === renamed.backup.fileId ? { ...file, createdTime: '2099-01-01T00:00:00.000Z' } : file)
    expect((await p.list()).map(backup => backup.backupId)).toEqual([latest!.backupId, older!.backupId])
  })

  it.each(['download', 'upload', 'corrupt copy', 'complete', 'lost name'])('keeps the original when it fails at: %s', async (step) => {
    const p = await prepare(1)
    const before = p.files()
    const [backup] = await p.list()
    const fail = async () => { throw new Error('offline') }
    const upload = p.transport.uploadImmutableFile!
    const update = p.transport.updateFileAppProperties!
    if (step === 'download') p.transport.downloadFileBytes = fail
    if (step === 'upload') p.transport.uploadImmutableFile = fail
    if (step === 'corrupt copy') {
      p.transport.uploadImmutableFile = request => upload({ ...request, bytes: request.bytes.slice(1) })
    }
    if (step === 'complete') p.transport.updateFileAppProperties = fail
    if (step === 'lost name') {
      p.transport.updateFileAppProperties = (id, { name: _name, ...rest }) => update(id, rest)
    }
    const renamed = await renameFullBackup(p.transport, backup!, 'Name')
    expect(renamed).toMatchObject({ ok: false, error: expect.stringContaining('the original backup was kept') })
    expect(p.files()).toEqual(before)
  })

  it('shows one backup when the original could not be deleted, and the next cleanup removes it', async () => {
    const p = await prepare(1)
    const [backup] = await p.list()
    const remove = p.transport.deleteBackup
    p.transport.deleteBackup = async () => { throw new Error('offline') }
    const renamed = await renameFullBackup(p.transport, backup!, 'Name')
    if (!renamed.ok) throw new Error(renamed.error)
    expect(renamed.warning).toContain('could not be removed yet')
    expect(p.files()).toHaveLength(2)
    expect(await p.list()).toEqual([renamed.backup])
    p.transport.deleteBackup = remove
    expect(await pruneFullBackups(p.transport, 'another-file')).toMatchObject({ ok: true, warning: null, backups: [renamed.backup] })
    expect(p.files().map(file => file.id)).toEqual([renamed.backup.fileId])
  })

  it('never lists a copy that was cut off, and removes it after a day', async () => {
    const p = await prepare(1)
    const [backup] = await p.list()
    const original = p.files()[0]!
    const leave = (renamedAt: string) => p.transport.uploadImmutableFile!({
      name: original.name, bytes: new Uint8Array([1]), mimeType: 'application/gzip', createdTime: backup!.createdTime,
      appProperties: { ...original.appProperties, status: 'pending', renamedAt },
    })
    await leave('2020-01-01T00:00:00.000Z')
    const recent = await leave(new Date().toISOString())
    expect(await p.list()).toEqual([backup])
    await pruneFullBackups(p.transport, backup!.fileId)
    expect(p.files().map(file => file.id).sort()).toEqual([backup!.fileId, recent.id].sort())
  })

  it('refuses a backup that is gone', async () => {
    const p = await prepare(1)
    const [backup] = await p.list()
    await p.transport.deleteBackup(backup!.fileId)
    expect(await renameFullBackup(p.transport, backup!, 'Name')).toMatchObject({ ok: false })
    expect(p.files()).toHaveLength(0)
  })
})
