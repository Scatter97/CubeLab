import { SeededRandom } from './seededRandom'

/**
 * Runs the cubing.js search worker with repeatable random numbers. It replaces
 * the worker's random sources first and only then loads cubing.js, so nothing
 * there can read a real random number. `scramble.ts` starts it for seeded
 * scrambles only; ordinary scrambles never use this file.
 */
export interface SeededWorkerSetup {
  /** Absolute URL of the cubing.js search worker. */
  entry: string
  key: string
}

/** Sent before each later scramble when the worker is used again. */
export interface SeededWorkerReseed {
  cubelabSeedKey: string
}

const { entry, key } = JSON.parse(self.name) as SeededWorkerSetup
const source = new SeededRandom(key)

Object.defineProperty(self.crypto, 'getRandomValues', { value: source.fill })
Math.random = source.random

self.addEventListener('message', (event: MessageEvent<Partial<SeededWorkerReseed> | null>) => {
  const next = event.data?.cubelabSeedKey
  if (typeof next !== 'string') return
  // cubing.js listens too, and this message is not for it.
  event.stopImmediatePropagation()
  source.reseed(next)
})

import(/* @vite-ignore */ entry).catch((error: unknown) => {
  // Reach the page's worker `error` listener, as a failed ordinary worker does.
  setTimeout(() => { throw error })
})
