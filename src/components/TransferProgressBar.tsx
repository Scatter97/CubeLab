import { Button, Progress } from '@/components/ui/elements'
import { TRANSFER_STEP_LABEL, transferAmount, transferPercent, type TransferProgress } from '../lib/transferProgress'

/** The step itself is announced by the status message beside this bar. */
export function TransferProgressBar({ progress, cancellable = false, onCancel }: {
  progress: TransferProgress | null
  cancellable?: boolean
  onCancel?: () => void
}) {
  if (!progress) return null
  const percent = transferPercent(progress)
  const amount = transferAmount(progress)
  return (
    <div className="transfer-progress" data-testid="transfer-progress" data-step={progress.step}>
      {percent === null ? null : <>
        <Progress aria-label={TRANSFER_STEP_LABEL[progress.step]} value={percent} max={100} />
        <small>{amount ? `${amount} · ${percent}%` : `${percent}%`}</small>
      </>}
      {onCancel ? (
        <Button type="button" className="button button-secondary" disabled={!cancellable} onClick={onCancel} data-testid="transfer-cancel">
          Cancel
        </Button>
      ) : null}
    </div>
  )
}
