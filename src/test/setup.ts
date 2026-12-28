import '@testing-library/jest-dom/vitest'
import { MemoryKeyRange } from '../lib/repository/memoryIdb'

// jsdom has no IndexedDB. The repository tests use the in-memory stand-in.
globalThis.IDBKeyRange ??= MemoryKeyRange as unknown as typeof IDBKeyRange
