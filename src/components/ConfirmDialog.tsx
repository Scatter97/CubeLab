import { Button, ButtonGroup } from '@/components/ui/elements'
import { useId, type ReactNode } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { HoldToConfirmButton } from './HoldToConfirmButton'
import { TRANSFER_STEP_LABEL, type TransferProgress } from '../lib/transferProgress'
import { TransferProgressBar } from './TransferProgressBar'
import { AlertIcon } from './Icons'

interface ConfirmDialogProps {
  open: boolean
  eyebrow: string
  title: string
  description: ReactNode
  /** Optional detailed list rendered between the description and confirmation. */
  details?: ReactNode
  cancelLabel: string
  confirmLabel: string
  confirmVariant?: 'danger' | 'primary'
  /** Destructive actions run only after the confirm button is held. */
  holdToConfirm?: boolean
  /** The confirmed action is running. The dialog stays, locked, until it ends. */
  progress?: TransferProgress | null
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDialog({
  open,
  eyebrow,
  title,
  description,
  details,
  cancelLabel,
  confirmLabel,
  confirmVariant = 'danger',
  holdToConfirm = false,
  progress = null,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  // Several ConfirmDialog instances can be mounted together. Each dialog needs
  // its own labelled elements or `aria-labelledby` resolves to the first title
  // in the document and every dialog announces the wrong name.
  const titleId = useId()
  const descriptionId = useId()
  const detailsId = useId()

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={details ? `${descriptionId} ${detailsId}` : descriptionId}
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        if (!progress) onCancel()
      }}
      onClick={(event) => {
        if (!progress && event.target === dialogRef.current) onCancel()
      }}
    >
      {open ? <div className="dialog-content">
        <span className="dialog-icon" aria-hidden="true">
          <AlertIcon size={22} />
        </span>
        <span className="eyebrow">{eyebrow}</span>
        <h2 id={titleId}>{title}</h2>
        <p id={descriptionId}>{description}</p>
        {details ? (
          <div className="confirm-details" id={detailsId}>
            {details}
          </div>
        ) : null}
        <p className="confirm-progress-status" aria-live="polite">{progress ? TRANSFER_STEP_LABEL[progress.step] : null}</p>
        <TransferProgressBar progress={progress} />
        <ButtonGroup className="dialog-actions">
          <Button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
            disabled={progress !== null}
            autoFocus
          >
            {cancelLabel}
          </Button>
          {holdToConfirm ? (
            <HoldToConfirmButton onConfirm={onConfirm}>
              {confirmLabel}
            </HoldToConfirmButton>
          ) : (
            <Button
              type="button"
              className={confirmVariant === 'primary' ? 'button button-primary' : 'button button-danger'}
              onClick={onConfirm}
              disabled={progress !== null}
            >
              {confirmLabel}
            </Button>
          )}
        </ButtonGroup>
      </div> : null}
    </dialog>
  )
}
