import { formatTime } from '../lib/format'
import { phaseTimes } from '../lib/phases'
import type { Solve } from '../types'
import './phases.css'

/** One solve's phases, or nothing for a solve without them. */
export function PhaseTimes({ solve, phases }: { solve: Solve; phases: readonly string[] | undefined }) {
  const times = phases && phaseTimes(solve, phases.length)
  if (!phases || !times) return null
  return (
    <dl className="phase-times" data-testid="solve-phases">
      {phases.map((name, index) => (
        <div key={index}><dt>{name}</dt><dd>{formatTime(times[index]!)}</dd></div>
      ))}
    </dl>
  )
}
