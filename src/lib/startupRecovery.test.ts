import { beforeEach, describe, expect, it } from 'vitest'
import type { StorageLike } from './storage'
import {
  SESSIONS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
} from './storage'
const SYNC_STORAGE_KEY = 'cubelab:sync:v1'
import {
  beginArchivedReplacement,
  beginReplacement,
  loadReplacementJournal,
  markReplacementCommitted,
  REPLACEMENT_STORAGE_KEY,
} from './replacement'
import type { DriveLockManager } from './driveCoordination'
import { recoverReplacementAtStartup } from './startupRecovery'
import { TRAINING_STORAGE_KEY } from './training/storage'
import {
  createMemoryUpgradeArchiveStore,
  createUpgradeArchive,
} from './upgradeArchive'

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  failSet = new Set<string>()
  failRemove = new Set<string>()
  failGet = false

  getItem(key: string): string | null {
    if (this.failGet) throw new Error('read failed')
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    if (this.failSet.has(key)) throw new Error(`set failed: ${key}`)
    this.values.set(key, value)
  }

  removeItem(key: string): void {
    if (this.failRemove.has(key)) throw new Error(`remove failed: ${key}`)
    this.values.delete(key)
  }
}

function seeded(): MemoryStorage {
  const storage = new MemoryStorage()
  storage.setItem(SESSIONS_STORAGE_KEY, 'old-sessions')
  storage.setItem(SETTINGS_STORAGE_KEY, 'old-settings')
  storage.setItem(SYNC_STORAGE_KEY, 'old-sync')
  storage.setItem(TRAINING_STORAGE_KEY, 'old-training')
  return storage
}

const immediateLocks: DriveLockManager = {
  request: (_name, _options, callback) => callback(null),
}

function deferredLocks() {
  let release: (() => void) | null = null
  let requested = false
  const manager: DriveLockManager = {
    request<T>(
      _name: string,
      _options: { mode?: 'exclusive' | 'shared'; ifAvailable?: boolean },
      callback: (lock: unknown) => Promise<T>,
    ): Promise<T> {
      requested = true
      return new Promise<T>((resolve, reject) => {
        release = () => {
          Promise.resolve(callback(null)).then(resolve, reject)
        }
      })
    },
  }
  return {
    manager,
    isRequested: () => requested,
    release: () => release?.(),
  }
}

describe('startup replacement recovery gate', () => {
  let storage: MemoryStorage

  beforeEach(() => {
    storage = seeded()
  })

  it('opens normally when no replacement record exists', async () => {
    await expect(recoverReplacementAtStartup({ storage })).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'none' },
    })
  })

  it('preserves memory-only startup when no storage API exists', async () => {
    await expect(
      recoverReplacementAtStartup({ storage: null }),
    ).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'none' },
    })
  })

  it('rolls a prepared transaction back only while holding the write boundary', async () => {
    const begun = beginReplacement(
      'native-import',
      ['sessions', 'settings', 'sync'],
      storage,
    )
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'candidate-sessions')
    storage.setItem(SETTINGS_STORAGE_KEY, 'candidate-settings')
    storage.setItem(SYNC_STORAGE_KEY, 'candidate-sync')
    const locks = deferredLocks()

    const pending = recoverReplacementAtStartup({
      storage,
      lockManager: locks.manager,
    })
    expect(locks.isRequested()).toBe(true)
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('candidate-sessions')
    expect(loadReplacementJournal(storage)).toMatchObject({
      status: 'ok',
      journal: { phase: 'prepared' },
    })

    locks.release()
    await expect(pending).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'rolled-back' },
    })
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('old-sessions')
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBe('old-settings')
    expect(storage.getItem(SYNC_STORAGE_KEY)).toBe('old-sync')
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).toBeNull()
  })

  it('rolls back and cleans up a prepared Training key at startup', async () => {
    const begun = beginReplacement(
      'native-import',
      ['sessions', 'training'],
      storage,
    )
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'candidate-sessions')
    storage.setItem(TRAINING_STORAGE_KEY, 'candidate-training')

    await expect(
      recoverReplacementAtStartup({ storage, lockManager: immediateLocks }),
    ).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'rolled-back' },
    })
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('old-sessions')
    expect(storage.getItem(TRAINING_STORAGE_KEY)).toBe('old-training')
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).toBeNull()
  })

  it('rolls back and cleans up a prepared Training-only replacement at startup', async () => {
    const begun = beginReplacement('training-restore', ['training'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(TRAINING_STORAGE_KEY, 'candidate-training')
    const result = await recoverReplacementAtStartup({
      storage,
      lockManager: immediateLocks,
    })
    expect(result).toEqual({ status: 'ready', recovery: { status: 'rolled-back' } })
    expect(storage.getItem(TRAINING_STORAGE_KEY)).toBe('old-training')
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('old-sessions')
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).toBeNull()
  })

  it('cleans up a committed Training-only outcome without rewriting it', async () => {
    const begun = beginReplacement('training-restore', ['training'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(TRAINING_STORAGE_KEY, 'committed-training')
    expect(markReplacementCommitted(begun.journal, storage)).toBe(true)
    const result = await recoverReplacementAtStartup({
      storage,
      lockManager: immediateLocks,
    })
    expect(result).toEqual({ status: 'ready', recovery: { status: 'committed' } })
    expect(storage.getItem(TRAINING_STORAGE_KEY)).toBe('committed-training')
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('old-sessions')
  })

  it('cleans up a committed Training outcome without rewriting it', async () => {
    const begun = beginReplacement('native-import', ['training'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(TRAINING_STORAGE_KEY, 'committed-training')
    expect(markReplacementCommitted(begun.journal, storage)).toBe(true)

    await expect(
      recoverReplacementAtStartup({ storage, lockManager: immediateLocks }),
    ).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'committed' },
    })
    expect(storage.getItem(TRAINING_STORAGE_KEY)).toBe('committed-training')
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).toBeNull()
  })

  it('waits for a commit that becomes visible shortly after the lock is granted', async () => {
    const begun = beginReplacement('native-import', ['sessions'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'writer-candidate')

    const pending = recoverReplacementAtStartup({ storage, lockManager: immediateLocks })
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(markReplacementCommitted(begun.journal, storage)).toBe(true)

    await expect(pending).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'committed' },
    })
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('writer-candidate')
  })

  it('re-reads the record after waiting and adopts a writer that committed', async () => {
    const begun = beginReplacement('native-import', ['sessions'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'writer-candidate')
    const locks = deferredLocks()

    const pending = recoverReplacementAtStartup({
      storage,
      lockManager: locks.manager,
    })
    expect(loadReplacementJournal(storage)).toMatchObject({
      status: 'ok',
      journal: { phase: 'prepared' },
    })
    expect(markReplacementCommitted(begun.journal, storage)).toBe(true)
    locks.release()

    await expect(pending).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'committed' },
    })
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('writer-candidate')
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).toBeNull()
  })

  it('stays blocked and keeps the journal when prepared rollback cannot write', async () => {
    const begun = beginReplacement('native-import', ['sessions'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'staged-candidate')
    storage.failSet.add(SESSIONS_STORAGE_KEY)

    const result = await recoverReplacementAtStartup({
      storage,
      lockManager: immediateLocks,
    })
    expect(result.status).toBe('blocked')
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('staged-candidate')
    expect(loadReplacementJournal(storage)).toMatchObject({
      status: 'ok',
      journal: { phase: 'prepared' },
    })

    storage.failSet.clear()
    await expect(
      recoverReplacementAtStartup({ storage, lockManager: immediateLocks }),
    ).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'rolled-back' },
    })
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('old-sessions')
  })

  it('stays blocked when rollback succeeds but the journal cannot be removed', async () => {
    const begun = beginReplacement('native-import', ['sessions'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'staged-candidate')
    storage.failRemove.add(REPLACEMENT_STORAGE_KEY)

    const result = await recoverReplacementAtStartup({
      storage,
      lockManager: immediateLocks,
    })
    expect(result.status).toBe('blocked')
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('old-sessions')
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).not.toBeNull()

    storage.failRemove.clear()
    await expect(
      recoverReplacementAtStartup({ storage, lockManager: immediateLocks }),
    ).resolves.toEqual({
      status: 'ready',
      recovery: { status: 'rolled-back' },
    })
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).toBeNull()
  })

  it('opens a committed outcome even when only journal cleanup fails', async () => {
    const begun = beginReplacement('native-import', ['sessions'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'committed-candidate')
    expect(markReplacementCommitted(begun.journal, storage)).toBe(true)
    storage.failRemove.add(REPLACEMENT_STORAGE_KEY)

    const result = await recoverReplacementAtStartup({ storage })
    expect(result.status).toBe('ready')
    if (result.status !== 'ready') return
    expect(result.recovery.status).toBe('cleanup-pending')
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('committed-candidate')
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).not.toBeNull()
  })

  it('keeps a prepared record pending when Web Locks are unavailable', async () => {
    const begun = beginReplacement('native-import', ['sessions'], storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'staged-candidate')

    const result = await recoverReplacementAtStartup({
      storage,
      lockManager: null,
    })
    expect(result.status).toBe('blocked')
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('staged-candidate')
    expect(loadReplacementJournal(storage)).toMatchObject({
      status: 'ok',
      journal: { phase: 'prepared' },
    })
  })

  it('retains a malformed record and never invents an editable collection', async () => {
    storage.setItem(REPLACEMENT_STORAGE_KEY, '{broken')
    const result = await recoverReplacementAtStartup({
      storage,
      lockManager: immediateLocks,
    })
    expect(result.status).toBe('blocked')
    expect(storage.getItem(REPLACEMENT_STORAGE_KEY)).toBe('{broken')
  })

  it('fails safely when the recovery record cannot be read', async () => {
    storage.failGet = true
    const result = await recoverReplacementAtStartup({
      storage,
      lockManager: immediateLocks,
    })
    expect(result.status).toBe('blocked')
  })
})

describe('archived upgrade journal recovery', () => {
  let storage: MemoryStorage
  let archiveStore: ReturnType<typeof createMemoryUpgradeArchiveStore>

  beforeEach(async () => {
    storage = seeded()
    archiveStore = createMemoryUpgradeArchiveStore()
    await createUpgradeArchive(
      {
        reason: 'schema-migration',
        sources: [
          { key: SESSIONS_STORAGE_KEY, raw: 'old-sessions', sourceVersion: 6 },
          { key: SETTINGS_STORAGE_KEY, raw: 'old-settings', sourceVersion: 2 },
        ],
      },
      archiveStore,
    )
  })

  it('restores exact pre-upgrade bytes from the verified archive before opening', async () => {
    const archive = (await archiveStore.list())[0]!
    const begun = beginArchivedReplacement('upgrade', archive.id, storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'candidate-sessions')
    storage.setItem(SETTINGS_STORAGE_KEY, 'candidate-settings')
    await expect(
      recoverReplacementAtStartup({
        storage,
        lockManager: immediateLocks,
        archiveStore,
      }),
    ).resolves.toEqual({ status: 'ready', recovery: { status: 'rolled-back' } })
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('old-sessions')
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBe('old-settings')
    expect(loadReplacementJournal(storage).status).toBe('none')
  })

  it('keeps a committed archived upgrade and clears only its journal', async () => {
    const archive = (await archiveStore.list())[0]!
    const begun = beginArchivedReplacement('upgrade', archive.id, storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'committed-sessions')
    expect(markReplacementCommitted(begun.journal, storage)).toBe(true)
    await expect(
      recoverReplacementAtStartup({
        storage,
        lockManager: immediateLocks,
        archiveStore,
      }),
    ).resolves.toEqual({ status: 'ready', recovery: { status: 'committed' } })
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('committed-sessions')
    expect(loadReplacementJournal(storage).status).toBe('none')
  })

  it('blocks editing when the verified archive is missing or damaged', async () => {
    const archive = (await archiveStore.list())[0]!
    const begun = beginArchivedReplacement('upgrade', archive.id, storage)
    expect(begun.ok).toBe(true)
    if (!begun.ok) return
    storage.setItem(SESSIONS_STORAGE_KEY, 'candidate-sessions')
    await archiveStore.delete(archive.id)
    await expect(
      recoverReplacementAtStartup({
        storage,
        lockManager: immediateLocks,
        archiveStore,
      }),
    ).resolves.toMatchObject({ status: 'blocked' })
    expect(storage.getItem(SESSIONS_STORAGE_KEY)).toBe('candidate-sessions')
    expect(loadReplacementJournal(storage).status).toBe('ok')
  })
})
