import type { Session, SessionsData, Solve } from '../../types'
import type { MatchesData, MatchRecord } from '../multiplayer/types'
import { TRAINING_SETS, type PerTrainingSet, type TrainingData, type TrainingSetId } from '../training/types'
import { trainingOutcome } from '../training/results'
import { reapplyTags } from '../solveTags'
import { canonicalJson } from './blocks'

export function same(a: unknown, b: unknown): boolean {
  return a === b || canonicalJson(a) === canonicalJson(b)
}

/** Apply only fields edited in the submitting view. Commit order breaks ties. */
export function fields<T extends object>(base: T, edit: T, current: T): T {
  if (base === current) return edit
  const out = { ...current }
  for (const key of new Set([...Object.keys(base), ...Object.keys(edit)] as (keyof T)[])) {
    if (same(base[key], edit[key])) continue
    if (key in edit) out[key] = edit[key]
    else delete out[key]
  }
  return out
}

function byId<T extends { id: string }>(
  base: readonly T[], edit: readonly T[], current: readonly T[],
  patch: (before: T, after: T, live: T) => T = fields,
): T[] {
  const before = new Map(base.map(item => [item.id, item]))
  const after = new Map(edit.map(item => [item.id, item]))
  const seen = new Set<string>()
  const kept: T[] = []
  for (const item of current) {
    seen.add(item.id)
    const old = before.get(item.id)
    const changed = after.get(item.id)
    if (!old) kept.push(item)
    else if (changed) kept.push(old === changed ? item : patch(old, changed, item))
  }
  // An edit to a deleted record must never re-create it.
  return [...edit.filter(item => !before.has(item.id) && !seen.has(item.id)), ...kept]
}

function solveChange(base: Solve, edit: Solve, current: Solve): Solve {
  const result = fields(base, edit, current)
  if (edit.fieldUpdates) result.fieldUpdates = fields(base.fieldUpdates ?? {}, edit.fieldUpdates, current.fieldUpdates ?? {})
  if (!same(base.tags, edit.tags)) {
    // Each tag is its own edit, so a rename in one tab keeps a tag added in another.
    const tags = reapplyTags(base.tags ?? [], edit.tags ?? [], current.tags ?? [])
    if (tags.length > 0) result.tags = tags
    else delete result.tags
  }
  return result
}

function sessionChange(base: Session, edit: Session, current: Session): Session {
  const { solves: old, ...a } = base
  const { solves: changed, ...b } = edit
  const result = fields(a, b, current)
  return { ...result, solves: byId(old, changed, current.solves, solveChange) }
}

export function sessionChanges(base: SessionsData, edit: SessionsData, current: SessionsData): SessionsData | null {
  // The UI preserves a tab-local active ID on top of the committed arrays.
  if (base.sessions === current.sessions) return edit
  // Transfers, reordering and session removal depend on the reviewed set.
  // Never replay such a plan across a conflicting change.
  if (!same(base.sessionTransfers, edit.sessionTransfers) ||
      (!same(base.sessionOrder, edit.sessionOrder) && !same(base.sessionOrder, current.sessionOrder) &&
        // A starting tab may already have saved this order from its recovery copy.
        !same(edit.sessionOrder, current.sessionOrder))) return null
  for (const old of base.sessions) {
    const changed = edit.sessions.find(s => s.id === old.id)
    const live = current.sessions.find(s => s.id === old.id)
    if (!changed && !same(old, live)) return null
    if (changed && !live && !same(old, changed)) return null
    if (live && changed && live.event !== changed.event && !same(old, changed)) return null
  }
  const { sessions: before, ...a } = base
  const { sessions: after, ...b } = edit
  const sessions = byId(before, after, current.sessions, sessionChange)
  const result = { ...fields(a, b, current), sessions }
  if (!sessions.some(s => s.id === result.activeSessionId)) result.activeSessionId = current.activeSessionId
  return result
}

export function trainingChanges(base: TrainingData, edit: TrainingData, current: TrainingData, restoredId?: string): TrainingData {
  if (base === current) return edit
  // A starting tab may already have saved this edit's new attempt from its
  // recovery copy. It is counted there, so it must not be counted again.
  const known = new Set(base.attempts.map(a => a.id))
  const live = new Set(current.attempts.map(a => a.id))
  // Undo never counts an attempt again.
  const counted = edit.attempts.filter(a => a.id !== restoredId && !known.has(a.id) && live.has(a.id) &&
    a.mode === 'recognition' && trainingOutcome(a) !== 'unsupported')
  const count = (set: TrainingSetId) => Math.max(0, (current.recognitionCounts?.[set] ?? 0)
    + (edit.recognitionCounts?.[set] ?? 0) - (base.recognitionCounts?.[set] ?? 0)
    - counted.filter(a => a.setId === set).length)
  const counts = Object.fromEntries(TRAINING_SETS.filter(set => current.recognitionCounts?.[set] !== undefined ||
    edit.recognitionCounts?.[set] !== undefined).map(set => [set, count(set)])) as unknown as PerTrainingSet<number>
  const attempts = byId([...base.attempts].reverse(), [...edit.attempts].reverse(),
    [...current.attempts].reverse()).reverse()
  const visits = byId(base.visits, edit.visits, current.visits, (old, next, live) => {
    const merged = fields(old, next, live)
    if (!merged.lifecycle || !live.lifecycle) return merged
    return { ...merged, lifecycle: { ...merged.lifecycle,
      lastActivityAt: Math.max(merged.lifecycle.lastActivityAt, live.lifecycle.lastActivityAt) } }
  }).map(visit => {
    const own = attempts.filter(a => a.visitId === visit.id)
    return { ...visit, attemptIds: own.map(a => a.id),
      categoryIds: [...new Set([...visit.categoryIds, ...own.map(a => a.categoryId)])] }
  })
  return {
    ...current,
    activeVisitId: base.activeVisitId === edit.activeVisitId ? current.activeVisitId : edit.activeVisitId,
    ...(edit.recognitionCounts ? { recognitionCounts: counts } : {}),
    preferences: { ...fields(base.preferences, edit.preferences, current.preferences),
      sets: fields(base.preferences.sets, edit.preferences.sets, current.preferences.sets) },
    attempts,
    visits,
    // Saved calibrations stay in completion order, so a new one goes last.
    calibrations: byId([...base.calibrations].reverse(), [...edit.calibrations].reverse(),
      [...current.calibrations].reverse()).reverse(),
    presets: byId(base.presets, edit.presets, current.presets),
    customAlgorithms: byId(base.customAlgorithms, edit.customAlgorithms, current.customAlgorithms),
  }
}

export function matchChanges(base: MatchesData, edit: MatchesData, current: MatchesData): MatchesData | null {
  if (same(base, current)) return edit
  let draft = current.draft
  if (!same(base.draft, edit.draft)) {
    if (!same(base.draft, current.draft) && !same(edit.draft, current.draft)) return null
    draft = edit.draft
  }
  const before = new Map<string, MatchRecord>(base.matches.map(item => [item.id, item]))
  const after = new Map<string, MatchRecord>(edit.matches.map(item => [item.id, item]))
  const live = new Map<string, MatchRecord>(current.matches.map(item => [item.id, item]))
  for (const [id, old] of before) {
    const changed = after.get(id)
    const active = live.get(id)
    if (!changed && !same(old, active)) return null
    if (changed && !active && !same(old, changed)) return null
    if (changed && active && !same(old, changed) && !same(old, active) && !same(changed, active)) {
      return null
    }
  }
  for (const [id, added] of after) {
    if (before.has(id)) continue
    const active = live.get(id)
    if (active && !same(added, active)) return null
  }
  const seen = new Set<string>()
  const kept: MatchRecord[] = []
  for (const item of current.matches) {
    seen.add(item.id)
    const old = before.get(item.id)
    const changed = after.get(item.id)
    if (!old) kept.push(item)
    else if (changed) kept.push(same(old, changed) ? item : changed)
  }
  const added = edit.matches.filter(item => !before.has(item.id) && !seen.has(item.id))
  return {
    version: current.version,
    matches: [...added, ...kept],
    draft,
  }
}
