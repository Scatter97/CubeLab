import { Card } from '@/components/ui/elements'
import { useCallback, useId, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'

interface Props {
  count?: string
  empty: string
  hasRows: boolean
  renderRows: (measurement: boolean) => ReactNode
  headingAction?: ReactNode
  footer?: ReactNode
  onMinimumHeightChange?: (height: number) => void
  style?: CSSProperties
}

export function StatisticsPanel({ count, empty, hasRows, renderRows, headingAction, footer, onMinimumHeightChange, style }: Props) {
  const titleId = useId()
  const measure = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLDivElement>(null)
  const footerBox = useRef<HTMLDivElement>(null)
  const reportMinimum = useCallback(() => {
    const height = measure.current?.offsetHeight
    if (height && heading.current && footerBox.current) {
      onMinimumHeightChange?.(height + heading.current.offsetHeight + footerBox.current.offsetHeight)
    }
  }, [onMinimumHeightChange])

  useLayoutEffect(reportMinimum)

  useLayoutEffect(() => {
    const sample = measure.current
    if (!sample || !onMinimumHeightChange || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(reportMinimum)
    observer.observe(sample)
    if (heading.current) observer.observe(heading.current)
    if (footerBox.current) observer.observe(footerBox.current)
    return () => observer.disconnect()
  }, [onMinimumHeightChange, reportMinimum])

  const content = (measurement: boolean) => (
    hasRows
      ? <div className="stats-grid">{renderRows(measurement)}</div>
      : <p className={measurement ? 'stats-empty-measure' : 'stats-empty'}>{empty}</p>
  )

  return (
    <Card className="panel stats-panel" aria-labelledby={titleId} style={style}>
      <div className="stats-panel-measure" ref={measure} aria-hidden="true" inert>
        {content(true)}
      </div>
      <div className="stats-scroll">
        <div className="panel-heading" ref={heading}>
          <h2 id={titleId}>Statistics</h2>
          <div className="statistics-heading-meta">
            {count && <span className="count-pill">{count}</span>}
            {headingAction}
          </div>
        </div>
        {content(false)}
        <div className="stats-footer" ref={footerBox}>{footer}</div>
      </div>
    </Card>
  )
}

interface StatCell {
  text: string
  className?: string
  testId?: string
  title?: string
}

export function StatColumns({ label, current, best }: { label: string; current?: StatCell; best?: StatCell }) {
  return (
    <span className={`stat-main${current ? ' has-current' : ''}${best ? ' has-best' : ''}`}>
      <span className="stat-label">{label}</span>
      {current ? (
        <span className={`stat-current ${current.className ?? ''}`}>
          <span>Current</span>
          <strong data-testid={current.testId} title={current.title}>{current.text}</strong>
        </span>
      ) : null}
      {best ? (
        <span className={`stat-best ${best.className ?? ''}`}>
          <span>Best</span>
          <strong data-testid={best.testId} title={best.title}>{best.text}</strong>
        </span>
      ) : null}
    </span>
  )
}
