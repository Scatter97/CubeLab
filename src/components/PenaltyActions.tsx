import type { Penalty } from '../types'

interface Props {
  id: string
  penalty: Penalty | null
  /** What the row is, such as "solve 12". */
  label: string
  disabled?: boolean
  /** When set, disables penalty buttons and explains why. */
  lockedReason?: string
  onSetPenalty: (id: string, penalty: Penalty) => void
}

/** The +2 and DNF buttons of a history row. A second press removes the result. */
export function PenaltyActions({ id, penalty, label, disabled, lockedReason, onSetPenalty }: Props) {
  const plusTwo = penalty === '+2'
  const dnf = penalty === 'dnf'
  const isDisabled = disabled || Boolean(lockedReason)
  return (
    <div className="history-actions">
      <button
        type="button"
        className={`history-action${plusTwo ? ' is-active is-warning' : ''}`}
        data-testid="solve-plus-two"
        aria-pressed={plusTwo}
        aria-label={plusTwo ? `Remove +2 penalty from ${label}` : `Add +2 penalty to ${label}`}
        title={lockedReason}
        disabled={isDisabled}
        onClick={() => onSetPenalty(id, plusTwo ? 'none' : '+2')}
      >
        +2
      </button>
      <button
        type="button"
        className={`history-action${dnf ? ' is-active is-danger' : ''}`}
        data-testid="solve-dnf"
        aria-pressed={dnf}
        aria-label={dnf ? `Remove DNF from ${label}` : `Mark ${label} as DNF`}
        title={lockedReason}
        disabled={isDisabled}
        onClick={() => onSetPenalty(id, dnf ? 'none' : 'dnf')}
      >
        DNF
      </button>
    </div>
  )
}
