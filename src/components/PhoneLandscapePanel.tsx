import { Button } from '@/components/ui/elements'
import { useMemo } from 'react'

import type { AverageTrimming, Solve, StatPrecision } from '../types'
import { formatSolveTime, formatStatValue, formatOptionalTime } from '../lib/format'
import {
  calculateAverage,
  calculateBestAverage,
  calculateMeanOf3,
  calculateBestMeanOf3,
  calculateBestSingle,
  calculateLatestSingle,
  effectiveTimeMs,
} from '../lib/stats'

interface Props {
  /** Newest first. */
  solves: readonly Solve[]
  trimming: AverageTrimming
  precision: StatPrecision
  useMilliseconds: boolean
  disabled?: boolean
  onOpenDetails: (id: string, size: 1) => void
}

const RECENT = 30

function solveLabel(solve: Solve, useMilliseconds: boolean): string {
  const time = formatSolveTime(solve.rawMs, solve.penalty, useMilliseconds)
  return `${time.display}${time.suffix ? '+' : ''}`
}

/**
 * Phone landscape Timer pane: a fixed set of four compact result cards and the
 * recent solves. It deliberately ignores the desktop Statistics rows and
 * metrics so phone landscape always looks the same.
 */
export function PhoneLandscapePanel({
  solves,
  trimming,
  precision,
  useMilliseconds,
  disabled = false,
  onOpenDetails,
}: Props) {
  const cards = useMemo(() => [
    { key: 'single', label: 'Single', current: calculateLatestSingle(solves), best: calculateBestSingle(solves) },
    { key: 'mo3', label: 'mo3', current: calculateMeanOf3(solves), best: calculateBestMeanOf3(solves) },
    { key: 'ao5', label: 'ao5', current: calculateAverage(solves, 5, trimming), best: calculateBestAverage(solves, 5, trimming) },
    { key: 'ao12', label: 'ao12', current: calculateAverage(solves, 12, trimming), best: calculateBestAverage(solves, 12, trimming) },
  ], [solves, trimming])
  const bestSingle = cards[0]?.best ?? null
  const rows = useMemo(
    () => solves.slice(0, RECENT).map((solve, index) => ({
      solve,
      number: solves.length - index,
      ao5: calculateAverage(solves.slice(index), 5, trimming),
    })),
    [solves, trimming],
  )
  return (
    <section className="phone-landscape-panel" aria-label="Session results" data-testid="phone-landscape-panel">
      <div className="phone-landscape-cards">
        {cards.map(card => (
          <div key={card.key} className="phone-landscape-card" data-testid={`phone-card-${card.key}`}>
            <span className="phone-landscape-card-label">{card.label}</span>
            <strong>{formatStatValue(card.current, precision)}</strong>
            <span className="phone-landscape-card-best">best {formatOptionalTime(card.best, precision)}</span>
          </div>
        ))}
      </div>
      <div className="phone-landscape-recent">
        <span className="phone-landscape-recent-title">
          Recent · {Math.min(RECENT, solves.length)} / {solves.length}
        </span>
        <ol aria-label="Recent results">
          {rows.map(({ solve, number, ao5 }) => {
            const best = bestSingle !== null && effectiveTimeMs(solve) === bestSingle
            return (
              <li key={solve.id}>
                <Button
                  type="button"
                  className={`phone-landscape-row${best ? ' is-best' : ''}${solve.penalty === 'dnf' ? ' is-dnf' : solve.penalty === '+2' ? ' is-plus2' : ''}`}
                  disabled={disabled}
                  aria-label={`Solve ${number}, ${solveLabel(solve, useMilliseconds)}${best ? ', session best' : ''}`}
                  onClick={() => onOpenDetails(solve.id, 1)}
                >
                  <span className="phone-landscape-row-number">#{number}</span>
                  <span className="phone-landscape-row-time">{solveLabel(solve, useMilliseconds)}</span>
                  <span className="phone-landscape-row-ao5">{ao5 === null ? '' : formatStatValue(ao5, precision)}</span>
                </Button>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}
