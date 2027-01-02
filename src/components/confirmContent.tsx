import type { ReactNode } from 'react'
import { Alert } from '@/components/ui/elements'
import type { Backup } from '../lib/backup'
import { formatSolveCount } from '../lib/format'
import { countSolves } from '../lib/sessions'
import type { TagRenamePlan } from '../lib/solveTags'
import { summarizeTrainingData } from '../lib/training/backupSection'
import type { TrainingData } from '../lib/training/types'
import type { Session } from '../types'

/** What the shared confirmation dialog shows for one action. */
export interface ConfirmContent {
  eyebrow: string
  title: string
  description: ReactNode
  details?: ReactNode
  cancelLabel: string
  confirmLabel: string
  holdToConfirm?: boolean
  onConfirm: () => void
}

const trainingDateFormatter = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
})

const trainingCountFormatter = new Intl.NumberFormat('en-US')

function formatTrainingCount(count: number): string {
  return trainingCountFormatter.format(count)
}

function formatTrainingAttemptRange(first: number | null, last: number | null): string {
  if (first === null || last === null) return ''
  const from = trainingDateFormatter.format(new Date(first))
  const to = trainingDateFormatter.format(new Date(last))
  return from === to ? ` on ${from}` : ` from ${from} to ${to}`
}

export function confirmSiteResetContent(onConfirm: () => void): ConfirmContent {
  return {
    eyebrow: 'Developer · Danger zone',
    title: 'Reset all site data?',
    description: (
      <>
        Permanently delete all local CubeLab data, caches, settings, and
        authentication state. CubeLab will restart as a new user.{' '}
        <strong>
          This action cannot be undone. Google Drive cloud data will not be
          deleted.
        </strong>
      </>
    ),
    details: (
      <ul>
        <li>All locally stored solves and sessions</li>
        <li>All Training attempts, calibration, and practice history</li>
        <li>All local multiplayer match history and active round drafts</li>
        <li>All settings and preferences</li>
        <li>All onboarding and first-visit flags</li>
        <li>All IndexedDB databases owned by CubeLab</li>
        <li>All CubeLab localStorage and sessionStorage</li>
        <li>
          All CubeLab application caches and offline data the page can
          access
        </li>
        <li>
          All locally stored Google authentication and synchronization
          state
        </li>
      </ul>
    ),
    cancelLabel: 'Cancel',
    confirmLabel: 'Reset All Data',
    holdToConfirm: true,
    onConfirm,
  }
}

export function confirmDeleteAllSessionsContent(sessionCount: number, solveCount: number, onConfirm: () => void): ConfirmContent {
  return {
    eyebrow: 'Developer · Danger zone',
    title: 'Delete all sessions and solves?',
    description: (
      <>
        This permanently removes <strong>{sessionCount}</strong>{' '}
        {sessionCount === 1 ? 'session' : 'sessions'} and{' '}
        <strong>{solveCount}</strong>{' '}
        {solveCount === 1 ? 'solve' : 'solves'} from this browser. A
        new empty <strong>Session 1</strong> becomes active. Custom-event
        definitions and all application settings are kept. Statistics, PBs,
        averages, Analytics, and solve history reset because their solves
        are gone. Durable session and solve deletion records prevent
        synchronization from restoring the deleted data; Google Drive
        historical snapshots are not deleted. This cannot be undone without
        a previous backup.
      </>
    ),
    cancelLabel: 'Cancel deletion',
    confirmLabel: 'Delete all sessions',
    holdToConfirm: true,
    onConfirm,
  }
}

export function confirmResetAllSolvesContent(sessionCount: number, solveCount: number, onConfirm: () => void): ConfirmContent {
  return {
    eyebrow: 'Developer · Danger zone',
    title: 'Reset all solve data?',
    description: (
      <>
        This will permanently remove <strong>{solveCount}</strong>{' '}
        {solveCount === 1 ? 'solve' : 'solves'} from{' '}
        <strong>{sessionCount}</strong>{' '}
        {sessionCount === 1 ? 'session' : 'sessions'} across every event,
        Session names, event assignments,
        inspection and timer preferences, and all
        application settings stay intact. Statistics, PBs, averages,
        Analytics, and solve history reset because their solves are gone.
        This cannot be undone without a previous backup. Google Drive
        historical snapshots are not deleted by this reset; deletion records
        for recorded solves use the existing tombstone system so they cannot
        reappear after synchronization.
      </>
    ),
    cancelLabel: 'Cancel reset',
    confirmLabel: 'Reset all solve data',
    holdToConfirm: true,
    onConfirm,
  }
}

export function confirmTagMergeContent({ from, to, count, joins }: TagRenamePlan, onConfirm: () => void): ConfirmContent {
  return {
    eyebrow: 'Tags',
    title: `Merge “${from}” into “${to}”?`,
    description: (
      <>
        “{to}” already exists on {formatSolveCount(joins?.count ?? 0)}. This changes{' '}
        <strong>{formatSolveCount(count)}</strong> from “{from}” to “{to}”, and the two become one
        tag. Renaming it later will not separate them. You can press Undo right after.
      </>
    ),
    cancelLabel: 'Cancel',
    confirmLabel: 'Merge tags',
    onConfirm,
  }
}

export function confirmImportContent(
  backup: Backup,
  sessions: readonly Session[],
  trainingData: TrainingData | null,
  /** The last confirmation was refused because the data had changed. */
  changed: boolean,
  onConfirm: () => void,
  localMatchCount = 0,
): ConfirmContent {
  const details = changed ? (
    <Alert className="data-error" role="alert">
      Your data changed after you opened this import, so nothing was imported. Check it,
      then confirm again. If this repeats, reload CubeLab.
    </Alert>
  ) : undefined
  const importedSolveCount = countSolves(backup.sessions.sessions)
  const importedSessionCount = backup.sessions.sessions.length
  const isAdd = backup.importMode === 'add'

  if (isAdd) {
    return {
      eyebrow: 'Import backup',
      title: 'Add imported sessions?',
      description: (
        <>
          Add <strong>{importedSessionCount}</strong>{' '}
          {importedSessionCount === 1 ? 'new session' : 'new sessions'} with{' '}
          <strong>{formatSolveCount(importedSolveCount)}</strong> to your
          existing local data. Existing sessions, solves, and match history remain untouched.
          Settings are not changed.
        </>
      ),
      details,
      confirmLabel: 'Import sessions',
      cancelLabel: 'Cancel import',
      onConfirm,
    }
  }

  const currentSolveCount = countSolves(sessions)
  const backupTraining = backup.training
    ? summarizeTrainingData(backup.training.data)
    : null
  const localTraining = trainingData
    ? summarizeTrainingData(trainingData)
    : null
  const incomingMatchCount = backup.matches?.data.matches.length ?? 0

  return {
    eyebrow: 'Import backup',
    title: backupTraining
      ? 'Replace local sessions and Training?'
      : 'Replace local sessions?',
    description: (
      <>
        Replace <strong>{formatSolveCount(currentSolveCount)}</strong> across{' '}
        <strong>
          {sessions.length === 1
            ? '1 session'
            : `${sessions.length} sessions`}
        </strong>{' '}
        with <strong>{formatSolveCount(importedSolveCount)}</strong> across{' '}
        <strong>
          {importedSessionCount === 1
            ? '1 session'
            : `${importedSessionCount} sessions`}
        </strong>
        . Settings will also be restored.{' '}
        {backupTraining ? (
          <>
            Training history will be replaced: the backup contains{' '}
            <strong>{formatTrainingCount(backupTraining.attempts)}</strong>{' '}
            {backupTraining.attempts === 1 ? 'attempt' : 'attempts'},{' '}
            <strong>{formatTrainingCount(backupTraining.sessions)}</strong>{' '}
            {backupTraining.sessions === 1 ? 'saved session' : 'saved sessions'}{' '}
            and <strong>{formatTrainingCount(backupTraining.calibrations)}</strong>{' '}
            {backupTraining.calibrations === 1
              ? 'calibration'
              : 'calibrations'}
            {formatTrainingAttemptRange(
              backupTraining.firstAttemptAt,
              backupTraining.lastAttemptAt,
            )}
            .{' '}
            {localTraining ? (
              <>
                This replaces the local store ({formatTrainingCount(localTraining.attempts)}{' '}
                {localTraining.attempts === 1 ? 'attempt' : 'attempts'},{' '}
                {formatTrainingCount(localTraining.sessions)}{' '}
                {localTraining.sessions === 1 ? 'saved session' : 'saved sessions'}
                , {formatTrainingCount(localTraining.calibrations)}{' '}
                {localTraining.calibrations === 1
                  ? 'calibration'
                  : 'calibrations'}
                ).{' '}
              </>
            ) : (
              <>
                Local Training history is unreadable, so the backup will
                replace it.{' '}
              </>
            )}
            Imported Training sessions stay ended and are not resumed.
          </>
        ) : (
          <>This backup has no Training section, so local Training stays unchanged.</>
        )}{' '}
        Match history will be replaced: <strong>{formatTrainingCount(localMatchCount)}</strong>{' '}
        {localMatchCount === 1 ? 'local match' : 'local matches'} with{' '}
        <strong>{formatTrainingCount(incomingMatchCount)}</strong>{' '}
        {incomingMatchCount === 1 ? 'match' : 'matches'}.{' '}
        Export first if you need a copy.
      </>
    ),
    details,
    cancelLabel: 'Cancel import',
    confirmLabel: 'Import backup',
    onConfirm,
  }
}

export function confirmConvertToPracticeContent(sessionName: string, onConfirm: () => void): ConfirmContent {
  return {
    eyebrow: 'Convert session',
    title: `Convert “${sessionName}” to practice?`,
    description: (
      <>
        This removes the competition format and flattens every round in this
        session. Solves, times, penalties, scrambles, comments, dates,
        personal bests and Analytics history stay intact. Practice sessions
        cannot be converted back into competition sessions because their
        rounds never existed. This cannot be undone without a previous
        backup.
      </>
    ),
    cancelLabel: 'Keep competition',
    confirmLabel: 'Convert to practice',
    holdToConfirm: true,
    onConfirm,
  }
}

export function confirmDeleteSessionContent(session: Session, onConfirm: () => void): ConfirmContent {
  return {
    eyebrow: 'Delete session',
    title: `Delete “${session.name}”?`,
    description: (
      <>
        This will permanently remove{' '}
        <strong>{formatSolveCount(session.solves.length)}</strong>{' '}
        from this browser. The other sessions stay intact.
      </>
    ),
    cancelLabel: 'Keep session',
    confirmLabel: 'Delete session',
    holdToConfirm: true,
    onConfirm,
  }
}

export function confirmClearSessionContent(sessionName: string, solveCount: number, onConfirm: () => void): ConfirmContent {
  return {
    eyebrow: 'Clear session',
    title: 'Delete every solve?',
    description: (
      <>
        This will permanently remove{' '}
        <strong>{formatSolveCount(solveCount)}</strong> from{' '}
        <strong>{sessionName}</strong>. Your other sessions and
        settings stay intact.
      </>
    ),
    cancelLabel: 'Keep solves',
    confirmLabel: 'Clear session',
    holdToConfirm: true,
    onConfirm,
  }
}
