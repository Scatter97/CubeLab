import { Button } from '@/components/ui/elements'
import type { ListedFullBackup } from '../lib/fullBackup'

function countLabel(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`
}

function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'size unknown'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(2)} MB`
}

export function DriveBackupSummary({ backup, latest = false, current = false }: {
  backup: ListedFullBackup
  latest?: boolean
  /** The backup this browser's data came from. */
  current?: boolean
}) {
  return (
    <span className="drive-backup-summary">
      <strong>
        {new Date(backup.createdTime).toLocaleString()}
        {latest ? <small className="drive-backup-latest">Latest</small> : null}
        {current ? <small className="drive-backup-latest">Current</small> : null}
      </strong>
      <span>
        {backup.deviceLabel} · {formatBytes(backup.byteSize)} ·{' '}
        {countLabel(backup.sessions, 'session', 'sessions')} ·{' '}
        {countLabel(backup.solves, 'solve', 'solves')} ·{' '}
        {countLabel(backup.trainingAttempts, 'training attempt', 'training attempts')} ·{' '}
        {countLabel(backup.matches, 'match', 'matches')}
      </span>
    </span>
  )
}

export function DriveBackupList({ backups, busy, onRequestRestore, showWarning = true, currentId }: {
  backups: readonly ListedFullBackup[]
  busy: boolean
  showWarning?: boolean
  currentId?: string
  onRequestRestore: (backup: ListedFullBackup) => void
}) {
  return (
    <>
      {showWarning && backups.length > 0 ? (
        <p>Restoring a backup replaces this browser’s sessions, solves, settings, Training history, and match history.</p>
      ) : null}
      <ul className="full-backup-list" data-testid="drive-backup-list">
        {backups.length === 0 ? (
          <li>No complete backups yet.</li>
        ) : (
          backups.map((backup) => (
            <li key={backup.fileId}>
              <DriveBackupSummary backup={backup} current={backup.backupId === currentId} />
              <Button
                type="button"
                className="button button-secondary"
                disabled={busy}
                data-testid={`restore-backup-${backup.backupId}`}
                onClick={() => onRequestRestore(backup)}
              >
                Restore
              </Button>
            </li>
          ))
        )}
      </ul>
    </>
  )
}
