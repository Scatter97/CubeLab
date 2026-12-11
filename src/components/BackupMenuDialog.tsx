import { useModalDialog } from '../hooks/useModalDialog'
import { ChevronRightIcon, CubeMark } from './Icons'
import { BetaBadge } from './BetaBadge'

interface BackupMenuDialogProps {
  open: boolean
  connected: boolean
  onClose: () => void
  onOpenDrive: () => void
  onOpenLocal: () => void
}

export function BackupMenuDialog({ open, connected, onClose, onOpenDrive, onOpenLocal }: BackupMenuDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog data-dialog"
      aria-labelledby="backup-menu-title"
      aria-describedby="backup-menu-description"
      onKeyDown={handleKeyDown}
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === dialogRef.current) onClose() }}
    >
      {open && <div className="dialog-content">
        <span className="dialog-icon is-neutral" aria-hidden="true"><CubeMark size={24} /></span>
        <h2 id="backup-menu-title">Backup &amp; restore</h2>
        <p id="backup-menu-description">Choose where to save or restore your CubeLab data.</p>
        <button type="button" className="settings-data-button" data-testid="backup-menu-drive" onClick={onOpenDrive}>
          <span className="settings-data-copy">
            <span className="settings-data-title settings-data-title-with-badge">Google Drive backup <BetaBadge /></span>
            <span className="settings-data-description">{connected ? 'Connected · manage cloud backups' : 'Connect to save or restore cloud backups'}</span>
          </span>
          <ChevronRightIcon size={16} />
        </button>
        <button type="button" className="settings-data-button" data-testid="backup-menu-local" onClick={onOpenLocal}>
          <span className="settings-data-copy">
            <span className="settings-data-title">Local files</span>
            <span className="settings-data-description">Export, restore or import csTimer data</span>
          </span>
          <ChevronRightIcon size={16} />
        </button>
        <div className="dialog-actions">
          <button type="button" className="button button-secondary" onClick={onClose}>Close</button>
        </div>
      </div>}
    </dialog>
  )
}
