import { Button, ButtonGroup, Table } from '@/components/ui/elements'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import type { DriveRestoreRequest } from '../hooks/useFullDriveBackup'
import type { DriveTransport } from '../lib/driveTransport'
import type { FullBackupCounts } from '../lib/fullBackup'
import { DriveBackupSummary } from './DriveBackupList'
import { AlertIcon, CheckIcon } from './Icons'

const COUNT_ROWS: ReadonlyArray<{ label: string; key: keyof FullBackupCounts }> = [
  { label: 'Sessions', key: 'sessions' },
  { label: 'Solves', key: 'solves' },
  { label: 'Training attempts', key: 'trainingAttempts' },
  { label: 'Matches', key: 'matches' },
]

function RestoreReview({
  request,
  transport,
  mergeOnRestore = false,
  titleId,
  descriptionId,
  onCancel,
  onConfirm,
}: {
  request: DriveRestoreRequest
  transport: DriveTransport | null
  mergeOnRestore?: boolean
  titleId: string
  descriptionId: string
  onCancel: () => void
  onConfirm: (fileId: string) => void
}) {
  const choosing = request.kind === 'connection'
  const [fileId, setFileId] = useState(request.backups[0]?.fileId)
  const selected = request.backups.find(backup => backup.fileId === fileId)
  const radioName = useId()

  return (
    <div className="dialog-content">
      <span className={`dialog-icon${choosing ? ' is-neutral' : ''}`} aria-hidden="true">
        {choosing ? <CheckIcon size={22} /> : <AlertIcon size={22} />}
      </span>
      <span className="eyebrow">{choosing ? 'Google Drive connected' : 'Google Drive'}</span>
      <h2 id={titleId}>{choosing ? 'Restore your CubeLab data?' : 'Restore backup?'}</h2>
      <p id={descriptionId}>
        {choosing
          ? `We found ${request.backups.length} ${request.backups.length === 1 ? 'backup' : 'backups'} in Google Drive. Choose a backup to restore on this device. `
          : ''}
        <strong>This will replace your local sessions, solves, settings, Training history and match history.</strong>
        {mergeOnRestore
          ? ' If this backup shares history with your local data and includes additional solves, Training attempts, or matches, CubeLab merges them without duplicating solves and keeps your settings.'
          : null}
      </p>
      {choosing ? (
        <fieldset className="drive-restore-choices">
          <legend>Choose a backup</legend>
          <ul className="full-backup-list">
            {request.backups.map((backup, index) => (
              <li key={backup.fileId}>
                <label className="drive-restore-option">
                  <input
                    type="radio"
                    name={radioName}
                    value={backup.fileId}
                    checked={fileId === backup.fileId}
                    onChange={() => setFileId(backup.fileId)}
                    data-testid={`drive-restore-option-${backup.backupId}`}
                  />
                  <DriveBackupSummary backup={backup} latest={index === 0} transport={transport} />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      ) : selected ? (
        <div className="confirm-details drive-restore-selected">
          <p><strong>Selected backup</strong></p>
          <DriveBackupSummary backup={selected} transport={transport} />
        </div>
      ) : null}
      {selected ? (
        <div className="confirm-details">
          <Table className="drive-restore-counts" aria-label="Local and backup record counts">
            <thead>
              <tr><th scope="col">Data</th><th scope="col">Current</th><th scope="col">Backup</th></tr>
            </thead>
            <tbody>
              {COUNT_ROWS.map(({ label, key }) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>{request.localCounts[key].toLocaleString()}</td>
                  <td>{selected[key].toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <p className="drive-restore-metadata-note">Backup counts are checked against the downloaded data before restoring.</p>
        </div>
      ) : null}
      <ButtonGroup className="dialog-actions">
        <Button
          type="button"
          className="button button-secondary"
          onClick={onCancel}
          autoFocus
          data-testid="drive-restore-cancel"
        >
          {choosing ? 'Restore later' : 'Cancel'}
        </Button>
        <Button
          type="button"
          className="button button-danger"
          disabled={!selected}
          onClick={() => { if (selected) onConfirm(selected.fileId) }}
          data-testid="drive-restore-confirm"
        >
          Restore backup
        </Button>
      </ButtonGroup>
    </div>
  )
}

/** Both entry points use this same themed, no-typing confirmation gate. */
export function DriveRestoreDialog({
  request,
  transport,
  mergeOnRestore = false,
  onCancel,
  onConfirm,
}: {
  request: DriveRestoreRequest | null
  transport: DriveTransport | null
  mergeOnRestore?: boolean
  onCancel: (request: DriveRestoreRequest, reason: 'button' | 'dismiss') => void
  onConfirm: (request: DriveRestoreRequest, fileId: string) => void
}) {
  const { dialogRef, handleKeyDown } = useModalDialog(request !== null)
  const titleId = useId()
  const descriptionId = useId()

  // The row is disabled while its confirmation is open. Native close cannot
  // focus it until React has committed the enabled state in the parent.
  const returnTo = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    if (request || !returnTo.current) return
    returnTo.current.focus({ preventScroll: true })
    returnTo.current = null
  }, [request])

  const cancel = (reason: 'button' | 'dismiss') => {
    if (!request) return
    if (request.kind === 'manual') {
      const id = request.backups[0]?.backupId
      returnTo.current = Array.from(document.querySelectorAll<HTMLButtonElement>('.full-backup-list button, button[data-backup-id]'))
        .find(button => button.dataset.backupId === id || button.dataset.testid === `restore-backup-${id}`) ?? null
    }
    // Close while still connected to the DOM so focus is restored correctly.
    dialogRef.current?.close()
    onCancel(request, reason)
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog drive-restore-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      data-testid="drive-restore-dialog"
      onKeyDown={event => {
        event.stopPropagation()
        handleKeyDown(event)
      }}
      onCancel={event => { event.preventDefault(); event.stopPropagation(); cancel('dismiss') }}
      onClick={event => { if (event.target === dialogRef.current) cancel('dismiss') }}
    >
      {request ? (
        <RestoreReview
          request={request}
          transport={transport}
          mergeOnRestore={mergeOnRestore}
          titleId={titleId}
          descriptionId={descriptionId}
          onCancel={() => cancel('button')}
          onConfirm={fileId => {
            dialogRef.current?.close()
            onConfirm(request, fileId)
          }}
        />
      ) : null}
    </dialog>
  )
}
