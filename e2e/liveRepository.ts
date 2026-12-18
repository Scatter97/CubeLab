import type { Page } from '@playwright/test'
import { SETTINGS_STORAGE_VERSION } from '../src/lib/storage'

/**
 * Reads the authoritative IndexedDB repository from a Playwright page.
 * localStorage session, settings and Training keys are the migration source
 * archive after startup, not the live collection.
 */
export async function readLiveRepository(page: Page): Promise<{
  sessions: {
    version: number
    activeSessionId: string
    sessions: Array<Record<string, unknown> & { id: string; solves: unknown[] }>
    customEvents?: unknown
    sessionOrder?: unknown
    sessionTransfers?: unknown
  } | null
  settings: { version: number; settings: Record<string, unknown> } | null
  trainingRaw: string | null
}> {
  return page.evaluate(async (settingsVersion) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('cubelab')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('IndexedDB could not be opened.'))
    })
    // Read counts and blocks from one snapshot even if a solve commits mid-read.
    const transaction = database.transaction(
      ['meta', 'collection', 'settings', 'trainingMeta', 'solveBlocks'],
      'readonly',
    )
    const read = <T>(store: string, key: IDBValidKey) =>
      new Promise<T>((resolve, reject) => {
        const request = transaction.objectStore(store).get(key)
        request.onsuccess = () => resolve(request.result as T)
        request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed.'))
      })
    const all = (store: string) =>
      new Promise<unknown[]>((resolve, reject) => {
        const request = transaction.objectStore(store).getAll()
        request.onsuccess = () => resolve(request.result as unknown[])
        request.onerror = () => reject(request.error ?? new Error('IndexedDB read failed.'))
      })
    try {
      const pointer = await read<{ format?: string; version?: number; active?: string } | undefined>(
        'meta',
        'generation',
      )
      const active =
        pointer &&
        pointer.format === 'cubelab-idb-generation' &&
        pointer.version === 1 &&
        typeof pointer.active === 'string'
          ? pointer.active
          : null
      const recordKey = active ? `g:${active}` : 'current'
      const collection = await read<{
        activeSessionId: string
        sessions: Array<Record<string, unknown> & { id: string; solveCount?: number }>
        customEvents?: unknown
        sessionOrder?: unknown
        sessionTransfers?: unknown
      } | undefined>('collection', recordKey)
      const settings = await read<Record<string, unknown> | undefined>('settings', recordKey)
      const trainingMeta = await read<{ canonicalRaw?: string | null } | undefined>(
        'trainingMeta',
        recordKey,
      )
      if (!collection) {
        return { sessions: null, settings: settings ? { version: settingsVersion, settings } : null, trainingRaw: trainingMeta?.canonicalRaw ?? null }
      }
      const blocks = (await all('solveBlocks')).filter((candidate) => {
        if (!candidate || typeof candidate !== 'object') return false
        const generation = (candidate as { generation?: unknown }).generation
        return (typeof generation === 'string' ? generation : null) === active
      }) as Array<{ sessionId: string; blockIndex: number; solves: unknown[] }>
      const sessions = collection.sessions.map((meta) => {
        const { solveCount, ...session } = meta
        const solves = blocks
          .filter((block) => block.sessionId === session.id)
          .sort((left, right) => left.blockIndex - right.blockIndex)
          .flatMap((block) => block.solves)
          .reverse()
        if (solveCount !== undefined && solves.length !== solveCount) {
          throw new Error(`Solve block count mismatch for ${session.id}`)
        }
        return { ...session, event: session.event ?? '333', solves }
      })
      return {
        sessions: {
          version: 7,
          activeSessionId: collection.activeSessionId,
          sessions,
          ...(collection.customEvents ? { customEvents: collection.customEvents } : {}),
          ...(collection.sessionOrder ? { sessionOrder: collection.sessionOrder } : {}),
          ...(collection.sessionTransfers ? { sessionTransfers: collection.sessionTransfers } : {}),
        },
        settings: settings ? { version: settingsVersion, settings } : null,
        trainingRaw: trainingMeta?.canonicalRaw ?? null,
      }
    } finally {
      database.close()
    }
  }, SETTINGS_STORAGE_VERSION)
}

export async function readLiveSessions(page: Page) {
  return (await readLiveRepository(page)).sessions
}

export async function readLiveSettings(page: Page) {
  return (await readLiveRepository(page)).settings
}

export async function readLocalTombstones(page: Page): Promise<Array<Record<string, unknown>>> {
  return page.evaluate(() => {
    const raw = localStorage.getItem('cubelab:local-deletions:v1')
    if (!raw) return []
    const parsed = JSON.parse(raw) as { tombstones?: Array<Record<string, unknown>> }
    return parsed.tombstones ?? []
  })
}

/** Makes the next IndexedDB application-data writes fail the way a full quota does. */
export async function failIndexedDbWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const proto = IDBObjectStore.prototype
    const originalPut = proto.put
    const originalDelete = proto.delete
    const stores = new Set([
      'collection',
      'solveBlocks',
      'settings',
      'trainingMeta',
      'trainingBlocks',
    ])
    const target = window as typeof window & {
      __cubelabFailIdb?: boolean
      __cubelabRestoreIdb?: () => void
    }
    target.__cubelabFailIdb = true
    target.__cubelabRestoreIdb = () => {
      proto.put = originalPut
      proto.delete = originalDelete
      target.__cubelabFailIdb = false
    }
    const fail = function (this: IDBObjectStore) {
      if (target.__cubelabFailIdb && stores.has(this.name)) {
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      }
    }
    proto.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['put']>) {
      fail.call(this)
      return originalPut.apply(this, args)
    }
    proto.delete = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore['delete']>) {
      fail.call(this)
      return originalDelete.apply(this, args)
    }
  })
}

/** Drops the live database so the next load migrates the current localStorage bytes. */
export async function remigrateFromLocalStorage(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.deleteDatabase('cubelab')
        request.onsuccess = () => resolve()
        request.onerror = () => reject(request.error ?? new Error('IndexedDB could not be deleted'))
      }),
  )
}

export async function restoreIndexedDbWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    ;(window as typeof window & { __cubelabRestoreIdb?: () => void }).__cubelabRestoreIdb?.()
  })
}
