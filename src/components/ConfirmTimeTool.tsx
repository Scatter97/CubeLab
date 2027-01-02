import { Toggle } from '@/components/ui/controls'
import type { Penalty, Solve } from '../types'
import { formatSolveTime } from '../lib/format'
import { INSPECTION_PENALTY_LOCKED_REASON, isInspectionPenaltyLocked } from '../lib/sessions'

const PENALTIES = [
  { value: 'none', label: 'OK', testId: 'confirm-time-ok' },
  { value: '+2', label: '+2', testId: 'confirm-time-plus-two' },
  { value: 'dnf', label: 'DNF', testId: 'confirm-time-dnf' },
] as const

interface Props {
  /** Newest solve in the active session, or null when the session is empty. */
  solve: Solve | null
  /** Mutations are locked while the timer or a pending save is active. */
  disabled?: boolean
  onSetPenalty?: (id: string, penalty: Penalty) => void
}

function groupLabel(solve: Solve | null): string {
  if (!solve) return 'No solves to confirm yet'
  const time = formatSolveTime(solve.rawMs, solve.penalty)
  return `Result of the latest solve, ${time.display}${time.suffix ?? ''}`
}

/**
 * Confirms or corrects the solve that was just recorded: three buttons that
 * fill the panel. Comments and tags have tools of their own; copying and
 * deletion live in the solve menu.
 */
export function ConfirmTimeTool({ solve, disabled = false, onSetPenalty }: Props) {
  const penaltyLocked = isInspectionPenaltyLocked(solve)
  return (
    <div
      className="confirm-time-tool"
      data-testid="confirm-time-tool"
      data-timer-space-ignore
    >
      <div className="confirm-time-results">
        <div
          className="confirm-time-buttons"
          role="group"
          aria-label={groupLabel(solve)}
        >
          {PENALTIES.map(({ value, label, testId }) => (
            <Toggle
              key={value}
              type="button"
              aria-pressed={solve?.penalty === value}
              disabled={disabled || !solve || !onSetPenalty || penaltyLocked}
              title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
              data-penalty={value}
              data-testid={testId}
              onClick={() => solve && onSetPenalty?.(solve.id, value)}
            >
              {label}
            </Toggle>
          ))}
        </div>
      </div>
    </div>
  )
}
