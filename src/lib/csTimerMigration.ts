import type { PuzzleEvent, SessionsData } from '../types'
import { builtInEventForCsTimerType, reassignSessionsEvent } from './customEvents'
import { isPuzzleEventValue } from './events'
import type { ApplicationRepository } from './repository/repository'

// The importer stores the session's type on each solve. Never infer a type
// from notation or times, or move part of a session after a merge or edit.
export function reclassifyCsTimerSessions(data: SessionsData, now = Date.now()): SessionsData {
  const groups = new Map<PuzzleEvent, string[]>()
  for (const session of data.sessions) {
    if (session.event !== 'misc' || session.kind === 'competition' || session.fieldUpdates?.event) continue
    const source = session.solves[0]?.importSource
    if (source?.scrTypeSource !== 'explicit') continue
    const key = source.scrType.trim().toLowerCase()
    const target = builtInEventForCsTimerType(key)
    if (!isPuzzleEventValue(target) || target === 'misc') continue
    const eligible = session.solves.every(solve =>
      solve.event === 'misc' &&
      !solve.fieldUpdates?.event &&
      solve.importSource?.provider === 'cstimer' &&
      solve.importSource.scrTypeSource === 'explicit' &&
      solve.importSource.scrType.trim().toLowerCase() === key,
    )
    if (!eligible) continue
    const ids = groups.get(target) ?? []
    ids.push(session.id)
    groups.set(target, ids)
  }

  let next = data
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
