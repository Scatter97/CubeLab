import type { Penalty, Solve } from '../types'
import { formatSolveTime } from '../lib/format'
import { effectiveTimeMs } from '../lib/stats'

interface Props {
  /** Newest first. */
  solves: readonly Solve[]
  /** Session best single in milliseconds; matching results are highlighted. */
  bestMs?: number | null
  disabled?: boolean
  useMilliseconds?: boolean
  onSetPenalty: (id: string, penalty: Penalty) => void
  onDelete: (id: string) => void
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
  onDelete,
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
  const toggle = (penalty: Penalty) =>
    onSetPenalty(latest.id, latest.penalty === penalty ? 'none' : penalty)
  return (
    <section className="phone-strip" aria-label="Latest solve" data-testid="phone-solve-strip">
      <div className="phone-strip-actions" role="group" aria-label={`Solve ${number} actions`}>
        <button type="button" className="phone-strip-action is-plus2" aria-pressed={latest.penalty === '+2'}
          disabled={disabled} onClick={() => toggle('+2')} data-testid="phone-last-plus2">+2</button>
        <button type="button" className="phone-strip-action is-dnf" aria-pressed={latest.penalty === 'dnf'}
          disabled={disabled} onClick={() => toggle('dnf')} data-testid="phone-last-dnf">DNF</button>
        <button type="button" className="phone-strip-action" disabled={disabled}
          onClick={() => onOpenDetails(latest.id, 1)} data-testid="phone-last-note">
          {latest.comment ? 'Note •' : 'Note'}
        </button>
        <button type="button" className="phone-strip-action" disabled={disabled}
          onClick={() => onDelete(latest.id)} data-testid="phone-last-delete">Delete</button>
      </div>
      <ol className="phone-strip-recent" aria-label="Recent solves">
        {solves.slice(0, RECENT).map((solve, index) => {
          const best = bestMs !== null && effectiveTimeMs(solve) === bestMs
          return (
          <li key={solve.id}>
            <button
              type="button"
              className={`phone-strip-time${index === 0 ? ' is-latest' : ''}${best ? ' is-best' : ''}${solve.penalty === 'dnf' ? ' is-dnf' : solve.penalty === '+2' ? ' is-plus2' : ''}`}
              aria-label={`Solve ${number - index}, ${label(solve, useMilliseconds)}${best ? ', session best' : ''}`}
              disabled={disabled}
              onClick={() => onOpenDetails(solve.id, 1)}
            >
              {label(solve, useMilliseconds)}
            </button>
          </li>
          )
        })}
      </ol>
    </section>
  )
}
