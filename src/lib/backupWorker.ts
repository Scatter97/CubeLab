/**
 * Prepares and checks backups off the page. It opens its own read-only view of
 * the local database, so a long history is never copied across from the page,
 * and it never writes. `backupWorkerClient.ts` falls back to the page's own
 * copy of the same functions when this file cannot run.
 */
import { createBackup } from './backup'
import { backupSummary, openSealedFullBackup, sealFullBackup } from './fullBackup'
import { preparePortableBackupExport } from './portableBackup'
import type { FullBackupPresentation } from './presentationBackup'
import { openRepositoryDatabase } from './repository/idb'
import { readStoredGeneration, type LoadedRepository } from './repository/repository'
import { solveKeys } from './solveKeys'

async function readStored(generation: string | null): Promise<LoadedRepository> {
  const database = await openRepositoryDatabase()
  try {
    return await readStoredGeneration(database, generation)
  } finally {
    // An open connection would hold up a site reset.
    database.close()
  }
}

const jobs = {
  async seal(
    input: { generation: string | null; presentation: FullBackupPresentation; deviceLabel: string },
    onRead: () => void,
  ) {
    const { sessions, settings, training, matches } = await readStored(input.generation)
    onRead()
    const sealed = await sealFullBackup({
      sessions, settings, training, matches, presentation: input.presentation, deviceLabel: input.deviceLabel,
    })
    return sealed.ok
      ? { ok: true as const, sealed: { bytes: sealed.bytes, sha256: sealed.sha256, opened: backupSummary(sealed.opened) } }
      : sealed
  },

  async export(
    input: { generation: string | null; activeSessionId: string; training: boolean },
    onRead: () => void,
  ) {
    const { sessions, settings, training, matches } = await readStored(input.generation)
    onRead()
    return preparePortableBackupExport(createBackup(
      { ...sessions, activeSessionId: input.activeSessionId },
      settings,
      new Date(),
      input.training ? training : undefined,
      matches,
    ))
  },

  async open(input: { bytes: Uint8Array }) {
    return openSealedFullBackup(input.bytes)
  },

  /** Checks a stored copy without sending its whole contents back. */
  async inspect(input: { bytes: Uint8Array }) {
    const opened = await openSealedFullBackup(input.bytes)
    return opened.ok ? { ok: true as const, backup: backupSummary(opened.backup) } : opened
  },

  /** Null for a backup this version cannot open. */
  async solveKeys(input: { bytes: Uint8Array }) {
    const opened = await openSealedFullBackup(input.bytes)
    return opened.ok ? solveKeys(opened.backup.sessions.sessions) : null
  },
}

export type BackupJobs = typeof jobs
export type BackupJobName = keyof BackupJobs
export type BackupJobInput<K extends BackupJobName> = Parameters<BackupJobs[K]>[0]
export type BackupJobResult<K extends BackupJobName> = Awaited<ReturnType<BackupJobs[K]>>

export type BackupWorkerMessage =
  | { stage: 'ready' }
  | { stage: 'read' }
  | { stage: 'done'; result: unknown }
  | { stage: 'failed'; message: string }

const send = (message: BackupWorkerMessage) => { self.postMessage(message) }
self.onmessage = (event: MessageEvent<{ name: BackupJobName; input: never }>) => {
  const { name, input } = event.data
  jobs[name](input, () => send({ stage: 'read' })).then(
    (result) => send({ stage: 'done', result }),
    (error: unknown) => send({ stage: 'failed', message: error instanceof Error ? error.message : 'The backup could not be prepared.' }),
  )
}
send({ stage: 'ready' })
