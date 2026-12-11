import { BackupActionIcon } from './BackupActionIcon'
import { useEffect, useState, type ReactNode } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import type { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import type { DriveTransport } from '../lib/driveTransport'
import { DriveBackupList } from './DriveBackupList'
import { DriveRestoreDialog } from './DriveRestoreDialog'
import { Select } from './Select'
import type { BackupScheduleMode } from '../lib/backupSchedule'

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
  localContent,
  localBusy = false,
}: {
  open: boolean
  transport: DriveTransport | null
  drive: ReturnType<typeof useFullDriveBackup>
  onClose: () => void
  localContent?: ReactNode
  localBusy?: boolean
}) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const { refresh } = drive
  const [showRestoreList, setShowRestoreList] = useState(false)
  useEffect(() => { if (!open || !drive.connected) setShowRestoreList(false) }, [open, drive.connected])
  const busy = drive.busy || localBusy || Boolean(drive.restoreRequest)

  useEffect(() => {
    // Explicit Connect already lists backups and may open a restore offer.
    // Refresh only when opening an already-connected dialog.
    if (!open) return
    void refresh()
  }, [open, refresh])

  const account = transport?.accountLabel
  const close = () => {
    if (busy) return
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
          <header className="backup-panel-heading">
            <h2 id="full-backup-title">{localContent ? 'Backup & restore' : 'Google Drive backup'}</h2>
            <p id="full-backup-description" className="sr-only">Save or restore complete CubeLab snapshots.</p>
          </header>
          <section className="backup-panel-group backup-cloud-panel" aria-label="Google Drive backup">
            <header className="backup-provider">
              <svg viewBox="0 0 32 32" width="36" height="36" aria-hidden="true"><path fill="#188038" d="M11 3h10L8 25H2l-2-4z"/><path fill="#fbbc04" d="M21 3 32 22l-5 8L11 3z"/><path fill="#4285f4" d="M8 22h24l-5 8H3z"/></svg>
              <h3>Google Drive</h3>
              <span data-testid="drive-account" className="backup-account-value">
                <span className={`backup-status-badge${drive.connected ? ' is-connected' : ''}`}><span className="backup-status-dot" aria-hidden="true"/>{!drive.configured ? 'Unavailable' : drive.connected ? 'Connected' : drive.reconnecting ? 'Reconnecting…' : drive.remembered ? 'Authorization required' : 'Not connected'}</span>
                {drive.connected && account && <span className="backup-account-label">{account}</span>}
              </span>
              <p data-testid="drive-last-backup">Last backup: {formatWhen(drive.status.lastBackupAt)}</p>
              {drive.status.lastRestoreAt && <p>Last restore: {formatWhen(drive.status.lastRestoreAt)}</p>}
            </header>

          {drive.message ? (
            <p className="backup-feedback" role="status" data-testid="drive-backup-status">
              {drive.message}
            </p>
          ) : null}
          {drive.error ? (
            <p className="data-error" role="alert" data-testid="drive-backup-error">
              {drive.error}
            </p>
          ) : null}
          <div className="dialog-actions backup-drive-actions">
            {drive.configured && !drive.connected ? (
              <button
                type="button"
                className="button button-primary"
                data-testid="drive-connect"
                disabled={busy}
                onClick={() => {
                  void drive.connect()
                }}
              >
                {drive.reconnecting ? 'Reconnecting…' : drive.busy ? 'Connecting…' : drive.remembered ? 'Reconnect Google Drive' : 'Connect Google Drive'}
              </button>
            ) : null}
            {drive.connected && drive.backupListAvailable && <button type="button" className="button button-secondary" data-testid="drive-show-restore" disabled={busy || !drive.backups.length} aria-expanded={showRestoreList} onClick={() => setShowRestoreList(v => !v)}><BackupActionIcon kind="cloud-download"/>{showRestoreList ? 'Hide backups' : 'Restore backup'}</button>}
            {drive.connected && !drive.backupListAvailable ? (
              <button
                type="button"
                className="button button-secondary"
                disabled={busy}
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
                disabled={busy}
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
                disabled={busy}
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
                disabled={busy}
                onClick={() => {
                  void drive.backupNow()
                }}
              >
                <BackupActionIcon kind="cloud-upload"/>
                {drive.busy
                  ? 'Working…'
                  : drive.waitingSeal || (drive.retryable && drive.error)
                    ? 'Retry backup'
                    : 'Backup now'}
              </button>
            ) : null}
          </div>
            <label className="settings-field backup-panel-row">
              <span>Automatic backup</span>
              <span className="backup-schedule-value">
                {drive.schedule.mode !== 'off' && <small>{drive.schedule.pending + drive.schedule.duringSeal} / {drive.schedule.mode} solves</small>}
                <Select testId="settings-automatic-backup" value={drive.schedule.mode} disabled={busy}
                  options={[{value: 'off', label: 'Off'}, {value: '25', label: 'Every 25 solves'}, {value: '100', label: 'Every 100 solves'}]}
                  onChange={value => drive.setScheduleMode(value as BackupScheduleMode)}/>
              </span>
            </label>
          {drive.connected && drive.backupListAvailable && !drive.backups.length && <p className="backup-retention-note">No complete backups yet.</p>}
          {drive.connected && drive.backupListAvailable && (showRestoreList || Boolean(drive.restoreRequest)) && drive.backups.length > 0 && <DriveBackupList backups={drive.backups} busy={busy} onRequestRestore={drive.requestRestore}/>}
          {(drive.connected || drive.remembered) && <div className="backup-provider-footer"><p className="dialog-note">Keeps up to 10 verified backups.</p><button type="button" className="button backup-disconnect" data-testid="drive-disconnect" disabled={busy} onClick={() => { setShowRestoreList(false); drive.disconnect() }}>Disconnect account</button></div>}
          </section>
          {localContent}
          <div className="dialog-actions backup-close-actions"><button type="button" className="button button-secondary" onClick={close} disabled={busy}>Close</button></div>
        </div>
      ) : null}
    </dialog>
    <DriveRestoreDialog
      request={open ? drive.restoreRequest : null}
      onCancel={request => {
        if (drive.cancelRestore(request) && request.kind === 'connection') {
          // The Connect button is gone. Return keyboard focus to the restore
          // action rather than the document behind the parent dialog.
          dialogRef.current?.querySelector<HTMLButtonElement>('[data-testid="drive-show-restore"]')?.focus()
        }
      }}
      onConfirm={(request, fileId) => { void drive.confirmRestore(request, fileId) }}
    />
    </>
  )
}
