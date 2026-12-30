import { ShareIcon } from './Icons'

export interface TimerBest {
  /** What the latest solve was a personal best in, such as "PB single by 0.43". */
  label: string
  /** Shows the PB card. */
  onShare: () => void
}

/**
 * The gold label above the time. Its words are drawn by the style sheet, so the readout holds the
 * time only. The timer surface is one button, so there Share is a drawing: TimerStage finds clicks
 * on it, and ShareBestButton has it for the keyboard.
 */
export function BestLabel({ best, drawing = false }: { best?: TimerBest; drawing?: boolean }) {
  if (!best) return null
  return (
    <span className="timer-best" data-best={best.label} data-testid="timer-best">
      {drawing ? (
        <span className="timer-best-share" data-share data-testid="share-best"><ShareIcon size={14} /></span>
      ) : (
        <button type="button" className="timer-best-share" aria-label="Share PB card" aria-haspopup="dialog"
          data-testid="share-best"
          // A click keeps focus in the box, ready for the next time.
          onMouseDown={event => event.preventDefault()}
          onClick={best.onShare}><ShareIcon size={14} /></button>
      )}
    </span>
  )
}

/** Share for the keyboard and screen readers while the label is a drawing. */
export function ShareBestButton({ best }: { best?: TimerBest }) {
  return best ? (
    <button type="button" className="sr-only" data-share-button aria-haspopup="dialog" onClick={best.onShare}>Share PB card</button>
  ) : null
}
