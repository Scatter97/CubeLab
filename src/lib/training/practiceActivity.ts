import { isDateTimestamp } from '../dates'
import type { TrainingAttempt } from './types'

const DAY_MS = 86_400_000

/** Number of Monday-start weeks displayed in the Training Hub activity grid. */
export const TRAINING_ACTIVITY_WEEKS = 12

export type TrainingActivityLevel = 0 | 1 | 2 | 3 | 4

export interface TrainingActivityDay {
  readonly key: string
  readonly dayNumber: number
  readonly dateMs: number
  readonly attempts: number
  readonly sessions: number
  readonly level: TrainingActivityLevel
  readonly isToday: boolean
  readonly isFuture: boolean
}

export interface TrainingActivityWeek {
  readonly startMs: number
  readonly monthLabel: string
  readonly days: readonly TrainingActivityDay[]
}

export interface TrainingPracticeActivity {
  readonly totalAttempts: number
  readonly activeDaysLast7: number
  readonly attemptsLast7: number
  readonly currentStreak: number
  readonly longestStreak: number
  readonly lastPracticedDayMs: number | null
  readonly lastPracticedDayNumber: number | null
  readonly todayDayNumber: number
  readonly todayYear: number
  readonly weeks: readonly TrainingActivityWeek[]
}

function localDayNumberFromParts(year: number, month: number, day: number): number {
  return Date.UTC(year, month, day) / DAY_MS
}

function localDayNumber(timestamp: number): number {
  const date = new Date(timestamp)
  return localDayNumberFromParts(date.getFullYear(), date.getMonth(), date.getDate())
}

function localDateKeyFromParts(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Map a daily Training attempt count to a 5-step heatmap intensity level (0–4). */
export function trainingActivityLevel(attempts: number): TrainingActivityLevel {
  if (attempts <= 0) return 0
  if (attempts < 10) return 1
  if (attempts < 20) return 2
  if (attempts < 35) return 3
  return 4
}

/**
 * Summarize all Training attempts across categories into a 12-week Monday-first
 * activity calendar, 7-day cadence, streaks, and last practiced local day.
 */
export function buildTrainingPracticeActivity(
  attempts: readonly TrainingAttempt[],
  now = Date.now(),
): TrainingPracticeActivity {
  const today = new Date(now)
  const todayYear = today.getFullYear()
  const todayMonth = today.getMonth()
  const todayDate = today.getDate()
  const todayDayNumber = localDayNumberFromParts(todayYear, todayMonth, todayDate)

  const byDay = new Map<number, { dateMs: number; attempts: number; visits: Set<string> }>()
  let totalAttempts = 0

  for (const attempt of attempts) {
    if (!isDateTimestamp(attempt.createdAt)) continue
    totalAttempts += 1
    const date = new Date(attempt.createdAt)
    const year = date.getFullYear()
    const month = date.getMonth()
    const day = date.getDate()
    const dayNum = localDayNumberFromParts(year, month, day)
    let entry = byDay.get(dayNum)
    if (!entry) {
      entry = {
        dateMs: new Date(year, month, day).getTime(),
        attempts: 0,
        visits: new Set<string>(),
      }
      byDay.set(dayNum, entry)
    }
    entry.attempts += 1
    entry.visits.add(attempt.visitId)
  }

  let activeDaysLast7 = 0
  let attemptsLast7 = 0
  for (let offset = 0; offset < 7; offset += 1) {
    const entry = byDay.get(todayDayNumber - offset)
    if (entry && entry.attempts > 0) {
      activeDaysLast7 += 1
      attemptsLast7 += entry.attempts
    }
  }

  let currentStreak = 0
  let streakCursor = byDay.has(todayDayNumber)
    ? todayDayNumber
    : byDay.has(todayDayNumber - 1)
      ? todayDayNumber - 1
      : null
  while (streakCursor !== null && byDay.has(streakCursor)) {
    currentStreak += 1
    streakCursor -= 1
  }

  const activeDayNumbers = Array.from(byDay.keys()).sort((left, right) => left - right)
  let longestStreak = 0
  let run = 0
  let previousDay: number | null = null
  for (const dayNum of activeDayNumbers) {
    run = previousDay !== null && dayNum === previousDay + 1 ? run + 1 : 1
    if (run > longestStreak) longestStreak = run
    previousDay = dayNum
  }

  let lastPracticedDayNumber: number | null = null
  for (let index = activeDayNumbers.length - 1; index >= 0; index -= 1) {
    const dayNum = activeDayNumbers[index]!
    if (dayNum <= todayDayNumber) {
      lastPracticedDayNumber = dayNum
      break
    }
  }
  if (lastPracticedDayNumber === null && activeDayNumbers.length > 0) {
    lastPracticedDayNumber = activeDayNumbers[activeDayNumbers.length - 1]!
  }
  const lastPracticedDayMs = lastPracticedDayNumber === null
    ? null
    : (byDay.get(lastPracticedDayNumber)?.dateMs ?? null)

  const mondayOffset = (today.getDay() + 6) % 7
  const gridStartDate = new Date(
    todayYear,
    todayMonth,
    todayDate - mondayOffset - (TRAINING_ACTIVITY_WEEKS - 1) * 7,
  )
  const startYear = gridStartDate.getFullYear()
  const startMonth = gridStartDate.getMonth()
  const startDay = gridStartDate.getDate()

  const weekStarts: Date[] = []
  for (let weekIndex = 0; weekIndex < TRAINING_ACTIVITY_WEEKS; weekIndex += 1) {
    weekStarts.push(new Date(startYear, startMonth, startDay + weekIndex * 7))
  }

  const showMonth = weekStarts.map((date, index) => (
    index === 0 || date.getMonth() !== weekStarts[index - 1]!.getMonth()
  ))
  // Avoid overlapping month labels when the opening partial month changes within two columns.
  if (showMonth[1] || showMonth[2]) {
    showMonth[0] = false
  }

  const weeks: TrainingActivityWeek[] = weekStarts.map((weekStart, weekIndex) => {
    const days: TrainingActivityDay[] = []
    for (let weekday = 0; weekday < 7; weekday += 1) {
      const date = new Date(startYear, startMonth, startDay + weekIndex * 7 + weekday)
      const year = date.getFullYear()
      const month = date.getMonth()
      const day = date.getDate()
      const dayNum = localDayNumberFromParts(year, month, day)
      const isFuture = dayNum > todayDayNumber
      const entry = isFuture ? undefined : byDay.get(dayNum)
      const dayAttempts = entry?.attempts ?? 0
      days.push({
        key: localDateKeyFromParts(year, month, day),
        dayNumber: dayNum,
        dateMs: date.getTime(),
        attempts: dayAttempts,
        sessions: entry?.visits.size ?? 0,
        level: trainingActivityLevel(dayAttempts),
        isToday: dayNum === todayDayNumber,
        isFuture,
      })
    }
    return {
      startMs: weekStart.getTime(),
      monthLabel: showMonth[weekIndex]
        ? weekStart.toLocaleDateString(undefined, { month: 'short' })
        : '',
      days,
    }
  })

  return {
    totalAttempts,
    activeDaysLast7,
    attemptsLast7,
    currentStreak,
    longestStreak,
    lastPracticedDayMs,
    lastPracticedDayNumber,
    todayDayNumber,
    todayYear,
    weeks,
  }
}

export function formatLastPracticedDay(
  activity: Pick<TrainingPracticeActivity, 'lastPracticedDayMs' | 'lastPracticedDayNumber' | 'todayDayNumber' | 'todayYear'>,
): string {
  if (activity.lastPracticedDayMs === null || activity.lastPracticedDayNumber === null) {
    return '—'
  }
  if (activity.lastPracticedDayNumber === activity.todayDayNumber) return 'Today'
  if (activity.lastPracticedDayNumber === activity.todayDayNumber - 1) return 'Yesterday'
  const date = new Date(activity.lastPracticedDayMs)
  return date.toLocaleDateString(
    undefined,
    date.getFullYear() === activity.todayYear
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' },
  )
}

export function formatActivityDayTooltip(
  day: Pick<TrainingActivityDay, 'dateMs' | 'attempts' | 'sessions'>,
  todayYear: number,
): string {
  const date = new Date(day.dateMs)
  const dateText = date.toLocaleDateString(
    undefined,
    date.getFullYear() === todayYear
      ? { weekday: 'short', month: 'short', day: 'numeric' }
      : { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' },
  )
  if (day.attempts === 0) return `${dateText} · No practice`
  const attemptsLabel = `${day.attempts.toLocaleString()} ${day.attempts === 1 ? 'attempt' : 'attempts'}`
  const sessionsLabel = `${day.sessions.toLocaleString()} ${day.sessions === 1 ? 'session' : 'sessions'}`
  return `${dateText} · ${attemptsLabel} · ${sessionsLabel}`
}

export { localDayNumber }
