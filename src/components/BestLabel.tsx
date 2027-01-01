import type { CSSProperties } from 'react'
import type { BestGain } from '../lib/personalBests'
import { ShareIcon } from './Icons'

export interface TimerBest {
  /** What the latest solve was a personal best in. */
  bests: readonly BestGain[]
  /** Shows the PB card. */
  onShare: () => void
}

/** About how wide the label is in its own font size, so that a long one can shrink to fit a phone. */
const labelWidth = (bests: readonly BestGain[]) =>
  bests.reduce((sum, { kind, by }) => sum + 0.6 * (kind.length + by.length + 1) + 1.6, 5.5)

/**
 * The label above the time. Its words are drawn by the style sheet, so the readout holds the
 * time only. The timer surface is one button, so there Share is a drawing: TimerStage finds clicks
 * on it, and ShareBestButton has it for the keyboard.
 */
export function BestLabel({ best, drawing = false }: { best?: TimerBest; drawing?: boolean }) {
  if (!best) return null
  return (
    <span className="timer-best" data-testid="timer-best" style={{ '--best-width': labelWidth(best.bests) } as CSSProperties}>
      {best.bests.map(({ kind, by }) => (
        <span key={kind} className="timer-best-kind" data-kind={kind} data-by={by || undefined} />
      ))}
      {drawing ? (
        <span className="timer-best-share" data-share data-testid="share-best"><ShareIcon size={16} /></span>
      ) : (
        <button type="button" className="timer-best-share" aria-label="Share PB card" aria-haspopup="dialog"
          data-testid="share-best"
          // A click keeps focus in the box, ready for the next time.
          onMouseDown={event => event.preventDefault()}
          onClick={best.onShare}><ShareIcon size={16} /></button>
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
