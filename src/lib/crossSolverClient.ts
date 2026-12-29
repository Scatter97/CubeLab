import type { CrossRequest, CrossSolution } from './crossSolver'
import type { CrossAnswer, CrossJob } from './crossSolverWorker'

interface Waiting {
  resolve: (solutions: CrossSolution[] | null) => void
  reject: (error: Error) => void
}

const waiting = new Map<number, Waiting>()
/** Kept between requests, because it builds its tables at the first one. */
let worker: Worker | null = null
let lastId = 0

function startWorker(): Worker {
  const started = new Worker(new URL('./crossSolverWorker.ts', import.meta.url), { type: 'module' })
  started.onmessage = ({ data }: MessageEvent<CrossAnswer>) => {
    waiting.get(data.id)?.resolve(data.solutions)
    waiting.delete(data.id)
  }
  started.onerror = (event) => {
    event.preventDefault()
    started.terminate()
    // The next request starts a new one.
    worker = null
    for (const { reject } of waiting.values()) reject(new Error('The cross solver stopped.'))
    waiting.clear()
  }
  return started
}

/** `solveCross` in a worker. Rejects when the worker cannot run. */
export function runCrossSolver(request: CrossRequest): Promise<CrossSolution[] | null> {
  return new Promise((resolve, reject) => {
    worker ??= startWorker()
    const job: CrossJob = { id: ++lastId, request }
    waiting.set(job.id, { resolve, reject })
    worker.postMessage(job)
  })
}
