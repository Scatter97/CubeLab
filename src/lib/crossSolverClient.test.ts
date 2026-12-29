import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CrossRequest } from './crossSolver'
import type { CrossJob } from './crossSolverWorker'

class FakeWorker {
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  jobs: CrossJob[] = []
  terminate = vi.fn()
  constructor() { workers.push(this) }
  postMessage(job: CrossJob) { this.jobs.push(job) }
}

const request: CrossRequest = { scramble: 'R U', kind: 'cross', face: 'U' }
const solved = [{ rotation: 'z2', moves: [], slot: null, pair: null }]
let workers: FakeWorker[]
let runCrossSolver: typeof import('./crossSolverClient')['runCrossSolver']

beforeEach(async () => {
  workers = []
  vi.stubGlobal('Worker', FakeWorker)
  vi.resetModules()
  runCrossSolver = (await import('./crossSolverClient')).runCrossSolver
})
afterEach(() => vi.unstubAllGlobals())

it('keeps one worker and gives each request its own answer', async () => {
  const first = runCrossSolver(request)
  const second = runCrossSolver({ ...request, scramble: 'not a scramble' })
  expect(workers).toHaveLength(1)
  const [worker] = workers
  worker!.onmessage!({ data: { id: worker!.jobs[1]!.id, solutions: null } })
  worker!.onmessage!({ data: { id: worker!.jobs[0]!.id, solutions: solved } })
  expect(await first).toEqual(solved)
  expect(await second).toBeNull()
})

it('fails every waiting request when the worker stops, then starts a new one', async () => {
  const requests = [runCrossSolver(request), runCrossSolver(request)]
  workers[0]!.onerror!(new Event('error'))
  for (const waiting of requests) await expect(waiting).rejects.toThrow('stopped')
  expect(workers[0]!.terminate).toHaveBeenCalled()

  const next = runCrossSolver(request)
  expect(workers).toHaveLength(2)
  workers[1]!.onmessage!({ data: { id: workers[1]!.jobs[0]!.id, solutions: solved } })
  expect(await next).toEqual(solved)
})

it('rejects where workers are not available', async () => {
  vi.stubGlobal('Worker', undefined)
  await expect(runCrossSolver(request)).rejects.toThrow()
})
