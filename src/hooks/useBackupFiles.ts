import { useCallback, useMemo, useRef, useState } from 'react'
import { createBackup, type Backup } from '../lib/backup'
import {
  formatMergeSummary,
  mergeBackupData,
  type BackupMergeReport,
  type BackupMergeResult,
} from '../lib/backupMerge'
import { downloadFile } from '../lib/downloadFile'
import { exportStoredBackup } from '../lib/exportStoredBackup'
import { getLocalDeviceId, loadLocalDeletionsChecked } from '../lib/localDeletions'
import { preparePortableBackupExport } from '../lib/portableBackup'
import { getApplicationRepository } from '../lib/repository/authority'
import { appendSessionsInOrder } from '../lib/sessions'
import { applyPendingSolveRestores, loadSolveRecoveryChecked } from '../lib/solveRecovery'
import type { TrainingController } from '../lib/training/controller'
import { createEmptyMatchesData, loadMatchDeletions } from '../lib/multiplayer/storage'
import type { MatchesData } from '../lib/multiplayer/types'
import { loadTrainingDeletions } from '../lib/trainingDeletion'
import type { TransferProgress } from '../lib/transferProgress'
import type { TimerPhase } from '../timer/machine'
import type { SessionsData, Settings } from '../types'
import type { DurableReplacementPlan } from './useDurableReplacement'
import type { UseToastResult } from './useToast'

interface BackupFileOptions {
  sessionsData: SessionsData
  settings: Settings
  trainingController: TrainingController
  matchesData?: MatchesData
  mergeEnabled?: boolean
  timerStatus: TimerPhase
  commitDurableReplacement: (plan: DurableReplacementPlan) => Promise<boolean>
  restoreHeaderSettingsFocus: () => void
  setSettingsOpen: (open: boolean) => void
  setDriveOpen: (open: boolean) => void
  showToast: UseToastResult['showToast']
}

/** Exports a backup file, and imports or merges one after it has been confirmed. */
export function useBackupFiles({
  sessionsData,
  settings,
  trainingController,
  matchesData,
  mergeEnabled = false,
  timerStatus,
  commitDurableReplacement,
  restoreHeaderSettingsFocus,
  setSettingsOpen,
  setDriveOpen,
  showToast,
}: BackupFileOptions) {
  const [pendingImport, setPendingImport] = useState<Backup | null>(null)
  const [importMode, setImportMode] = useState<'replace' | 'merge'>('replace')
  const [includeDeleted, setIncludeDeleted] = useState(false)
  const [importProgress, setImportProgress] = useState<TransferProgress | null>(null)
  const reviewedRevision = useRef<number | undefined>(undefined)
  const [mergeNow, setMergeNow] = useState(0)
  const [importChanged, setImportChanged] = useState(false)

  const exportBackup = useCallback(async (): Promise<
    { ok: true } | { ok: false; error: string }
  > => {
    if (timerStatus !== 'idle') {
      return {
        ok: false,
        error: 'Wait for the timer to return to idle before exporting.',
      }
    }

    try {
      const trainingSnapshot = trainingController.getBackupSnapshot()
      if (trainingSnapshot.status === 'blocked') {
        return {
          ok: false,
          error: `Backup not exported: ${trainingSnapshot.reason}`,
        }
      }

      const pendingRecovery = loadSolveRecoveryChecked()
      if (!pendingRecovery.ok) {
        return {
          ok: false,
          error: `Backup not exported: ${pendingRecovery.message}`,
        }
      }
      let exportData = sessionsData
      if (pendingRecovery.data.operations.length > 0) {
        const deletionRead = loadLocalDeletionsChecked()
        if (!deletionRead.ok) {
          return {
            ok: false,
            error: `Backup not exported: ${deletionRead.message}`,
          }
        }
        const materialized = applyPendingSolveRestores({
          data: sessionsData,
          tombstones: deletionRead.data.tombstones,
          operations: pendingRecovery.data.operations,
        })
        if (materialized.remaining.length > 0) {
          return {
            ok: false,
            error:
              'Backup not exported: a pending Undo could not be materialized safely.',
          }
        }
        exportData = materialized.data
      }
      const trainingData = trainingSnapshot.status === 'ready' ? trainingSnapshot.data : undefined
      const matchesData = getApplicationRepository()?.getMatchesData()
      const serialized = (exportData === sessionsData
        ? await exportStoredBackup({ sessions: exportData, settings, training: trainingData, matches: matchesData })
        : null) ?? await preparePortableBackupExport(createBackup(exportData, settings, new Date(), trainingData, matchesData))
      if (!serialized.ok) {
        return { ok: false, error: `Backup not exported: ${serialized.error}` }
      }
      downloadFile(
        serialized.bytes as BlobPart,
        serialized.fileName,
        serialized.compressed ? 'application/gzip' : 'application/json',
      )
      setSettingsOpen(false)
      const trainingLabel =
        trainingSnapshot.status === 'ready' ? ' with Training history' : ''
      const formatLabel = serialized.compressed
        ? ' as a compressed .json.gz file'
        : serialized.compact
          ? ' in compact form to stay under the size limit'
          : ''
      showToast({ message: `Backup exported${trainingLabel}${formatLabel}` })
      restoreHeaderSettingsFocus()
      return { ok: true }
    } catch {
      return {
        ok: false,
        error: 'Backup not exported: the backup could not be built safely.',
      }
    }
  }, [restoreHeaderSettingsFocus, sessionsData, setSettingsOpen, settings, showToast, timerStatus, trainingController])

  const effectiveImportMode: 'replace' | 'merge' = mergeEnabled ? importMode : 'replace'

  const mergePreview = useMemo((): { result: BackupMergeResult | null; error: string | null } | null => {
    if (!mergeEnabled || !pendingImport || pendingImport.importMode === 'add' || importMode !== 'merge') return null
    const deletionRead = loadLocalDeletionsChecked()
    if (!deletionRead.ok) return { result: null, error: deletionRead.message }
    const trainingDeletions = pendingImport.training ? loadTrainingDeletions() : null
    if (pendingImport.training && !trainingDeletions) {
      return { result: null, error: 'Training deletion records could not be read safely.' }
    }
    const matchDeletions = pendingImport.matches ? loadMatchDeletions() : null
    if (pendingImport.matches && !matchDeletions) {
      return { result: null, error: 'Match deletion records could not be read safely.' }
    }
    const trainingSnapshot = trainingController.getBackupSnapshot()
    if (pendingImport.training && trainingSnapshot.status === 'blocked') {
      return { result: null, error: trainingSnapshot.reason }
    }
    const currentTraining = trainingSnapshot.status === 'ready' ? trainingSnapshot.data : undefined
    const currentMatches =
      getApplicationRepository()?.getMatchesData() ?? matchesData ?? createEmptyMatchesData()
    try {
      const result = mergeBackupData({
        primary: {
          sessions: sessionsData,
          settings,
          ...(currentTraining ? { training: currentTraining } : {}),
          matches: currentMatches,
        },
        incoming: {
          sessions: pendingImport.sessions,
          settings: pendingImport.settings,
          ...(pendingImport.training ? { training: pendingImport.training.data } : {}),
          ...(pendingImport.matches ? { matches: pendingImport.matches.data } : {}),
        },
        solveTombstones: deletionRead.data.tombstones,
        trainingTombstones: trainingDeletions?.tombstones,
        matchTombstones: matchDeletions?.tombstones,
        includeDeleted,
        now: mergeNow,
        editorId: getLocalDeviceId(),
      })
      return { result, error: null }
    } catch (caught) {
      return {
        result: null,
        error: caught instanceof Error ? caught.message : 'The backup could not be merged safely.',
      }
    }
  }, [importMode, includeDeleted, matchesData, mergeEnabled, mergeNow, pendingImport, sessionsData, settings, trainingController])

  const mergeReport: BackupMergeReport | null = mergePreview?.result?.report ?? null
  const mergeError: string | null = mergePreview?.error ?? null

  const requestImport = useCallback((backup: Backup) => {
    setSettingsOpen(false)
    setDriveOpen(false)
    reviewedRevision.current = getApplicationRepository()?.contentRevision()
    setMergeNow(Date.now())
    setImportMode(mergeEnabled && backup.importMode === 'merge' ? 'merge' : 'replace')
    setIncludeDeleted(false)
    setImportChanged(false)
    setPendingImport(backup)
  }, [mergeEnabled, setDriveOpen, setSettingsOpen])

  const confirmImport = useCallback(async () => {
    if (!pendingImport) return
    const onProgress = (loaded: number) => setImportProgress({ step: 'replace', loaded, total: 1 })
    onProgress(0)
    // The open confirmation says so and shows the new counts. Confirming again accepts them.
    const onStale = () => {
      reviewedRevision.current = getApplicationRepository()?.contentRevision()
      setMergeNow(Date.now())
      setImportChanged(true)
    }
    setImportChanged(false)
    try {

    if (pendingImport.importMode === 'add') {
      const imported = pendingImport.sessions.sessions
      const merged = appendSessionsInOrder(
        {
          activeSessionId: sessionsData.activeSessionId ?? imported[0]?.id ?? '',
          sessions: [...sessionsData.sessions],
          ...(sessionsData.sessionOrder
            ? { sessionOrder: sessionsData.sessionOrder }
            : {}),
          ...(sessionsData.sessionTransfers
            ? { sessionTransfers: sessionsData.sessionTransfers }
            : {}),
        },
        imported,
        undefined,
        'local-import',
      )
      await commitDurableReplacement({
        kind: 'additive-import',
        onProgress,
        sessionsData: merged,
        basedOn: sessionsData,
        onStale,
        successMessage: 'Backup imported',
        failurePrefix: 'Backup import blocked',
        onSuccess: () => {
          setPendingImport(null)
          restoreHeaderSettingsFocus()
        },
      })
      return
    }

    if (mergeEnabled && importMode === 'merge') {
      const deletionRead = loadLocalDeletionsChecked()
      if (!deletionRead.ok) {
        showToast({ message: `Backup merge blocked: ${deletionRead.message}` })
        return
      }
      const trainingDeletions = pendingImport.training ? loadTrainingDeletions() : null
      if (pendingImport.training && !trainingDeletions) {
        showToast({ message: 'Backup merge blocked: Training deletion records could not be read safely.' })
        return
      }
      const matchDeletions = pendingImport.matches ? loadMatchDeletions() : null
      if (pendingImport.matches && !matchDeletions) {
        showToast({ message: 'Backup merge blocked: Match deletion records could not be read safely.' })
        return
      }
      const trainingSnapshot = trainingController.getBackupSnapshot()
      if (pendingImport.training && trainingSnapshot.status === 'blocked') {
        showToast({ message: `Backup merge blocked: ${trainingSnapshot.reason}` })
        return
      }
      const currentTraining = trainingSnapshot.status === 'ready' ? trainingSnapshot.data : undefined
      const currentMatches =
        getApplicationRepository()?.getMatchesData() ?? matchesData ?? createEmptyMatchesData()
      let merged: BackupMergeResult
      try {
        merged = mergeBackupData({
          primary: {
            sessions: sessionsData,
            settings,
            ...(currentTraining ? { training: currentTraining } : {}),
            matches: currentMatches,
          },
          incoming: {
            sessions: pendingImport.sessions,
            settings: pendingImport.settings,
            ...(pendingImport.training ? { training: pendingImport.training.data } : {}),
            ...(pendingImport.matches ? { matches: pendingImport.matches.data } : {}),
          },
          solveTombstones: deletionRead.data.tombstones,
          trainingTombstones: trainingDeletions?.tombstones,
          matchTombstones: matchDeletions?.tombstones,
          includeDeleted,
          now: mergeNow || Date.now(),
          editorId: getLocalDeviceId(),
        })
      } catch (caught) {
        showToast({
          message: `Backup merge blocked: ${
            caught instanceof Error ? caught.message : 'the backup could not be merged safely.'
          }`,
        })
        return
      }
      await commitDurableReplacement({
        kind: 'additive-import',
        onProgress,
        sessionsData: merged.data.sessions,
        ...(pendingImport.training && merged.data.training ? { trainingData: merged.data.training } : {}),
        ...(pendingImport.matches && merged.data.matches ? { matchesData: merged.data.matches } : {}),
        reviewedRevision: reviewedRevision.current,
        basedOn: sessionsData,
        onStale,
        successMessage: formatMergeSummary(merged.report),
        failurePrefix: 'Backup merge blocked',
        onSuccess: () => {
          setPendingImport(null)
          restoreHeaderSettingsFocus()
        },
      })
      return
    }

    await commitDurableReplacement({
      kind: 'native-import',
      onProgress,
      sessionsData: pendingImport.sessions,
      settingsData: pendingImport.settings,
      clearLocalDeletions: true,
      trainingData: pendingImport.training?.data,
      ...(pendingImport.training ? { clearTrainingDeletions: true } : {}),
      matchesData: pendingImport.matches?.data ?? createEmptyMatchesData(),
      clearMatchDeletions: true,
      reviewedRevision: reviewedRevision.current,
      onStale,
      successMessage: 'Backup imported',
      failurePrefix: 'Backup import blocked',
      onSuccess: () => {
        setPendingImport(null)
        restoreHeaderSettingsFocus()
      },
    })
    } finally {
      setImportProgress(null)
    }
  }, [
    commitDurableReplacement,
    importMode,
    includeDeleted,
    matchesData,
    mergeEnabled,
    mergeNow,
    pendingImport,
    sessionsData,
    settings,
    showToast,
    trainingController,
    restoreHeaderSettingsFocus,
  ])

  const cancelImport = useCallback(() => setPendingImport(null), [])

  return {
    pendingImport,
    importMode: effectiveImportMode,
    setImportMode,
    includeDeleted,
    setIncludeDeleted,
    mergeReport,
    mergeError,
    importProgress,
    importChanged,
    exportBackup,
    requestImport,
    confirmImport,
    cancelImport,
  }
}
