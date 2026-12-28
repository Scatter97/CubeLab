import { Button, ButtonGroup } from '@/components/ui/elements'
import { useId, type ReactNode } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { HoldToConfirmButton } from './HoldToConfirmButton'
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
  /** Destructive actions run only after the confirm button is held. */
  holdToConfirm?: boolean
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
  holdToConfirm = false,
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
        onCancel()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onCancel()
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
        <ButtonGroup className="dialog-actions">
          <Button
            type="button"
            className="button button-secondary"
            onClick={onCancel}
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
              className="button button-danger"
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          )}
        </ButtonGroup>
      </div> : null}
    </dialog>
  )
}
