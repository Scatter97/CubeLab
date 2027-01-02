import { runBackupJob } from './backupWorkerClient'
import type { PortableBackupExportResult } from './portableBackup'
import { getApplicationRepository } from './repository/authority'
import { sameJson } from './repository/blocks'
import type { SessionsData, Settings } from '../types'
import type { TrainingData } from './training/types'
import type { MatchesData } from './multiplayer/types'

/**
 * Builds the backup file in a worker, from the database. Null means the page
 * must build it, which includes any screen data that is not saved: a file made
 * while saving fails has to contain what the person can see.
 */
export async function exportStoredBackup(shown: {
  sessions: SessionsData
  settings: Settings
  training: TrainingData | undefined
  matches?: MatchesData | undefined
}): Promise<PortableBackupExportResult | null> {
  const repository = getApplicationRepository()
  if (!repository) return null
  try {
    await repository.refresh()
    const stored = repository.getSessionsData()
    const settings = repository.settingsSnapshot()
    const training = repository.readTrainingLoad()
    const matches = repository.getMatchesData()
    if (
      !sameJson({ ...stored, activeSessionId: shown.sessions.activeSessionId }, shown.sessions) ||
      !settings.ok || !sameJson(settings.settings, shown.settings) ||
      !training.ok || (shown.training !== undefined && !sameJson(training.data, shown.training)) ||
      (shown.matches !== undefined && !sameJson(matches, shown.matches))
    ) return null
    const job = await repository.captureStored(async (generation) => {
      const running = runBackupJob('export', {
        generation,
        activeSessionId: shown.sessions.activeSessionId,
        training: shown.training !== undefined,
      })
      await running.read
      return running
    })
    return job.ok ? await job.value.result : null
  } catch {
    return null
  }
}
