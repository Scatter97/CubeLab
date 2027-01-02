import type { AverageTrimming, PuzzleEvent, Session, Solve } from '../types'
import { CUBELAB_EVENTS, getEventLabel, isPuzzleEventValue } from './events'
import { formatTime } from './format'
import { calculateAverage, calculateBestSingle, calculateRollingAverages, effectiveTimeMs, type StatResult } from './stats'
import { MAX_STAT_TARGET_MS, MIN_STAT_TARGET_MS } from './statTargets'

export const GOAL_AVERAGES = ['single', 'ao5', 'ao12', 'ao100'] as const
export type GoalAverage = typeof GOAL_AVERAGES[number]
export const GOAL_MINUTES = [15, 30, 45, 60] as const
export type GoalMinutes = typeof GOAL_MINUTES[number]
export const DEFAULT_GOAL_MINUTES: GoalMinutes = 30
const GOAL_CHANGE_DAYS = 30

/** A practice goal: a result strictly under `targetMs`. Each event and average has at most one. */
export interface PracticeGoal {
  event: PuzzleEvent
  average: GoalAverage
  targetMs: number
  /** Minutes to practice each day. */
  minutes: GoalMinutes
  /** When the goal was set. Only later results can reach it. */
  setAt: number
  /** Shown in the top bar. At most one goal is. */
  pinned: boolean
}

/** Names a goal, because no two share an event and an average. */
export const goalKey = (goal: Pick<PracticeGoal, 'event' | 'average'>) => `${goal.event}:${goal.average}`

/** Multi-blind and fewest moves are not scored by time, and MISC mixes puzzles. */
export function canHaveGoal(event: PuzzleEvent): boolean {
  return isPuzzleEventValue(event) && event !== 'misc' && event !== '333mbf' && event !== '333fm'
}

export const goalEvents = () => CUBELAB_EVENTS.filter((event) => canHaveGoal(event.id as PuzzleEvent))

function isOneOf<T>(options: readonly T[], value: unknown): value is T {
  return options.some((option) => option === value)
}

/** A damaged or unknown goal reads as null. */
function parsePracticeGoal(value: unknown): PracticeGoal | null {
  if (typeof value !== 'object' || value === null) return null
  const { event, average, targetMs, minutes, setAt, pinned } = value as Record<string, unknown>
  if (!isPuzzleEventValue(event) || !canHaveGoal(event) || !isOneOf(GOAL_AVERAGES, average)
    || !isOneOf(GOAL_MINUTES, minutes)) return null
  if (typeof targetMs !== 'number' || !Number.isInteger(targetMs)
    || targetMs < MIN_STAT_TARGET_MS || targetMs > MAX_STAT_TARGET_MS) return null
  if (typeof setAt !== 'number' || !Number.isInteger(setAt) || Number.isNaN(new Date(setAt).getTime())) return null
  return { event, average, targetMs, minutes, setAt, pinned: pinned === true }
}

/** Reads the saved goals, or the single `older` goal of settings v37–41, which was always in the top bar. */
export function parsePracticeGoals(value: unknown, older?: unknown): PracticeGoal[] {
  if (value === undefined) {
    const goal = parsePracticeGoal(older)
    return goal ? [{ ...goal, pinned: true }] : []
  }
  const goals = new Map<string, PracticeGoal>()
  let pinned = false
  for (const item of Array.isArray(value) ? value : []) {
    const goal = parsePracticeGoal(item)
    if (!goal || goals.has(goalKey(goal))) continue
    goals.set(goalKey(goal), { ...goal, pinned: goal.pinned && !pinned })
    pinned ||= goal.pinned
  }
  return [...goals.values()]
}

/** Puts `next` in the place of `previous`, or adds it. The first goal goes to the top bar by itself. */
export function saveGoal(goals: readonly PracticeGoal[], previous: PracticeGoal | null, next: Omit<PracticeGoal, 'pinned'>): PracticeGoal[] {
  const index = previous ? goals.findIndex((goal) => goalKey(goal) === goalKey(previous)) : -1
  return index < 0 ? [...goals, { ...next, pinned: !goals.length }] : goals.with(index, { ...next, pinned: goals[index]!.pinned })
}

/** A goal that is left alone takes over the pin of the removed one. Without a pin, none goes to the top bar. */
export function removeGoal(goals: readonly PracticeGoal[], key: string): PracticeGoal[] {
  const left = goals.filter((goal) => goalKey(goal) !== key)
  return left.length === 1 && goals.some((goal) => goal.pinned) ? [{ ...left[0]!, pinned: true }] : left
}

/** Keeps only this goal in the top bar, or none. */
export function pinGoal(goals: readonly PracticeGoal[], key: string | null): PracticeGoal[] {
  return goals.map((goal) => ({ ...goal, pinned: goalKey(goal) === key }))
}

/** The order on screen: the pinned goal, then the others as they were added. */
export function pinnedFirst(goals: readonly PracticeGoal[]): PracticeGoal[] {
  return goals.toSorted((left, right) => Number(right.pinned) - Number(left.pinned))
}

/** The Training workspace is for the 3×3, so only these goals get cross and case practice. */
export function goalUsesTraining(goal: Pick<PracticeGoal, 'event'>): boolean {
  return goal.event === '333' || goal.event === '333oh'
}

/** Whether practice on this page counts toward the goal. */
export function goalBelongsOn(goal: Pick<PracticeGoal, 'event'>, view: 'timer' | 'analytics' | 'training' | 'blind'): boolean {
  return view === 'timer' || (view === 'training' && goalUsesTraining(goal)) || (view === 'blind' && goal.event === '333bf')
}

/** Every official solve of the event across sessions since `since`, newest first. */
export function goalSolves(sessions: readonly Session[], event: PuzzleEvent, since = -Infinity): Solve[] {
  // Stored solves are newest first. The sort is stable, so equal dates keep that order.
  return sessions.filter((session) => !session.unofficial)
    .flatMap((session) => session.solves.filter((solve) => solve.event === event && solve.createdAt >= since))
    .sort((left, right) => right.createdAt - left.createdAt)
}

export function goalAverageSize(average: GoalAverage): number {
  return average === 'single' ? 1 : Number(average.slice(2))
}

/** The result a goal is measured by: the latest average, or the best single. */
export function goalResult(solves: readonly Solve[], average: GoalAverage, trimming: AverageTrimming): StatResult {
  if (average !== 'single') return calculateAverage(solves, goalAverageSize(average), trimming)
  const best = calculateBestSingle(solves)
  return best === null ? null : { status: 'value', ms: best }
}

export interface GoalProgress {
  current: StatResult
  /** Solves still missing before the average exists. */
  solvesNeeded: number
  /** What is left to beat the target, or 0 once it is beaten. Null without a time. */
  toGoMs: number | null
  /** The result now minus the result 30 days ago, so faster is negative. */
  changeMs: number | null
  /** When a result first beat the target after the goal was set. */
  reachedAt: number | null
}

function reachedAt(solves: readonly Solve[], goal: PracticeGoal, trimming: AverageTrimming): number | null {
  const older = solves.findIndex((solve) => solve.createdAt < goal.setAt)
  const since = older < 0 ? solves.length : older
  const size = goalAverageSize(goal.average)
  const times = goal.average === 'single'
    ? solves.slice(0, since).map(effectiveTimeMs)
    // Each window is dated by its newest solve and may reach back past the goal's start.
    : calculateRollingAverages(solves.slice(0, since + size - 1), size, trimming)
      .map((result) => result.status === 'value' ? result.ms : null)
  const first = times.findLastIndex((ms) => ms !== null && ms < goal.targetMs)
  return first < 0 ? null : solves[first]!.createdAt
}

/** `solves` are the goal's solves from `goalSolves`. `dayStart` is today's local midnight. */
export function goalProgress(solves: readonly Solve[], goal: PracticeGoal, trimming: AverageTrimming, dayStart: number): GoalProgress {
  const current = goalResult(solves, goal.average, trimming)
  const ms = current?.status === 'value' ? current.ms : null
  const day = new Date(dayStart)
  const before = new Date(day.getFullYear(), day.getMonth(), day.getDate() - GOAL_CHANGE_DAYS).getTime()
  const then = goalResult(solves.filter((solve) => solve.createdAt < before), goal.average, trimming)
  return {
    current,
    solvesNeeded: Math.max(0, goalAverageSize(goal.average) - solves.length),
    toGoMs: ms === null ? null : ms < goal.targetMs ? 0 : Math.max(10, ms - goal.targetMs),
    changeMs: ms === null || then?.status !== 'value' ? null : ms - then.ms,
    reachedAt: reachedAt(solves, goal, trimming),
  }
}

/** "3×3 ao100" */
export function goalName(goal: Pick<PracticeGoal, 'event' | 'average'>): string {
  return `${getEventLabel(goal.event)} ${goal.average}`
}

/** "3×3 ao100 under 15.00" */
export function goalLabel(goal: Pick<PracticeGoal, 'event' | 'average' | 'targetMs'>): string {
  return `${goalName(goal)} under ${formatTime(goal.targetMs)}`
}
