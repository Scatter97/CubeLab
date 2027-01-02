import { Toggle } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import type { Penalty, Solve } from '../types'
import { formatSolveTime } from '../lib/format'
import { INSPECTION_PENALTY_LOCKED_REASON, isInspectionPenaltyLocked } from '../lib/sessions'
import { effectiveTimeMs } from '../lib/stats'

interface Props {
  /** Newest first. */
  solves: readonly Solve[]
  /** Session best single in milliseconds; matching results are highlighted. */
  bestMs?: number | null
  disabled?: boolean
  useMilliseconds?: boolean
  onSetPenalty: (id: string, penalty: Penalty) => void
  onOpenDetails: (id: string, size: 1) => void
}

const RECENT = 5

function label(solve: Solve, useMilliseconds: boolean): string {
  const time = formatSolveTime(solve.rawMs, solve.penalty, useMilliseconds)
  return `${time.display}${time.suffix ? '+' : ''}`
}

/**
 * Phone Timer tab: corrections for the solve just recorded and the last five
 * results, so the common follow-ups never need the Solves tab.
 */
export function PhoneSolveStrip({
  solves,
  bestMs = null,
  disabled = false,
  useMilliseconds = false,
  onSetPenalty,
  onOpenDetails,
}: Props) {
  const latest = solves[0]
  if (!latest) {
    return (
      <section className="phone-strip is-empty" aria-label="Latest solve" data-testid="phone-solve-strip">
        <p className="phone-strip-empty">Your latest solves appear here.</p>
      </section>
    )
  }
  const number = solves.length
  const penaltyLocked = isInspectionPenaltyLocked(latest)
  const toggle = (penalty: Penalty) =>
    onSetPenalty(latest.id, latest.penalty === penalty ? 'none' : penalty)
  return (
    <section className="phone-strip" aria-label="Latest solve" data-testid="phone-solve-strip">
      <div className="phone-strip-actions" role="group" aria-label={`Solve ${number} actions`}>
        <Toggle type="button" className="phone-strip-action is-plus2" aria-pressed={latest.penalty === '+2'}
          disabled={disabled || penaltyLocked}
          title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
          onClick={() => toggle('+2')} data-testid="phone-last-plus2">+2</Toggle>
        <Toggle type="button" className="phone-strip-action is-dnf" aria-pressed={latest.penalty === 'dnf'}
          disabled={disabled || penaltyLocked}
          title={penaltyLocked ? INSPECTION_PENALTY_LOCKED_REASON : undefined}
          onClick={() => toggle('dnf')} data-testid="phone-last-dnf">DNF</Toggle>
        <Button type="button" className="phone-strip-action" disabled={disabled}
          onClick={() => onOpenDetails(latest.id, 1)} data-testid="phone-last-note">
          {latest.comment || latest.tags ? 'Note •' : 'Note'}
        </Button>
      </div>
      <ol className="phone-strip-recent" aria-label="Recent solves">
        {solves.slice(0, RECENT).map((solve, index) => {
          const best = bestMs !== null && effectiveTimeMs(solve) === bestMs
          return (
          <li key={solve.id}>
            <Button
              type="button"
              className={`phone-strip-time${index === 0 ? ' is-latest' : ''}${best ? ' is-best' : ''}${solve.penalty === 'dnf' ? ' is-dnf' : solve.penalty === '+2' ? ' is-plus2' : ''}`}
              aria-label={`Solve ${number - index}, ${label(solve, useMilliseconds)}${best ? ', session best' : ''}`}
              disabled={disabled}
              onClick={() => onOpenDetails(solve.id, 1)}
            >
              {label(solve, useMilliseconds)}
            </Button>
          </li>
          )
        })}
      </ol>
    </section>
  )
}
