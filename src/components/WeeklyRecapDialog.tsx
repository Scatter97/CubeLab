import { Checkbox } from '@/components/ui/controls'
import { Button, Table } from '@/components/ui/elements'
import { useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { useWeeklyRecap, useWeeklyRecapNoticeState, type RecapStatistics } from '../hooks/useWeeklyRecap'
import { addLocalDays } from '../lib/analytics'
import { getEventLabel } from '../lib/events'
import { formatOptionalTime, formatTimeChange, formatTimeWithPrecision } from '../lib/format'
import { RECAP_COMPARE_MIN, weeksAround, weekStart, type WeeklyRecap } from '../lib/weeklyRecap'
import { changeWeeklyRecapNotice } from '../lib/weeklyRecapNotice'
import type { Session, StatPrecision } from '../types'
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon } from './Icons'
import './weekly-recap.css'

interface WeeklyRecapDialogProps {
  sessions: Session[]
  statistics: RecapStatistics
  precision: StatPrecision
  onClose: () => void
}

function dayName(timestamp: number, weekday: 'short' | 'long'): string {
  return new Date(timestamp).toLocaleDateString(undefined, { weekday })
}

function formatWeek(start: number, now: number): string {
  const end = addLocalDays(start, 6)
  const year = (timestamp: number) => new Date(timestamp).getFullYear()
  const date = (timestamp: number, withYear: boolean) => new Date(timestamp).toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' } : {}),
  })
  return `${date(start, false)} – ${date(end, year(end) !== year(now))}`
}

function SolvesByDay({ recap }: { recap: WeeklyRecap }) {
  const most = Math.max(1, ...recap.days)
  return (
    <ol className="weekly-recap-days" aria-label="Solves each day">
      {recap.days.map((count, index) => {
        const day = addLocalDays(recap.start, index)
        return (
          <li key={day}>
            <span className="weekly-recap-bar">
              <span className="weekly-recap-count">{count || ''}</span>
              <span className="weekly-recap-fill" style={{ '--share': count / most } as CSSProperties} />
            </span>
            <span aria-hidden="true">{dayName(day, 'short')}</span>
            <span className="sr-only">{dayName(day, 'long')}{count ? '' : ', no solves'}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** The new time less the old one, or a dash when there is nothing to compare. */
function Change({ ms, previousMs }: { ms: number | null | undefined; previousMs: number | null | undefined }) {
  if (ms == null || previousMs == null) return '—'
  const change = ms - previousMs
  return <span className={change < 0 ? 'is-faster' : change > 0 ? 'is-slower' : undefined}>{formatTimeChange(change)}</span>
}

function Tile({ title, value, lines = [], testId }: { title: string; value: ReactNode; lines?: string[]; testId: string }) {
  return (
    <div className="weekly-recap-tile" data-testid={testId}>
      <dt>{title}</dt>
      <dd><strong>{value}</strong>{lines.map((line) => <span key={line}>{line}</span>)}</dd>
    </div>
  )
}

function RecapBody({ recap, precision }: { recap: WeeklyRecap; precision: StatPrecision }) {
  if (recap.solves === 0) return <p className="weekly-recap-empty">No solves this week.</p>
  const { biggestDrop: drop, averageChange: average } = recap
  const time = (ms: number) => formatTimeWithPrecision(ms, precision)
  return (
    <>
      <dl className="weekly-recap-tiles">
        <Tile testId="weekly-recap-solves" title="Solves" value={recap.solves} lines={[`${recap.previousSolves} the week before`]} />
        <Tile testId="weekly-recap-bests" title="Personal bests" value={recap.bests.length} />
        <Tile testId="weekly-recap-drop" title="Biggest PB drop"
          value={<Change ms={drop?.ms} previousMs={drop?.previousMs} />}
          lines={drop ? [`${getEventLabel(drop.event)} ${drop.label}`, `${time(drop.ms)}, was ${time(drop.previousMs)}`] : []} />
        <Tile testId="weekly-recap-average" title="Average change"
          value={<Change ms={average?.ms} previousMs={average?.previousMs} />}
          lines={average ? [getEventLabel(average.event), `${time(average.ms)}, was ${time(average.previousMs)}`]
            : [`Needs ${RECAP_COMPARE_MIN} solves of an event in two weeks in a row`]} />
      </dl>
      <SolvesByDay recap={recap} />
      {recap.bests.length ? (
        <Table className="weekly-recap-table" data-testid="weekly-recap-best-table">
          <caption>Personal bests</caption>
          <thead><tr><th scope="col">Event</th><th scope="col">Result</th><th scope="col">New</th><th scope="col">Was</th><th scope="col">Change</th></tr></thead>
          <tbody>
            {recap.bests.map(({ event, label, ms, previousMs }) => (
              <tr key={`${event} ${label}`}>
                <th scope="row">{getEventLabel(event)}</th>
                <td>{label}</td>
                <td className="is-new">{time(ms)}</td>
                <td>{time(previousMs)}</td>
                <td><Change ms={ms} previousMs={previousMs} /></td>
              </tr>
            ))}
          </tbody>
        </Table>
      ) : null}
      <Table className="weekly-recap-table" data-testid="weekly-recap-event-table">
        <caption>Averages</caption>
        <thead><tr><th scope="col">Event</th><th scope="col">Solves</th><th scope="col">Average</th><th scope="col">Week before</th><th scope="col">Change</th></tr></thead>
        <tbody>
          {recap.events.map(({ event, solves, averageMs, previousMs }) => (
            <tr key={event}>
              <th scope="row">{getEventLabel(event)}</th>
              <td>{solves}</td>
              <td>{formatOptionalTime(averageMs, precision)}</td>
              <td>{formatOptionalTime(previousMs, precision)}</td>
              <td><Change ms={averageMs} previousMs={previousMs} /></td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  )
}

/** The solves, personal bests and averages of one week. */
export function WeeklyRecapDialog({ sessions, statistics, precision, onClose }: WeeklyRecapDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(true)
  const titleId = useId()
  const [now] = useState(() => Date.now())
  const thisWeek = weekStart(now)
  // Opens on the newest finished week with solves.
  const [week, setWeek] = useState(() => weeksAround(sessions, thisWeek).previous ?? thisWeek)
  const recap = useWeeklyRecap(sessions, week, statistics)
  const { previous, next } = useMemo(() => weeksAround(sessions, week), [sessions, week])
  const { show } = useWeeklyRecapNoticeState()
  // Close the native dialog while it is still connected. It then gives the
  // focus back, and WebKit does not leave the page behind it inert.
  const close = () => {
    dialogRef.current?.close()
    onClose()
  }

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog weekly-recap-dialog"
      aria-labelledby={titleId}
      data-testid="weekly-recap-dialog"
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) close()
      }}
    >
      <div className="dialog-content settings-content">
        <header className="settings-header about-dialog-header">
          <h2 id={titleId} className="about-dialog-title">Weekly recap</h2>
          <Button type="button" className="icon-button settings-close" aria-label="Close weekly recap" title="Close weekly recap" onClick={close}>
            <CloseIcon size={16} />
          </Button>
        </header>
        <div className="weekly-recap-week">
          <Button type="button" className="icon-button" aria-label="Earlier week" title="Earlier week"
            disabled={previous === null} onClick={() => previous !== null && setWeek(previous)}>
            <ArrowLeftIcon size={16} />
          </Button>
          <p role="status" data-testid="weekly-recap-week">
            {week === thisWeek ? <strong>This week so far</strong> : week === addLocalDays(thisWeek, -7) ? <strong>Last week</strong> : null}
            <span>{formatWeek(week, now)}</span>
          </p>
          <Button type="button" className="icon-button" aria-label="Later week" title="Later week"
            disabled={next === null} onClick={() => next !== null && setWeek(next)}>
            <ArrowRightIcon size={16} />
          </Button>
        </div>
        <div className="weekly-recap-body" role="region" aria-label="Week details" tabIndex={0} aria-busy={recap === null}>
          {recap ? <RecapBody recap={recap} precision={precision} /> : null}
        </div>
        <footer className="settings-footer weekly-recap-footer">
          <label>
            <Checkbox checked={show} onCheckedChange={(next) => changeWeeklyRecapNotice({ show: next })} />
            <span>Highlight the button each new week</span>
          </label>
          <Button type="button" className="button button-primary" onClick={close}>Done</Button>
        </footer>
      </div>
    </dialog>
  )
}
