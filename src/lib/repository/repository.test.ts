import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  getApplicationRepository,
  installApplicationRepository,
  repositoryBlocksCloudSync,
} from './authority'
import { createMemoryIdb } from './memoryIdb'
import {
  migrateLocalStorageInto,
  openLocalRepository,
} from './repository'
import { canonicalJson } from './blocks'
import {
  ATTEMPT_BLOCK_SIZE,
  GENERATION_FORMAT,
  GENERATION_VERSION,
  MIGRATION_FORMAT,
  MIGRATION_VERSION,
  REPOSITORY_DB_NAME,
  REPOSITORY_DB_VERSION,
  SOLVE_BLOCK_SIZE,
  SOURCE_ARCHIVE_FORMAT,
  SOURCE_ARCHIVE_KEY,
} from './schema'
import {
  SESSIONS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  serializeSessionsData,
  type StorageLike,
} from '../storage'
import { closedTrainingHistory } from '../training/persistenceFixtures.test-support'
import { serializeTrainingData, TRAINING_STORAGE_KEY } from '../training/storage'

const FIXTURES = join(process.cwd(), 'tests/fixtures/storage')

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  readonly length = 0
  constructor(seed: Record<string, string> = {}) {
    for (const [key, value] of Object.entries(seed)) this.values.set(key, value)
  }
  get lengthValue() {
    return this.values.size
  }
  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null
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

function fixture(name: string): string {
  return readFileSync(join(FIXTURES, name), 'utf8')
}

function seededStorage(): MemoryStorage {
  return new MemoryStorage({
    [SESSIONS_STORAGE_KEY]: fixture('sessions-v7.json'),
    [SETTINGS_STORAGE_KEY]: fixture('settings-v13.json'),
    [TRAINING_STORAGE_KEY]: fixture('training-v1.json'),
  })
}

afterEach(() => {
  installApplicationRepository(null)
})

function request<T>(pending: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    pending.onsuccess = () => resolve(pending.result as T)
    pending.onerror = () => reject(pending.error)
  })
}

function openDatabase(idb: IDBFactory): Promise<IDBDatabase> {
  return request<IDBDatabase>(idb.open(REPOSITORY_DB_NAME, REPOSITORY_DB_VERSION))
}

async function readValue(idb: IDBFactory, store: string, key: IDBValidKey): Promise<unknown> {
  const database = await openDatabase(idb)
  return request(database.transaction(store).objectStore(store).get(key))
}

/** Records every object store a transaction opens through this factory. */
function trackStoreAccess(idb: IDBFactory, accessed: Set<string>): IDBFactory {
  const track = (database: IDBDatabase) => {
    const transaction = database.transaction.bind(database)
    database.transaction = ((...args: Parameters<IDBDatabase['transaction']>) => {
      const tx = transaction(...args)
      const objectStore = tx.objectStore.bind(tx)
      tx.objectStore = (name: string) => {
        accessed.add(name)
        return objectStore(name)
      }
      return tx
    }) as IDBDatabase['transaction']
    return database
  }
  return {
    ...idb,
    open(name: string, version?: number) {
      const pending = idb.open(name, version)
      return new Proxy(pending, {
        set(target, property, value) {
          if (property === 'onsuccess' && typeof value === 'function') {
            target.onsuccess = (event) => {
              track(target.result)
              value.call(target, event)
            }
            return true
          }
          return Reflect.set(target, property, value)
        },
      })
    },
  }
}

describe('IndexedDB repository migration', () => {
  it('matches the frozen v1 and v2 repository schemas', () => {
    const schemaV1 = JSON.parse(fixture('idb-repository-v1.json')) as {
      format: string
      version: number
      database: string
      databaseVersion: number
      solveBlockSize: number
      attemptBlockSize: number
    }
    expect(schemaV1).toMatchObject({
      format: MIGRATION_FORMAT,
      version: MIGRATION_VERSION,
      database: REPOSITORY_DB_NAME,
      databaseVersion: 1,
      solveBlockSize: SOLVE_BLOCK_SIZE,
      attemptBlockSize: ATTEMPT_BLOCK_SIZE,
    })
    const schemaV2 = JSON.parse(fixture('idb-repository-v2.json')) as {
      format: string
      version: number
      database: string
      databaseVersion: number
      solveBlockSize: number
      attemptBlockSize: number
    }
    expect(schemaV2).toMatchObject({
      format: MIGRATION_FORMAT,
      version: MIGRATION_VERSION,
      database: REPOSITORY_DB_NAME,
      databaseVersion: REPOSITORY_DB_VERSION,
      solveBlockSize: SOLVE_BLOCK_SIZE,
      attemptBlockSize: ATTEMPT_BLOCK_SIZE,
    })
  })

  it('upgrades a v1 database to v2 and preserves existing records with empty matches', async () => {
    const idb = createMemoryIdb()
    const v1Db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = idb.open(REPOSITORY_DB_NAME, 1)
      req.onupgradeneeded = () => {
        for (const name of ['meta', 'collection', 'solveBlocks', 'settings', 'trainingMeta', 'trainingBlocks', 'archive']) {
          req.result.createObjectStore(name)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    v1Db.close()
    const opened = await openLocalRepository(idb)
    expect(opened.status).toBe('needs-migration')
    if (opened.status !== 'needs-migration') return
    expect(opened.database.objectStoreNames.contains('matches')).toBe(true)
    const migrated = await migrateLocalStorageInto(opened.database, seededStorage())
    expect(migrated.ok).toBe(true)
    expect(getApplicationRepository()?.getMatchesData()).toEqual({ version: 1, matches: [], draft: null })
  })

  it('moves checked local history into IndexedDB and stops reading the old keys', async () => {
    const idb = createMemoryIdb()
    const storage = seededStorage()
    const before = storage.getItem(SESSIONS_STORAGE_KEY)
    const opened = await openLocalRepository(idb)
    expect(opened.status).toBe('needs-migration')
    if (opened.status !== 'needs-migration') return
    const migrated = await migrateLocalStorageInto(opened.database, storage)
    expect(migrated.ok).toBe(true)
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe(before)
    expect(repositoryBlocksCloudSync()).toBe(true)
    const first = getApplicationRepository()?.getSessionsData()
    storage.setItem(SESSIONS_STORAGE_KEY, '{"tampered":true}')
    installApplicationRepository(null)
    const reopened = await openLocalRepository(idb)
    expect(reopened.status).toBe('active')
    expect(getApplicationRepository()?.getSessionsData()).toEqual(first)
  })

  it('keeps a new solve after the database is opened again', async () => {
    const idb = createMemoryIdb()
    const storage = seededStorage()
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    expect((await migrateLocalStorageInto(opened.database, storage)).ok).toBe(true)
    const repository = getApplicationRepository()
    if (!repository) throw new Error('missing repository')
    const current = repository.getSessionsData()
    const session = current.sessions[0]
    const existing = session?.solves[0]
    if (!session || !existing) throw new Error('fixture has no solve')
    const added = { ...existing, id: 'added-solve', createdAt: existing.createdAt + 1 }
    const saved = await repository.saveSessions({
      ...current,
      sessions: current.sessions.map((item) =>
        item.id === session.id ? { ...item, solves: [added, ...item.solves] } : item,
      ),
    })
    expect(saved).toBe(true)
    expect(repository.getCommittedSessionsRaw()).toContain('added-solve')
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    expect(
      getApplicationRepository()
        ?.getSessionsData()
        .sessions.find((item) => item.id === session.id)
        ?.solves[0]?.id,
    ).toBe('added-solve')
  })

  it('rejects an appended solve that cannot round-trip and keeps the saved history', async () => {
    const idb = createMemoryIdb()
    const storage = seededStorage()
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    expect((await migrateLocalStorageInto(opened.database, storage)).ok).toBe(true)
    const repository = getApplicationRepository()
    if (!repository) throw new Error('missing repository')
    const current = repository.getSessionsData()
    const session = current.sessions[0]
    const existing = session?.solves[0]
    if (!session || !existing) throw new Error('fixture has no solve')
    const before = repository.getCommittedSessionsRaw()
    const saved = await repository.saveSessions({
      ...current,
      sessions: current.sessions.map((item) =>
        item.id === session.id
          ? {
              ...item,
              solves: [{ ...existing, id: 'broken-solve', rawMs: Number.NaN }, ...item.solves],
            }
          : item,
      ),
    })
    expect(saved).toBe(false)
    expect(repository.getSessionsData().sessions[0]?.solves.some((solve) => solve.id === 'broken-solve')).toBe(false)
    expect(repository.getCommittedSessionsRaw()).toBe(before)
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe(fixture('sessions-v7.json'))
  })

  it('retries a migration interrupted before activation without changing the source', async () => {
    const idb = createMemoryIdb()
    const storage = seededStorage()
    const before = storage.getItem(SESSIONS_STORAGE_KEY)
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    const interrupted = await migrateLocalStorageInto(opened.database, storage, {
      onPhase: (phase) => {
        if (phase === 'before-activate') throw new Error('interrupted')
      },
    })
    expect(interrupted.ok).toBe(false)
    expect(getApplicationRepository()).toBeNull()
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe(before)
    const retried = await migrateLocalStorageInto(opened.database, storage)
    expect(retried.ok).toBe(true)
    expect(getApplicationRepository()?.getSessionsData().sessions.length).toBeGreaterThan(0)
  })

  it('does not activate when saved sessions are unreadable', async () => {
    const idb = createMemoryIdb()
    const storage = seededStorage()
    storage.setItem(SESSIONS_STORAGE_KEY, '{')
    const before = storage.getItem(SESSIONS_STORAGE_KEY)
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    const migrated = await migrateLocalStorageInto(opened.database, storage)
    expect(migrated.ok).toBe(false)
    expect(getApplicationRepository()).toBeNull()
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe(before)
  })

  it('opens without decoding the archived localStorage source and keeps that archive', async () => {
    const accessed = new Set<string>()
    const idb = trackStoreAccess(createMemoryIdb(), accessed)
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    expect((await migrateLocalStorageInto(opened.database, seededStorage())).ok).toBe(true)
    installApplicationRepository(null)
    accessed.clear()

    expect((await openLocalRepository(idb)).status).toBe('active')
    expect(accessed.has('solveBlocks')).toBe(true)
    expect(accessed.has('archive')).toBe(false)
    const repository = getApplicationRepository()
    if (!repository) throw new Error('missing repository')
    expect(repository.getCommittedSessionsRaw()).toBe(serializeSessionsData(repository.getSessionsData()))
    expect(await readValue(idb, 'archive', SOURCE_ARCHIVE_KEY)).toMatchObject({ format: SOURCE_ARCHIVE_FORMAT })
  })

  it('still refuses to open a stored collection that fails the round-trip check', async () => {
    const idb = createMemoryIdb()
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    expect((await migrateLocalStorageInto(opened.database, seededStorage())).ok).toBe(true)
    installApplicationRepository(null)
    const database = await openDatabase(idb)
    const collection = await request<{ sessions: Array<Record<string, unknown>> }>(
      database.transaction('collection').objectStore('collection').get('current'),
    )
    collection.sessions = collection.sessions.map((session) => ({ ...session, name: 42 }))
    await request(database.transaction('collection', 'readwrite').objectStore('collection').put(collection, 'current'))

    expect((await openLocalRepository(idb)).status).toBe('blocked')
    expect(getApplicationRepository()).toBeNull()
  })

  it('blocks a newer database instead of opening an empty copy', async () => {
    const idb = createMemoryIdb()
    await new Promise<void>((resolve, reject) => {
      const request = idb.open(REPOSITORY_DB_NAME, REPOSITORY_DB_VERSION + 1)
      request.onupgradeneeded = () => resolve()
      request.onsuccess = () => resolve()
      request.onerror = () => reject(request.error)
    })
    const opened = await openLocalRepository(idb)
    expect(opened.status).toBe('blocked')
    expect(getApplicationRepository()).toBeNull()
  })
})

async function bootForReplacement() {
  const idb = createMemoryIdb()
  const opened = await openLocalRepository(idb)
  if (opened.status !== 'needs-migration') throw new Error('expected migration')
  expect(await migrateLocalStorageInto(opened.database, seededStorage())).toEqual({ ok: true })
  const repository = getApplicationRepository()!
  const settings = repository.settingsSnapshot()
  const training = repository.readTrainingLoad()
  if (!settings.ok || !training.ok) throw new Error('fixture did not load')
  return { idb, repository, sessions: repository.getSessionsData(), settings: settings.settings, training: training.data }
}

describe('IndexedDB generation restore', () => {
  async function migratedRepository() {
    const idb = createMemoryIdb()
    const storage = seededStorage()
    const opened = await openLocalRepository(idb)
    if (opened.status !== 'needs-migration') throw new Error('expected migration')
    const migrated = await migrateLocalStorageInto(opened.database, storage)
    if (!migrated.ok) throw new Error(migrated.message)
    const repository = getApplicationRepository()
    if (!repository) throw new Error('missing repository')
    return { idb, repository }
  }

  it('matches the frozen generation pointer contract', () => {
    const schema = JSON.parse(fixture('idb-generation-v1.json')) as {
      format: string
      version: number
      databaseVersion: number
    }
    expect(schema).toMatchObject({
      format: GENERATION_FORMAT,
      version: GENERATION_VERSION,
      databaseVersion: 1,
    })
  })

  it('keeps the previous generation when activation does not finish', async () => {
    const { idb, repository } = await migratedRepository()
    const before = canonicalJson(repository.getSessionsData())
    const captured = await repository.captureCommitted()
    if (!captured.ok) throw new Error(captured.error)
    const incoming = {
      ...captured.data,
      settings: { ...captured.data.settings, theme: 'dark' as const },
    }
    const revision = await repository.noteRevision()
    const restored = await repository.replacePortableData(incoming, revision, {
      beforeActivate() {
        throw new Error('stop')
      },
    })
    expect(restored.ok).toBe(false)
    expect(canonicalJson(repository.getSessionsData())).toBe(before)
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    expect(canonicalJson(getApplicationRepository()?.getSessionsData())).toBe(before)
    const kept = getApplicationRepository()?.settingsSnapshot()
    expect(kept?.ok && kept.settings.theme).not.toBe('dark')
  })

  it('rejects a restore when local data changed after the restore began', async () => {
    const { repository } = await migratedRepository()
    const captured = await repository.captureCommitted()
    if (!captured.ok) throw new Error(captured.error)
    const revision = await repository.noteRevision()
    const saved = await repository.saveSettings({
      ...captured.data.settings,
      theme: captured.data.settings.theme === 'dark' ? 'light' : 'dark',
    })
    expect(saved).toBe(true)
    const restored = await repository.replacePortableData(captured.data, revision)
    expect(restored.ok).toBe(false)
    if (restored.ok) return
    expect(restored.error).toContain('Your edits were kept')
  })

  it('activates a restored generation and keeps a later solve', async () => {
    const { idb, repository } = await migratedRepository()
    const captured = await repository.captureCommitted()
    if (!captured.ok) throw new Error(captured.error)
    const session = captured.data.sessions.sessions[0]
    const existing = session?.solves[0]
    if (!session || !existing) throw new Error('fixture has no solve')
    const incoming = {
      ...captured.data,
      sessions: {
        ...captured.data.sessions,
        sessions: captured.data.sessions.sessions.map((item) =>
          item.id === session.id
            ? {
                ...item,
                solves: [{ ...existing, id: 'restored-solve', comment: 'from-backup' }, ...item.solves],
              }
            : item,
        ),
      },
      settings: { ...captured.data.settings, theme: 'dark' as const },
    }
    const restored = await repository.replacePortableData(
      incoming,
      await repository.noteRevision(),
    )
    expect(restored.ok).toBe(true)
    if (!restored.ok) return
    const added = {
      ...existing,
      id: 'after-restore',
      createdAt: existing.createdAt + 5,
    }
    expect(
      await repository.saveSessions({
        ...repository.getSessionsData(),
        sessions: repository.getSessionsData().sessions.map((item) =>
          item.id === session.id ? { ...item, solves: [added, ...item.solves] } : item,
        ),
      }),
    ).toBe(true)
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    const reloaded = getApplicationRepository()
    const solves = reloaded?.getSessionsData().sessions.find((item) => item.id === session.id)?.solves
    expect(solves?.[0]?.id).toBe('after-restore')
    expect(solves?.some((solve) => solve.id === 'restored-solve' && solve.comment === 'from-backup')).toBe(true)
    const settings = reloaded?.settingsSnapshot()
    const training = reloaded?.readTrainingLoad()
    expect(settings?.ok && settings.settings.theme).toBe('dark')
    expect(training?.ok && canonicalJson(training.data)).toBe(canonicalJson(captured.data.training))
  })

  it('drops a restored solve block instead of leaving the database unreadable', async () => {
    const { idb, repository } = await migratedRepository()
    const captured = await repository.captureCommitted()
    if (!captured.ok) throw new Error(captured.error)
    const session = captured.data.sessions.sessions[0]
    const existing = session?.solves[0]
    if (!session || !existing) throw new Error('fixture has no solve')
    const many = Array.from({ length: 101 }, (_, index) => ({
      ...existing,
      id: `block-solve-${index}`,
      createdAt: existing.createdAt + index,
    }))
    const withBlocks = {
      ...captured.data,
      sessions: {
        ...captured.data.sessions,
        sessions: captured.data.sessions.sessions.map((item) =>
          item.id === session.id ? { ...item, solves: many } : item,
        ),
      },
    }
    const restored = await repository.replacePortableData(
      withBlocks,
      await repository.noteRevision(),
    )
    expect(restored.ok).toBe(true)
    const kept = many[0]!
    expect(
      await repository.saveSessions({
        ...repository.getSessionsData(),
        sessions: repository.getSessionsData().sessions.map((item) =>
          item.id === session.id ? { ...item, solves: [kept] } : item,
        ),
      }),
    ).toBe(true)
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    const solves = getApplicationRepository()
      ?.getSessionsData()
      .sessions.find((item) => item.id === session.id)
      ?.solves
    expect(solves?.map((solve) => solve.id)).toEqual([kept.id])
  })

  it('loads the new generation when the process stops after the pointer flips', async () => {
    const { idb, repository } = await migratedRepository()
    const captured = await repository.captureCommitted()
    if (!captured.ok) throw new Error(captured.error)
    const incoming = {
      ...captured.data,
      settings: { ...captured.data.settings, theme: 'dark' as const },
    }
    await expect(
      repository.replacePortableData(incoming, await repository.noteRevision(), {
        crashAfterPointer: true,
      }),
    ).rejects.toThrow('crash after activation')
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    const restoredSettings = getApplicationRepository()?.settingsSnapshot()
    expect(restoredSettings?.ok && restoredSettings.settings.theme).toBe('dark')
  })

  it('refuses the switch when a stored record changed behind this tab', async () => {
    const { idb, repository, sessions, settings, training } = await bootForReplacement()
    const matches = repository.getMatchesData()
    const database = await openDatabase(idb)
    const keys = await request<IDBValidKey[]>(database.transaction('solveBlocks').objectStore('solveBlocks').getAllKeys())
    const block = (await readValue(idb, 'solveBlocks', keys[0]!)) as { solves: { comment: string }[] }
    expect(await repository.storedDataIntact()).toBe(true)
    block.solves[0]!.comment = 'changed elsewhere'
    await request(database.transaction('solveBlocks', 'readwrite').objectStore('solveBlocks').put(block, keys[0]!))
    expect(await repository.storedDataIntact()).toBe(false)
    const result = await repository.replacePortableData({ sessions, settings, training, matches }, await repository.noteRevision())
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('changed outside this page') })
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    expect(canonicalJson(getApplicationRepository()!.getSessionsData())).toContain('changed elsewhere')
  })

  it.each([
    ['settings', 'settings', { theme: 'dark' }],
    ['Training summary', 'trainingMeta', { canonicalRaw: null }],
  ] as const)('refuses the switch when the stored %s changed behind this tab', async (_name, store, change) => {
    const { idb, repository, sessions, settings, training } = await bootForReplacement()
    const matches = repository.getMatchesData()
    const database = await openDatabase(idb)
    const changed = { ...(await readValue(idb, store, 'current')) as object, ...change }
    await request(database.transaction(store, 'readwrite').objectStore(store).put(changed, 'current'))
    const result = await repository.replacePortableData({ sessions, settings, training, matches }, await repository.noteRevision())
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('changed outside this page') })
    expect(await readValue(idb, store, 'current')).toEqual(changed)
  })

  it('refuses the switch when a stored Training attempt changed behind this tab', async () => {
    const { idb, repository, sessions, settings, training } = await bootForReplacement()
    const matches = repository.getMatchesData()
    const history = closedTrainingHistory()
    expect(await repository.persistTraining(history, serializeTrainingData(history))).toBe(true)
    const database = await openDatabase(idb)
    const [key] = await request<IDBValidKey[]>(database.transaction('trainingBlocks').objectStore('trainingBlocks').getAllKeys())
    const block = (await readValue(idb, 'trainingBlocks', key!)) as { attempts: { rawMs: number }[] }
    block.attempts[0]!.rawMs = 4_321
    await request(database.transaction('trainingBlocks', 'readwrite').objectStore('trainingBlocks').put(block, key!))
    const result = await repository.replacePortableData({ sessions, settings, training, matches }, await repository.noteRevision())
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('changed outside this page') })
    expect(await readValue(idb, 'trainingBlocks', key!)).toEqual(block)
  })

  it('notices a block added behind this tab', async () => {
    const { idb, repository } = await bootForReplacement()
    const database = await openDatabase(idb)
    await request(database.transaction('solveBlocks', 'readwrite').objectStore('solveBlocks')
      .put({ sessionId: 'stray', blockIndex: 0, solves: [] }, 'stray\u00000'))
    expect(await repository.storedDataIntact()).toBe(false)
  })

  it('keeps the previous generation when cancelled while the copy is written', async () => {
    const { idb, repository, sessions } = await bootForReplacement()
    const cancel = new AbortController()
    const before = canonicalJson(repository.getSessionsData())
    const result = await repository.replacePortableData(
      { sessions: { ...sessions, sessions: sessions.sessions.map(session => ({ ...session, name: 'New' })) } },
      await repository.noteRevision(),
      { chunkSize: 1, signal: cancel.signal, onProgress: () => cancel.abort() },
    )
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('Cancelled') })
    installApplicationRepository(null)
    expect((await openLocalRepository(idb)).status).toBe('active')
    expect(canonicalJson(getApplicationRepository()!.getSessionsData())).toBe(before)
  })
})
