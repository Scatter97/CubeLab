import type { PuzzleEvent } from '../types'
import { percentileSorted, standardDeviation, type AnalyticsSolve } from './analytics'
import { getEventDefinition } from './events'
import { phaseTimes } from './phases'

/** The most solves the latest side of the comparison holds. */
export const BREAKDOWN_LATEST_SOLVES = 50
/** Solves needed for a suggestion, for a rolling mean and on each side of a comparison. */
export const BREAKDOWN_MIN_SOLVES = 12

export interface BreakdownGroup {
  key: string
  event: PuzzleEvent
  steps: readonly string[]
  /** Solves with a time for every step, oldest first. DNFs are left out. */
  solves: readonly AnalyticsSolve[]
  /** `times[step][solve]`, in milliseconds. */
  times: readonly (readonly number[])[]
}

/** Every solve of a session shares its list of names, so each list is read once. */
const namesKeys = new WeakMap<readonly string[], string>()
function stepsKey(event: PuzzleEvent, phases: readonly string[]): string {
  let names = namesKeys.get(phases)
  if (names === undefined) {
    names = JSON.stringify(phases.map((name) => name.toLowerCase()))
    namesKeys.set(phases, names)
  }
  return `${event} ${names}`
}

/**
 * Solves that can be compared step by step: the same event and the same step
 * names, whichever session they are in. The most recently used group is first.
 */
export function breakdownGroups(solves: readonly AnalyticsSolve[]): BreakdownGroup[] {
  const groups = new Map<string, {
    key: string
    event: PuzzleEvent
    steps: readonly string[]
    solves: AnalyticsSolve[]
    times: number[][]
  }>()
  for (const solve of solves) {
    const { event, phases, penalty } = solve
    const times = phases && penalty !== 'dnf' ? phaseTimes(solve, phases.length) : null
    if (!phases || !times) continue
    const key = stepsKey(event, phases)
    let group = groups.get(key)
    if (!group) {
      group = { key, event, steps: phases, solves: [], times: phases.map(() => []) }
      groups.set(key, group)
    }
    group.steps = phases
    group.solves.push(solve)
    for (let step = 0; step < times.length; step += 1) group.times[step]!.push(times[step]!)
  }
  return [...groups.values()].sort(
    (left, right) => solves.lastIndexOf(right.solves.at(-1)!) - solves.lastIndexOf(left.solves.at(-1)!),
  )
}

export type StepChange = 'faster' | 'slower' | 'same'

export interface StepSummary {
  name: string
  meanMs: number
  /** Part of the mean solve, from 0 to 1. */
  share: number
  /** Mean of the solves before the latest ones, or null without enough of them. */
  beforeMs: number | null
  change: StepChange | null
  medianMs: number
  /** A quarter of the latest solves took this long or less. */
  fastMs: number
  /** What a typical solve would save if this step took as long as in that quarter. */
  gainMs: number
}

export interface SolveBreakdown {
  latestCount: number
  beforeCount: number
  meanMs: number
  beforeMs: number | null
  change: StepChange | null
  steps: StepSummary[]
  /** The step with the most to gain, or null without enough solves. */
  practice: number | null
  /** The step that slowed down the most, if any clearly did. */
  slower: number | null
}

const mean = (values: readonly number[]) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/** A change counts once it is over two standard errors, so ordinary spread is not news. */
function compare(latest: readonly number[], before: readonly number[]): StepChange {
  const difference = mean(latest) - mean(before)
  const error = Math.sqrt(
    standardDeviation(latest) ** 2 / latest.length + standardDeviation(before) ** 2 / before.length,
  )
  if (Math.abs(difference) < 10 || Math.abs(difference) <= 2 * error) return 'same'
  return difference < 0 ? 'faster' : 'slower'
}

function largest(values: readonly number[], minimum: number): number | null {
  const index = values.indexOf(Math.max(...values))
  return values[index]! >= minimum ? index : null
}

export function summarizeBreakdown({ steps, solves, times }: BreakdownGroup): SolveBreakdown {
  const compared = solves.length >= 2 * BREAKDOWN_MIN_SOLVES
  const latestCount = compared
    ? Math.min(BREAKDOWN_LATEST_SOLVES, Math.floor(solves.length / 2))
    : Math.min(BREAKDOWN_LATEST_SOLVES, solves.length)
  const split = solves.length - latestCount
  const totals = solves.map((solve) => solve.rawMs)
  const meanMs = mean(totals.slice(split))
  const summaries = steps.map((name, step): StepSummary => {
    const latest = times[step]!.slice(split)
    const before = times[step]!.slice(0, split)
    const sorted = [...latest].sort((left, right) => left - right)
    const medianMs = percentileSorted(sorted, 0.5)!
    const fastMs = percentileSorted(sorted, 0.25)!
    const stepMean = mean(latest)
    return {
      name,
      meanMs: stepMean,
      share: meanMs > 0 ? stepMean / meanMs : 0,
      beforeMs: compared ? mean(before) : null,
      change: compared ? compare(latest, before) : null,
      medianMs,
      fastMs,
      gainMs: medianMs - fastMs,
    }
  })
  return {
    latestCount,
    beforeCount: compared ? split : 0,
    meanMs,
    beforeMs: compared ? mean(totals.slice(0, split)) : null,
    change: compared ? compare(totals.slice(split), totals.slice(0, split)) : null,
    steps: summaries,
    practice: latestCount >= BREAKDOWN_MIN_SOLVES
      ? largest(summaries.map((step) => step.gainMs), 10)
      : null,
    slower: compared
      ? largest(summaries.map((step) => (step.change === 'slower' ? step.meanMs - step.beforeMs! : 0)), 10)
      : null,
  }
}

/** Mean of the latest `size` values at each index, or null before there are that many. */
export function rollingMeans(values: readonly number[], size = BREAKDOWN_MIN_SOLVES): (number | null)[] {
  let sum = 0
  return values.map((value, index) => {
    sum += value - (values[index - size] ?? 0)
    return index < size - 1 ? null : sum / size
  })
}

export interface PracticeTip {
  text: string
  /** Training holds practice for this step. */
  training?: boolean
}

const DRILL = 'Drill the cases you hesitate on.'
const PRACTICE_TIPS: ReadonlyMap<string, PracticeTip> = new Map([
  ['f2l', { text: 'Turn a little slower and look for the next pair while you solve this one.', training: true }],
  ['oll', { text: DRILL, training: true }],
  ['pll', { text: DRILL, training: true }],
  ['second block', { text: 'Turn a little slower and look for the next pieces while you solve these.' }],
  ['cmll', { text: `${DRILL} Look at the corners while you finish the second block.` }],
  ['lse', { text: 'Practice M-slice turns, and look for the last edges while you orient them.' }],
  ['memo', { text: 'Practice memo on its own, against the clock.' }],
  ['execution', { text: 'Drill the algorithms you pause before, and keep a steady pace.' }],
])
/** Only a 3×3 leaves time to plan these during inspection. */
const INSPECTION_TIPS: ReadonlyMap<string, PracticeTip> = new Map([
  ['cross', { text: 'Plan the whole cross during inspection. The Cross Solver tool shows short ones to compare with yours.' }],
  ['first block', { text: 'Plan the whole first block during inspection.' }],
])

export function practiceTip(step: string, event: PuzzleEvent): PracticeTip | null {
  const name = step.toLowerCase()
  const puzzle = getEventDefinition(event)
  const inspection = puzzle?.cubeSize === 3 && puzzle.scrambleFormat === 'cube'
  const tip = PRACTICE_TIPS.get(name) ?? (inspection ? INSPECTION_TIPS.get(name) : undefined) ?? null
  // Training holds 3×3 cases, which only bigger cubes also end with.
  return tip?.training && !((puzzle?.cubeSize ?? 0) >= 3) ? { text: tip.text } : tip
}
