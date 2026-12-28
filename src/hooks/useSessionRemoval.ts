import { useCallback, useMemo, useState } from 'react'
import { isCompetitionSession } from '../lib/competition'
import { BUSY_MESSAGE, exclusiveActivity } from '../lib/repository/tabLocks'
import { whenSettled } from '../lib/whenSettled'
import type { TimerPhase } from '../timer/machine'
import type { Session } from '../types'
import type { useLocalDeletions } from './useLocalDeletions'
import type { UseSessionsResult } from './useSessions'
import type { UseToastResult } from './useToast'

interface SessionRemovalOptions extends Pick<
  UseSessionsResult,
  'activeSession' | 'sessions' | 'clearSolves' | 'resetAllSolveData' | 'deleteSession' | 'deleteAllSessions' | 'convertSessionToPractice'
> {
  deletions: ReturnType<typeof useLocalDeletions>
  storageHealthy: boolean
  timerStatus: TimerPhase
  setSettingsOpen: (open: boolean) => void
  setSessionSettingsOpen: (open: boolean) => void
  showToast: UseToastResult['showToast']
}

/**
 * Clearing, resetting, deleting and converting sessions. Every removal saves
 * its deletion records first, and changes nothing when they cannot be saved.
 */
export function useSessionRemoval({
  activeSession,
  sessions,
  clearSolves,
  resetAllSolveData,
  deleteSession,
  deleteAllSessions,
  convertSessionToPractice,
  deletions,
  storageHealthy,
  timerStatus,
  setSettingsOpen,
  setSessionSettingsOpen,
  showToast,
}: SessionRemovalOptions) {
  const [clearOpen, setClearOpen] = useState(false)
  const [resetAllOpen, setResetAllOpen] = useState(false)
  const [deleteAllOpen, setDeleteAllOpen] = useState(false)
  const [sessionToDelete, setSessionToDelete] = useState<Session | null>(null)
  const [convertToPracticeOpen, setConvertToPracticeOpen] = useState(false)
  const solves = activeSession.solves

  const requestClear = useCallback(() => {
    if (timerStatus === 'idle' && solves.length > 0) {
      setClearOpen(true)
    }
  }, [solves.length, timerStatus])

  const confirmClear = useCallback(() => exclusiveActivity(async () => {
    const removed = activeSession.solves.map((solve) => ({
      id: solve.id,
      sessionId: activeSession.id,
    }))
    if (removed.length === 0) {
      setClearOpen(false)
      setSessionSettingsOpen(false)
      return
    }
    // One checked batch write is the deletion-intent boundary. If it fails,
    // leave the collection and every solve untouched.
    if (!deletions.recordSolveDeletions(removed)) {
      showToast({
        message:
          'Session clear blocked: deletion records could not be saved. Nothing was removed.',
      })
      return
    }
    // The deletion intent is durable now. Do not publish or announce an empty
    // collection unless that collection also reached storage.
    await Promise.resolve(clearSolves()).then((cleared) => {
      setClearOpen(false)
      setSessionSettingsOpen(false)
      if (!cleared) {
        showToast({
          message:
            'Session clear could not be saved. Deletion records are saved; retry after storage recovers.',
        })
        return
      }
      showToast({ message: 'Session cleared' })
    })
  }, () => { showToast({ message: BUSY_MESSAGE }) }), [
    activeSession.id,
    activeSession.solves,
    clearSolves,
    showToast,
    deletions,
    setSessionSettingsOpen,
  ])

  const resetAllDisabledReason = useMemo(() => {
    if (!storageHealthy) {
      return 'Reset is blocked because browser storage is unavailable. Start a backup first or restore storage access.'
    }
    if (timerStatus !== 'idle') {
      return 'Reset is blocked while the timer is active. Finish or cancel the current attempt first.'
    }
    return null
  }, [storageHealthy, timerStatus])

  const deleteAllSessionsDisabledReason = useMemo(() => {
    if (!storageHealthy) {
      return 'Deleting all sessions is blocked because browser storage is unavailable. Start a backup first or restore storage access.'
    }
    if (timerStatus !== 'idle') {
      return 'Deleting all sessions is blocked while the timer is active. Finish or cancel the current attempt first.'
    }
    return null
  }, [storageHealthy, timerStatus])

  const openResetAll = useCallback(() => {
    if (timerStatus !== 'idle') return
    setSettingsOpen(false)
    setResetAllOpen(true)
  }, [setSettingsOpen, timerStatus])

  const confirmResetAll = useCallback(() => exclusiveActivity(async () => {
    if (timerStatus !== 'idle') {
      setResetAllOpen(false)
      showToast({
        message: 'Reset blocked: finish or cancel the current timer attempt first.',
      })
      return
    }
    if (!storageHealthy) {
      setResetAllOpen(false)
      showToast({
        message:
          'Reset blocked: browser storage is unavailable, so deletion records cannot be saved safely.',
      })
      return
    }
    const removed = sessions.flatMap((session) =>
      session.solves.map((solve) => ({
        id: solve.id,
        sessionId: session.id,
      })),
    )
    if (removed.length === 0) {
      setResetAllOpen(false)
      return
    }

    // Delete intent becomes durable before solve data is cleared. Even if the
    // app closes immediately, a later merge cannot resurrect these solves.
    if (!deletions.recordSolveDeletions(removed)) {
      setResetAllOpen(false)
      showToast({
        message:
          'Reset blocked: deletion records could not be saved. No solves were removed.',
      })
      return
    }

    await Promise.resolve(resetAllSolveData()).then((result) => {
    setResetAllOpen(false)
    if (!result.ok) {
      const revoked = deletions.restoreDeletions(
        removed.map(({ id }) => ({ kind: 'solve' as const, id })),
      )
      showToast({
        message: revoked
          ? 'Solve data could not be saved after the reset. Nothing was removed; retry after storage recovers.'
          : 'Solve data could not be saved and the deletion records could not be revoked. Retry after storage recovers.',
      })
      return
    }

    showToast({ message: 'All solves reset locally.' })
    })
  }, () => { showToast({ message: BUSY_MESSAGE }) }), [
    deletions,
    resetAllSolveData,
    sessions,
    showToast,
    storageHealthy,
    timerStatus,
  ])

  const openDeleteAll = useCallback(() => {
    if (timerStatus !== 'idle') return
    setSettingsOpen(false)
    setDeleteAllOpen(true)
  }, [setSettingsOpen, timerStatus])

  const confirmDeleteAllSessions = useCallback(() => exclusiveActivity(async () => {
    if (timerStatus !== 'idle') {
      setDeleteAllOpen(false)
      showToast({
        message:
          'Delete all sessions blocked: finish or cancel the current timer attempt first.',
      })
      return
    }
    if (!storageHealthy) {
      setDeleteAllOpen(false)
      showToast({
        message:
          'Delete all sessions blocked: browser storage is unavailable, so deletion records cannot be saved safely.',
      })
      return
    }
    if (!deletions.recordAllSessionDeletions(sessions)) {
      setDeleteAllOpen(false)
      showToast({
        message:
          'Delete all sessions blocked: deletion records could not be saved. Nothing was removed.',
      })
      return
    }

    await Promise.resolve(deleteAllSessions()).then((deleted) => {
    if (!deleted) {
      setDeleteAllOpen(false)
      const revoked = deletions.restoreDeletions(
        sessions.map((session) => ({
          kind: 'session' as const,
          id: session.id,
          knownSolveIds: session.solves.map((solve) => solve.id),
        })),
      )
      showToast({
        message: revoked
          ? 'Sessions could not be saved after deletion. Nothing was removed; retry after storage recovers.'
          : 'Sessions could not be saved and the deletion records could not be revoked. Retry after storage recovers.',
      })
      return
    }

    setDeleteAllOpen(false)
    setSessionSettingsOpen(false)
    showToast({ message: 'All sessions deleted locally. Session 1 is ready.' })
    })
  }, () => { showToast({ message: BUSY_MESSAGE }) }), [
    deleteAllSessions,
    deletions,
    sessions,
    setSessionSettingsOpen,
    showToast,
    storageHealthy,
    timerStatus,
  ])

  const requestDeleteSession = useCallback(() => {
    if (timerStatus !== 'idle' || sessions.length <= 1) return
    setSessionToDelete(activeSession)
  }, [activeSession, sessions.length, timerStatus])

  const requestConvertToPractice = useCallback(() => {
    if (timerStatus !== 'idle' || !isCompetitionSession(activeSession)) return
    setSessionSettingsOpen(false)
    setConvertToPracticeOpen(true)
  }, [activeSession, setSessionSettingsOpen, timerStatus])

  const confirmConvertToPractice = useCallback(() => {
    setConvertToPracticeOpen(false)
    if (!isCompetitionSession(activeSession)) return
    whenSettled(convertSessionToPractice(activeSession.id), (converted) => {
      if (!converted) {
        showToast({
          message:
            'Conversion could not be saved. The session is still a competition.',
        })
        return
      }
      showToast({
        message: `Converted “${activeSession.name}” to practice. Rounds were flattened.`,
      })
    })
  }, [activeSession, convertSessionToPractice, showToast])

  const confirmDeleteSession = useCallback(() => exclusiveActivity(async () => {
    if (!sessionToDelete) return
    if (!deletions.recordSessionDeletion(sessionToDelete)) {
      setSessionToDelete(null)
      setSessionSettingsOpen(false)
      showToast({
        message:
          'Session deletion blocked: deletion records could not be saved. Nothing was removed.',
      })
      return
    }
    const sessionId = sessionToDelete.id
    const solveIds = sessionToDelete.solves.map((solve) => solve.id)
    await Promise.resolve(deleteSession(sessionId)).then((deleted) => {
    setSessionToDelete(null)
    setSessionSettingsOpen(false)
    if (deleted) {
      showToast({ message: 'Session deleted' })
      return
    }
    // The collection write failed. Revoke the durable deletion intent written
    // above so a later sync cannot delete a session the UI kept.
    const revoked = deletions.restoreDeletion(
      'session',
      sessionId,
      solveIds,
    )
    showToast({
      message: revoked
        ? 'Session deletion failed. Nothing was removed.'
        : 'Session deletion failed and its deletion record could not be revoked. Retry after storage recovers.',
    })
    })
  }, () => { showToast({ message: BUSY_MESSAGE }) }), [deleteSession, deletions, sessionToDelete, setSessionSettingsOpen, showToast])

  const cancel = useCallback(() => {
    setClearOpen(false)
    setResetAllOpen(false)
    setDeleteAllOpen(false)
    setSessionToDelete(null)
    setConvertToPracticeOpen(false)
  }, [])

  return {
    clearOpen,
    requestClear,
    confirmClear,
    resetAllOpen,
    resetAllDisabledReason,
    openResetAll,
    confirmResetAll,
    deleteAllOpen,
    deleteAllSessionsDisabledReason,
    openDeleteAll,
    confirmDeleteAllSessions,
    sessionToDelete,
    requestDeleteSession,
    confirmDeleteSession,
    convertToPracticeOpen,
    requestConvertToPractice,
    confirmConvertToPractice,
    /** One of the confirmations above is showing. */
    confirming: clearOpen || resetAllOpen || deleteAllOpen || sessionToDelete !== null || convertToPracticeOpen,
    cancel,
  }
}
