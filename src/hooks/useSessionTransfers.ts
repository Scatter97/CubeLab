import { useCallback, useRef, useState } from 'react'
import { BUSY_MESSAGE, exclusiveActivity } from '../lib/repository/tabLocks'
import { getSessionMergeError } from '../lib/sessions'
import type { TimerPhase } from '../timer/machine'
import type { CompetitionFormat, SessionsData } from '../types'
import type { UseSessionsResult } from './useSessions'
import type { UseToastResult } from './useToast'

interface SessionTransferOptions extends Pick<UseSessionsResult, 'activeSession' | 'mergeSessions' | 'splitSession'> {
  sessionsData: SessionsData
  storageHealthy: boolean
  timerStatus: TimerPhase
  setSessionSettingsOpen: (open: boolean) => void
  showToast: UseToastResult['showToast']
}

/** The Merge and Split session dialogs, and the checks before either saves. */
export function useSessionTransfers({
  activeSession,
  mergeSessions,
  splitSession,
  sessionsData,
  storageHealthy,
  timerStatus,
  setSessionSettingsOpen,
  showToast,
}: SessionTransferOptions) {
  const { sessions } = sessionsData
  const [mergeSessionsOpen, setMergeSessionsOpen] = useState(false)
  const [mergeInitialTargetId, setMergeInitialTargetId] = useState<
    string | null
  >(null)
  const [mergeOpenedFromSettings, setMergeOpenedFromSettings] =
    useState(false)
  const [splitSessionId, setSplitSessionId] = useState<string | null>(null)
  const splitSessionSource = splitSessionId
    ? sessions.find((session) => session.id === splitSessionId) ?? null
    : null

  const splitFromSettingsRef = useRef(false)
  const restoreSessionSelectorFocus = useCallback(() => {
    const focusSelector = () => {
      document
        .querySelector<HTMLElement>('[data-testid="session-select"]')
        ?.focus()
    }
    // IndexedDB publish and dialog removal are separate turns. WebKit applies
    // the modal dialog's own focus restoration in a task after close(). Wait
    // until that modal is gone, then focus on the next frame so the session
    // button wins. The target is unchanged.
    const restore = (attempt: number) => {
      if (document.querySelector('dialog[open]') && attempt < 30) {
        window.setTimeout(() => restore(attempt + 1), 0)
        return
      }
      window.requestAnimationFrame(focusSelector)
    }
    window.setTimeout(() => restore(0), 0)
  }, [])

  const closeMerge = useCallback(() => {
    const fromSettings = mergeOpenedFromSettings
    setMergeOpenedFromSettings(false)
    setMergeSessionsOpen(false)
    setMergeInitialTargetId(null)
    if (fromSettings) restoreSessionSelectorFocus()
  }, [mergeOpenedFromSettings, restoreSessionSelectorFocus])

  const closeSplit = useCallback(() => {
    const fromSettings = splitFromSettingsRef.current
    splitFromSettingsRef.current = false
    setSplitSessionId(null)
    if (fromSettings) restoreSessionSelectorFocus()
  }, [restoreSessionSelectorFocus])

  const openMerge = useCallback(() => {
    if (timerStatus !== 'idle') return
    setSessionSettingsOpen(false)
    setMergeInitialTargetId(activeSession.id)
    setMergeOpenedFromSettings(true)
    setMergeSessionsOpen(true)
  }, [activeSession.id, setSessionSettingsOpen, timerStatus])

  const openSplit = useCallback(() => {
    if (timerStatus !== 'idle' || activeSession.solves.length === 0) return
    setSessionSettingsOpen(false)
    splitFromSettingsRef.current = true
    setSplitSessionId(activeSession.id)
  }, [activeSession.id, activeSession.solves.length, setSessionSettingsOpen, timerStatus])

  const merge = useCallback(
    (sourceIds: readonly string[], targetId: string): boolean | Promise<boolean> => {
      if (timerStatus !== 'idle') {
        showToast({
          message:
            'Merge blocked: finish or cancel the current timer attempt first.',
        })
        return false
      }
      if (!storageHealthy) {
        showToast({
          message:
            'Merge blocked: browser storage is unavailable. Nothing was changed.',
        })
        return false
      }
      const validationError = getSessionMergeError(
        sessionsData,
        targetId,
        sourceIds,
      )
      if (validationError) {
        showToast({ message: `Merge blocked: ${validationError}` })
        return false
      }

      const targetName =
        sessions.find((session) => session.id === targetId)?.name ?? 'session'
      const uniqueSources = [...new Set(sourceIds)]
      const merged = exclusiveActivity(async () => mergeSessions(targetId, uniqueSources), () => {
        showToast({ message: BUSY_MESSAGE })
        return false
      })
      return merged.then((ok) => {
        if (!ok) {
          showToast({ message: 'Merge could not be saved. Nothing was removed.' })
          return false
        }
        showToast({
          message: `Merged ${uniqueSources.length === 1 ? '1 session' : `${uniqueSources.length} sessions`} into “${targetName}”`,
        })
        return true
      })
    },
    [mergeSessions, sessions, sessionsData, showToast, storageHealthy, timerStatus],
  )

  const split = useCallback(
    (
      sessionId: string,
      name: string,
      solveIds: readonly string[],
      competitionFormat?: CompetitionFormat,
    ): string | null | Promise<string | null> => {
      if (timerStatus !== 'idle') {
        showToast({
          message:
            'Split blocked: finish or cancel the current timer attempt first.',
        })
        return null
      }
      if (!storageHealthy) {
        showToast({
          message:
            'Split blocked: browser storage is unavailable. Nothing was changed.',
        })
        return null
      }
      const newSessionId = exclusiveActivity(async () => splitSession(
        sessionId,
        name,
        solveIds,
        competitionFormat,
      ), () => {
        showToast({ message: BUSY_MESSAGE })
        return null
      })
      const finishSplit = (createdId: string | null) => {
        if (!createdId) {
          showToast({
            message: 'Split could not be saved. Nothing was moved.',
          })
          return null
        }
        showToast({
          message: `Moved ${solveIds.length === 1 ? '1 solve' : `${solveIds.length} solves`} to “${name.trim()}”`,
        })
        return createdId
      }
      return newSessionId.then(finishSplit)
    },
    [showToast, splitSession, storageHealthy, timerStatus],
  )

  return {
    mergeOpen: mergeSessionsOpen,
    mergeInitialTargetId,
    openMerge,
    closeMerge,
    merge,
    /** The session being split, or null when that dialog is closed. */
    splitSource: splitSessionSource,
    openSplit,
    closeSplit,
    split,
  }
}
