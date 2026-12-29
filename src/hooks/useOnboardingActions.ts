import { useCallback, type Dispatch, type RefObject, type SetStateAction } from 'react'
import type { Backup } from '../lib/backup'
import {
  clearOnboardingDraft,
  markOnboardingDecision,
  type OnboardingDraft,
  type OnboardingMode,
} from '../lib/onboarding'
import { appendSessionsInOrder, isUntouchedDefaultSession } from '../lib/sessions'
import { requestStoragePersistence } from '../lib/storagePersistence'
import type { TimerPhase } from '../timer/machine'
import type { SessionsData, Settings } from '../types'
import type { DurableReplacementPlan } from './useDurableReplacement'

export interface OnboardingState {
  mode: OnboardingMode
  draft?: OnboardingDraft
}

interface OnboardingActionOptions {
  onboardingRef: RefObject<OnboardingState | null>
  setOnboarding: Dispatch<SetStateAction<OnboardingState | null>>
  commitDurableReplacement: (plan: DurableReplacementPlan) => Promise<boolean>
  sessionsData: SessionsData
  timerStatusRef: RefObject<TimerPhase>
  setSettingsOpen: (open: boolean) => void
}

/** What the setup screens do: save, import, skip, close and reopen. */
export function useOnboardingActions({
  onboardingRef,
  setOnboarding,
  commitDurableReplacement,
  sessionsData,
  timerStatusRef,
  setSettingsOpen,
}: OnboardingActionOptions) {
  const finishOverlay = useCallback(
    (mode: OnboardingMode) => {
      setOnboarding(null)
      window.requestAnimationFrame(() => {
        window.setTimeout(() => {
          const target =
            mode === 'reopen'
              ? document.querySelector<HTMLElement>(
                  '[data-testid="settings-button"]',
                )
              : document.querySelector<HTMLElement>(
                  '[data-testid="timer-surface"]',
                )
          ;(target ??
            document.querySelector<HTMLElement>(
              '[data-testid="settings-button"]',
            ))?.focus()
        }, 0)
      })
    },
    [setOnboarding],
  )

  const skip = useCallback(() => {
    const mode = onboardingRef.current?.mode ?? 'first-run'
    if (mode === 'first-run') {
      markOnboardingDecision('skipped')
    } else {
      clearOnboardingDraft()
    }
    finishOverlay(mode)
  }, [finishOverlay, onboardingRef])

  const close = useCallback(() => {
    const mode = onboardingRef.current?.mode ?? 'reopen'
    if (mode === 'reopen') clearOnboardingDraft()
    finishOverlay(mode)
  }, [finishOverlay, onboardingRef])

  const finish = useCallback(() => {
    finishOverlay(onboardingRef.current?.mode ?? 'first-run')
  }, [finishOverlay, onboardingRef])

  const markComplete = useCallback(() => {
    markOnboardingDecision('completed')
    void requestStoragePersistence().catch(() => undefined)
  }, [])

  const reopen = useCallback(() => {
    if (timerStatusRef.current !== 'idle') return
    setSettingsOpen(false)
    setOnboarding({ mode: 'reopen' })
  }, [setOnboarding, setSettingsOpen, timerStatusRef])

  const commitSetup = useCallback(
    async (nextSessions: SessionsData, nextSettings: Settings, basedOn: SessionsData) => {
      return commitDurableReplacement({
        kind: 'additive-import',
        sessionsData: nextSessions,
        settingsData: nextSettings,
        basedOn,
        successMessage: 'Setup saved',
        failurePrefix: 'Setup could not be saved',
        onSuccess: () => {},
      })
    },
    [commitDurableReplacement],
  )

  const importBackup = useCallback(
    async (
      backup: Backup,
    ): Promise<
      { ok: true; importedSessionIds: string[] } | { ok: false; error: string }
    > => {
      const imported = backup.sessions.sessions
      if (imported.length === 0) {
        return { ok: false, error: 'No csTimer sessions were found.' }
      }
      const keptSessions = sessionsData.sessions.filter(
        (session) => !isUntouchedDefaultSession(session),
      )
      const base: SessionsData = {
        activeSessionId: imported[0]!.id,
        sessions: [...keptSessions],
        ...(sessionsData.sessionOrder
          ? { sessionOrder: sessionsData.sessionOrder }
          : {}),
        ...(sessionsData.sessionTransfers
          ? { sessionTransfers: sessionsData.sessionTransfers }
          : {}),
      }
      const merged = appendSessionsInOrder(
        base,
        imported,
        undefined,
        'onboarding-import',
      )
      const activeSessionId = merged.sessions.some(
        (session) => session.id === imported[0]!.id,
      )
        ? imported[0]!.id
        : merged.sessions[0]?.id
      if (!activeSessionId) {
        return {
          ok: false,
          error: 'The csTimer import could not determine an active session.',
        }
      }
      const nextSessions = { ...merged, activeSessionId }
      const committed = await commitDurableReplacement({
        kind: 'additive-import',
        sessionsData: nextSessions,
        basedOn: sessionsData,
        successMessage: 'csTimer sessions imported',
        failurePrefix: 'csTimer import blocked',
        onSuccess: () => {},
      })
      if (!committed) {
        return {
          ok: false,
          error: 'The csTimer import could not be saved. Nothing was imported.',
        }
      }
      return {
        ok: true,
        importedSessionIds: imported.map((session) => session.id),
      }
    },
    [commitDurableReplacement, sessionsData],
  )

  return { skip, close, finish, markComplete, reopen, commitSetup, importBackup }
}
