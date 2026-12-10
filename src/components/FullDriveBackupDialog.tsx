import { useEffect } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import type { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import type { DriveTransport } from '../lib/driveTransport'
import { ConfirmDialog } from './ConfirmDialog'
import { CubeMark } from './Icons'

function formatWhen(value: string | number | null): string {
  if (value === null) return 'Not yet'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Unknown time'
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'size unknown'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(2)} MB`
}

export function FullDriveBackupDialog({
  open,
  transport,
  drive,
  localCounts,
  onExportLocal,
  onClose,
  onNotify,
}: {
  open: boolean
  transport: DriveTransport | null
  drive: ReturnType<typeof useFullDriveBackup>
  localCounts: { sessions: number; solves: number; trainingAttempts: number }
  onExportLocal: () => Promise<{ ok: true } | { ok: false; error: string }>
  onClose: () => void
  onNotify?: (message: string) => void
}) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const { refresh, checkInflight, connected } = drive

  useEffect(() => {
    if (!open || !connected) return
    void refresh()
    void checkInflight()
  }, [open, connected, refresh, checkInflight])

  const pending = drive.pendingRestore
  const account = transport?.accountLabel

  return (
    <>
      <dialog
        ref={dialogRef}
        className="confirm-dialog data-dialog full-backup-dialog"
        aria-labelledby="full-backup-title"
        aria-describedby="full-backup-description"
        onKeyDown={handleKeyDown}
        onCancel={(event) => {
          event.preventDefault()
          if (!drive.busy) onClose()
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current && !drive.busy) onClose()
        }}
      >
        {open ? (
          <div className="dialog-content">
            <span className="dialog-icon is-neutral" aria-hidden="true">
              <CubeMark size={24} />
            </span>
            <h2 id="full-backup-title">Google Drive backup</h2>
            <p id="full-backup-description">
              Back up every session, solve, setting and Training record, or replace
              this browser’s saved data with a backup you choose. Connecting and
              listing do not change local data. Automatic backup is{' '}
              {drive.schedule.mode === 'off'
                ? 'off'
                : `every ${drive.schedule.mode} solves`}
              .
            </p>
            <p className="full-backup-account" data-testid="drive-account">
              {drive.configured
                ? drive.connected
                  ? (account ?? 'Google Drive connected')
                  : 'Not connected'
                : 'Google Drive is not configured for this build.'}
            </p>
            <p data-testid="drive-last-backup">
              Last backup from this browser: {formatWhen(drive.status.lastBackupAt)}
            </p>
            {drive.message ? (
              <p role="status" data-testid="drive-backup-status">
                {drive.message}
              </p>
            ) : null}
            {drive.error ? (
              <p className="data-error" role="alert" data-testid="drive-backup-error">
                {drive.error}
              </p>
            ) : null}
            {drive.connected ? (
              <ul className="full-backup-list" data-testid="drive-backup-list">
                {drive.backups.length === 0 ? (
                  <li>No complete backups yet.</li>
                ) : (
                  drive.backups.map((backup) => (
                    <li key={backup.fileId}>
                      <span>
                        <strong>{formatWhen(backup.createdTime)}</strong>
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
                        disabled={drive.busy}
                        data-testid={`restore-backup-${backup.backupId}`}
                        onClick={() => {
                          void drive.beginRestore(backup)
                        }}
                      >
                        Restore
                      </button>
                    </li>
                  ))
                )}
              </ul>
            ) : null}
            <div className="dialog-actions">
              <button
                type="button"
                className="button button-secondary"
                onClick={onClose}
                disabled={drive.busy}
              >
                Close
              </button>
              {drive.configured && !drive.connected ? (
                <button
                  type="button"
                  className="button button-primary"
                  data-testid="drive-connect"
                  disabled={drive.busy}
                  onClick={() => {
                    void drive.connect()
                  }}
                >
                  {drive.busy ? 'Connecting…' : 'Connect Google Drive'}
                </button>
              ) : null}
              {drive.connected ? (
                <button
                  type="button"
                  className="button button-secondary"
                  data-testid="drive-disconnect"
                  disabled={drive.busy}
                  onClick={drive.disconnect}
                >
                  Disconnect
                </button>
              ) : null}
              {drive.inflightInvalid ? (
                <button
                  type="button"
                  className="button button-secondary"
                  data-testid="drive-discard-unfinished"
                  disabled={drive.busy}
                  onClick={() => {
                    void drive.discardUnfinished()
                  }}
                >
                  Discard unfinished upload
                </button>
              ) : null}
              {drive.cleanupFileId ? (
                <button
                  type="button"
                  className="button button-secondary"
                  data-testid="drive-retry-cleanup"
                  disabled={drive.busy}
                  onClick={() => {
                    void drive.retryCleanup()
                  }}
                >
                  Retry cleanup
                </button>
              ) : null}
              {drive.connected && !drive.inflightInvalid ? (
                <button
                  type="button"
                  className="button button-primary"
                  data-testid="drive-backup-now"
                  disabled={drive.busy}
                  onClick={() => {
                    void drive.backupNow()
                  }}
                >
                  {drive.busy
                    ? 'Working…'
                    : drive.waitingSeal || (drive.retryable && drive.error)
                      ? 'Retry backup'
                      : 'Backup now'}
                </button>
              ) : null}
            </div>
            <p className="dialog-note">
              Each backup is a separate compressed file. CubeLab keeps the latest
              10 successful backups for the connected account.{' '}
              {drive.status.lastRestoreAt
                ? `Last restore: ${formatWhen(drive.status.lastRestoreAt)}.`
                : 'Nothing has been restored on this browser yet.'}
            </p>
          </div>
        ) : null}
      </dialog>
      {pending ? (
        <ConfirmDialog
          open
          eyebrow="Restore Google Drive backup"
          title="Replace local data?"
          description={`Replace ${countLabel(localCounts.solves, 'solve', 'solves')} across ${countLabel(localCounts.sessions, 'session', 'sessions')} and ${countLabel(localCounts.trainingAttempts, 'training attempt', 'training attempts')} with ${countLabel(pending.opened.counts.solves, 'solve', 'solves')} across ${countLabel(pending.opened.counts.sessions, 'session', 'sessions')} and ${countLabel(pending.opened.counts.trainingAttempts, 'training attempt', 'training attempts')} from ${formatWhen(pending.opened.createdAt)}. Settings are replaced too. Solves that exist only on this browser will be removed.`}
          details={
            <button
              type="button"
              className="button button-secondary"
              data-testid="drive-export-before-restore"
              onClick={() => {
                void onExportLocal().then((result) => {
                  if (!result.ok) onNotify?.(result.error)
                })
              }}
            >
              Download a local backup first
            </button>
          }
          cancelLabel="Cancel restore"
          confirmLabel="Restore backup"
          requireText="RESTORE FROM DRIVE"
          onCancel={drive.cancelRestore}
          onConfirm={() => {
            void drive.confirmRestore()
          }}
        />
      ) : null}
    </>
  )
}
