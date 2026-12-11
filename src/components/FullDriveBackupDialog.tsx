import { useEffect } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import type { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import type { DriveTransport } from '../lib/driveTransport'
import { DriveBackupList } from './DriveBackupList'
import { DriveRestoreDialog } from './DriveRestoreDialog'
import { Select } from './Select'
import type { BackupScheduleMode } from '../lib/backupSchedule'
import { ChevronRightIcon, CubeMark } from './Icons'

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
  onOpenLocal,
}: {
  open: boolean
  transport: DriveTransport | null
  drive: ReturnType<typeof useFullDriveBackup>
  onClose: () => void
  onOpenLocal?: () => void
}) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const { refresh } = drive

  useEffect(() => {
    // Explicit Connect already lists backups and may open a restore offer.
    // Refresh only when opening an already-connected dialog.
    if (!open) return
    void refresh()
  }, [open, refresh])

  const account = transport?.accountLabel
  const close = () => {
    if (drive.busy || drive.restoreRequest) return
    dialogRef.current?.close()
    onClose()
  }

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
        close()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) close()
      }}
    >
      {open ? (
        <div className="dialog-content">
          <span className="dialog-icon is-neutral" aria-hidden="true">
            <CubeMark size={24} />
          </span>
          <h2 id="full-backup-title">{onOpenLocal ? 'Backup & restore' : 'Google Drive backup'}</h2>
          <p id="full-backup-description">Save or restore complete CubeLab snapshots.</p>
          {onOpenLocal && <h3 className="settings-row-label">Google Drive backup</h3>}
          <label className="settings-field">
            <span>Automatic backup</span>
            <Select testId="settings-automatic-backup" value={drive.schedule.mode}
              disabled={drive.busy || Boolean(drive.restoreRequest)}
              options={[{value: 'off', label: 'Off'}, {value: '25', label: 'Every 25 solves'}, {value: '100', label: 'Every 100 solves'}]}
              onChange={value => drive.setScheduleMode(value as BackupScheduleMode)}/>
          </label>
          <p className="settings-note">{drive.schedule.mode === 'off' ? 'Automatic backup is off.' : `${drive.schedule.pending + drive.schedule.duringSeal} new solves since the last backup. Automatic backup runs while connected and the timer is idle.`}</p>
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
          {drive.connected && drive.backupListAvailable ? (
            <DriveBackupList backups={drive.backups} busy={drive.busy} onRequestRestore={drive.requestRestore} />
          ) : null}
          <div className="dialog-actions">
            <button
              type="button"
              className="button button-secondary"
              onClick={close}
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
            {drive.connected && !drive.backupListAvailable ? (
              <button
                type="button"
                className="button button-secondary"
                disabled={drive.busy}
                onClick={() => { void refresh() }}
              >
                Retry backup list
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
            {drive.connected && drive.backupListAvailable && !drive.inflightInvalid ? (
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
          {onOpenLocal && (
            <button type="button" className="settings-data-button" data-testid="backup-menu-local"
              disabled={drive.busy || Boolean(drive.restoreRequest)}
              onClick={() => {
                if (drive.busy || drive.restoreRequest) return
                dialogRef.current?.close()
                onOpenLocal()
              }}>
              <span className="settings-data-copy">
                <span className="settings-data-title">Local files</span>
                <span className="settings-data-description">Export, restore or import csTimer data</span>
              </span>
              <ChevronRightIcon size={16} />
            </button>
          )}
        </div>
      ) : null}
    </dialog>
    <DriveRestoreDialog
      request={open ? drive.restoreRequest : null}
      onCancel={request => {
        if (drive.cancelRestore(request) && request.kind === 'connection') {
          // The Connect button is gone. Return keyboard focus to the first
          // listed backup rather than the document behind the parent dialog.
          dialogRef.current?.querySelector<HTMLButtonElement>('[data-testid^="restore-backup-"]')?.focus()
        }
      }}
      onConfirm={(request, fileId) => { void drive.confirmRestore(request, fileId) }}
    />
    </>
  )
}
