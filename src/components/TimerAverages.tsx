import { Fragment } from 'react'

export interface TimerAverage {
  label: 'ao5' | 'ao12'
  value: string
  /** Shows the solves behind the value. Absent until a full window exists. */
  onOpen?: () => void
}

interface Props {
  averages: TimerAverage[]
  /**
   * `button`: rows that open their solves. `mouse`: the same, but not reachable
   * by keyboard, because AverageButtons covers that. `drawing`: plain rows.
   */
  rows?: 'button' | 'mouse' | 'drawing'
  /** Presses during a solve belong to the timer below the rows. */
  timing?: boolean
}

/** The current averages shown below the time. */
export function TimerAverages({ averages, rows = 'button', timing = false }: Props) {
  if (!averages.length) return null
  return (
    <span className="quick-stats" role="group" aria-label="Current averages" data-timing={timing || undefined}>
      {averages.map(({ label, value, onOpen }) => {
        const content = <><span>{label}</span><strong>{value}</strong></>
        return onOpen && rows !== 'drawing' ? (
          <button key={label} type="button" aria-haspopup="dialog" aria-label={`Current ${label} ${value}`}
            tabIndex={rows === 'mouse' ? -1 : undefined}
            // A click keeps focus where it was, so the row shows no outline afterwards.
            onMouseDown={event => event.preventDefault()}
            onClick={onOpen}>{content}</button>
        ) : <span key={label} data-average={onOpen ? label : undefined}>{content}</span>
      })}
    </span>
  )
}

/**
 * Draws them right below the digits. The timer surface is one button, so there
 * they are a drawing and TimerStage finds which row was clicked.
 */
export function StageAverages({ averages, rows }: Pick<Props, 'averages' | 'rows'>) {
  if (!averages.length) return null
  return (
    <span className="stage-averages" aria-hidden="true">
      <TimerAverages averages={averages} rows={rows} />
    </span>
  )
}

/** Reads the drawn averages to screen readers and opens them from the keyboard. */
export function AverageButtons({ averages }: Pick<Props, 'averages'>) {
  if (!averages.length) return null
  return (
    <span className="sr-only" role="group" aria-label="Current averages">
      {averages.map(({ label, value, onOpen }, index) => (
        <Fragment key={label}>
          {index > 0 && ', '}
          {onOpen
            ? <button type="button" aria-haspopup="dialog" data-average-button={label} onClick={onOpen}>{`${label} ${value}`}</button>
            : `${label} ${value}`}
        </Fragment>
      ))}
    </span>
  )
}

/** What can be opened at a point: a drawn average, or Share on a new best. */
export function stageTargetAt(surface: Element, x: number, y: number): string | null {
  for (const row of surface.querySelectorAll<HTMLElement>('[data-average], [data-share]')) {
    const box = row.getBoundingClientRect()
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return row.dataset.average ?? 'share'
  }
  return null
}
