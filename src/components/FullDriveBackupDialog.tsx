import { useEffect } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import type { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import type { DriveTransport } from '../lib/driveTransport'
import { DriveBackupList } from './DriveBackupList'
import { CubeMark } from './Icons'

function formatWhen(value: string | number | null): string {
  if (value === null) return 'Not yet'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Unknown time'
}

export function FullDriveBackupDialog({
  open,
  transport,
  drive,
  onClose,
}: {
  open: boolean
  transport: DriveTransport | null
  drive: ReturnType<typeof useFullDriveBackup>
  onClose: () => void
}) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const { refresh, checkInflight, connected } = drive

  useEffect(() => {
    if (!open || !connected) return
    void refresh()
    void checkInflight()
  }, [open, connected, refresh, checkInflight])

  const account = transport?.accountLabel

  return (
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
            Automatic backup is{' '}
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
            <DriveBackupList backups={drive.backups} busy={drive.busy} onRestore={drive.restoreBackup} />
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
  )
}
