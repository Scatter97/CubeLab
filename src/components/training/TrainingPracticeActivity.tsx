import { Button, Card } from '@/components/ui/elements'
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useLocalDayRefresh } from '../../hooks/useLocalDayRefresh'
import {
  buildTrainingPracticeActivity,
  formatActivityDayTooltip,
  formatLastPracticedDay,
  TRAINING_ACTIVITY_WEEKS,
  type TrainingActivityDay,
} from '../../lib/training/practiceActivity'
import type { TrainingAttempt } from '../../lib/training/types'

const WEEKDAY_LABELS = ['M', '', 'W', '', 'F', '', 'S'] as const

function streakLabel(days: number): string {
  return `${days.toLocaleString()} ${days === 1 ? 'day' : 'days'}`
}

export function TrainingPracticeActivity({
  attempts,
  inlineHeadline = false,
}: {
  attempts: readonly TrainingAttempt[]
  /** Puts the 7-day cadence beside the title instead of under it. */
  inlineHeadline?: boolean
}) {
  const localDay = useLocalDayRefresh()
  const activity = useMemo(
    () => buildTrainingPracticeActivity(attempts, localDay),
    [attempts, localDay],
  )
  const selectableDays = useMemo(() => {
    const items: { day: TrainingActivityDay; weekIndex: number; weekday: number }[] = []
    activity.weeks.forEach((week, weekIndex) => {
      week.days.forEach((day, weekday) => {
        if (!day.isFuture) items.push({ day, weekIndex, weekday })
      })
    })
    return items
  }, [activity.weeks])

  const defaultFocusKey = selectableDays[selectableDays.length - 1]?.day.key ?? ''
  const [focusedKey, setFocusedKey] = useState<string | null>(null)
  const [activeTipKey, setActiveTipKey] = useState<string | null>(null)

  const panelRef = useRef<HTMLElement | null>(null)
  const tipRef = useRef<HTMLDivElement | null>(null)
  const cellRefs = useRef(new Map<string, HTMLButtonElement>())

  const rovingKey = focusedKey && selectableDays.some(item => item.day.key === focusedKey)
    ? focusedKey
    : defaultFocusKey

  const activeTipDay = useMemo(() => {
    if (!activeTipKey) return null
    return selectableDays.find(item => item.day.key === activeTipKey)?.day ?? null
  }, [activeTipKey, selectableDays])

  const activeTipText = activeTipDay
    ? formatActivityDayTooltip(activeTipDay, activity.todayYear)
    : null

  useLayoutEffect(() => {
    if (!activeTipKey || !activeTipText) return
    const panel = panelRef.current
    const tip = tipRef.current
    const cell = cellRefs.current.get(activeTipKey)
    if (!panel || !tip || !cell) return

    const panelRect = panel.getBoundingClientRect()
    const cellRect = cell.getBoundingClientRect()
    const tipWidth = tip.offsetWidth
    const tipHeight = tip.offsetHeight
    const rawLeft = cellRect.left - panelRect.left + cellRect.width / 2 - tipWidth / 2
    const maxLeft = Math.max(6, panelRect.width - tipWidth - 6)
    const left = Math.max(6, Math.min(rawLeft, maxLeft))
    const aboveTop = cellRect.top - panelRect.top - tipHeight - 6
    const top = aboveTop >= 6 ? aboveTop : cellRect.bottom - panelRect.top + 6
    tip.style.left = `${left}px`
    tip.style.top = `${top}px`
    tip.style.visibility = 'visible'
  }, [activeTipKey, activeTipText])

  const indexByKey = useMemo(() => {
    const map = new Map<string, number>()
    selectableDays.forEach((item, index) => map.set(item.day.key, index))
    return map
  }, [selectableDays])

  function focusIndex(nextIndex: number) {
    const clamped = Math.max(0, Math.min(selectableDays.length - 1, nextIndex))
    const target = selectableDays[clamped]
    if (!target) return
    setFocusedKey(target.day.key)
    setActiveTipKey(target.day.key)
    cellRefs.current.get(target.day.key)?.focus()
  }

  function handleCellKeyDown(event: KeyboardEvent<HTMLButtonElement>, dayKey: string) {
    const current = indexByKey.get(dayKey)
    if (current === undefined) return
    switch (event.key) {
      case 'ArrowUp':
        event.preventDefault()
        focusIndex(current - 1)
        break
      case 'ArrowDown':
        event.preventDefault()
        focusIndex(current + 1)
        break
      case 'ArrowLeft':
        event.preventDefault()
        focusIndex(current - 7)
        break
      case 'ArrowRight':
        event.preventDefault()
        focusIndex(current + 7)
        break
      case 'Home':
        event.preventDefault()
        focusIndex(0)
        break
      case 'End':
        event.preventDefault()
        focusIndex(selectableDays.length - 1)
        break
      case 'Escape':
        if (activeTipKey !== null) {
          event.preventDefault()
          setActiveTipKey(null)
        }
        break
      default:
        break
    }
  }

  const lastPracticed = formatLastPracticedDay(activity)
  const headline = activity.totalAttempts === 0 ? null : (
    <div className="training-activity-headline">
      <p className="training-activity-cadence">
        <strong>{activity.activeDaysLast7}</strong> of the last 7 days
      </p>
      {activity.currentStreak >= 2 ? (
        <span className="training-activity-streak">
          {activity.currentStreak}-day streak
        </span>
      ) : null}
    </div>
  )

  return (
    <Card
      ref={panelRef}
      className="panel training-hub-panel training-hub-activity-panel"
      aria-labelledby="training-hub-activity-title"
      onMouseLeave={() => setActiveTipKey(null)}
    >
      <div className="training-hub-cases">
        <h2 id="training-hub-activity-title">Practice activity</h2>
        {inlineHeadline ? headline : null}
      </div>

      {activity.totalAttempts === 0 ? (
        <p className="training-muted training-activity-empty">
          No practice yet. Days you train appear here after your first attempt.
        </p>
      ) : inlineHeadline ? null : headline}

      <div className="training-activity-calendar">
        <div
          className="training-activity-grid"
          role="group"
          aria-label={`Practice days, last ${TRAINING_ACTIVITY_WEEKS} weeks`}
        >
          <span aria-hidden="true" />
          {activity.weeks.map((week, weekIndex) => (
            <span
              key={week.startMs}
              className={`training-activity-axis training-activity-month${weekIndex === activity.weeks.length - 1 ? ' is-end' : ''}`}
              style={{ gridRow: 1, gridColumn: weekIndex + 2 }}
              aria-hidden="true"
            >
              {week.monthLabel}
            </span>
          ))}
          {WEEKDAY_LABELS.map((label, weekday) => (
            <span
              key={weekday}
              className="training-activity-axis training-activity-weekday"
              style={{ gridRow: weekday + 2, gridColumn: 1 }}
              aria-hidden="true"
            >
              {label}
            </span>
          ))}
          {activity.weeks.map((week, weekIndex) =>
            week.days.map((day, weekday) => {
              const gridStyle = { gridRow: weekday + 2, gridColumn: weekIndex + 2 }
              if (day.isFuture) {
                return (
                  <span
                    key={day.key}
                    className="training-activity-cell is-future"
                    style={gridStyle}
                    aria-hidden="true"
                  />
                )
              }
              const label = formatActivityDayTooltip(day, activity.todayYear)
              return (
                <Button
                  key={day.key}
                  ref={node => {
                    if (node) cellRefs.current.set(day.key, node)
                    else cellRefs.current.delete(day.key)
                  }}
                  type="button"
                  className={`training-activity-cell level-${day.level}${day.isToday ? ' is-today' : ''}`}
                  style={gridStyle}
                  tabIndex={rovingKey === day.key ? 0 : -1}
                  aria-label={label}
                  data-activity-date={day.key}
                  data-activity-level={day.level}
                  onMouseEnter={() => setActiveTipKey(day.key)}
                  onFocus={() => {
                    setFocusedKey(day.key)
                    setActiveTipKey(day.key)
                  }}
                  onBlur={event => {
                    if (!panelRef.current?.contains(event.relatedTarget as Node | null)) {
                      setActiveTipKey(null)
                    }
                  }}
                  onClick={() => {
                    setFocusedKey(day.key)
                    setActiveTipKey(day.key)
                  }}
                  onKeyDown={event => handleCellKeyDown(event, day.key)}
                />
              )
            }),
          )}
        </div>

        <div className="training-activity-legend" aria-hidden="true">
          <span>Less</span>
          {([0, 1, 2, 3, 4] as const).map(level => (
            <span
              key={level}
              className={`training-activity-legend-swatch level-${level}`}
            />
          ))}
          <span>More</span>
        </div>
      </div>

      <dl className="training-hub-stats training-activity-rows">
        <div>
          <dt>Current streak</dt>
          <dd>{streakLabel(activity.currentStreak)}</dd>
        </div>
        <div>
          <dt>Longest streak</dt>
          <dd>{streakLabel(activity.longestStreak)}</dd>
        </div>
        <div>
          <dt>Attempts (7 days)</dt>
          <dd>{activity.attemptsLast7.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Last practiced</dt>
          <dd>{lastPracticed}</dd>
        </div>
      </dl>

      {activeTipText ? (
        <div
          ref={tipRef}
          className="training-activity-tip"
          role="tooltip"
          style={{ visibility: 'hidden' }}
        >
          {activeTipText}
        </div>
      ) : null}
    </Card>
  )
}
