import { describe, expect, it } from 'vitest'
import { calibration, setupFor } from './persistenceFixtures.test-support'
import {
  buildTrainingPracticeActivity,
  formatActivityDayTooltip,
  formatLastPracticedDay,
  TRAINING_ACTIVITY_WEEKS,
  trainingActivityLevel,
} from './practiceActivity'
import { createTrainingAttempt } from './records'
import { hasRecognition, type TrainingMode, type TrainingSetId } from './types'

function attemptAt(
  year: number,
  month: number,
  day: number,
  options: {
    id: string
    visitId?: string
    setId?: TrainingSetId
    mode?: TrainingMode
    hour?: number
    dnf?: boolean
  },
) {
  const setId = options.setId ?? 'pll'
  const mode = options.mode ?? 'execution'
  const time = new Date(year, month - 1, day, options.hour ?? 14, 0, 0).getTime()
  return createTrainingAttempt({
    id: options.id,
    visitId: options.visitId ?? `visit-${options.id}`,
    rawMs: 2400,
    createdAt: time,
    setup: { ...setupFor(setId, mode), generatedAt: time },
    calibration: mode === 'recognition' && hasRecognition(setId) ? calibration(setId) : null,
    result: { status: 'valid', penalty: options.dnf ? 'dnf' : 'none' },
  })
}

describe('Training practice activity', () => {
  it('returns an empty 12-week Monday-first calendar when no attempts exist', () => {
    // Saturday, Dec 19, 2026
    const now = new Date(2026, 11, 19, 18, 0).getTime()
    const activity = buildTrainingPracticeActivity([], now)

    expect(activity.totalAttempts).toBe(0)
    expect(activity.activeDaysLast7).toBe(0)
    expect(activity.attemptsLast7).toBe(0)
    expect(activity.currentStreak).toBe(0)
    expect(activity.longestStreak).toBe(0)
    expect(activity.lastPracticedDayMs).toBeNull()
    expect(formatLastPracticedDay(activity)).toBe('—')
    expect(activity.weeks).toHaveLength(TRAINING_ACTIVITY_WEEKS)
    expect(activity.weeks.every(week => week.days.length === 7)).toBe(true)

    const lastWeek = activity.weeks[TRAINING_ACTIVITY_WEEKS - 1]!
    // Dec 14 (Mon) .. Dec 19 (Sat, today) .. Dec 20 (Sun, future)
    expect(lastWeek.days[0]?.key).toBe('2026-12-14')
    expect(lastWeek.days[5]?.key).toBe('2026-12-19')
    expect(lastWeek.days[5]?.isToday).toBe(true)
    expect(lastWeek.days[5]?.isFuture).toBe(false)
    expect(lastWeek.days[6]?.key).toBe('2026-12-20')
    expect(lastWeek.days[6]?.isFuture).toBe(true)

    // Opening partial month (Mon Sep 28) is suppressed because Week 1 starts Oct 5
    expect(activity.weeks[0]?.monthLabel).toBe('')
    expect(activity.weeks[1]?.monthLabel).not.toBe('')
  })

  it('aggregates attempts and distinct sessions across all OLL and PLL categories including DNFs', () => {
    const now = new Date(2026, 11, 19, 18, 0).getTime()
    const attempts = [
      attemptAt(2026, 12, 16, { id: 'a1', visitId: 'v1', setId: 'pll', mode: 'recognition' }),
      attemptAt(2026, 12, 16, { id: 'a2', visitId: 'v1', setId: 'pll', mode: 'recognition', dnf: true }),
      attemptAt(2026, 12, 16, { id: 'a3', visitId: 'v2', setId: 'pll', mode: 'execution' }),
      attemptAt(2026, 12, 17, { id: 'a4', visitId: 'v3', setId: 'oll', mode: 'execution' }),
      attemptAt(2026, 12, 18, { id: 'a5', visitId: 'v4', setId: 'oll', mode: 'recognition' }),
      attemptAt(2026, 12, 19, { id: 'a6', visitId: 'v5', setId: 'pll', mode: 'execution' }),
    ]

    const activity = buildTrainingPracticeActivity(attempts, now)
    expect(activity.totalAttempts).toBe(6)
    expect(activity.activeDaysLast7).toBe(4)
    expect(activity.attemptsLast7).toBe(6)
    expect(activity.currentStreak).toBe(4)
    expect(activity.longestStreak).toBe(4)
    expect(formatLastPracticedDay(activity)).toBe('Today')

    const dec16 = activity.weeks[TRAINING_ACTIVITY_WEEKS - 1]!.days[2]!
    expect(dec16.key).toBe('2026-12-16')
    expect(dec16.attempts).toBe(3)
    expect(dec16.sessions).toBe(2)
    expect(dec16.level).toBe(1)
    expect(formatActivityDayTooltip(dec16, 2026)).toContain('3 attempts · 2 sessions')
  })

  it('preserves an active streak through yesterday and tracks longest streak beyond the 12-week window', () => {
    const now = new Date(2026, 11, 19, 18, 0).getTime()
    const attempts = [
      // 5-day streak well outside the 12-week window (May 2026)
      attemptAt(2026, 5, 1, { id: 'm1' }),
      attemptAt(2026, 5, 2, { id: 'm2' }),
      attemptAt(2026, 5, 3, { id: 'm3' }),
      attemptAt(2026, 5, 4, { id: 'm4' }),
      attemptAt(2026, 5, 5, { id: 'm5' }),
      // 2-day streak ending yesterday (Dec 17–18)
      attemptAt(2026, 12, 17, { id: 'd1' }),
      attemptAt(2026, 12, 18, { id: 'd2' }),
    ]

    const activity = buildTrainingPracticeActivity(attempts, now)
    expect(activity.currentStreak).toBe(2)
    expect(activity.longestStreak).toBe(5)
    expect(activity.activeDaysLast7).toBe(2)
    expect(activity.attemptsLast7).toBe(2)
    expect(formatLastPracticedDay(activity)).toBe('Yesterday')
  })

  it('resets current streak after a missed day and handles DST transitions without skipping days', () => {
    // March 10, 2026 (crosses North American spring-forward DST on March 8)
    const now = new Date(2026, 2, 10, 15, 0).getTime()
    const attempts = [
      attemptAt(2026, 3, 6, { id: 's1' }),
      attemptAt(2026, 3, 7, { id: 's2' }),
      attemptAt(2026, 3, 8, { id: 's3' }),
      // Missed March 9 and 10
    ]

    const activity = buildTrainingPracticeActivity(attempts, now)
    expect(activity.currentStreak).toBe(0)
    expect(activity.longestStreak).toBe(3)
    expect(activity.activeDaysLast7).toBe(3)
    expect(formatLastPracticedDay(activity)).toContain('Mar')
    expect(formatLastPracticedDay(activity)).toContain('8')
  })

  it('maps attempt volume to 5 consistent intensity levels and formats singular/empty tooltips', () => {
    expect(trainingActivityLevel(0)).toBe(0)
    expect(trainingActivityLevel(1)).toBe(1)
    expect(trainingActivityLevel(9)).toBe(1)
    expect(trainingActivityLevel(10)).toBe(2)
    expect(trainingActivityLevel(19)).toBe(2)
    expect(trainingActivityLevel(20)).toBe(3)
    expect(trainingActivityLevel(34)).toBe(3)
    expect(trainingActivityLevel(35)).toBe(4)

    const dateMs = new Date(2025, 11, 20).getTime()
    expect(formatActivityDayTooltip({ dateMs, attempts: 0, sessions: 0 }, 2026)).toContain('2025')
    expect(formatActivityDayTooltip({ dateMs, attempts: 0, sessions: 0 }, 2026)).toContain('No practice')
    expect(formatActivityDayTooltip({ dateMs, attempts: 1, sessions: 1 }, 2026)).toContain('1 attempt · 1 session')
  })
})
