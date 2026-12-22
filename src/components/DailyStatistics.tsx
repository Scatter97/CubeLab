import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { usePostPaintValue } from '../hooks/usePostPaintValue'
import { countPeriods, heatLevel, heatMonths, periodDate, periodIndex, type Period } from '../lib/dailyStats'
import { getEventLabel } from '../lib/events'
import type { Session } from '../types'
import { ArrowLeftIcon, ArrowRightIcon, SlidersIcon } from './Icons'
import { DailyStatsTool } from './SessionTools'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const views = ['Table', 'Heat map', 'Times'] as const

interface Props {
  sessions: readonly Session[]
  activeSessionId: string
  disabled: boolean
}

export const DailyStatistics = memo(function DailyStatistics({ sessions, activeSessionId, disabled }: Props) {
  const [view, setView] = useState<typeof views[number]>('Table')
  const [scope, setScope] = useState('current')
  const [options, setOptions] = useState<TableOptions>({ period: 'day', hour: 0, weekStart: 0, columns: 3, offset: 0 })
  // Keep the cross-session aggregation off the timer stop frame too.
  const deferred = usePostPaintValue(sessions)
  const displayed = deferred.some(session => session.id === activeSessionId) ? deferred : sessions
  return (
    <fieldset className="daily-tool" disabled={disabled} aria-label="Daily statistics">
      <div className="daily-views" role="group" aria-label="Daily statistics view">
        {views.map(name => (
          <button type="button" key={name} aria-pressed={view === name} onClick={() => setView(name)}>{name}</button>
        ))}
      </div>
      {view === 'Table' ? (
        <PeriodTable sessions={displayed} options={options} update={patch => setOptions({ ...options, ...patch })} />
      ) : view === 'Heat map' ? (
        <HeatMap sessions={displayed} activeId={activeSessionId} scope={scope} setScope={setScope} />
      ) : (
        <DailyStatsTool solves={displayed.find(session => session.id === activeSessionId)?.solves ?? []} />
      )}
    </fieldset>
  )
})

interface TableOptions {
  period: Period
  hour: number
  weekStart: number
  columns: number
  offset: number
}

function PeriodTable({ sessions, options, update }: {
  sessions: readonly Session[]
  options: TableOptions
  update: (patch: Partial<TableOptions>) => void
}) {
  const { period, hour, weekStart, columns, offset } = options
  const [editing, setEditing] = useState(false)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    let timer: number
    function schedule() {
      const next = new Date()
      next.setHours(next.getHours() + 1, 0, 0, 0)
      timer = window.setTimeout(() => {
        setNow(Date.now())
        schedule()
      }, next.getTime() - Date.now())
    }
    schedule()
    return () => window.clearTimeout(timer)
  }, [])
  const rows = useMemo(() => countPeriods(sessions, period, hour, weekStart), [sessions, period, hour, weekStart])
  const latest = periodIndex(now, period, hour, weekStart) - offset
  const indices = Array.from({ length: columns }, (_, i) => latest - i)

  if (editing) return (
    <div className="daily-settings tool-scroll">
      <label>Day starts at
        <select value={hour} onChange={e => update({ hour: Number(e.target.value), offset: 0 })}>
          {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{String(i).padStart(2, '0')}:00</option>)}
        </select>
      </label>
      <label>Week starts on
        <select value={weekStart} onChange={e => update({ weekStart: Number(e.target.value), offset: 0 })}>
          {weekdays.map((name, i) => <option key={name} value={i}>{name}</option>)}
        </select>
      </label>
      <button type="button" onClick={() => setEditing(false)}>Done</button>
    </div>
  )
  return (
    <>
      <div className="daily-controls">
        <select aria-label="Period" value={period} onChange={e => update({ period: e.target.value as Period, offset: 0 })}>
          <option value="day">Day</option>
          <option value="week">Week</option>
          <option value="month">Month</option>
          <option value="year">Year</option>
        </select>
        <button type="button" aria-label="Period settings" title="Period settings" onClick={() => setEditing(true)}><SlidersIcon size={13} /></button>
        <button type="button" aria-label="Newer period" title="Newer period" disabled={!offset} onClick={() => update({ offset: offset - 1 })}><ArrowLeftIcon size={13} /></button>
        <button type="button" aria-label="Older period" title="Older period" onClick={() => update({ offset: offset + 1 })}><ArrowRightIcon size={13} /></button>
        <button type="button" aria-label="Remove column" title="Remove column" disabled={columns === 1} onClick={() => update({ columns: columns - 1 })}>−</button>
        <button type="button" aria-label="Add column" title="Add column" onClick={() => update({ columns: columns + 1 })}>+</button>
      </div>
      <div className="tool-scroll daily-grid" key={period}>
        <table className="tool-table" aria-label="Valid solves / total attempts">
          <thead><tr>
            <th scope="col">Solves<small>Valid/total</small></th>
            {indices.map(index => {
              const date = periodDate(index, period, weekStart)
              const year = date.getUTCFullYear()
              const month = months[date.getUTCMonth()]
              const day = date.getUTCDate()
              const label = period === 'year' ? year : period === 'month' ? month : month + ' ' + day
              const full = (period === 'week' ? 'Week of ' : '') + label + (period === 'year' ? '' : ' ' + year)
              return (
                <th key={index} scope="col" aria-label={full} title={full}>
                  {label}{period !== 'year' && <small>{year}</small>}
                </th>
              )
            })}
          </tr></thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.id}>
                <th scope="row" title={row.name}><span>{row.name}</span></th>
                {indices.map(index => {
                  const count = row.counts.get(index)
                  return <td key={index}>{count ? <><b>{count.valid}</b>/{count.total}</> : '—'}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p className="tool-note">No dated solves yet.</p>}
      </div>
    </>
  )
}

function HeatMap({ sessions, activeId, scope, setScope }: {
  sessions: readonly Session[]
  activeId: string
  scope: string
  setScope: (scope: string) => void
}) {
  const events = [...new Set(sessions.map(s => s.event ?? '333'))]
  const selected = scope === 'all' || sessions.some(s => scope === 'session:' + s.id || scope === 'event:' + (s.event ?? '333'))
    ? scope : 'current'
  const activity = useMemo(() => heatMonths(sessions.filter(s =>
    selected === 'all' || (selected === 'current' && s.id === activeId) ||
    selected === 'session:' + s.id || selected === 'event:' + (s.event ?? '333'),
  )), [selected, activeId, sessions])
  return (
    <>
      <select aria-label="Heat map scope" value={selected} onChange={e => setScope(e.target.value)}>
        <option value="current">Current session</option>
        <option value="all">All sessions</option>
        <optgroup label="Sessions">
          {sessions.map(s => <option key={s.id} value={'session:' + s.id}>{s.name}</option>)}
        </optgroup>
        <optgroup label="Events">
          {events.map(event => <option key={event} value={'event:' + event}>{getEventLabel(event)}</option>)}
        </optgroup>
      </select>
      {activity.length ? <Calendar key={selected + ':' + activeId} activity={activity} /> :
        <p className="tool-note">No activity since 2000 for this selection.</p>}
    </>
  )
}

function description(label: string, count: number) {
  return label + ' · ' + count + (count === 1 ? ' solve' : ' solves')
}

// Each month has one tab stop. Arrow keys follow the calendar grid.
function moveInMonth(event: KeyboardEvent<HTMLDivElement>) {
  const keys: Record<string, number> = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }
  const step = keys[event.key]
  if (!step) return
  event.preventDefault()
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  const last = buttons.length - 1
  const next = index === 0 ? (step > 0 ? 1 : last) : Math.min(last, Math.max(0, index + step))
  buttons[next]?.focus()
}

function Calendar({ activity }: { activity: ReturnType<typeof heatMonths> }) {
  const rail = useRef<HTMLDivElement>(null)
  const [pick, setPick] = useState<{ year: number; month: number; day?: number }>()
  const picked = activity.find(m => m.year === pick?.year && m.month === pick.month)
  const current = picked ?? activity[activity.length - 1]!
  const label = months[current.month] + ' '
  const day = picked && pick?.day
  const info = day !== undefined && current.days[day] !== undefined
    ? description(label + (day + 1) + ', ' + current.year, current.days[day])
    : description(label + current.year, current.total)
  useLayoutEffect(() => {
    const el = rail.current
    if (!el) return
    el.scrollLeft = el.scrollWidth
    function wheel(e: WheelEvent) {
      if (!el || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY) || el.scrollWidth <= el.clientWidth) return
      el.scrollLeft += e.deltaY
      e.preventDefault()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [activity.length])

  const cells = useMemo(() => activity.map(({ year, month, total, days, start }) => {
    const name = months[month] + ' '
    const showMonth = () => setPick({ year, month })
    return (
      <div className="daily-month" key={year + '-' + month} onKeyDown={moveInMonth}>
        <button type="button" aria-label={description(name + year, total)} title="Use arrow keys to inspect days"
          onMouseEnter={showMonth} onFocus={showMonth} onClick={showMonth}>{name}{year}</button>
        <div className="daily-days">
          {days.map((count, d) => {
            const showDay = () => setPick({ year, month, day: d })
            const text = description(name + (d + 1) + ', ' + year, count)
            return (
              <button type="button" key={d} aria-label={text} tabIndex={-1}
                style={d === 0 ? { gridRow: start + 1 } : undefined} data-level={heatLevel(count)}
                onMouseEnter={showDay} onFocus={showDay} onClick={showDay} />
            )
          })}
        </div>
      </div>
    )
  }), [activity])
  return (
    <div className="daily-calendar">
      <output>{info}</output>
      <div className="daily-rail" ref={rail} tabIndex={-1}>
        <div className="daily-weekdays" aria-hidden="true">{weekdays.map(name => <span key={name}>{name}</span>)}</div>
        {cells}
      </div>
      <div className="daily-key" aria-label="Solves per day">
        {['0', '1–9', '10–29', '30–99', '100+'].map((text, level) => (
          <span key={text}><i data-level={level} />{text}</span>
        ))}
      </div>
    </div>
  )
}
