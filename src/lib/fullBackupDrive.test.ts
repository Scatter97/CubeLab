import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { canonicalJson } from './repository/blocks'
import { createMemoryIdb } from './repository/memoryIdb'
import {
  getApplicationRepository,
  installApplicationRepository,
} from './repository/authority'
import { migrateLocalStorageInto, openLocalRepository, type ApplicationRepository } from './repository/repository'
import {
  createMemoryDriveTransport,
  isDriveBackupFileName,
  type DriveTransport,
} from './driveTransport'
import {
  createSealedBackup,
  downloadFullBackup,
  listFullBackups,
  pruneFullBackups,
  publishSealedBackup,
} from './fullBackupDrive'
import { fullBackupFileName, publicationProperties, type ListedFullBackup } from './fullBackup'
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

describe('complete Drive backup', () => {
  it('uploads an immutable gzip file, verifies it, and does not restore while listing', async () => {
    const { repository } = await boot()
    const before = canonicalJson(repository.getSessionsData())
    const transport = createMemoryDriveTransport()
    await transport.connect()
    if (!transport.uploadDeviceBackup) throw new Error('missing legacy upload')
    await transport.uploadDeviceBackup('{"legacy":true}', 'device-a')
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
    expect(transport.listBackups ? (await transport.listBackups()).length : 0).toBe(1)
    expect(isDriveBackupFileName(listed.backups[0]!.name)).toBe(false)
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
    if (!transport.uploadDeviceBackup || !transport.uploadTrainingBackup || !transport.uploadImmutableFile || !transport.listAppData) {
      throw new Error('missing Drive methods')
    }
    await transport.uploadDeviceBackup('legacy-solve', 'device-a')
    await transport.uploadTrainingBackup('legacy-training', 'device-a')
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
          counts: { sessions: 1, solves: index, trainingAttempts: 0 },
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
    expect(remaining.filter((file) => isDriveBackupFileName(file.name))).toHaveLength(1)
    expect(remaining.filter((file) => file.name.startsWith('cubelab-training-'))).toHaveLength(1)
  })

  it('does not delete anything when the file list fails', async () => {
    const transport = createMemoryDriveTransport()
    await transport.connect()
    if (!transport.uploadDeviceBackup || !transport.listBackups) throw new Error('missing Drive methods')
    await transport.uploadDeviceBackup('legacy', 'device-a')
    const failing = transport as DriveTransport
    failing.listAppData = async () => {
      throw new Error('incomplete list')
    }
    const pruned = await pruneFullBackups(failing, 'missing')
    expect(pruned.ok).toBe(false)
    expect(await transport.listBackups()).toHaveLength(1)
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
