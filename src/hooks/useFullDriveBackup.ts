import { useCallback, useEffect, useRef, useState } from 'react'
import type { MutableRefObject } from 'react'
import type { DriveTransport } from '../lib/driveTransport'
import {
  automaticBackupDue,
  BACKUP_SCHEDULE_EVENT,
  loadBackupSchedule,
  resetBackupProgress,
  setBackupScheduleMode,
  type BackupScheduleMode,
  type BackupScheduleState,
} from '../lib/backupSchedule'
import { applyPresentation } from '../lib/presentationBackup'
import { setFullBackupBusy } from '../lib/fullBackupDrive'
import {
  createSealedBackup,
  discardInflight,
  downloadFullBackup,
  inspectInflight,
  listFullBackups,
  loadFullBackupStatus,
  loadOrCreateDeviceLabel,
  publishSealedBackup,
  pruneFullBackups,
  saveFullBackupStatus,
  type SealedCloudBackup,
} from '../lib/fullBackupDrive'
import type { ListedFullBackup, OpenedFullBackup } from '../lib/fullBackup'
import type { SessionsData, Settings } from '../types'
import type { TrainingData } from '../lib/training/types'
import { getApplicationRepository } from '../lib/repository/authority'
import type { TimerState } from '../timer/machine'

export interface PendingFullRestore {
  backup: ListedFullBackup
  opened: OpenedFullBackup
  revision: number
}

export function useFullDriveBackup(options: {
  transport: DriveTransport | null
  timerStatusRef: MutableRefObject<TimerState['status']>
  /** Current timer status, so an automatic backup can wait until the timer is idle. */
  timerStatus: TimerState['status']
  blockedReason: () => string | null
  onAdopted: (restored: {
    sessions: SessionsData
    settings: Settings
    training: TrainingData
    trainingRaw: string
  }) => void
  onNotify: (message: string) => void
}) {
  const { transport, timerStatusRef, blockedReason, onAdopted, onNotify } = options
  const configured = Boolean(transport?.configured)
  const [connected, setConnected] = useState(() => transport?.isConnected() ?? false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [retryable, setRetryable] = useState(false)
  const [backups, setBackups] = useState<ListedFullBackup[]>([])
  const [status, setStatus] = useState(loadFullBackupStatus)
  const [pendingRestore, setPendingRestore] = useState<PendingFullRestore | null>(null)
  const [waitingSeal, setWaitingSeal] = useState<SealedCloudBackup | null>(null)
  const [inflightInvalid, setInflightInvalid] = useState(false)
  const [cleanupFileId, setCleanupFileId] = useState<string | null>(null)
  const [schedule, setSchedule] = useState<BackupScheduleState>(loadBackupSchedule)
  const lockRef = useRef(false)
  const autoAttemptPending = useRef<number | null>(null)
  const timerStatus = options.timerStatus
  const idleBlocked = options.blockedReason()

  const refresh = useCallback(async () => {
    if (!transport?.isConnected()) return
    const listed = await listFullBackups(transport)
    if (!listed.ok) {
      setError(listed.error)
      return
    }
    setBackups(listed.backups)
  }, [transport])

  const noteRecovered = useCallback(
    (backupId: string, cleanupWarning: string | null) => {
      const next = {
        ...loadFullBackupStatus(),
        lastBackupAt: Date.now(),
        lastBackupId: backupId,
      }
      saveFullBackupStatus(next)
      setStatus(next)
      setWaitingSeal(null)
      setInflightInvalid(false)
      setMessage(
        cleanupWarning
          ? `Previous backup verified. ${cleanupWarning}`
          : 'A previous backup upload was verified.',
      )
      if (cleanupWarning) setCleanupFileId(null)
    },
    [],
  )

  const checkInflight = useCallback(async () => {
    const repository = getApplicationRepository()
    if (!transport?.isConnected() || !repository || lockRef.current) return
    const inspection = await inspectInflight(transport, repository)
    if (inspection.status === 'none') {
      setWaitingSeal(null)
      setInflightInvalid(false)
      return
    }
    if (inspection.status === 'waiting') {
      setWaitingSeal(inspection.sealed)
      setInflightInvalid(false)
      setMessage('A backup upload did not finish. Retry sends that prepared backup.')
      setRetryable(true)
      return
    }
    if (inspection.status === 'invalid') {
      setWaitingSeal(null)
      setInflightInvalid(true)
      setError('An unfinished backup record is damaged. Discard it before creating a new backup.')
      setRetryable(false)
      return
    }
    if (inspection.status === 'error') {
      setError(inspection.message)
      setRetryable(true)
      return
    }
    noteRecovered(inspection.backupId, inspection.cleanupWarning)
    await refresh()
  }, [noteRecovered, refresh, transport])

  const connect = useCallback(async () => {
    if (!transport) return
    setBusy(true)
    setError(null)
    setMessage('Connecting…')
    try {
      await transport.connect()
      setConnected(true)
      setMessage(null)
      const listed = await listFullBackups(transport)
      if (!listed.ok) {
        setError(listed.error)
        return
      }
      setBackups(listed.backups)
      await checkInflight()
    } catch (caught) {
      setConnected(transport.isConnected())
      setError(caught instanceof Error ? caught.message : 'Google Drive could not be connected.')
      setMessage(null)
    } finally {
      setBusy(false)
    }
  }, [checkInflight, transport])

  const disconnect = useCallback(() => {
    transport?.disconnect()
    setConnected(false)
    setBackups([])
    setError(null)
    setMessage(null)
    setPendingRestore(null)
    setRetryable(false)
  }, [transport])

  const backupNow = useCallback(async (request: { automatic?: boolean } = {}) => {
    if (!transport || lockRef.current) return
    const automatic = request.automatic === true
    const repository = getApplicationRepository()
    if (!repository) {
      if (!automatic) setError('Local data is not ready to back up.')
      return
    }
    if (timerStatusRef.current !== 'idle') {
      if (!automatic) setError('Wait for the timer to return to idle.')
      return
    }
    const blocked = blockedReason()
    if (blocked) {
      if (!automatic) setError(blocked)
      return
    }
    if (automatic && !transport.isConnected()) return
    lockRef.current = true
    setFullBackupBusy(true)
    setBusy(true)
    setError(null)
    setRetryable(false)
    setCleanupFileId(null)
    try {
      if (!transport.isConnected()) {
        setMessage('Connecting…')
        await transport.connect()
        setConnected(true)
      }
      let sealed = waitingSeal
      if (!sealed) {
        setMessage('Preparing a complete backup…')
        const created = await createSealedBackup(repository, loadOrCreateDeviceLabel())
        if (!created.ok) {
          setError(created.error)
          setRetryable(created.retryable)
          setMessage(null)
          return
        }
        sealed = created.sealed
        setWaitingSeal(sealed)
      }
      const published = await publishSealedBackup(transport, repository, sealed, setMessage)
      if (!published.ok) {
        setError(published.error)
        setRetryable(published.retryable)
        setMessage(null)
        return
      }
      setWaitingSeal(null)
      const next = {
        ...loadFullBackupStatus(),
        lastBackupAt: Date.now(),
        lastBackupId: sealed.opened.id,
      }
      saveFullBackupStatus(next)
      setStatus(next)
      setCleanupFileId(published.cleanupWarning ? published.fileId : null)
      setMessage(published.cleanupWarning ?? 'Backup saved.')
      if (!published.cleanupWarning) onNotify('Google Drive backup saved')
      else onNotify(published.cleanupWarning)
      setSchedule(loadBackupSchedule())
      autoAttemptPending.current = null
      await refresh()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The backup could not be uploaded.')
      setRetryable(!automatic)
      setMessage(null)
    } finally {
      lockRef.current = false
      setFullBackupBusy(false)
      setBusy(false)
      setSchedule(loadBackupSchedule())
    }
  }, [blockedReason, onNotify, refresh, timerStatusRef, transport, waitingSeal])

  const retryCleanup = useCallback(async () => {
    if (!transport || !cleanupFileId) return
    setBusy(true)
    setError(null)
    try {
      setMessage('Removing older backups…')
      const pruned = await pruneFullBackups(transport, cleanupFileId)
      if (!pruned.ok) {
        setError(pruned.error)
        setMessage(null)
        return
      }
      setCleanupFileId(pruned.warning ? cleanupFileId : null)
      setMessage(pruned.warning ?? 'Older backups were removed.')
      await refresh()
    } finally {
      setBusy(false)
    }
  }, [cleanupFileId, refresh, transport])

  const discardUnfinished = useCallback(async () => {
    const repository = getApplicationRepository()
    if (!repository) return
    setBusy(true)
    try {
      if (transport?.isConnected()) {
        const inspection = await inspectInflight(transport, repository)
        if (inspection.status === 'recovered') {
          noteRecovered(inspection.backupId, inspection.cleanupWarning)
          await refresh()
          return
        }
      }
      const cleared = await discardInflight(repository)
      if (!cleared) {
        setError('The unfinished backup record could not be discarded.')
        return
      }
      setWaitingSeal(null)
      setInflightInvalid(false)
      setError(null)
      setMessage('The unfinished upload was discarded. Local data was not changed.')
    } finally {
      setBusy(false)
    }
  }, [noteRecovered, refresh, transport])

  const beginRestore = useCallback(
    async (backup: ListedFullBackup) => {
      if (!transport || lockRef.current) return
      const repository = getApplicationRepository()
      if (!repository) {
        setError('Local data is not ready to restore.')
        return
      }
      const blocked = blockedReason()
      if (blocked || timerStatusRef.current !== 'idle') {
        setError(blocked ?? 'Wait for the timer to return to idle.')
        return
      }
      lockRef.current = true
      setBusy(true)
      setError(null)
      setPendingRestore(null)
      setMessage('Downloading the backup…')
      try {
        const downloaded = await downloadFullBackup(transport, backup)
        if (!downloaded.ok) {
          setError(downloaded.error)
          setMessage(null)
          return
        }
        setMessage('Checking the backup…')
        const revision = await repository.noteRevision()
        setPendingRestore({ backup, opened: downloaded.backup, revision })
        setMessage(null)
      } catch (caught) {
        setError(
          caught instanceof Error
            ? caught.message
            : 'The backup could not be downloaded. Local data was not changed.',
        )
        setMessage(null)
      } finally {
        lockRef.current = false
        setBusy(false)
      }
    },
    [blockedReason, timerStatusRef, transport],
  )

  const cancelRestore = useCallback(() => {
    setPendingRestore(null)
  }, [])

  const confirmRestore = useCallback(async () => {
    const pending = pendingRestore
    const repository = getApplicationRepository()
    if (!pending || !repository || lockRef.current) return
    const blocked = blockedReason()
    if (blocked || timerStatusRef.current !== 'idle') {
      setError(blocked ?? 'Wait for the timer to return to idle. Local data was not changed.')
      setPendingRestore(null)
      return
    }
    lockRef.current = true
    setFullBackupBusy(true)
    setBusy(true)
    setError(null)
    setMessage('Replacing local data…')
    try {
      const replaced = await repository.replacePortableData(
        {
          sessions: pending.opened.sessions,
          settings: pending.opened.settings,
          training: pending.opened.training,
        },
        pending.revision,
      )
      if (!replaced.ok) {
        setError(replaced.error)
        setMessage(null)
        if (replaced.error.includes('changed after')) setPendingRestore(null)
        return
      }
      const presentationSaved = applyPresentation(pending.opened.presentation)
      resetBackupProgress()
      setSchedule(loadBackupSchedule())
      autoAttemptPending.current = null
      onAdopted({
        sessions: replaced.sessions,
        settings: replaced.settings,
        training: replaced.training,
        trainingRaw: replaced.trainingRaw,
      })
      const next = { ...loadFullBackupStatus(), lastRestoreAt: Date.now() }
      saveFullBackupStatus(next)
      setStatus(next)
      setPendingRestore(null)
      const restoredMessage = presentationSaved
        ? (replaced.cleanupWarning ?? 'Backup restored.')
        : 'History was restored. Some display preferences could not be saved on this browser.'
      setMessage(restoredMessage)
      onNotify(restoredMessage)
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'The backup could not be restored. Reload CubeLab before changing local data.',
      )
      setMessage(null)
    } finally {
      lockRef.current = false
      setFullBackupBusy(false)
      setBusy(false)
    }
  }, [blockedReason, onAdopted, onNotify, pendingRestore, timerStatusRef])

  const setScheduleMode = useCallback((mode: BackupScheduleMode) => {
    setSchedule(setBackupScheduleMode(mode))
    autoAttemptPending.current = null
  }, [])

  useEffect(() => {
    const refresh = () => setSchedule(loadBackupSchedule())
    window.addEventListener(BACKUP_SCHEDULE_EVENT, refresh)
    return () => window.removeEventListener(BACKUP_SCHEDULE_EVENT, refresh)
  }, [])

  useEffect(() => {
    if (!connected || busy || timerStatus !== 'idle' || idleBlocked) return
    if (!automaticBackupDue(schedule)) return
    if (autoAttemptPending.current === schedule.pending) return
    autoAttemptPending.current = schedule.pending
    void backupNow({ automatic: true })
  }, [backupNow, busy, connected, idleBlocked, schedule, timerStatus])

  return {
    configured,
    connected,
    busy,
    error,
    message,
    retryable,
    backups,
    status,
    pendingRestore,
    waitingSeal,
    inflightInvalid,
    cleanupFileId,
    schedule,
    setScheduleMode,
    connect,
    disconnect,
    backupNow,
    retryCleanup,
    discardUnfinished,
    beginRestore,
    cancelRestore,
    confirmRestore,
    refresh,
    checkInflight,
  }
}
