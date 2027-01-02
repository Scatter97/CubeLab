import { Button, ButtonGroup } from '@/components/ui/elements'
import { useModalDialog } from '../../hooks/useModalDialog'
import type { Seat } from '../../lib/multiplayer/types'

interface SoloTimerHandoffDialogProps {
  open: boolean
  timerName: string
  onTransfer: (seat: Seat) => void
  onDisconnect: () => void
  onCancel: () => void
}

export function SoloTimerHandoffDialog({
  open,
  timerName,
  onTransfer,
  onDisconnect,
  onCancel,
}: SoloTimerHandoffDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog mp-handoff-dialog"
      aria-labelledby="mp-handoff-title"
      aria-describedby="mp-handoff-description"
      data-testid="mp-solo-handoff-dialog"
      onKeyDown={(event) => {
        event.stopPropagation()
        handleKeyDown(event)
      }}
      onCancel={(event) => {
        event.preventDefault()
        onCancel()
      }}
    >
      <div className="dialog-content">
        <span className="eyebrow">Bluetooth timer connected</span>
        <h2 id="mp-handoff-title">Hand off solo timer?</h2>
        <p id="mp-handoff-description">
          <strong>{timerName || 'GAN timer'}</strong> is currently connected to your solo Timer.
          Choose whether to transfer it to a seat in this local match or disconnect it first.
        </p>
        <ButtonGroup className="dialog-actions mp-handoff-actions">
          <Button type="button" className="button button-primary" data-testid="mp-handoff-left" onClick={() => onTransfer('left')}>
            Transfer to Player 1
          </Button>
          <Button type="button" className="button button-primary" data-testid="mp-handoff-right" onClick={() => onTransfer('right')}>
            Transfer to Player 2
          </Button>
          <Button type="button" className="button button-secondary" data-testid="mp-handoff-disconnect" onClick={onDisconnect}>
            Disconnect solo timer
          </Button>
          <Button type="button" className="button button-secondary" data-testid="mp-handoff-cancel" onClick={onCancel}>
            Cancel
          </Button>
        </ButtonGroup>
      </div>
    </dialog>
  )
}
