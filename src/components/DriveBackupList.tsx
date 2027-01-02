import { Button, Input } from '@/components/ui/elements'
import { useLayoutEffect, useRef, useState } from 'react'
import { MAX_BACKUP_NAME_LENGTH, sanitizeBackupName, type ListedFullBackup } from '../lib/fullBackup'
import type { DriveTransport } from '../lib/driveTransport'
import { DuplicateSolves } from './DuplicateSolves'
import { PencilIcon } from './Icons'

function countLabel(count: number, singular: string, plural: string): string {
  return `${count.toLocaleString()} ${count === 1 ? singular : plural}`
}

function formatBytes(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'size unknown'
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${(value / (1024 * 1024)).toFixed(2)} MB`
}

export interface DriveBackupRename {
  busy: boolean
  /** The backup whose new name is being saved. */
  savingId: string | null
  /** Resolves to true once the name is saved. */
  onRename: (backup: ListedFullBackup, name: string) => Promise<boolean>
}

export function DriveBackupSummary({ backup, latest = false, current = false, rename, transport, busy }: {
  backup: ListedFullBackup
  latest?: boolean
  /** The backup this browser's data came from. */
  current?: boolean
  /** Makes the name a button that edits it. */
  rename?: DriveBackupRename
  /** Reads the backup to count its duplicate solves. */
  transport: DriveTransport | null
  busy?: boolean
}) {
  const when = new Date(backup.createdTime).toLocaleString()
  return (
    <span className="drive-backup-summary">
      <strong>
        {rename ? <BackupName backup={backup} title={backup.label ?? when} {...rename} /> : backup.label ?? when}
        {latest ? <small className="drive-backup-latest">Latest</small> : null}
        {current ? <small className="drive-backup-latest">Current</small> : null}
      </strong>
      <span>
        {backup.label ? `${when} · ` : ''}{backup.deviceLabel} · {formatBytes(backup.byteSize)} ·{' '}
        {countLabel(backup.sessions, 'session', 'sessions')} ·{' '}
        {countLabel(backup.solves, 'solve', 'solves')} ·{' '}
        {countLabel(backup.trainingAttempts, 'training attempt', 'training attempts')} ·{' '}
        {countLabel(backup.matches, 'match', 'matches')}
      </span>
      {transport && <DuplicateSolves key={backup.sha256} backup={backup} transport={transport} paused={busy} />}
    </span>
  )
}

function BackupName({ backup, title, busy, savingId, onRename }: DriveBackupRename & {
  backup: ListedFullBackup
  title: string
}) {
  /** Null while the name is only shown. */
  const [draft, setDraft] = useState<string | null>(null)
  const titleRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const returnFocus = useRef(false)
  const editing = draft !== null
  const saving = savingId === backup.backupId

  // The button and the box are disabled while saving, so focus goes back once they are not.
  useLayoutEffect(() => {
    if (saving || !returnFocus.current) return
    returnFocus.current = false
    const target = editing ? inputRef.current : titleRef.current
    target?.focus({ preventScroll: true })
  }, [editing, saving])

  const close = () => {
    returnFocus.current = true
    setDraft(null)
  }
  const save = async () => {
    if (draft === null || busy) return
    if (sanitizeBackupName(draft) === (backup.label ?? '')) return close()
    returnFocus.current = true
    // After a failure the typed name stays, ready to try again.
    if (await onRename(backup, draft)) close()
  }

  if (saving) {
    return (
      <span className="drive-backup-saving" role="status" data-testid="drive-backup-saving">
        <span className="loading-circle" aria-hidden="true" />Saving name…
      </span>
    )
  }
  if (!editing) {
    return (
      <Button ref={titleRef} type="button" className="drive-backup-name" disabled={busy}
        title="Rename this backup" aria-label={`Rename backup ${title}`}
        data-testid={`rename-backup-${backup.backupId}`} onClick={() => setDraft(backup.label ?? '')}>
        {title}<PencilIcon size={13} />
      </Button>
    )
  }
  return (
    <span className="drive-backup-editor">
      <Input ref={inputRef} autoFocus type="text" value={draft} maxLength={MAX_BACKUP_NAME_LENGTH} disabled={busy}
        aria-label="Backup name" placeholder="Backup name" data-testid="drive-backup-name-input"
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return
          // Escape leaves the box, not the window around it.
          event.preventDefault()
          event.stopPropagation()
          if (event.key === 'Enter') void save()
          else close()
        }} />
      <Button type="button" className="button button-primary" disabled={busy} data-testid="drive-backup-name-save"
        onClick={() => { void save() }}>Save</Button>
      <Button type="button" className="button button-secondary" disabled={busy} onClick={close}>Cancel</Button>
    </span>
  )
}

export function DriveBackupList({ backups, busy, onRequestRestore, showWarning = true, currentId, rename, transport }: {
  backups: readonly ListedFullBackup[]
  busy: boolean
  showWarning?: boolean
  currentId?: string
  rename?: DriveBackupRename
  transport: DriveTransport | null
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
            <li key={backup.backupId}>
              <DriveBackupSummary backup={backup} current={backup.backupId === currentId} rename={rename} transport={transport} busy={busy} />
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
