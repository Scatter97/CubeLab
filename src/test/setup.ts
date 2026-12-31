import '@testing-library/jest-dom/vitest'
import { MemoryKeyRange } from '../lib/repository/memoryIdb'

// jsdom has no IndexedDB. The repository tests use the in-memory stand-in.
globalThis.IDBKeyRange ??= MemoryKeyRange as unknown as typeof IDBKeyRange

// Radix menus, sliders and switches use browser APIs that jsdom leaves out.
if (typeof Element !== 'undefined') {
  Element.prototype.scrollIntoView ??= () => {}
  Element.prototype.hasPointerCapture ??= () => false
  Element.prototype.setPointerCapture ??= () => {}
  Element.prototype.releasePointerCapture ??= () => {}
}
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
