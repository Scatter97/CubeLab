import { exclusiveActivity, BUSY_MESSAGE } from '../lib/repository/tabLocks'
import { getApplicationRepository } from '../lib/repository/authority'
import { same } from '../lib/repository/tabChanges'
import { useCallback } from 'react'
import type { RefObject } from 'react'
import type { SessionsData, Settings } from '../types'
import type { TimerState } from '../timer/machine'
import type { TrainingData } from '../lib/training/types'
import type { TrainingSaveResult } from '../lib/training/storage'
import { isFullBackupBusy } from '../lib/fullBackupDrive'
import {
  clearLocalDeletionTombstones,
  loadLocalDeletionsChecked,
  type Tombstone,
} from '../lib/localDeletions'
import { clearTrainingDeletionTombstones } from '../lib/trainingDeletion'
import {
  clearMatchDeletionTombstones,
  MATCHES_STORAGE_KEY,
  serializeMatchesData,
} from '../lib/multiplayer/storage'
import type { MatchesData } from '../lib/multiplayer/types'
import type { ReplacementKind, ReplacementKey } from '../lib/replacement'
import {
  beginReplacement,
  clearReplacementJournal,
  loadReplacementJournal,
  markReplacementCommitted,
  pendingReplacementMessage,
  recoverPendingReplacement,
  rollbackReplacementDurable,
} from '../lib/replacement'
import { noteDataReplaced } from '../lib/currentBackup'
import { runWithDriveWriteLock } from '../lib/driveCoordination'
import { loadSolveRecoveryChecked } from '../lib/solveRecovery'
import {
  applyPendingCompletion,
  acknowledgePendingCompletion,
  loadPendingCompletion,
} from '../lib/pendingCompletion'

export interface DurableReplacementPlan {
  kind: ReplacementKind
  sessionsData: SessionsData
  settingsData?: Settings
  /** Complete checked Training store. Omitted by csTimer imports. */
  trainingData?: TrainingData
  /** Complete checked Local multiplayer store. Omitted by csTimer imports (preserving local matches). */
  matchesData?: MatchesData
  /** Clears solve/session/event tombstones after the new collection is committed. */
  clearLocalDeletions?: boolean
  /** Clears Training deletion tombstones after a replace-only Training restore. */
  clearTrainingDeletions?: boolean
  /** Clears match deletion tombstones after a replace-only native restore. */
  clearMatchDeletions?: boolean
  /** The saved revision when the person was shown what will be replaced. */
  reviewedRevision?: number
  /** The collection an additive plan extends. It must still be the saved one. */
  basedOn?: SessionsData
  /** Called instead of a notice when a later change was found. Nothing was replaced. */
  onStale?: () => void
  successMessage: string
  failurePrefix: string
  onSuccess: () => void
  /** Share of the new copy written so far, from 0 to 1. */
  onProgress?: (fraction: number) => void
}

export interface UseDurableReplacementOptions {
  timerStatusRef: RefObject<TimerState['status']>
  stageSessions: (data: SessionsData) => boolean | Promise<boolean>
  stageSettings: (settings: Settings) => boolean | Promise<boolean>
  replaceSessions: (data: SessionsData) => void
  replaceSettings: (settings: Settings) => void
  stageTraining?: (data: TrainingData) => TrainingSaveResult | Promise<TrainingSaveResult>
  replaceTraining?: (data: TrainingData, raw: string) => void
  replaceMatches?: (data: MatchesData, raw: string) => void
  trainingBlockedReason?: () => string | null
  onCollectionReplaced?: (data: SessionsData) => void
  onNotify: (message: string) => void
}

/**
 * Durable coordinator for native import and additive import.
 *
 * Validate the guards, then stage the candidate beside the current data and
 * switch to it in one database transaction. An interruption at any point
 * leaves the previous data active, and no copy of it has to fit in
 * localStorage. Without a database, the localStorage journal below captures
 * the previous values first: prepared rolls back, committed rolls forward.
 * Startup still recovers a journal left by an earlier version.
 */
export function useDurableReplacement(
  options: UseDurableReplacementOptions,
): (plan: DurableReplacementPlan) => Promise<boolean> {
  const {
  timerStatusRef,
  stageSessions,
    stageSettings,
    replaceSessions,
    replaceSettings,
    stageTraining,
    replaceTraining,
    replaceMatches,
    trainingBlockedReason,
    onCollectionReplaced,
    onNotify,
  } = options

  return useCallback(
    async (plan: DurableReplacementPlan): Promise<boolean> => {
      if (timerStatusRef.current !== 'idle') {
        onNotify(`${plan.failurePrefix}: wait for the timer to return to idle.`)
        return false
      }
      if (isFullBackupBusy()) {
        onNotify(`${plan.failurePrefix}: wait for the Google Drive backup to finish.`)
        return false
      }
      if (plan.trainingData && (!stageTraining || !replaceTraining)) {
        onNotify(
          `${plan.failurePrefix}: Training history cannot be replaced in this build. Nothing was replaced.`,
        )
        return false
      }
      if (plan.trainingData) {
        const reason = trainingBlockedReason?.()
        if (reason) {
          onNotify(`${plan.failurePrefix}: ${reason} Nothing was replaced.`)
          return false
        }
      }
      const existing = loadReplacementJournal()
      if (existing.status === 'invalid') {
        onNotify(existing.message)
        return false
      }
      if (existing.status === 'ok' && existing.journal.phase === 'prepared') {
        onNotify('Another replacement is still being committed. Reload or retry after it finishes.')
        return false
      }
      if (existing.status === 'ok') {
        const recovery = recoverPendingReplacement()
        const message = pendingReplacementMessage(recovery)
        if (message) {
          onNotify(message)
          return false
        }
      }
      const pendingUndo = loadSolveRecoveryChecked()
      if (!pendingUndo.ok) {
        onNotify(`${plan.failurePrefix}: ${pendingUndo.message} Nothing was replaced.`)
        return false
      }
      if (pendingUndo.data.operations.length > 0) {
        onNotify(
          `${plan.failurePrefix}: finish the pending Undo recovery first. It is retried automatically after storage recovers or on reload.`,
        )
        return false
      }

      const repository = getApplicationRepository()
      const revision = plan.reviewedRevision ?? repository?.contentRevision() ?? 0
      return runWithDriveWriteLock(() => exclusiveActivity(async () => {
        if (repository) {
          const latest = await repository.noteRevision()
          const saved = repository.getSessionsData()
          if (latest !== revision || (plan.basedOn && !(
            same(plan.basedOn.sessions, saved.sessions) && same(plan.basedOn.sessionOrder, saved.sessionOrder)
          ))) {
            if (plan.onStale) plan.onStale()
            else onNotify(`${plan.failurePrefix}: your data changed in the meantime. Nothing was replaced. Check it, then try again. If this repeats, reload CubeLab.`)
            return false
          }
        }
        if (timerStatusRef.current !== 'idle' || isFullBackupBusy()) {
          onNotify(
            `${plan.failurePrefix}: timing or a Google Drive backup started before the replacement could commit.`,
          )
          return false
        }
        if (plan.trainingData) {
          const reason = trainingBlockedReason?.()
          if (reason) {
            onNotify(`${plan.failurePrefix}: ${reason} Nothing was replaced.`)
            return false
          }
        }

        const pendingCompletion = loadPendingCompletion()
        if (pendingCompletion.status === 'invalid') {
          onNotify(pendingCompletion.message)
          return false
        }
        const completion = pendingCompletion.status === 'ok' ? pendingCompletion.completion : null
        const deletions = loadLocalDeletionsChecked()
        if (!deletions.ok) {
          onNotify(`${plan.failurePrefix}: ${deletions.message} Nothing was replaced.`)
          return false
        }
        const tombstones: readonly Tombstone[] = deletions.data.tombstones
        const sessionsData = completion
          ? applyPendingCompletion(plan.sessionsData, completion, tombstones)
          : plan.sessionsData

        if (repository) {
          const replaced = await repository.replacePortableData(
            {
              sessions: sessionsData,
              ...(plan.settingsData ? { settings: plan.settingsData } : {}),
              ...(plan.trainingData ? { training: plan.trainingData } : {}),
              ...(plan.matchesData ? { matches: plan.matchesData } : {}),
            },
            revision,
            {
              keepSchedule: true,
              onProgress: plan.onProgress,
              beforeActivate: () => {
                if (timerStatusRef.current !== 'idle') throw new Error('The timer started first.')
              },
            },
          )
          if (!replaced.ok) {
            onNotify(`${plan.failurePrefix}: ${replaced.error}`)
            return false
          }
          // A csTimer or additive import keeps what was here, so it still counts as changes to it.
          if (plan.kind === 'native-import') noteDataReplaced(null)
          // The new data is active. These records only stop a buffered solve
          // that was deleted before the replacement from coming back.
          const recordsCleared = [
            !plan.clearLocalDeletions || clearLocalDeletionTombstones(),
            !plan.clearTrainingDeletions || clearTrainingDeletionTombstones(),
            !plan.clearMatchDeletions || clearMatchDeletionTombstones(),
          ].every(Boolean)
          onCollectionReplaced?.(replaced.sessions)
          replaceSessions(replaced.sessions)
          if (plan.settingsData) replaceSettings(replaced.settings)
          if (plan.trainingData) replaceTraining!(replaced.training, replaced.trainingRaw)
          if (plan.matchesData) replaceMatches?.(replaced.matches, replaced.matchesRaw)
          plan.onSuccess()
          const acknowledged = completion
            ? acknowledgePendingCompletion(completion, { data: sessionsData, tombstones })
            : true
          onNotify(
            recordsCleared && acknowledged && !replaced.cleanupWarning
              ? plan.successMessage
              : `${plan.successMessage}. Recovery cleanup is pending and will finish after reload.`,
          )
          return true
        }

        const keys: ReplacementKey[] = ['sessions', 'localDeletions']
        if (plan.settingsData) keys.push('settings')
        if (plan.trainingData) keys.push('training')
        if (plan.clearTrainingDeletions) keys.push('trainingDeletions')
        if (plan.matchesData) keys.push('matches')
        if (plan.clearMatchDeletions) keys.push('matchDeletions')
        const begun = beginReplacement(plan.kind, keys)
        if (!begun.ok) {
          onNotify(`${plan.failurePrefix}: ${begun.error}`)
          return false
        }
        const journal = begun.journal
        const fail = async (detail: string): Promise<false> => {
          const rolledBack = await rollbackReplacementDurable(journal)
          if (rolledBack) clearReplacementJournal()
          onNotify(
            rolledBack
              ? `${plan.failurePrefix}: ${detail} Nothing was replaced.`
              : `${plan.failurePrefix}: ${detail} The previous state could not be fully restored. A recovery record was kept; imports stay paused until reload or storage recovery.`,
          )
          return false
        }

        if (!(await Promise.resolve(stageSessions(sessionsData)))) {
          return fail('the sessions could not be saved.')
        }
        if (plan.settingsData && !(await Promise.resolve(stageSettings(plan.settingsData)))) {
          return fail('the settings could not be saved.')
        }
        let trainingRaw: string | null = null
        if (plan.trainingData) {
          const staged = await Promise.resolve(stageTraining!(plan.trainingData))
          if (!staged.ok) return fail('the Training history could not be saved.')
          trainingRaw = staged.raw
        }
        let matchesRaw: string | null = null
        if (plan.matchesData) {
          try {
            matchesRaw = serializeMatchesData(plan.matchesData)
            if (typeof localStorage !== 'undefined') localStorage.setItem(MATCHES_STORAGE_KEY, matchesRaw)
          } catch {
            return fail('the match history could not be saved.')
          }
        }
        if (plan.clearLocalDeletions && !clearLocalDeletionTombstones()) {
          return fail('the local deletion records could not be updated.')
        }
        if (plan.clearTrainingDeletions && !clearTrainingDeletionTombstones()) {
          return fail('the Training deletion records could not be updated.')
        }
        if (plan.clearMatchDeletions && !clearMatchDeletionTombstones()) {
          return fail('the match deletion records could not be updated.')
        }
        if (!markReplacementCommitted(journal)) {
          return fail('the durable commit marker could not be saved.')
        }

        onCollectionReplaced?.(sessionsData)
        replaceSessions(sessionsData)
        if (plan.settingsData) replaceSettings(plan.settingsData)
        if (plan.trainingData && trainingRaw !== null) {
          replaceTraining!(plan.trainingData, trainingRaw)
        }
        if (plan.matchesData && matchesRaw !== null) {
          replaceMatches?.(plan.matchesData, matchesRaw)
        }
        plan.onSuccess()

        const completionAcknowledged = completion
          ? acknowledgePendingCompletion(completion, { data: sessionsData, tombstones })
          : true
        const cleaned = clearReplacementJournal()
        onNotify(
          cleaned && completionAcknowledged
            ? plan.successMessage
            : `${plan.successMessage}. Recovery cleanup is pending and will finish after reload.`,
        )
        return true
      }, () => { onNotify(BUSY_MESSAGE); return false }))
    },
    [
      onCollectionReplaced,
      onNotify,
      replaceSessions,
      replaceSettings,
      replaceTraining,
      replaceMatches,
      stageSessions,
      stageSettings,
      stageTraining,
      timerStatusRef,
      trainingBlockedReason,
    ],
  )
}
