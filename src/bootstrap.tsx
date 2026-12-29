import { startup } from './lib/repository/tabLocks'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import App from './App'
import { RecoveryCenter, type RecoveryFailureInfo } from './components/RecoveryCenter'
import {
  type SessionsSnapshot,
  type SettingsSnapshot,
} from './lib/storage'
import {
  applyPendingCompletionAtStartup,
  applyPendingCompletionToRepository,
} from './lib/pendingCompletion'
import { migrateCsTimerSessions } from './lib/csTimerMigration'
import { getApplicationRepository } from './lib/repository/authority'
import {
  migrateLocalStorageInto,
  openLocalRepository,
} from './lib/repository/repository'
import { applyPendingEdits } from './lib/pendingEdits'
import { recoverReplacementAtStartup } from './lib/startupRecovery'
import { applyPendingSolveRestoresAtStartup } from './lib/solveRecovery'
import { applyPendingTrainingAttempts } from './lib/training/pendingAttempts'
import { runStartupMigration } from './lib/startupMigration'
import {
  loadOnboardingBootstrap,
  startOnboardingWelcomeDraft,
  type OnboardingBootstrap,
} from './lib/onboarding'

type BootstrapPhase =
  | { kind: 'checking' }
  | { kind: 'blocked'; message: string; failure: RecoveryFailureInfo }
  | {
      kind: 'ready'
      snapshot: SessionsSnapshot
      settingsSnapshot: SettingsSnapshot
      onboarding: OnboardingBootstrap
    }

const SLOW_STARTUP_STATUS_MS = 600

function StartupChecking() {
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), SLOW_STARTUP_STATUS_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return (
    <main
      className="startup-recovery"
      data-testid="startup-checking"
      aria-busy="true"
    >
      {slow ? (
        <p className="startup-checking-status" role="status">
          Loading your saved data…
        </p>
      ) : (
        <span className="sr-only" role="status">
          Opening CubeLab…
        </span>
      )}
    </main>
  )
}

/** `shell` renders the locked Timer layout while startup reads saved data. */
export default function Bootstrap({ shell }: { shell?: ReactNode } = {}) {
  const [phase, setPhase] = useState<BootstrapPhase>({ kind: 'checking' })
  const [busy, setBusy] = useState(false)
  const runningRef = useRef(false)

  const runRecovery = useCallback(async () => {
    if (runningRef.current) return
    runningRef.current = true
    setBusy(true)
    return startup(async () => {
    try {
      const opened = await openLocalRepository()
      if (opened.status === 'blocked') {
        setPhase({
          kind: 'blocked',
          message: opened.message,
          failure: { kind: 'storage', message: opened.message },
        })
        return
      }
      if (opened.status === 'needs-migration') {
        const replacement = await recoverReplacementAtStartup()
        if (replacement.status === 'blocked') {
          setPhase({
            kind: 'blocked',
            message: replacement.message,
            failure: { kind: 'replacement', message: replacement.message },
          })
          return
        }
        // Archive and commit any legacy/older schema before any editable hook or
        // pending-completion replay can normalize it. A failed archive leaves the
        // source bytes untouched.
        const migration = await runStartupMigration()
        if (migration.status === 'blocked') {
          const kind =
            migration.reason === 'archive'
              ? 'archive'
              : migration.reason === 'write'
                ? 'quota'
                : migration.reason === 'journal'
                  ? 'replacement'
                  : migration.reason === 'verification'
                    ? 'migration'
                    : 'storage'
          setPhase({
            kind: 'blocked',
            message: migration.message,
            failure: { kind, message: migration.message },
          })
          return
        }
        const completion = applyPendingCompletionAtStartup()
        if (!completion.ok) {
          setPhase({
            kind: 'blocked',
            message: completion.message,
            failure: { kind: 'pending-completion', message: completion.message },
          })
          return
        }
        const migrated = await migrateLocalStorageInto(
          opened.database,
          window.localStorage,
        )
        if (!migrated.ok) {
          setPhase({
            kind: 'blocked',
            message: migrated.message,
            failure: { kind: 'migration', message: migrated.message },
          })
          return
        }
        const undo = await applyPendingSolveRestoresAtStartup()
        if (!undo.ok) {
          setPhase({
            kind: 'blocked',
            message: undo.message,
            failure: { kind: 'pending-completion', message: undo.message },
          })
          return
        }
      } else {
        const replacement = await recoverReplacementAtStartup()
        if (replacement.status === 'blocked') {
          setPhase({
            kind: 'blocked',
            message: replacement.message,
            failure: { kind: 'replacement', message: replacement.message },
          })
          return
        }
        // First, so a kept solve finds the session it was made in.
        await applyPendingEdits()
        const completion = await applyPendingCompletionToRepository()
        if (!completion.ok) {
          setPhase({
            kind: 'blocked',
            message: completion.message,
            failure: { kind: 'pending-completion', message: completion.message },
          })
          return
        }
        const undo = await applyPendingSolveRestoresAtStartup()
        if (!undo.ok) {
          setPhase({
            kind: 'blocked',
            message: undo.message,
            failure: { kind: 'pending-completion', message: undo.message },
          })
          return
        }
      }
      const repository = getApplicationRepository()
      if (!repository) {
        const message =
          'CubeLab could not open its local database. Saved history was not replaced with an empty copy.'
        setPhase({
          kind: 'blocked',
          message,
          failure: { kind: 'storage', message },
        })
        return
      }
      if (!(await migrateCsTimerSessions(repository))) {
        const message =
          'CubeLab could not save updated csTimer event types. Your sessions are unchanged. Check browser storage and retry.'
        setPhase({ kind: 'blocked', message, failure: { kind: 'migration', message } })
        return
      }
      await applyPendingTrainingAttempts()
      const snapshot: SessionsSnapshot = repository.sessionsSnapshot()
      const settings = repository.settingsSnapshot()
      if (!settings.ok) {
        setPhase({
          kind: 'blocked',
          message: settings.message,
          failure: { kind: 'settings', message: settings.message },
        })
        return
      }
      let onboarding = loadOnboardingBootstrap(snapshot.data)
      if (onboarding.show && !onboarding.draft) {
        const draft = startOnboardingWelcomeDraft()
        if (draft) onboarding = { ...onboarding, draft }
      }
      setPhase({
        kind: 'ready',
        snapshot,
        settingsSnapshot: settings,
        onboarding,
      })
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Saved history could not be opened safely. The original data has been kept.'
      setPhase({
        kind: 'blocked',
        message,
        failure: { kind: 'storage', message },
      })
    } finally {
      runningRef.current = false
      setBusy(false)
    }
    })
  }, [])

  useEffect(() => {
    // Reconcile external storage before mounting any writable application hooks.
    // oxlint-disable-next-line react/set-state-in-effect
    void runRecovery()
  }, [runRecovery])

  if (phase.kind === 'ready') {
    return (
      <App
        initialSessions={phase.snapshot}
        initialSettings={phase.settingsSnapshot}
        initialOnboarding={phase.onboarding}
      />
    )
  }
  if (phase.kind === 'blocked') {
    return (
      <RecoveryCenter
        failure={phase.failure}
        busy={busy}
        onRetry={() => void runRecovery()}
      />
    )
  }
  if (shell) return shell
  return <StartupChecking />
}
