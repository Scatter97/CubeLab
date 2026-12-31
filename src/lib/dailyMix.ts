/** The daily practice mix. It is worked out from saved records each time and never stored. */
import type { Session, Solve } from '../types'
import { goalUsesTraining, type PracticeGoal } from './practiceGoal'
import { canPracticeCase } from './training/algorithmSelection'
import { trainingArchiveVisits } from './training/archive'
import { crossCaseId, crossFaces } from './training/catalog/crossCases'
import { lastLayerChance } from './training/caseFrequency'
import { trainingOutcome } from './training/results'
import { trainingSetPreferences } from './training/setPreferences'
import { trainingCategory, type TrainingAttempt, type TrainingCaseId, type TrainingCategoryId, type TrainingData } from './training/types'

export const MIX_CASES = 5
const STARRED_CASES = 3
/** Fewer attempts than this say too little about a case. */
const MEASURED_ATTEMPTS = 5
/** Older attempts would hide that a case has improved. */
const RECENT_ATTEMPTS = 20
const MANY_DNFS = 1 / 5

const PACE_DAYS = 30
const PACE_GAPS = 10
/** A longer pause between two records is a break. */
const BREAK_MS = 5 * 60_000
const DEFAULT_PACE_MS = { cross: 30_000, cases: 20_000, solves: 45_000 }

export type MixBlockId = 'cross' | 'cases' | 'solves'

export interface MixTrainingBlock {
  categoryId: TrainingCategoryId
  caseIds: readonly TrainingCaseId[]
  target: number
  done: number
}

export interface DailyMix {
  cross: MixTrainingBlock | null
  cases: MixTrainingBlock | null
  solves: { target: number; done: number }
}

/** The mix reads no solve from before this time. */
export function mixRecordsFrom(dayStart: number): number {
  const day = new Date(dayStart)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - PACE_DAYS).getTime()
}

/** The usual time between two records, scrambling included, from the 30 days before today. */
export function practicePaceMs(times: readonly number[], dayStart: number, fallback: number): number {
  const from = mixRecordsFrom(dayStart)
  const recent = times.filter((time) => time >= from && time < dayStart).sort((a, b) => a - b)
  const gaps = recent.slice(1).map((time, index) => time - recent[index]!)
    .filter((gap) => gap > 0 && gap <= BREAK_MS).sort((a, b) => a - b)
  return gaps.length < PACE_GAPS ? fallback : gaps[Math.floor(gaps.length / 2)]!
}

/** OLL and PLL take turns by local date. */
export function mixCaseSet(dayStart: number): 'oll' | 'pll' {
  const day = new Date(dayStart)
  return Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86_400_000 % 2 ? 'pll' : 'oll'
}

interface CaseRecord {
  id: TrainingCaseId
  attempts: number
  dnfRate: number
  meanMs: number | null
  lastAt: number
}

function caseRecord(id: TrainingCaseId, attempts: readonly TrainingAttempt[]): CaseRecord {
  const recent = attempts.filter((attempt) => attempt.caseId === id && trainingOutcome(attempt.result) !== 'unsupported')
    .sort((a, b) => b.createdAt - a.createdAt).slice(0, RECENT_ATTEMPTS)
  const times = recent.filter((attempt) => trainingOutcome(attempt.result) === 'success').map((attempt) => attempt.rawMs)
  return {
    id, attempts: recent.length, lastAt: recent[0]?.createdAt ?? 0,
    dnfRate: recent.length ? 1 - times.length / recent.length : 0,
    meanMs: times.length ? times.reduce((sum, time) => sum + time, 0) / times.length : null,
  }
}

/**
 * Every one of `selected` while none has an attempt. Otherwise up to five: starred
 * cases, then the least-tried ones until each has enough attempts to be measured,
 * then cases that often end in a DNF, then the ones that cost the most time per
 * solve. `attempts` are earlier ones of a single category.
 */
export function pickWeakCases(selected: readonly TrainingCaseId[], starred: readonly TrainingCaseId[], attempts: readonly TrainingAttempt[]): TrainingCaseId[] {
  const records = selected.map((id) => caseRecord(id, attempts))
  if (records.every((record) => !record.attempts)) return [...selected]
  const measured = records.filter((record) => record.attempts >= MEASURED_ATTEMPTS)
  const means = measured.flatMap((record) => record.meanMs === null ? [] : [record.meanMs])
  const setMean = means.reduce((sum, mean) => sum + mean, 0) / (means.length || 1)
  const cost = (record: CaseRecord) => record.meanMs === null ? 0 : (record.meanMs - setMean) * lastLayerChance(record.id)

  const picked = new Set<TrainingCaseId>()
  const add = (list: readonly CaseRecord[], places = MIX_CASES) => {
    for (const record of list) if (picked.size < places) picked.add(record.id)
  }
  // Sorting is stable, so ties keep the order of the Hub's selection.
  add(records.filter((record) => starred.includes(record.id)).sort((a, b) => a.lastAt - b.lastAt), STARRED_CASES)
  add(records.filter((record) => record.attempts < MEASURED_ATTEMPTS).sort((a, b) => a.attempts - b.attempts || a.lastAt - b.lastAt))
  add(measured.filter((record) => record.dnfRate > MANY_DNFS).sort((a, b) => b.dnfRate - a.dnfRate))
  add([...measured].sort((a, b) => cost(b) - cost(a)))
  return [...picked]
}

/** `solves` are the goal's solves. The block sizes use only records from before `dayStart`. */
export function buildDailyMix(goal: PracticeGoal, solves: readonly Solve[], training: TrainingData | null, dayStart: number): DailyMix {
  const minutesMs = goal.minutes * 60_000
  const block = (categoryId: TrainingCategoryId, caseIds: readonly TrainingCaseId[], fallback: number, share: number): MixTrainingBlock | null => {
    if (!caseIds.length) return null
    const attempts = training!.attempts.filter((attempt) => attempt.categoryId === categoryId)
    const pace = practicePaceMs(attempts.map((attempt) => attempt.createdAt), dayStart, fallback)
    return {
      categoryId, caseIds, target: Math.max(1, Math.round(minutesMs * share / pace)),
      done: attempts.filter((attempt) => attempt.createdAt >= dayStart && (categoryId === 'cross:execution' || caseIds.includes(attempt.caseId))).length,
    }
  }

  let cross: MixTrainingBlock | null = null
  let cases: MixTrainingBlock | null = null
  if (training && goalUsesTraining(goal)) {
    const colors = trainingSetPreferences(training.preferences, 'cross').enabledCaseIds
    cross = block('cross:execution', [crossCaseId(crossFaces(colors))], DEFAULT_PACE_MS.cross, 1 / 6)

    const setId = mixCaseSet(dayStart)
    const preferences = trainingSetPreferences(training.preferences, setId)
    const categoryId = trainingCategory(setId, preferences.includeSetupMoves)
    const usable = preferences.enabledCaseIds.filter((id) => canPracticeCase(training, id))
    const earlier = training.attempts.filter((attempt) => attempt.categoryId === categoryId && attempt.createdAt < dayStart)
    // A recognition session needs two cases to choose between.
    if (usable.length >= (preferences.includeSetupMoves ? 2 : 1)) {
      cases = block(categoryId, pickWeakCases(usable, preferences.difficultCaseIds, earlier), DEFAULT_PACE_MS.cases, 1 / 3)
    }
  }

  // Minutes that no other block uses go to solves.
  const share = 1 - (cross ? 1 / 6 : 0) - (cases ? 1 / 3 : 0)
  const pace = practicePaceMs(solves.map((solve) => solve.createdAt), dayStart, DEFAULT_PACE_MS.solves)
  return {
    cross, cases,
    solves: {
      target: Math.max(1, Math.round(minutesMs * share / pace)),
      done: solves.filter((solve) => solve.createdAt >= dayStart).length,
    },
  }
}

export interface MixPart {
  id: MixBlockId
  name: string
  /** For places with little room. */
  shortName: string
  target: number
  done: number
  training?: MixTrainingBlock
}

/** The parts of the mix in the order they are shown. */
export function mixParts({ cross, cases, solves }: DailyMix): MixPart[] {
  const caseSet = cases?.categoryId.split(':')[0]!.toUpperCase()
  return [
    ...(cross ? [{ id: 'cross' as const, name: 'Cross', shortName: 'Cross', target: cross.target, done: cross.done, training: cross }] : []),
    ...(cases ? [{ id: 'cases' as const, name: `Weak ${caseSet} cases`, shortName: caseSet!, target: cases.target, done: cases.done, training: cases }] : []),
    { id: 'solves', name: 'Solves', shortName: 'Solves', ...solves },
  ]
}

/** Today's latest session of a block, when it can go on instead of a new one starting. */
export function mixSessionToContinue(training: TrainingData, block: MixTrainingBlock, dayStart: number): string | null {
  // Only the latest named session can be continued.
  const visit = trainingArchiveVisits(training).find((item) => item.session)
  if (!visit?.session || visit.startedAt < dayStart || visit.startedCategoryId !== block.categoryId) return null
  const cases = visit.session.cases.map((choice) => choice.caseId)
  return cases.length === block.caseIds.length && block.caseIds.every((id) => cases.includes(id)) ? visit.id : null
}

/** The official session to do the goal's solves in: the open one if it fits, or the one used last. */
export function sessionForGoal(sessions: readonly Session[], active: Session, goal: PracticeGoal): Session | null {
  const fits = (session: Session) => (session.event ?? '333') === goal.event && !session.unofficial
  if (fits(active)) return active
  const lastUsed = (session: Session) => session.solves[0]?.createdAt ?? session.createdAt
  return sessions.filter((session) => fits(session) && session.kind !== 'competition')
    .reduce<Session | null>((latest, session) => latest && lastUsed(latest) >= lastUsed(session) ? latest : session, null)
}
