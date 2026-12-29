import { useMemo } from 'react'
import { formatTime } from '../lib/format'
import { phaseMeans, phaseTimes } from '../lib/phases'
import type { TimerState } from '../timer/machine'
import type { Solve } from '../types'
import './phases.css'

interface Props {
  phases: readonly string[]
  state: TimerState
  /** Newest first. */
  solves: readonly Solve[]
  useMilliseconds: boolean
  /** Follows the setting that hides the time during a solve. */
  hideRunningTimes: boolean
  /** Shown below the phases while the timer is idle. */
  note?: string
}

/**
 * The phases of a phased session below the time: this solve's while it runs,
 * then the last solve's with the session means. It sits inside the timer
 * surface, which has its own label, so it is hidden from screen readers.
 */
export function PhaseStrip({ phases, state, solves, useMilliseconds, hideRunningTimes, note }: Props) {
  const means = useMemo(() => phaseMeans(solves, phases.length), [phases.length, solves])
  const splits = state.status === 'running' ? state.phases?.splitsMs ?? [] : null
  const last = solves[0] ? phaseTimes(solves[0], phases.length) : null
  const time = (index: number) => {
    if (!splits) return last?.[index]
    if (hideRunningTimes || index >= splits.length) return undefined
    return splits[index]! - (splits[index - 1] ?? 0)
  }
  const show = (ms: number | undefined) => ms === undefined ? '–' : formatTime(ms, useMilliseconds)
  return (
    <>
      <span className="phase-strip" aria-hidden="true" data-testid="phase-strip">
        {phases.map((name, index) => (
          <span key={index} className="phase-strip-item" data-current={splits?.length === index || undefined}>
            <span className="phase-strip-name">{name}</span>
            <strong>{show(time(index))}</strong>
            <span className="phase-strip-mean">
              {means ? <><span>mean </span>{show(means[index])}</> : ' '}
            </span>
          </span>
        ))}
      </span>
      {note && state.status === 'idle' ? <span className="phase-note" data-testid="phase-note">{note}</span> : null}
    </>
  )
}
