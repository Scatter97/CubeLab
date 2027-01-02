import { SwitchControl } from '@/components/ui/controls'
import { Alert, Button, Progress } from '@/components/ui/elements'
import { BackupActionIcon } from './BackupActionIcon'
import { useEffect, useRef, useState, useSyncExternalStore, type ComponentProps, type ReactNode } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import type { useFullDriveBackup } from '../hooks/useFullDriveBackup'
import type { DriveTransport } from '../lib/driveTransport'
import type { CurrentBackup } from '../lib/currentBackup'
import type { ListedFullBackup } from '../lib/fullBackup'
import { getApplicationRepository } from '../lib/repository/authority'
import { DATA_COMMITTED, TAB_REFRESH } from '../lib/repository/tabLocks'
import { DriveBackupList, DriveBackupSummary } from './DriveBackupList'
import { TransferProgressBar } from './TransferProgressBar'
import { DriveRestoreDialog } from './DriveRestoreDialog'
import { Select } from './Select'
import type { BackupScheduleMode } from '../lib/backupSchedule'
import { PERSONAL_BEST_KINDS } from '../lib/personalBestBackup'

function formatWhen(value: string | number | null): string {
  if (value === null) return 'Not yet'
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : 'Unknown time'
}

export function FullDriveBackupDialog({
  open,
  inline = false,
  transport,
  drive,
  onClose,
  localContent,
  localBusy = false,
}: {
  open: boolean
  inline?: boolean
  transport: DriveTransport | null
  drive: ReturnType<typeof useFullDriveBackup>
  onClose: () => void
  localContent?: ReactNode
  localBusy?: boolean
}) {
  const { dialogRef, handleKeyDown } = useModalDialog(open && !inline)
  const panelRef = useRef<HTMLElement>(null)
  const latestRef = useRef<HTMLButtonElement>(null)
  const { refresh } = drive
  // Drive lists newest first, with file ID as the tie breaker.
  const [latest, ...older] = drive.backups
  const busy = drive.busy || localBusy || Boolean(drive.restoreRequest)
  // A backup continues, and the header shows it, when this window is closed.
  const closeLocked = busy && !(drive.backingUp && !localBusy)

  useEffect(() => {
    if (!open) return
    const panel = panelRef.current
    // The Settings list also mounts while the user is looking at other categories.
    // Only refresh once the Drive controls are actually in view.
    if (!inline || !panel || typeof IntersectionObserver === 'undefined') {
      void refresh()
      return
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      void refresh()
    })
    observer.observe(panel)
    return () => observer.disconnect()
  }, [inline, open, refresh])

  const account = transport?.accountLabel
  const rename = { busy, savingId: drive.renamingId, onRename: drive.renameBackup }
  const close = () => {
    if (closeLocked) return
    dialogRef.current?.close()
    onClose()
  }

  const panel = (
    <section ref={panelRef} className="backup-panel-group backup-cloud-panel" aria-label="Google Drive backup">
      <header className="backup-provider">
        <h4 className="settings-subheading" data-keywords="cloud google drive backup">
          <svg viewBox="0 0 32 32" width="21" height="21" aria-hidden="true"><path fill="#188038" d="M11 3h10L8 25H2l-2-4z"/><path fill="#fbbc04" d="M21 3 32 22l-5 8L11 3z"/><path fill="#4285f4" d="M8 22h24l-5 8H3z"/></svg>
          Google Drive backup
        </h4>
        <span data-testid="drive-account" className="backup-account-value">
          <span className={`backup-status-badge${drive.connected ? ' is-connected' : ''}`}><span className="backup-status-dot" aria-hidden="true"/>{!drive.configured ? 'Unavailable' : drive.connected ? 'Connected' : drive.reconnecting ? 'Reconnecting…' : drive.remembered ? 'Authorization required' : 'Not connected'}</span>
          {drive.connected && account && <span className="backup-account-label">{account}</span>}
        </span>
        <p data-testid="drive-last-backup">Last backup: {formatWhen(drive.status.lastBackupAt)}</p>
        {drive.status.lastRestoreAt && <p>Last restore: {formatWhen(drive.status.lastRestoreAt)}</p>}
        {drive.currentBackup && (
          <CurrentBackupLine current={drive.currentBackup}
            backups={drive.connected && drive.backupListAvailable ? drive.backups : null} />
        )}
      </header>

      {drive.message ? (
        <p className="backup-feedback" role="status" data-testid="drive-backup-status">
          {drive.message}
        </p>
      ) : null}
      <TransferProgressBar progress={drive.progress} cancellable={drive.cancellable} onCancel={drive.cancelTransfer} />
      {drive.error ? (
        <Alert className="data-error" role="alert" data-testid="drive-backup-error">
          {drive.error}
        </Alert>
      ) : null}
      <div className="backup-drive-actions">
        {drive.configured && !drive.connected ? (
          <Button
            type="button"
            className="button button-primary"
            data-search-action
            data-testid="drive-connect"
            disabled={busy}
            onClick={() => {
              void drive.connect()
            }}
          >
            {drive.reconnecting ? 'Reconnecting…' : drive.busy ? 'Connecting…' : drive.remembered ? 'Reconnect Google Drive' : 'Connect Google Drive'}
          </Button>
        ) : null}
        {drive.connected && !drive.backupListAvailable ? (
          <Button
            type="button"
            className="button button-secondary"
            disabled={busy}
            onClick={() => { void refresh() }}
          >
            Retry backup list
          </Button>
        ) : null}
        {drive.inflightInvalid ? (
          <Button
            type="button"
            className="button button-secondary"
            data-testid="drive-discard-unfinished"
            disabled={busy}
            onClick={() => {
              void drive.discardUnfinished()
            }}
          >
            Discard unfinished upload
          </Button>
        ) : null}
        {drive.restoreRetry && drive.connected && drive.backupListAvailable ? (
          <Button type="button" className="button button-secondary" data-testid="drive-retry-restore"
            disabled={busy} onClick={() => { if (drive.restoreRetry) drive.requestRestore(drive.restoreRetry) }}>
            Retry restore
          </Button>
        ) : null}
        {drive.connected && drive.backupListAvailable && !drive.inflightInvalid ? (
          <Button
            type="button"
            className="button button-primary"
            data-search-action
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
                : 'Back up now'}
          </Button>
        ) : null}
        {drive.connected && drive.backupListAvailable && latest && (
          <Button type="button" ref={latestRef} className="button button-secondary"
            data-testid="drive-restore-latest" data-search-action data-backup-id={latest.backupId}
            disabled={busy} onClick={() => drive.requestRestore(latest)}>
            <BackupActionIcon kind="cloud-download"/>Restore latest
          </Button>
        )}
      </div>
      <label className="settings-field backup-panel-row">
        <span className="settings-field-label" data-keywords="schedule off every 25 100 solves Google Drive">Automatic backup</span>
        <span className="backup-schedule-value">
          {drive.schedule.mode !== 'off' && <>
            <Progress aria-label="Solves since last backup" value={drive.schedule.pending + drive.schedule.duringSeal} max={Number(drive.schedule.mode)} />
            <small>{drive.schedule.pending + drive.schedule.duringSeal} / {drive.schedule.mode} solves</small>
          </>}
          <Select ariaLabel="Automatic backup" testId="settings-automatic-backup" value={drive.schedule.mode} disabled={busy}
            options={[{value: 'off', label: 'Off'}, {value: '25', label: 'Every 25 solves'}, {value: '100', label: 'Every 100 solves'}]}
            onChange={value => drive.setScheduleMode(value as BackupScheduleMode)}/>
        </span>
      </label>
      <div className="backup-pb-group">
        {PERSONAL_BEST_KINDS.map(kind => (
          <div key={kind} className="settings-field backup-pb-row">
            <span id={`backup-after-pb-${kind}-label`} className="settings-field-label" data-keywords="automatic backup personal best pb record average Google Drive">
              Back up after a PB {kind}
            </span>
            <SwitchControl className="settings-switch" data-testid={`settings-backup-after-pb-${kind}`}
              aria-labelledby={`backup-after-pb-${kind}-label`} checked={drive.personalBestBackup[kind]} disabled={busy}
              onCheckedChange={() => drive.setPersonalBestBackup(kind, !drive.personalBestBackup[kind])} />
          </div>
        ))}
      </div>
      {drive.connected && drive.backupListAvailable && !drive.backups.length && <p className="backup-retention-note">No complete backups yet.</p>}
      {drive.connected && drive.backupListAvailable && latest && (
        <div className="drive-history">
          <div data-testid="drive-latest"><DriveBackupSummary key={latest.backupId} backup={latest} latest
            current={latest.backupId === drive.currentBackup?.backupId} rename={rename} /></div>
          <p>Restoring a backup replaces this browser’s sessions, solves, settings, Training history, and match history.</p>
          {older.length > 0 && (
            <OlderBackups backups={older} currentId={drive.currentBackup?.backupId} busy={busy} rename={rename} onRequestRestore={drive.requestRestore} />
          )}
        </div>
      )}
      {(drive.connected || drive.remembered) && (
        <div className="backup-provider-footer">
          <p className="dialog-note">Keeps up to 10 verified backups.</p>
          <Button type="button" className="button backup-disconnect" data-search-action
            data-testid="drive-disconnect" disabled={busy} onClick={drive.disconnect}>
            Disconnect account
          </Button>
        </div>
      )}
    </section>
  )
  const review = (
    <DriveRestoreDialog
      request={open ? drive.restoreRequest : null}
      onCancel={request => {
        if (drive.cancelRestore(request) && request.kind === 'connection') {
          window.requestAnimationFrame(() => latestRef.current?.focus())
        }
      }}
      onConfirm={(request, fileId) => { void drive.confirmRestore(request, fileId) }}
    />
  )
  if (inline) return open ? <>{panel}{review}</> : null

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
            {panel}
            {localContent}
            <div className="dialog-actions backup-close-actions"><Button type="button" className="button button-secondary" onClick={close} disabled={closeLocked}>Close</Button></div>
          </div>
        ) : null}
      </dialog>
      {review}
    </>
  )
}

function subscribeToSaves(onChange: () => void) {
  window.addEventListener(DATA_COMMITTED, onChange)
  window.addEventListener(TAB_REFRESH, onChange)
  return () => {
    window.removeEventListener(DATA_COMMITTED, onChange)
    window.removeEventListener(TAB_REFRESH, onChange)
  }
}

/** Names the backup this browser is on, also while Google Drive is disconnected. */
function CurrentBackupLine({ current, backups }: {
  current: CurrentBackup
  /** Null when Google Drive's list is not known. */
  backups: readonly ListedFullBackup[] | null
}) {
  const revision = useSyncExternalStore(subscribeToSaves, () => getApplicationRepository()?.contentRevision() ?? null)
  const listed = backups?.find(backup => backup.backupId === current.backupId)
  const device = listed?.deviceLabel ?? current.deviceLabel
  const notes = [
    current.revision === null || revision === null ? null
      : current.revision === revision ? 'No changes since this backup.' : 'You have made changes since this backup.',
    backups && !listed ? 'It is no longer in your Google Drive backups.' : null,
  ].filter(Boolean)
  return (
    <p className="backup-current" data-testid="drive-current-backup">
      <strong>Current backup: {listed?.label ? `${listed.label} · ` : ''}{formatWhen(listed?.createdTime ?? current.createdAt)}</strong>
      {(device || notes.length > 0) && <span>{[device, notes.join(' ')].filter(Boolean).join(' · ')}</span>}
    </p>
  )
}

function OlderBackups(props: ComponentProps<typeof DriveBackupList>) {
  const [expanded, setExpanded] = useState(false)
  return (
    <>
      <Button
        type="button"
        className="button button-secondary drive-older"
        data-testid="drive-show-restore"
        data-search-action
        disabled={props.busy}
        aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}
      >
        Older backups ({props.backups.length}) <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
      </Button>
      {expanded && <DriveBackupList {...props} showWarning={false} />}
    </>
  )
}
