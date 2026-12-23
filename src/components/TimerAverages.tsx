export interface TimerAverage {
  label: 'ao5' | 'ao12'
  value: string
}

/** The current averages shown below the time. */
export function TimerAverages({ averages }: { averages: TimerAverage[] }) {
  if (!averages.length) return null
  return (
    <span className="quick-stats" role="group" aria-label="Current averages">
      {averages.map(({ label, value }) => (
        <span key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </span>
      ))}
    </span>
  )
}

/**
 * Draws them inside the timer surface, right below its digits. The surface has
 * its own label, so the footer repeats them for screen readers.
 */
export function StageAverages({ averages }: { averages: TimerAverage[] }) {
  if (!averages.length) return null
  return (
    <span className="stage-averages" aria-hidden="true">
      <TimerAverages averages={averages} />
    </span>
  )
}
