/**
 * Minimal IndexedDB stand-in for Vitest. jsdom does not implement IndexedDB.
 * The application uses the browser's native indexedDB; this double only
 * covers the transaction shape the repository uses.
 */

interface MemoryDatabase {
  version: number
  stores: Map<string, Map<string, unknown>>
}

interface MemoryRequest<T> {
  result: T
  error: DOMException | null
  onsuccess: ((event: Event) => void) | null
  onerror: ((event: Event) => void) | null
  onupgradeneeded: ((event: IDBVersionChangeEvent) => void) | null
  onblocked: ((event: Event) => void) | null
}

function clone<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value)
  return JSON.parse(JSON.stringify(value)) as T
}

function keyOf(key: IDBValidKey): string {
  return typeof key === 'string' ? key : JSON.stringify(key)
}

/** Only `bound` on string keys, which is all the repository uses. */
export const MemoryKeyRange = {
  bound: (lower: string, upper: string) => ({ lower, upper }),
}

export function createMemoryIdb(): IDBFactory {
  const databases = new Map<string, MemoryDatabase>()

  function createStore(map: Map<string, unknown>): IDBObjectStore {
    const store = {
      get(key: IDBValidKey) {
        const request = createRequest(clone(map.get(keyOf(key))))
        queueMicrotask(() => request.onsuccess?.(new Event('success')))
        return request
      },
      getAll(range?: IDBKeyRange) {
        const request = createRequest([...map]
          .filter(([key]) => !range || (key >= range.lower && key <= range.upper))
          .map(([, value]) => clone(value)))
        queueMicrotask(() => request.onsuccess?.(new Event('success')))
        return request
      },
      getAllKeys() {
        const request = createRequest([...map.keys()])
        queueMicrotask(() => request.onsuccess?.(new Event('success')))
        return request
      },
      put(value: unknown, key: IDBValidKey) {
        map.set(keyOf(key), clone(value))
        const request = createRequest(key)
        queueMicrotask(() => request.onsuccess?.(new Event('success')))
        return request
      },
      delete(key: IDBValidKey) {
        map.delete(keyOf(key))
        const request = createRequest(undefined)
        queueMicrotask(() => request.onsuccess?.(new Event('success')))
        return request
      },
    }
    return store as unknown as IDBObjectStore
  }

  function createTransaction(record: MemoryDatabase): IDBTransaction {
    let aborted = false
    const tx = {
      oncomplete: null as ((event: Event) => void) | null,
      onerror: null as ((event: Event) => void) | null,
      onabort: null as ((event: Event) => void) | null,
      error: null as DOMException | null,
      objectStore(name: string) {
        const map = record.stores.get(name)
        if (!map) throw new DOMException(`Missing store ${name}`, 'NotFoundError')
        return createStore(map)
      },
      /** Applied writes are not undone; the repository aborts before writing. */
      abort() {
        aborted = true
        queueMicrotask(() => tx.onabort?.(new Event('abort')))
      },
    }
    queueMicrotask(() => {
      queueMicrotask(() => {
        if (!aborted) tx.oncomplete?.(new Event('complete'))
      })
    })
    return tx as unknown as IDBTransaction
  }

  function createDatabase(record: MemoryDatabase, name: string): IDBDatabase {
    const names = {
      contains: (storeName: string) => record.stores.has(storeName),
    }
    return {
      name,
      version: record.version,
      objectStoreNames: names,
      transaction(storeNames: string | string[]) {
        const needed = Array.isArray(storeNames) ? storeNames : [storeNames]
        for (const storeName of needed) {
          if (!record.stores.has(storeName)) {
            throw new DOMException(`Missing store ${storeName}`, 'NotFoundError')
          }
        }
        return createTransaction(record)
      },
      createObjectStore(storeName: string) {
        if (!record.stores.has(storeName)) record.stores.set(storeName, new Map())
        return createStore(record.stores.get(storeName)!)
      },
      close() {},
    } as unknown as IDBDatabase
  }

  return {
    open(name: string, version?: number) {
      const request = createRequest<IDBDatabase | undefined>(undefined)
      queueMicrotask(() => {
        const existing = databases.get(name)
        const requested = version ?? existing?.version ?? 1
        if (existing && requested < existing.version) {
          request.error = new DOMException(
            'The stored database is newer than this application.',
            'VersionError',
          )
          request.onerror?.(new Event('error'))
          return
        }
        const created = !existing
        const record = existing ?? { version: 0, stores: new Map() }
        if (!existing) databases.set(name, record)
        if (created || record.version < requested) {
          const oldVersion = record.version
          record.version = requested
          const database = createDatabase(record, name)
          request.result = database
          request.onupgradeneeded?.({
            target: request,
            oldVersion,
            newVersion: requested,
          } as unknown as IDBVersionChangeEvent)
        }
        request.result = createDatabase(record, name)
        request.onsuccess?.(new Event('success'))
      })
      return request as unknown as IDBOpenDBRequest
    },
    deleteDatabase(name: string) {
      databases.delete(name)
      const request = createRequest(undefined)
      queueMicrotask(() => request.onsuccess?.(new Event('success')))
      return request as unknown as IDBOpenDBRequest
    },
    databases() {
      return Promise.resolve(
        [...databases.keys()].map((name) => ({
          name,
          version: databases.get(name)?.version,
        })),
      )
    },
    cmp() {
      return 0
    },
  }
}

function createRequest<T>(result: T): MemoryRequest<T> {
  return {
    result,
    error: null,
    onsuccess: null,
    onerror: null,
    onupgradeneeded: null,
    onblocked: null,
  }
}
