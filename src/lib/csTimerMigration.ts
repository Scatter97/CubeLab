import type { CsTimerSolveSource, PuzzleEvent, SessionsData } from '../types'
import { builtInEventForCsTimerType, reassignSessionsEvent } from './customEvents'
import { isPuzzleEventValue } from './events'
import type { ApplicationRepository } from './repository/repository'

function migrationKey(source: CsTimerSolveSource | undefined): string | null {
  if (source?.provider !== 'cstimer') return null
  const key = source.scrType.trim().toLowerCase()
  // Both full FTO types identify the same puzzle, even on imports predating
  // scrTypeSource. Neither can be csTimer's omitted-type default (333).
  if (builtInEventForCsTimerType(key) === 'fto') {
    return source.scrTypeSource === undefined || source.scrTypeSource === 'explicit' ? 'fto' : null
  }
  return source.scrTypeSource === 'explicit' ? key : null
}

// The importer stores the session's type on each solve. Never infer a type
// from notation or times, or move part of a session after a merge or edit.
export function reclassifyCsTimerSessions(data: SessionsData, now = Date.now()): SessionsData {
  const groups = new Map<PuzzleEvent, string[]>()
  for (const session of data.sessions) {
    if (session.event !== 'misc' || session.kind === 'competition' || session.fieldUpdates?.event) continue
    const key = migrationKey(session.solves[0]?.importSource)
    if (!key) continue
    const target = builtInEventForCsTimerType(key)
    if (!isPuzzleEventValue(target) || target === 'misc') continue
    const eligible = session.solves.every(solve =>
      solve.event === 'misc' &&
      !solve.fieldUpdates?.event &&
      migrationKey(solve.importSource) === key,
    )
    if (!eligible) continue
    const ids = groups.get(target) ?? []
    ids.push(session.id)
    groups.set(target, ids)
  }

  // IndexedDB keeps the original event IDs even after validation. Retire
  // the old event for local and imported sessions, including empty ones.
  const retired = (event: unknown) => event === 'ufo'
  let next = data
  if (data.sessions.some(session => retired(session.event))) {
    next = {
      ...data,
      sessions: data.sessions.map(session => retired(session.event) ? {
        ...session,
        event: 'misc',
        solves: session.solves.map(solve => retired(solve.event) ? { ...solve, event: 'misc' } : solve),
      } : session),
    }
  }
  for (const [event, ids] of groups) {
    next = reassignSessionsEvent(next, ids, event, now, 'cstimer-migration') ?? next
  }
  return next
}

// Run only after startup recovery and before editable hooks mount. A single
// revision-checked transaction covers the collection and every changed block.
export async function migrateCsTimerSessions(repository: ApplicationRepository): Promise<boolean> {
  const revision = repository.contentRevision()
  const current = repository.getSessionsData()
  const next = reclassifyCsTimerSessions(current)
  return next === current || repository.saveSessionsIfRevision(next, revision)
}
