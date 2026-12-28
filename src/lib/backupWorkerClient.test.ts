import { describe, expect, it, vi } from 'vitest'
import { BackupWorkerUnavailableError, runBackupJob } from './backupWorkerClient'
import type { BackupWorkerMessage } from './backupWorker'

function fakeWorker() {
  const worker = {
    postMessage: vi.fn(), terminate: vi.fn(),
    onmessage: null as ((event: { data: BackupWorkerMessage }) => void) | null,
    onerror: null as ((event: { preventDefault(): void }) => void) | null,
    onmessageerror: null,
  }
  return { worker, start: () => worker as unknown as Worker, say: (data: BackupWorkerMessage) => worker.onmessage!({ data }) }
}
const input = { bytes: new Uint8Array([1]) }

describe('runBackupJob', () => {
  it('sends the job once the worker is ready, and ends the worker with it', async () => {
    const { worker, start, say } = fakeWorker()
    const job = runBackupJob('open', input, start)
    expect(worker.postMessage).not.toHaveBeenCalled()
    say({ stage: 'ready' })
    expect(worker.postMessage).toHaveBeenCalledWith({ name: 'open', input })
    say({ stage: 'read' })
    await job.read
    expect(worker.terminate).not.toHaveBeenCalled()
    say({ stage: 'done', result: { ok: false, error: 'x' } })
    expect(await job.result).toEqual({ ok: false, error: 'x' })
    await vi.waitFor(() => expect(worker.terminate).toHaveBeenCalledOnce())
  })

  it('passes on a failure of the job itself', async () => {
    const { start, say } = fakeWorker()
    const job = runBackupJob('open', input, start)
    say({ stage: 'failed', message: 'Saved history could not be validated.' })
    await expect(job.result).rejects.toThrow('could not be validated')
    await expect(job.read).rejects.toThrow('could not be validated')
  })

  it('reports a worker that is missing, cannot load, or never starts', async () => {
    const unavailable = expect.any(BackupWorkerUnavailableError)
    await expect(runBackupJob('open', input).result).rejects.toEqual(unavailable)
    await expect(runBackupJob('open', input, () => { throw new Error('blocked') }).result).rejects.toEqual(unavailable)
    const crashed = fakeWorker()
    const job = runBackupJob('open', input, crashed.start)
    crashed.worker.onerror!({ preventDefault() {} })
    await expect(job.result).rejects.toEqual(unavailable)
    vi.useFakeTimers()
    const silent = fakeWorker()
    const waiting = expect(runBackupJob('open', input, silent.start).result).rejects.toEqual(unavailable)
    await vi.advanceTimersByTimeAsync(5_000)
    await waiting
    vi.useRealTimers()
    expect(silent.worker.terminate).toHaveBeenCalled()
  })
})
