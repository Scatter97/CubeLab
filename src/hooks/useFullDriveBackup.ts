import { BUSY_MESSAGE, exclusiveActivity, sharedActivity, holdShared, outsideReview, REVIEW_LOCK, timingActive, tryHold } from '../lib/repository/tabLocks'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { driveSignInReason, type DriveTransport } from '../lib/driveTransport'
import { isSignInInput, maySignInNow, SIGN_IN_LOAD_MS, SIGN_IN_LOCK } from '../lib/driveSignIn'
import {
  clearAutoRedirectAttempted,
  hasAttemptedAutoRedirect,
  markAutoRedirectAttempted,
} from '../lib/driveRedirect'
import {
  AUTOMATIC_BACKUP_IDLE_MS,
  automaticBackupDue,
  BACKUP_SCHEDULE_EVENT,
  BACKUP_SCHEDULE_KEY,
  loadBackupSchedule,
  setBackupScheduleMode,
  type BackupScheduleMode,
  type BackupScheduleState,
} from '../lib/backupSchedule'
import {
  loadPersonalBestBackup,
  PERSONAL_BEST_BACKUP_KEY,
  personalBestBackupDue,
  resetPersonalBests,
  setPersonalBestBackup,
} from '../lib/personalBestBackup'
import { CURRENT_BACKUP_EVENT, CURRENT_BACKUP_KEY, loadCurrentBackup, noteBackupSaved, noteDataReplaced } from '../lib/currentBackup'
import { applyPresentation } from '../lib/presentationBackup'
import { setFullBackupBusy } from '../lib/fullBackupDrive'
import {
  createSealedBackup,
  discardInflight,
  downloadFullBackup,
  inspectInflight,
  isStoredInflight,
  listFullBackups,
  loadFullBackupStatus,
  loadOrCreateDeviceLabel,
  publishSealedBackup,
  pruneFullBackups,
  renameFullBackup,
  saveFullBackupStatus,
  type SealedCloudBackup,
} from '../lib/fullBackupDrive'
import { runWithDriveWriteLock } from '../lib/driveCoordination'
import { TRANSFER_STEP_LABEL, type TransferProgress, type TransferStep } from '../lib/transferProgress'
import { selectFullBackupDeletions, sortFullBackups, type FullBackupCounts, type FullBackupSummary, type ListedFullBackup, type OpenedFullBackup } from '../lib/fullBackup'
import { formatMergeSummary, mergeBackupData } from '../lib/backupMerge'
import { getLocalDeviceId } from '../lib/localDeletions'
import type { SessionsData, Settings } from '../types'
import type { TrainingData } from '../lib/training/types'
import type { MatchesData } from '../lib/multiplayer/types'
import { clearMatchDeletionTombstones } from '../lib/multiplayer/storage'
import { getApplicationRepository } from '../lib/repository/authority'
import type { ApplicationRepository } from '../lib/repository/repository'
import { countSolves } from '../lib/sessions'
import { loadSolveRecoveryChecked } from '../lib/solveRecovery'
import { loadPendingCompletion } from '../lib/pendingCompletion'
import type { TimerState } from '../timer/machine'

/** A read-only review of specific listed files, not permission to restore. */
export interface DriveRestoreRequest {
  kind: 'manual' | 'connection'
  backups: readonly ListedFullBackup[]
  localCounts: FullBackupCounts
}

interface RestoreReview {
  request: DriveRestoreRequest
  repository: ApplicationRepository
  revision: number
}

type DriveConnectionResult =
  | { ok: true; backups: ListedFullBackup[] }
  | { ok: false; error: string; redirecting?: boolean }

const BLOCKED_MESSAGE =
  'Google Drive backup is paused. Your browser blocked the sign-in window. Allow pop-ups for this site to skip this step.'

const REDIRECT_SIGN_IN_MESSAGE =
  'Google Drive backup is paused. Sign in to resume automatic backups.'

/** The transfer can report many times a second. The page needs only a few. */
const PROGRESS_INTERVAL_MS = 200

export function useFullDriveBackup(options: {
  transport: DriveTransport | null
  timerStatusRef: RefObject<TimerState['status']>
  /** Current timer status, so an automatic backup can wait until the timer is idle. */
  timerStatus: TimerState['status']
  blockedReason: () => string | null
  /** An open dialog. Google's window never opens by itself over one. */
  modalOpen?: boolean
  /** Automatically merge overlapping Drive restores instead of replacing all local data. */
  mergeOnRestore?: boolean
  onAdopted: (restored: {
    sessions: SessionsData
    settings: Settings
    training: TrainingData
    trainingRaw: string
    matches?: MatchesData
  }) => void
  onNotify: (message: string) => void
}) {
  const { transport, timerStatusRef, blockedReason, onAdopted, onNotify } = options
  const configured = Boolean(transport?.configured)
  const [connected, setConnected] = useState(() => transport?.isConnected() ?? false)
  const [busy, setBusy] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  /** The backup whose new name is being saved. */
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [reconnecting, setReconnecting] = useState(false)
  const [remembered, setRemembered] = useState(() => transport?.hasRememberedConnection?.() ?? false)
  const reconnectAttempted = useRef(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [retryable, setRetryable] = useState(false)
  const [progress, setProgress] = useState<TransferProgress | null>(null)
  /** Set while a transfer can still be stopped without changing anything. */
  const [cancellable, setCancellable] = useState(false)
  const cancelRef = useRef<AbortController | null>(null)
  /** The backup a failed restore was for. Retry opens its confirmation again. */
  const [restoreRetry, setRestoreRetry] = useState<ListedFullBackup | null>(null)
  /** The last checked download, so confirming again does not fetch it twice. */
  const downloadRef = useRef<{ fileId: string; sha256: string; opened: OpenedFullBackup } | null>(null)
  /** Counts operations, so a finished cleanup does not write over a newer one. */
  const operationRef = useRef(0)
  const [backups, setBackups] = useState<ListedFullBackup[]>([])
  const [backupListAvailable, setBackupListAvailable] = useState(false)
  const [status, setStatus] = useState(loadFullBackupStatus)
  const [currentBackup, setCurrentBackup] = useState(loadCurrentBackup)
  const [restoreRequest, setRestoreRequest] = useState<DriveRestoreRequest | null>(null)
  const [waitingSeal, setWaitingSeal] = useState<SealedCloudBackup | null>(null)
  const [inflightInvalid, setInflightInvalid] = useState(false)
  const [schedule, setSchedule] = useState<BackupScheduleState>(loadBackupSchedule)
  const [personalBests, setPersonalBests] = useState(loadPersonalBestBackup)
  const lockRef = useRef(false)
  const reviewRef = useRef<RestoreReview | null>(null)
  // An unsuccessful listing must not be mistaken for an empty account. Keep
  // the offer pending until that explicit connection's first successful list.
  const offerAfterConnect = useRef(false)
  const blockedReasonRef = useRef(blockedReason)
  const modalOpenRef = useRef(options.modalOpen === true)
  const mergeOnRestoreRef = useRef(options.mergeOnRestore === true)
  useLayoutEffect(() => {
    blockedReasonRef.current = blockedReason
    modalOpenRef.current = options.modalOpen === true
    mergeOnRestoreRef.current = options.mergeOnRestore === true
  }, [blockedReason, options.modalOpen, options.mergeOnRestore])
  /** Why the page asks for a click on Sign in, if it does. */
  const [signInNotice, setSignInNotice] = useState<{ reason: 'blocked' | 'account' | 'redirect'; message: string } | null>(null)
  /** A renewal finished. The unfinished upload and the list are read before any backup. */
  const [needsRecovery, setNeedsRecovery] = useState(false)
  /** A Back up now redirect returned signed in and still needs to upload. */
  const [pendingRedirectBackup, setPendingRedirectBackup] = useState(false)
  /** Counts retries after Google could not be reached. */
  const [retryCount, setRetryCount] = useState(0)
  const signIn = useRef({
    /** Google must be asked again; reconnecting cannot help. */
    expired: false,
    /** This expiry already had its window. */
    asked: false,
    active: false,
    unreachableAt: null as number | null,
    loadedAt: null as number | null,
    used: false,
    signedIn: false,
  })
  const autoAttemptPending = useRef<number | null>(null)
  /** Solve position of the last personal-best attempt; the next saved solve allows a retry. */
  const bestAttempt = useRef<number | null>(null)
  const timerStatus = options.timerStatus
  const idleBlocked = options.blockedReason()

  const beginOperation = useCallback(() => {
    if (lockRef.current) return false
    lockRef.current = true
    operationRef.current += 1
    setFullBackupBusy(true)
    setBusy(true)
    setRestoreRetry(null)
    return true
  }, [])

  const showStep = useCallback((step: TransferStep) => {
    setProgress({ step, loaded: 0, total: 0 })
    setMessage(TRANSFER_STEP_LABEL[step])
  }, [])

  /** Starts a part that Cancel can stop, and returns what the transfer needs. */
  const startTransfer = useCallback(() => {
    const cancel = new AbortController()
    let shownAt = 0
    cancelRef.current = cancel
    setCancellable(true)
    return {
      signal: cancel.signal,
      onProgress: (loaded: number, total: number) => {
        const now = performance.now()
        if (loaded < total && now - shownAt < PROGRESS_INTERVAL_MS) return
        shownAt = now
        setProgress(previous => previous && { ...previous, loaded, total })
      },
    }
  }, [])

  const cancelTransfer = useCallback(() => {
    setCancellable(false)
    cancelRef.current?.abort()
  }, [])

  const endOperation = useCallback(() => {
    lockRef.current = false
    cancelRef.current = null
    setCancellable(false)
    setProgress(null)
    setFullBackupBusy(false)
    setBusy(false)
    setConnected(transport?.isConnected() ?? false)
    setRemembered(transport?.hasRememberedConnection?.() ?? false)
  }, [transport])

  useLayoutEffect(() => {
    if (restoreRequest) return holdShared(REVIEW_LOCK)
  }, [restoreRequest])

  const openRestoreReview = useCallback((
    kind: DriveRestoreRequest['kind'],
    choices: readonly ListedFullBackup[],
  ) => {
    if (reviewRef.current || choices.length === 0) return
    const repository = getApplicationRepository()
    if (!repository) {
      setError('Local data is not ready to restore.')
      return
    }
    const sessions = repository.getSessionsData().sessions
    const training = repository.readTrainingLoad()
    if (!training.ok) {
      setError(training.error)
      return
    }
    const request: DriveRestoreRequest = {
      kind,
      backups: choices.map(backup => ({ ...backup })),
      localCounts: {
        sessions: sessions.length,
        solves: countSolves(sessions),
        trainingAttempts: training.data.attempts.length,
        matches: repository.getMatchesData().matches.length,
      },
    }
    reviewRef.current = { request, repository, revision: repository.contentRevision() }
    setRestoreRequest(request)
  }, [])

  const clearRestoreReview = useCallback(() => {
    reviewRef.current = null
    setRestoreRequest(null)
  }, [])

  const deferDueAutomaticBackup = useCallback(() => {
    const current = loadBackupSchedule()
    // Dismissing or failing a restore must not itself upload or prune backups.
    // Keep the count; the next committed timer solve can make it eligible again.
    if (automaticBackupDue(current)) autoAttemptPending.current = current.pending
    bestAttempt.current = loadPersonalBestBackup().solves
  }, [])

  const showBackups = useCallback((listed: ListedFullBackup[]) => {
    setBackups(listed)
    setBackupListAvailable(true)
  }, [])

  const readBackups = useCallback(async (): Promise<DriveConnectionResult> => {
    if (!transport?.isConnected()) {
      setConnected(false)
      setBackups([])
      setBackupListAvailable(false)
      const error = 'Connect Google Drive again to read its backups.'
      setError(error)
      return { ok: false, error }
    }
    const listed = await listFullBackups(transport)
    if (!listed.ok) {
      setConnected(transport.isConnected())
      setBackups([])
      setBackupListAvailable(false)
      setError(listed.error)
      return listed
    }
    setConnected(true)
    showBackups(listed.backups)
    return listed
  }, [showBackups, transport])

  const offerFromListing = useCallback((listed: DriveConnectionResult) => {
    if (!listed.ok || !offerAfterConnect.current) return
    offerAfterConnect.current = false
    openRestoreReview('connection', listed.backups)
  }, [openRestoreReview])

  const noteRecovered = useCallback(
    (backup: FullBackupSummary, cleanupWarning: string | null) => {
      const next = {
        ...loadFullBackupStatus(),
        lastBackupAt: Date.now(),
        lastBackupId: backup.id,
      }
      saveFullBackupStatus(next)
      noteBackupSaved({ backupId: backup.id, createdAt: backup.createdAt, deviceLabel: backup.deviceLabel, revision: null })
      setStatus(next)
      setWaitingSeal(null)
      setInflightInvalid(false)
      setMessage(
        cleanupWarning
          ? `Previous backup verified. ${cleanupWarning}`
          : 'A previous backup upload was verified.',
      )
    },
    [],
  )

  // Called only within a guarded connection/list operation. Finish recovery
  // before reading the choices, since it can publish a previously uploaded
  // file or prune old files.
  const recoverInflight = useCallback(async (): Promise<'none' | 'waiting' | 'invalid' | 'error' | 'recovered' | undefined> => {
    const repository = getApplicationRepository()
    if (!transport?.isConnected() || !repository) return undefined
    const inspection = await runWithDriveWriteLock(() => inspectInflight(transport, repository))
    if (inspection.status === 'none') {
      setWaitingSeal(null)
      setInflightInvalid(false)
      return inspection.status
    }
    if (inspection.status === 'waiting') {
      setWaitingSeal(inspection.sealed)
      setInflightInvalid(false)
      setMessage('A backup upload did not finish. Retry sends that prepared backup.')
      setRetryable(true)
      return inspection.status
    }
    if (inspection.status === 'invalid') {
      setWaitingSeal(null)
      setInflightInvalid(true)
      setError('An unfinished backup record is damaged. Discard it before creating a new backup.')
      setRetryable(false)
      return inspection.status
    }
    if (inspection.status === 'error') {
      setError(inspection.message)
      setRetryable(true)
      return inspection.status
    }
    noteRecovered(inspection.backup, inspection.cleanupWarning)
    return inspection.status
  }, [noteRecovered, transport])

  const refresh = useCallback(async () => {
    if (reviewRef.current || lockRef.current) return
    if (!transport?.isConnected()) {
      setConnected(false)
      setBackups([])
      setBackupListAvailable(false)
      return
    }
    if (!beginOperation()) return
    setError(null)
    try {
      await recoverInflight()
      offerFromListing(await readBackups())
    } catch (caught) {
      setConnected(transport.isConnected())
      setBackups([])
      setBackupListAvailable(false)
      setError(caught instanceof Error ? caught.message : 'Google Drive backups could not be listed.')
    } finally {
      endOperation()
    }
  }, [beginOperation, endOperation, offerFromListing, readBackups, recoverInflight, transport])

  const connect = useCallback(async ({ offerRestore = true } = {}): Promise<DriveConnectionResult> => {
    if (!transport || reviewRef.current || !beginOperation()) {
      return { ok: false, error: 'Google Drive is unavailable or another operation is in progress.' }
    }
    const newConnection = !transport.isConnected() && !transport.hasRememberedConnection?.()
    if (newConnection) {
      setBackups([])
      setBackupListAvailable(false)
      offerAfterConnect.current = false
    }
    setError(null)
    setMessage('Connecting…')
    try {
      if (transport.usesRedirectSignIn?.() && !transport.isConnected()) {
        if (timerStatusRef.current !== 'idle') {
          const error = 'Wait for the timer to return to idle.'
          setError(error)
          setMessage(null)
          return { ok: false, error }
        }
        const blocked = blockedReasonRef.current()
        if (blocked) {
          setError(blocked)
          setMessage(null)
          return { ok: false, error: blocked }
        }
        setMessage('Redirecting to Google…')
        const started = transport.startRedirectConnect?.({
          intent: offerRestore ? 'connect' : 'connect-no-offer',
          newConnection,
        })
        if (started) {
          return { ok: false, redirecting: true, error: '' }
        }
      }
      await transport.connect()
      if (!offerRestore) {
        // Fresh and imported setups link for future backups. A failed list
        // must not turn into a restore prompt on retry.
        offerAfterConnect.current = false
      } else if (newConnection) offerAfterConnect.current = true
      setRemembered(transport.hasRememberedConnection?.() ?? false)
      setConnected(true)
      setMessage(null)
      try {
        await recoverInflight()
      } finally {
        // Recovery can return solves to the count, so defer after it.
        if (!offerRestore) deferDueAutomaticBackup()
      }
      const listed = await readBackups()
      offerFromListing(listed)
      return listed
    } catch (caught) {
      setConnected(transport.isConnected())
      setBackups([])
      setBackupListAvailable(false)
      const error = caught instanceof Error ? caught.message : 'Google Drive could not be connected.'
      setError(error)
      setMessage(null)
      return { ok: false, error }
    } finally {
      endOperation()
    }
  }, [beginOperation, deferDueAutomaticBackup, endOperation, offerFromListing, readBackups, recoverInflight, timerStatusRef, transport])

  const disconnect = useCallback(() => {
    if (lockRef.current || reviewRef.current) return
    transport?.disconnect()
    downloadRef.current = null
    setRestoreRetry(null)
    Object.assign(signIn.current, { expired: false, asked: false, unreachableAt: null })
    setSignInNotice(null)
    setPendingRedirectBackup(false)
    setRemembered(false)
    reconnectAttempted.current = false
    offerAfterConnect.current = false
    setConnected(false)
    setBackups([])
    setBackupListAvailable(false)
    setError(null)
    setMessage(null)
    setRetryable(false)
  }, [transport])

  /** Removes old files after a backup is saved, while everything stays usable. */
  const tidy = useCallback(async (fileId: string) => {
    if (!transport) return
    const operation = operationRef.current
    const pruned = await runWithDriveWriteLock(() => pruneFullBackups(transport, fileId)).catch(() => ({
      ok: false as const,
      error: 'The new backup is saved. Older backups could not be checked.',
    }))
    // A newer operation, or a disconnect, reads the list for itself.
    if (operationRef.current !== operation || !transport.isConnected()) return
    if (pruned.ok) showBackups(pruned.backups)
    const warning = pruned.ok ? pruned.warning : pruned.error
    if (!warning) return
    setMessage(warning)
    onNotify(warning)
  }, [onNotify, showBackups, transport])

  const backupNow = useCallback(async (request: { automatic?: boolean } = {}) => {
    if (!transport || lockRef.current || reviewRef.current) return
    const automatic = request.automatic === true
    if (offerAfterConnect.current) return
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
    if (!beginOperation()) return
    setBackingUp(true)
    setError(null)
    setRetryable(false)
    const coveredBests = loadPersonalBestBackup().covered
    let savedFileId: string | null = null
    try {
      if (!transport.isConnected()) {
        if (transport.usesRedirectSignIn?.()) {
          setMessage('Redirecting to Google…')
          const started = transport.startRedirectConnect?.({
            intent: 'backup',
            newConnection: !transport.hasRememberedConnection?.(),
          })
          if (started) return
        }
        setMessage('Connecting…')
        await transport.connect()
        setConnected(true)
      }
      await runWithDriveWriteLock(() => outsideReview(automatic, () => sharedActivity(async () => {
        if (automatic && !automaticBackupDue(await repository.readSchedule()) && !personalBestBackupDue()) return
        if (reviewRef.current || timerStatusRef.current !== 'idle') return
        // Another tab may have finished or replaced this prepared backup.
        let sealed = waitingSeal && await isStoredInflight(repository, waitingSeal) ? waitingSeal : null
        const fresh = !sealed
        if (!sealed) {
          showStep('prepare')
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
        const { id: backupId, createdAt, deviceLabel } = sealed.opened
        const revision = sealed.revision ?? null
        const transfer = startTransfer()
        const published = await publishSealedBackup(transport, repository, sealed, {
          fresh,
          transfer,
          skipCleanup: true,
          onStep: step => {
            showStep(step)
            if (step === 'check') setCancellable(false)
          },
          onSaved: () => {
            setWaitingSeal(null)
            setInflightInvalid(false)
            const next = { ...loadFullBackupStatus(), lastBackupAt: Date.now(), lastBackupId: backupId }
            saveFullBackupStatus(next)
            noteBackupSaved({ backupId, createdAt, deviceLabel, revision })
            setStatus(next)
            setMessage('Backup saved.')
            onNotify('Google Drive backup saved')
            setSchedule(loadBackupSchedule())
            autoAttemptPending.current = null
            // A best saved after this snapshot needs its own backup.
            if (loadPersonalBestBackup().covered !== coveredBests) bestAttempt.current = null
            setBackingUp(false)
          },
        })
        if (!published.ok) {
          if (transfer.signal.aborted) {
            setMessage('Backup cancelled. Retry sends the copy already prepared.')
            setRetryable(true)
            return
          }
          setError(published.error)
          setRetryable(published.retryable)
          setMessage(null)
          if (!published.retryable) {
            // This copy cannot succeed. Offer Discard, and never send it again.
            setWaitingSeal(null)
            setInflightInvalid(true)
          }
          return
        }
        savedFileId = published.fileId
        const { saved } = published
        if (!saved) return void await readBackups()
        // Show the result of the cleanup now, so a file about to go cannot be chosen.
        setBackups(previous => {
          const listed = sortFullBackups([saved, ...previous.filter(entry => entry.fileId !== saved.fileId)])
          const leaving = new Set(selectFullBackupDeletions(listed, saved.fileId))
          return listed.filter(entry => !leaving.has(entry))
        })
      })))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The backup could not be uploaded.')
      setRetryable(!automatic)
      setMessage(null)
    } finally {
      setBackingUp(false)
      if (automatic && !transport.isConnected()) {
        autoAttemptPending.current = null
        bestAttempt.current = null
      }
      endOperation()
      setSchedule(loadBackupSchedule())
    }
    if (savedFileId) void tidy(savedFileId)
  }, [beginOperation, blockedReason, endOperation, onNotify, readBackups, showStep, startTransfer, tidy, timerStatusRef, transport, waitingSeal])

  /** Saves the backup again under this name, then removes the original. True once the name is saved. */
  const renameBackup = useCallback(async (backup: ListedFullBackup, name: string): Promise<boolean> => {
    if (!transport || reviewRef.current) return false
    if (!transport.isConnected()) {
      setConnected(false)
      setError('Connect Google Drive again to rename a backup.')
      return false
    }
    if (!beginOperation()) return false
    setRenamingId(backup.backupId)
    setError(null)
    setMessage(null)
    try {
      const renamed = await runWithDriveWriteLock(() => renameFullBackup(transport, backup, name))
      if (!renamed.ok) {
        setError(renamed.error)
        return false
      }
      setBackups(previous => sortFullBackups(previous.map(entry => entry.fileId === backup.fileId ? renamed.backup : entry)))
      const saved = renamed.warning ?? (renamed.backup.label ? 'Backup renamed.' : 'Backup name removed.')
      setMessage(saved)
      onNotify(saved)
      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The backup could not be renamed.')
      return false
    } finally {
      setRenamingId(null)
      endOperation()
    }
  }, [beginOperation, endOperation, onNotify, transport])

  const discardUnfinished = useCallback(async () => {
    const repository = getApplicationRepository()
    if (!repository || reviewRef.current || !beginOperation()) return
    try {
      if (transport?.isConnected()) {
        const inspection = await runWithDriveWriteLock(() => inspectInflight(transport, repository))
        if (inspection.status === 'recovered') {
          noteRecovered(inspection.backup, inspection.cleanupWarning)
          await readBackups()
          return
        }
      }
      const cleared = await runWithDriveWriteLock(() => discardInflight(repository))
      if (!cleared) {
        setError('The unfinished backup record could not be discarded.')
        return
      }
      setWaitingSeal(null)
      setInflightInvalid(false)
      setError(null)
      setMessage('The unfinished upload was discarded. Local data was not changed.')
    } finally {
      endOperation()
    }
  }, [beginOperation, endOperation, noteRecovered, readBackups, transport])

  const requestRestore = useCallback((backup: ListedFullBackup) => {
    if (lockRef.current || reviewRef.current || !backupListAvailable) return
    if (!transport?.isConnected()) {
      setError('Connect Google Drive again to restore a backup.')
      setConnected(false)
      setBackups([])
      setBackupListAvailable(false)
      return
    }
    const selected = backups.find(entry =>
      entry.fileId === backup.fileId && entry.backupId === backup.backupId && entry.sha256 === backup.sha256,
    )
    if (selected) openRestoreReview('manual', [selected])
  }, [backupListAvailable, backups, openRestoreReview, transport])

  const cancelRestore = useCallback((request: DriveRestoreRequest) => {
    if (reviewRef.current?.request !== request) return false
    deferDueAutomaticBackup()
    clearRestoreReview()
    return true
  }, [clearRestoreReview, deferDueAutomaticBackup])

  const confirmRestore = useCallback(async (request: DriveRestoreRequest, fileId: string) => {
    const review = reviewRef.current
    if (!review || review.request !== request) return
    const backup = review.request.backups.find(choice => choice.fileId === fileId)
    if (!backup || !beginOperation()) return
    const repository = review.repository
    // Consume the exact confirmation once, synchronously, before any await.
    clearRestoreReview()
    const checkReady = () => {
      const blocked = blockedReasonRef.current()
      if (blocked) throw new Error(blocked)
      if (timerStatusRef.current !== 'idle') throw new Error('Wait for the timer to return to idle.')
      if (getApplicationRepository() !== repository) throw new Error('Local data is no longer ready to restore.')
      const undo = loadSolveRecoveryChecked()
      if (!undo.ok) throw new Error(undo.message)
      if (undo.data.operations.length > 0) throw new Error('Finish the pending Undo before restoring.')
      const completion = loadPendingCompletion()
      if (completion.status === 'invalid') throw new Error(completion.message)
      if (completion.status === 'ok') throw new Error('Finish saving the pending solve before restoring.')
    }
    setError(null)
    const transfer = startTransfer()
    try {
      if (!transport?.isConnected()) {
        setConnected(false)
        setBackups([])
        setBackupListAvailable(false)
        throw new Error('Connect Google Drive again to restore a backup.')
      }
      checkReady()
      const revision = await repository.noteRevision()
      if (revision !== review.revision) {
        throw new Error('Local data changed after the restore was reviewed. Review the backup again to replace it.')
      }
      const kept = downloadRef.current
      let opened = kept?.fileId === backup.fileId && kept.sha256 === backup.sha256 ? kept.opened : null
      if (!opened) {
        showStep('download')
        const intact = repository.storedDataIntact().catch(() => false)
        const downloaded = await downloadFullBackup(transport, backup, {
          ...transfer, onDownloaded: () => showStep('open'),
        })
        if (!downloaded.ok) throw new Error(downloaded.error)
        opened = downloaded.backup
        downloadRef.current = { fileId: backup.fileId, sha256: backup.sha256, opened }
        // The switch checks this again. Failing here saves writing a whole copy.
        if (!(await intact)) {
          throw new Error('The saved data changed outside this page, so nothing was replaced. Reload CubeLab, then try again.')
        }
      }
      const incoming = opened
      let merged: ReturnType<typeof mergeBackupData> | null = null
      if (mergeOnRestoreRef.current) {
        const localSettings = repository.settingsSnapshot()
        const localTraining = repository.readTrainingLoad()
        merged = mergeBackupData({
          primary: {
            sessions: repository.getSessionsData(),
            settings: localSettings.ok ? localSettings.settings : incoming.settings,
            ...(localTraining.ok ? { training: localTraining.data } : {}),
            matches: repository.getMatchesData(),
          },
          incoming: {
            sessions: incoming.sessions,
            settings: incoming.settings,
            training: incoming.training,
            matches: incoming.matches,
          },
          includeDeleted: true,
          now: Date.now(),
          editorId: getLocalDeviceId(),
        })
      }
      const shouldMerge = merged !== null && merged.report.hasOverlap && merged.report.hasIncomingAdditions
      showStep('replace')
      const replaced = await runWithDriveWriteLock(() => exclusiveActivity(async () => {
        checkReady()
        return repository.replacePortableData(
          shouldMerge && merged
            ? {
                sessions: merged.data.sessions,
                ...(merged.data.training ? { training: merged.data.training } : {}),
                ...(merged.data.matches ? { matches: merged.data.matches } : {}),
              }
            : incoming,
          revision,
          {
            ...(shouldMerge ? { keepSchedule: true } : {}),
            signal: transfer.signal,
            onProgress: fraction => transfer.onProgress(fraction, 1),
            beforeActivate: () => {
              checkReady()
              setCancellable(false)
            },
          },
        )
      }, () => { throw Error(BUSY_MESSAGE) }))
      if (!replaced.ok) throw new Error(replaced.error)
      downloadRef.current = null
      let presentationSaved = true
      if (shouldMerge) {
        setSchedule(loadBackupSchedule())
        autoAttemptPending.current = null
      } else {
        clearMatchDeletionTombstones()
        presentationSaved = applyPresentation(opened.presentation)
        setSchedule(loadBackupSchedule())
        autoAttemptPending.current = null
        resetPersonalBests()
      }
      onAdopted({
        sessions: replaced.sessions,
        settings: replaced.settings,
        training: replaced.training,
        trainingRaw: replaced.trainingRaw,
        matches: replaced.matches,
      })
      const next = { ...loadFullBackupStatus(), lastRestoreAt: Date.now() }
      saveFullBackupStatus(next)
      if (shouldMerge) {
        noteDataReplaced(null)
      } else {
        noteDataReplaced({
          backupId: backup.backupId, createdAt: backup.createdTime, deviceLabel: backup.deviceLabel, revision: replaced.revision,
        })
      }
      setStatus(next)
      const restoredMessage = shouldMerge && merged
        ? (replaced.cleanupWarning ?? formatMergeSummary(merged.report))
        : presentationSaved
          ? (replaced.cleanupWarning ?? 'Backup restored.')
          : 'History was restored. Some display preferences could not be saved on this browser.'
      setMessage(restoredMessage)
      onNotify(restoredMessage)
      return replaced.sessions
    } catch (caught) {
      if (transfer.signal.aborted) {
        setMessage('Restore cancelled. Local data was not changed.')
        return
      }
      setRestoreRetry(backup)
      setError(
        caught instanceof Error
          ? caught.message
          : 'The backup could not be restored. Reload CubeLab before changing local data.',
      )
      setMessage(null)
    } finally {
      deferDueAutomaticBackup()
      endOperation()
    }
  }, [beginOperation, clearRestoreReview, deferDueAutomaticBackup, endOperation, onAdopted, onNotify, showStep, startTransfer, timerStatusRef, transport])

  const setScheduleMode = useCallback((mode: BackupScheduleMode) => {
    const repo = getApplicationRepository()
    if (repo) {
      void repo.changeSchedule(store => setBackupScheduleMode(mode, store)).then(setSchedule)
        .catch(() => setError('The automatic backup schedule could not be saved.'))
    } else setSchedule(setBackupScheduleMode(mode))
    autoAttemptPending.current = null
  }, [])

  useEffect(() => {
    const refresh = () => {
      setSchedule(loadBackupSchedule())
      setPersonalBests(loadPersonalBestBackup())
    }
    const refreshCurrent = () => setCurrentBackup(loadCurrentBackup())
    window.addEventListener(BACKUP_SCHEDULE_EVENT, refresh)
    window.addEventListener(CURRENT_BACKUP_EVENT, refreshCurrent)
    const stored = (event: StorageEvent) => {
      if (event.key === CURRENT_BACKUP_KEY) refreshCurrent()
      if (event.key === BACKUP_SCHEDULE_KEY || event.key === PERSONAL_BEST_BACKUP_KEY) refresh()
    }
    window.addEventListener('storage', stored)
    return () => {
      window.removeEventListener('storage', stored)
      window.removeEventListener(BACKUP_SCHEDULE_EVENT, refresh)
      window.removeEventListener(CURRENT_BACKUP_EVENT, refreshCurrent)
    }
  }, [])

  const mayOpenWindow = useCallback(() => {
    const state = signIn.current
    return state.expired && maySignInNow({
      now: performance.now(),
      visible: document.visibilityState === 'visible',
      online: navigator.onLine,
      occupied: timerStatusRef.current !== 'idle' || timingActive() || modalOpenRef.current ||
        lockRef.current || reviewRef.current !== null || blockedReasonRef.current() !== null,
      loadedAt: state.loadedAt ?? -Infinity,
      used: state.used,
      signedIn: state.signedIn,
    })
  }, [timerStatusRef])

  /**
   * Asks Google for a new token for the remembered account. It never offers a
   * restore and does not hold the operation guard, so Settings and the backup
   * dialog stay usable while Google's window is open.
   */
  const renew = useCallback(async (release: (() => void) | null) => {
    const state = signIn.current
    if (!transport) return
    state.active = true
    try {
      await transport.connect(release ? {
        mayOpen: () => {
          state.asked = mayOpenWindow()
          return state.asked
        },
        onBlocked: () => {
          release()
          setSignInNotice({ reason: 'blocked', message: BLOCKED_MESSAGE })
        },
      } : undefined)
      // Connect and Back up now joined this request and hold the guard themselves.
      if (!lockRef.current) setNeedsRecovery(true)
      setConnected(true)
      setError(null)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Google Drive could not be connected.'
      const reason = driveSignInReason(caught)
      setRemembered(transport.hasRememberedConnection?.() ?? false)
      if (reason === 'blocked' || reason === 'account') {
        setSignInNotice({ reason, message: reason === 'blocked' ? BLOCKED_MESSAGE : message })
      } else {
        setSignInNotice(null)
        if (reason === 'unreachable') {
          state.unreachableAt = performance.now()
          state.expired = false
          state.asked = false
        } else if (reason === 'skipped') state.asked = false
        if (reason !== 'skipped') setError(message)
      }
    } finally {
      state.active = false
      release?.()
    }
  }, [mayOpenWindow, transport])

  const openWindowIfDue = useCallback(async () => {
    const state = signIn.current
    if (transport?.usesRedirectSignIn?.()) {
      if (
        state.active ||
        state.asked ||
        !state.expired ||
        !navigator.onLine ||
        document.visibilityState !== 'visible' ||
        !transport.hasRememberedConnection?.() ||
        transport.isConnected()
      ) {
        return
      }
      if (!hasAttemptedAutoRedirect() && mayOpenWindow()) {
        state.active = true
        const release = await tryHold(SIGN_IN_LOCK)
        if (!release) {
          state.active = false
          return
        }
        try {
          if (transport.isConnected() || !transport.hasRememberedConnection?.()) return
          if (mayOpenWindow() && markAutoRedirectAttempted()) {
            state.asked = true
            setError(null)
            setMessage('Redirecting to Google…')
            try {
              transport.startRedirectConnect?.({
                intent: 'renew',
                newConnection: false,
              })
            } catch (caught) {
              setMessage(null)
              setError(caught instanceof Error ? caught.message : 'Google Drive could not be connected.')
              setSignInNotice({ reason: 'redirect', message: REDIRECT_SIGN_IN_MESSAGE })
            }
            return
          }
        } finally {
          state.active = false
          release()
        }
      }
      const pastLoadWindow = performance.now() - (state.loadedAt ?? -Infinity) >= SIGN_IN_LOAD_MS
      if (hasAttemptedAutoRedirect() || state.used || state.signedIn || pastLoadWindow) {
        state.asked = true
        setSignInNotice({ reason: 'redirect', message: REDIRECT_SIGN_IN_MESSAGE })
      }
      return
    }
    if (state.active || state.asked || !transport?.hasRememberedConnection?.() || transport.isConnected() || !mayOpenWindow()) return
    state.active = true
    const release = await tryHold(SIGN_IN_LOCK)
    // Another tab is signed in or already asking.
    if (!release) state.active = false
    else await renew(release)
  }, [mayOpenWindow, renew, transport])

  /** The Sign in button. Runs without waiting first, so the click still allows a window. */
  const signInNow = useCallback(() => {
    if (!transport || lockRef.current || reviewRef.current) return
    if (!transport.hasRememberedConnection?.()) {
      setSignInNotice(null)
      setRemembered(false)
      return
    }
    if (transport.usesRedirectSignIn?.()) {
      if (timerStatusRef.current !== 'idle') {
        setError('Wait for the timer to return to idle.')
        return
      }
      const blocked = blockedReasonRef.current()
      if (blocked) {
        setError(blocked)
        return
      }
      setError(null)
      setMessage('Redirecting to Google…')
      try {
        transport.startRedirectConnect?.({
          intent: 'renew',
          newConnection: false,
          prompt: signInNotice?.reason === 'account' ? 'select_account' : undefined,
        })
      } catch (caught) {
        setMessage(null)
        setError(caught instanceof Error ? caught.message : 'Google Drive could not be connected.')
      }
      return
    }
    if (signIn.current.active) void transport.connect().catch(() => { /* The waiting request reports it. */ })
    else {
      signIn.current.asked = true
      void renew(null)
    }
  }, [renew, signInNotice, timerStatusRef, transport])

  const dismissSignInNotice = useCallback(() => setSignInNotice(null), [])

  useEffect(() => {
    const state = signIn.current
    const note = (event: Event) => { if (isSignInInput(event)) state.used = true }
    state.loadedAt ??= performance.now()
    window.addEventListener('keydown', note, true)
    window.addEventListener('pointerdown', note, true)
    return () => {
      window.removeEventListener('keydown', note, true)
      window.removeEventListener('pointerdown', note, true)
    }
  }, [])

  // Other tabs do not open Google's window while this one is signed in.
  useEffect(() => {
    if (!connected) return
    clearAutoRedirectAttempted()
    Object.assign(signIn.current, { expired: false, asked: false, unreachableAt: null, signedIn: true })
    setSignInNotice(null)
    return holdShared(SIGN_IN_LOCK)
  }, [connected])

  // Poll expiry. After it, check the saved token once, then ask Google if the page has just loaded.
  useEffect(() => {
    const check = () => {
      if (lockRef.current || reviewRef.current) return
      const valid = transport?.isConnected() ?? false
      setConnected(valid)
      // Another tab can disconnect or remember an account.
      const known = transport?.hasRememberedConnection?.() ?? false
      setRemembered(known)
      if (valid) reconnectAttempted.current = false
      else {
        setBackups(previous => previous.length ? [] : previous)
        setBackupListAvailable(false)
        if (known) void openWindowIfDue()
        else setSignInNotice(null)
      }
    }
    const retry = () => {
      const state = signIn.current
      if (state.unreachableAt === null || modalOpenRef.current) return
      state.unreachableAt = null
      reconnectAttempted.current = false
      setRetryCount(count => count + 1)
    }
    const focus = () => {
      check()
      const { unreachableAt } = signIn.current
      if (unreachableAt !== null && performance.now() - unreachableAt >= 60_000) retry()
    }
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      if (transport?.usesRedirectSignIn?.() && !transport.isConnected() && transport.hasRememberedConnection?.()) {
        setMessage(null)
        if (hasAttemptedAutoRedirect()) {
          setSignInNotice(previous => previous ?? { reason: 'redirect', message: REDIRECT_SIGN_IN_MESSAGE })
        }
      }
      check()
    }
    check()
    const timer = window.setInterval(check, 5000)
    window.addEventListener('focus', focus)
    window.addEventListener('online', retry)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', focus)
      window.removeEventListener('online', retry)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [openWindowIfDue, transport])

  useEffect(() => {
    if (
      !transport?.hasPendingRedirectSignIn?.() ||
      !transport.completeRedirectSignIn ||
      busy ||
      reviewRef.current ||
      timerStatus !== 'idle' ||
      !beginOperation()
    ) {
      return
    }
    reconnectAttempted.current = true
    signIn.current.asked = true
    setReconnecting(true)
    setError(null)
    setMessage('Connecting…')
    void (async () => {
      try {
        const completed = await transport.completeRedirectSignIn!()
        if (!completed) {
          setMessage(null)
          return
        }
        setRemembered(transport.hasRememberedConnection?.() ?? false)
        setConnected(true)
        setSignInNotice(null)
        setMessage(null)
        if (completed.intent === 'connect' && completed.newConnection) {
          offerAfterConnect.current = true
        } else {
          offerAfterConnect.current = false
        }
        let recoveryStatus: Awaited<ReturnType<typeof recoverInflight>>
        try {
          recoveryStatus = await recoverInflight()
        } finally {
          if (completed.intent === 'connect-no-offer') deferDueAutomaticBackup()
        }
        const listed = await readBackups()
        if (completed.intent === 'connect') offerFromListing(listed)
        if (
          completed.intent === 'backup' &&
          recoveryStatus !== 'invalid' &&
          recoveryStatus !== 'error'
        ) {
          setPendingRedirectBackup(true)
        }
      } catch (caught) {
        setConnected(transport.isConnected())
        setRemembered(transport.hasRememberedConnection?.() ?? false)
        setBackups([])
        setBackupListAvailable(false)
        const errorMessage = caught instanceof Error ? caught.message : 'Google Drive could not be connected.'
        const reason = driveSignInReason(caught)
        if (reason === 'account') {
          setSignInNotice({ reason: 'account', message: errorMessage })
        } else {
          setSignInNotice(null)
          if (reason === 'unreachable') {
            signIn.current.unreachableAt = performance.now()
            signIn.current.expired = false
            signIn.current.asked = false
          } else if (reason === 'skipped') {
            signIn.current.asked = false
          }
          if (reason !== 'skipped') setError(errorMessage)
        }
        setMessage(null)
      } finally {
        setReconnecting(false)
        endOperation()
      }
    })()
  }, [
    beginOperation,
    busy,
    deferDueAutomaticBackup,
    endOperation,
    offerFromListing,
    readBackups,
    recoverInflight,
    timerStatus,
    transport,
  ])

  useEffect(() => {
    if (!pendingRedirectBackup || !connected || busy || reviewRef.current || timerStatus !== 'idle' || idleBlocked) return
    setPendingRedirectBackup(false)
    void backupNow()
  }, [backupNow, busy, connected, idleBlocked, pendingRedirectBackup, timerStatus])

  useEffect(() => {
    if (!transport?.reconnect || transport.hasPendingRedirectSignIn?.() || !remembered || connected || busy || reconnectAttempted.current || signIn.current.active ||
        timerStatus !== 'idle' || idleBlocked || reviewRef.current || offerAfterConnect.current || !beginOperation()) return
    reconnectAttempted.current = true
    setReconnecting(true)
    setError(null)
    setMessage('Reconnecting Google Drive…')
    void (async () => {
      try {
        await transport.reconnect!()
        setConnected(true)
        setMessage(null)
        // Renewal is not a new connection offer. Never restore automatically.
        await recoverInflight()
        await readBackups()
      } catch (caught) {
        const reason = driveSignInReason(caught)
        if (reason === 'unreachable') {
          signIn.current.unreachableAt = performance.now()
          setError('Google Drive could not be reached. CubeLab will try again when you are back online or return to this window.')
        } else {
          signIn.current.expired = reason === 'expired'
          setError('Google Drive needs authorization. Connect again to resume backups.')
        }
        setMessage(null)
      } finally {
        setReconnecting(false)
        endOperation()
      }
      void openWindowIfDue()
    })()
  }, [transport, remembered, connected, busy, retryCount, timerStatus, idleBlocked, beginOperation, endOperation, openWindowIfDue, recoverInflight, readBackups])

  useEffect(() => {
    if (!needsRecovery || !connected || busy || timerStatus !== 'idle' || idleBlocked || reviewRef.current || !beginOperation()) return
    setNeedsRecovery(false)
    void (async () => {
      try {
        await recoverInflight()
        await readBackups()
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : 'Google Drive backups could not be listed.')
      } finally {
        endOperation()
      }
    })()
  }, [needsRecovery, connected, busy, timerStatus, idleBlocked, beginOperation, endOperation, recoverInflight, readBackups])

  // Read when the idle wait ends, so an unrelated render does not restart it.
  const backupNowRef = useRef(backupNow)
  useLayoutEffect(() => { backupNowRef.current = backupNow }, [backupNow])

  useEffect(() => {
    if (!schedule.sealing && schedule.pending === 0) autoAttemptPending.current = null
    if (!connected || needsRecovery || busy || lockRef.current || restoreRequest || reviewRef.current || offerAfterConnect.current || timerStatus !== 'idle' || idleBlocked) return
    if (!transport?.isConnected()) return
    const countDue = automaticBackupDue(schedule) && autoAttemptPending.current !== schedule.pending
    const bestDue = personalBestBackupDue(personalBests) && bestAttempt.current !== personalBests.solves
    if (!countDue && !bestDue) return
    const idle = window.setTimeout(() => {
      autoAttemptPending.current = schedule.pending
      bestAttempt.current = personalBests.solves
      void backupNowRef.current({ automatic: true })
    }, AUTOMATIC_BACKUP_IDLE_MS)
    return () => window.clearTimeout(idle)
  }, [busy, connected, idleBlocked, needsRecovery, personalBests, restoreRequest, schedule, timerStatus, transport])

  return {
    configured,
    connected,
    busy,
    backingUp,
    reconnecting,
    remembered,
    error,
    message,
    progress,
    cancellable,
    cancelTransfer,
    restoreRetry,
    retryable,
    backups,
    backupListAvailable,
    restoreRequest,
    status,
    currentBackup,
    waitingSeal,
    inflightInvalid,
    signInNotice,
    signInNow,
    dismissSignInNotice,
    schedule,
    setScheduleMode,
    personalBestBackup: personalBests.enabled,
    setPersonalBestBackup,
    connect,
    disconnect,
    backupNow,
    renamingId,
    renameBackup,
    discardUnfinished,
    requestRestore,
    confirmRestore,
    cancelRestore,
    refresh,
  }
}
