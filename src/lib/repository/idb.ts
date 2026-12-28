import { sameJson } from './blocks'
import {
  REPOSITORY_DB_NAME,
  REPOSITORY_DB_VERSION,
  REPOSITORY_STORES,
  type RepositoryStoreName,
} from './schema'

export type RepositoryWrite =
  | { store: RepositoryStoreName; type: 'put'; key: IDBValidKey; value: unknown }
  | { store: RepositoryStoreName; type: 'delete'; key: IDBValidKey }

/** A record a save is about to replace, as this tab last read or wrote it. */
export interface StoredExpectation {
  store: RepositoryStoreName
  key: IDBValidKey
  /** Undefined means the record must not exist yet. */
  value: unknown
}

export class StoredDataChangedError extends Error {
  constructor() {
    super('Stored data changed since it was read. Nothing was overwritten.')
  }
}

export function openRepositoryDatabase(
  factory: IDBFactory = indexedDB,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      request = factory.open(REPOSITORY_DB_NAME, REPOSITORY_DB_VERSION)
    } catch (error) {
      reject(error instanceof Error ? error : new Error('IndexedDB could not be opened.'))
      return
    }
    request.onupgradeneeded = () => {
      const database = request.result
      for (const name of REPOSITORY_STORES) {
        if (!database.objectStoreNames.contains(name)) {
          database.createObjectStore(name)
        }
      }
    }
    request.onsuccess = () => {
      attachVersionChangeClose(request.result)
      resolve(request.result)
    }
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB could not be opened.'))
    }
    request.onblocked = () => {
      reject(new Error('IndexedDB is blocked by another CubeLab tab.'))
    }
  })
}

function attachVersionChangeClose(database: IDBDatabase): void {
  database.onversionchange = () => {
    database.close()
  }
}

export function isNewerDatabaseError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'VersionError'
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => {
      reject(transaction.error ?? new Error('The database transaction was aborted.'))
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('The database transaction failed.'))
    }
  })
}

/**
 * Reads every record the application assembles. The archived localStorage
 * source (`archive` store) is written once at migration and kept for manual
 * recovery; no reader needs it, so startup does not decode that full copy.
 */
export async function readRepositoryRecords(database: IDBDatabase): Promise<{
  migration: unknown
  generation: unknown
  collection: unknown
  solveBlocks: unknown[]
  settings: unknown
  trainingMeta: unknown
  trainingBlocks: unknown[]
}> {
  const transaction = database.transaction(
    REPOSITORY_STORES.filter((store) => store !== 'archive'),
    'readonly',
  )
  const migrationRequest = transaction.objectStore('meta').get('migration')
  const generationRequest = transaction.objectStore('meta').get('generation')
  const collectionRequest = transaction.objectStore('collection').get('current')
  const solveRequest = transaction.objectStore('solveBlocks').getAll()
  const settingsRequest = transaction.objectStore('settings').get('current')
  const trainingRequest = transaction.objectStore('trainingMeta').get('current')
  const attemptRequest = transaction.objectStore('trainingBlocks').getAll()
  const records = {
    migration: undefined as unknown,
    generation: undefined as unknown,
    collection: undefined as unknown,
    solveBlocks: [] as unknown[],
    settings: undefined as unknown,
    trainingMeta: undefined as unknown,
    trainingBlocks: [] as unknown[],
  }
  migrationRequest.onsuccess = () => {
    records.migration = migrationRequest.result
  }
  generationRequest.onsuccess = () => {
    records.generation = generationRequest.result
  }
  collectionRequest.onsuccess = () => {
    records.collection = collectionRequest.result
  }
  solveRequest.onsuccess = () => {
    records.solveBlocks = solveRequest.result as unknown[]
  }
  settingsRequest.onsuccess = () => {
    records.settings = settingsRequest.result
  }
  trainingRequest.onsuccess = () => {
    records.trainingMeta = trainingRequest.result
  }
  attemptRequest.onsuccess = () => {
    records.trainingBlocks = attemptRequest.result as unknown[]
  }
  await transactionDone(transaction)
  return records
}

export async function readStoreValue(
  database: IDBDatabase,
  store: RepositoryStoreName,
  key: IDBValidKey,
): Promise<unknown> {
  const transaction = database.transaction(store, 'readonly')
  const request = transaction.objectStore(store).get(key)
  const done = transactionDone(transaction)
  const value = await new Promise<unknown>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      reject(request.error ?? new Error('The database read failed.'))
    }
  })
  await done
  return value
}

export async function listRepositoryKeys(
  database: IDBDatabase,
  store: RepositoryStoreName,
): Promise<IDBValidKey[]> {
  const transaction = database.transaction(store, 'readonly')
  const request = transaction.objectStore(store).getAllKeys()
  const done = transactionDone(transaction)
  const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      reject(request.error ?? new Error('The database read failed.'))
    }
  })
  await done
  return keys
}

/**
 * Applies every write in one transaction. With `expected`, the same transaction
 * first compares those stored records and aborts without writing if any differ.
 */
export async function writeRepositoryRecords(
  database: IDBDatabase,
  writes: readonly RepositoryWrite[],
  expected: readonly StoredExpectation[] = [],
): Promise<void> {
  const stores = [...new Set([...writes, ...expected].map((record) => record.store))]
  const transaction = database.transaction(stores, 'readwrite')
  let failure: unknown
  const abort = (error: unknown) => {
    failure = error
    try {
      transaction.abort()
    } catch {
      // The transaction already finished.
    }
  }
  const apply = () => {
    try {
      for (const write of writes) {
        const store = transaction.objectStore(write.store)
        if (write.type === 'delete') store.delete(write.key)
        else store.put(write.value, write.key)
      }
    } catch (error) {
      abort(error)
    }
  }
  const done = transactionDone(transaction)
  let waiting = expected.length
  if (waiting === 0) apply()
  for (const record of expected) {
    const request = transaction.objectStore(record.store).get(record.key)
    request.onsuccess = () => {
      if (failure !== undefined) return
      if (!sameJson(request.result, record.value)) {
        abort(new StoredDataChangedError())
        return
      }
      waiting -= 1
      if (waiting === 0) apply()
    }
  }
  try {
    await done
  } catch (error) {
    throw failure ?? error
  }
  if (failure !== undefined) throw failure
}
