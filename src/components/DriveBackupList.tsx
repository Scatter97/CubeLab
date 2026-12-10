import type { ListedFullBackup } from '../lib/fullBackup'

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'size unknown'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(2)} MB`
}

export function DriveBackupList({ backups, busy, onRestore }: {
  backups: ListedFullBackup[]
  busy: boolean
  onRestore: (backup: ListedFullBackup) => void
}) {
  return (
    <>
      {backups.length > 0 ? (
        <p>Restoring a backup replaces this browser’s sessions, solves, settings, and Training history.</p>
      ) : null}
      <ul className="full-backup-list" data-testid="drive-backup-list">
        {backups.length === 0 ? (
          <li>No complete backups yet.</li>
        ) : (
          backups.map((backup) => (
            <li key={backup.fileId}>
              <span>
                <strong>{new Date(backup.createdTime).toLocaleString()}</strong>
                <span>
                  {backup.deviceLabel} · {formatBytes(backup.byteSize)} ·{' '}
                  {countLabel(backup.sessions, 'session', 'sessions')} ·{' '}
                  {countLabel(backup.solves, 'solve', 'solves')} ·{' '}
                  {countLabel(backup.trainingAttempts, 'training attempt', 'training attempts')}
                </span>
              </span>
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
                data-testid={`restore-backup-${backup.backupId}`}
                onClick={() => onRestore(backup)}
              >
                Restore
              </button>
            </li>
          ))
        )}
      </ul>
    </>
  )
}
