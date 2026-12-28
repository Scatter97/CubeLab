import type {
  BackupJobInput,
  BackupJobName,
  BackupJobResult,
  BackupWorkerMessage,
} from './backupWorker'

/** The worker did not start or stopped without an answer. The page can do the work itself. */
export class BackupWorkerUnavailableError extends Error {
  constructor() {
    super('The background worker is unavailable.')
    this.name = 'BackupWorkerUnavailableError'
  }
}

const START_MS = 5_000

function startWorker(): Worker {
  return new Worker(new URL('./backupWorker.ts', import.meta.url), { type: 'module' })
}

/**
 * Runs one job in a worker that exists only for that job, so its memory is
 * released at once. `read` settles when the job has its copy of the database.
 * Both reject with `BackupWorkerUnavailableError` when the page should do it.
 */
export function runBackupJob<K extends BackupJobName>(
  name: K,
  input: BackupJobInput<K>,
  start: () => Worker = startWorker,
): { read: Promise<void>; result: Promise<BackupJobResult<K>> } {
  let markRead!: () => void
  let failRead!: (error: unknown) => void
  const read = new Promise<void>((resolve, reject) => {
    markRead = resolve
    failRead = reject
  })
  let stop = () => {}
  const result = new Promise<BackupJobResult<K>>((resolve, reject) => {
    let worker: Worker
    const unavailable = () => { reject(new BackupWorkerUnavailableError()) }
    try {
      if (typeof Worker === 'undefined' && start === startWorker) return unavailable()
      worker = start()
    } catch {
      return unavailable()
    }
    const starting = setTimeout(unavailable, START_MS)
    worker.onmessage = (event: MessageEvent<BackupWorkerMessage>) => {
      const message = event.data
      if (message.stage === 'ready') {
        clearTimeout(starting)
        worker.postMessage({ name, input })
      } else if (message.stage === 'read') markRead()
      else if (message.stage === 'done') resolve(message.result as BackupJobResult<K>)
      else reject(new Error(message.message))
    }
    worker.onerror = (event) => {
      event.preventDefault()
      unavailable()
    }
    worker.onmessageerror = unavailable
    stop = () => {
      clearTimeout(starting)
      worker.terminate()
    }
  })
  result.then(markRead, failRead).finally(() => stop())
  read.catch(() => { /* Reported by `result` as well. */ })
  return { read, result }
}
