import { memo, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { usePostPaintValue } from '../hooks/usePostPaintValue'
import { getEventLabel } from '../lib/events'
import { heatLevel, heatMonths } from '../lib/heatMap'
import type { Session } from '../types'
import { AdaptiveSelect } from './ShadcnSelectAdapter'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

interface Props {
  sessions: readonly Session[]
  activeSessionId: string
  disabled: boolean
}

export const HeatMapTool = memo(function HeatMapTool({ sessions, activeSessionId, disabled }: Props) {
  const [scope, setScope] = useState('current')
  // Keep the cross-session aggregation off the timer stop frame too.
  const deferred = usePostPaintValue(sessions)
  const displayed = deferred.some(session => session.id === activeSessionId) ? deferred : sessions
  const events = [...new Set(displayed.map(s => s.event ?? '333'))]
  const selected = scope === 'all' || displayed.some(s => scope === 'session:' + s.id || scope === 'event:' + (s.event ?? '333'))
    ? scope : 'current'
  const activity = useMemo(() => heatMonths(displayed.filter(s =>
    selected === 'all' || (selected === 'current' && s.id === activeSessionId) ||
    selected === 'session:' + s.id || selected === 'event:' + (s.event ?? '333'),
  )), [selected, activeSessionId, displayed])
  return (
    <fieldset className="daily-tool" disabled={disabled} aria-label="Heat map">
      <AdaptiveSelect
        ariaLabel="Heat map scope"
        value={selected}
        onChange={setScope}
        shadcnClassName="w-full"
        options={[
          { value: 'current', label: 'Current session' },
          { value: 'all', label: 'All sessions' },
        ]}
        optionGroups={[
          {
            label: 'Sessions',
            options: displayed.map((session) => ({
              value: 'session:' + session.id,
              label: session.name,
            })),
          },
          {
            label: 'Events',
            options: events.map((event) => ({
              value: 'event:' + event,
              label: getEventLabel(event),
            })),
          },
        ]}
      />
      {activity.length ? <Calendar key={selected + ':' + activeSessionId} activity={activity} /> :
        <p className="tool-note">No activity since 2000 for this selection.</p>}
    </fieldset>
  )
})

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
