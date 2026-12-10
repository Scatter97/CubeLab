import { useCallback, useEffect, useRef } from 'react'
import type { SessionsData } from '../types'
import type { Session } from '../types'
import {
  loadLocalDeletionsChecked,
  recordAllSessionDeletions,
  recordDeletion,
  recordSessionDeletion,
  recordSolveDeletions,
  restoreDeletions,
  type Tombstone,
} from '../lib/localDeletions'

/**
 * Local deletion records used by Undo and pending-solve replay.
 * Disappeared solve ids are recorded if a caller did not already do so.
 * Session merges keep the solves, so only the removed session id is recorded.
 */
export function useLocalDeletions(sessions: SessionsData, storageOk: boolean) {
  const sessionsRef = useRef(sessions)
  const knownRef = useRef<SessionsData | null>(null)
  const storageOkRef = useRef(storageOk)
  useEffect(() => {
    sessionsRef.current = sessions
    storageOkRef.current = storageOk
  }, [sessions, storageOk])

  useEffect(() => {
    const previous = knownRef.current
    if (previous && storageOkRef.current) {
      const currentSolveIds = new Set<string>()
      for (const session of sessions.sessions) {
        for (const solve of session.solves) currentSolveIds.add(solve.id)
      }
      for (const session of previous.sessions) {
        for (const solve of session.solves) {
          if (!currentSolveIds.has(solve.id)) recordDeletion('solve', solve.id, session.id)
        }
      }
      const currentSessionIds = new Set(sessions.sessions.map((session) => session.id))
      for (const session of previous.sessions) {
        if (!currentSessionIds.has(session.id)) recordDeletion('session', session.id)
      }
      const currentEventIds = new Set((sessions.customEvents ?? []).map((event) => event.id))
      for (const event of previous.customEvents ?? []) {
        if (!currentEventIds.has(event.id)) recordDeletion('event', event.id)
      }
    }
    knownRef.current = sessions
  }, [sessions])

  const noteReplacedCollection = useCallback((next: SessionsData) => {
    knownRef.current = next
    sessionsRef.current = next
  }, [])

  const guarded = useCallback(
    (write: () => boolean) => storageOkRef.current && loadLocalDeletionsChecked().ok && write(),
    [],
  )

  return {
    noteReplacedCollection,
    recordDeletion: useCallback(
      (kind: Tombstone['kind'], id: string, sessionId?: string) =>
        guarded(() => recordDeletion(kind, id, sessionId)),
      [guarded],
    ),
    recordSolveDeletions: useCallback(
      (entries: readonly { id: string; sessionId?: string }[]) =>
        guarded(() => recordSolveDeletions(entries)),
      [guarded],
    ),
    recordSessionDeletion: useCallback(
      (session: Session) => guarded(() => recordSessionDeletion(session)),
      [guarded],
    ),
    recordAllSessionDeletions: useCallback(
      (deleted: readonly Session[]) => guarded(() => recordAllSessionDeletions(deleted)),
      [guarded],
    ),
    restoreDeletions: useCallback(
      (
        entries: readonly {
          kind: Tombstone['kind']
          id: string
          knownSolveIds?: readonly string[]
        }[],
      ) => loadLocalDeletionsChecked().ok && restoreDeletions(entries),
      [],
    ),
    restoreDeletion: useCallback(
      (kind: Tombstone['kind'], id: string, knownSolveIds?: readonly string[]) =>
        loadLocalDeletionsChecked().ok &&
        restoreDeletions([{ kind, id, knownSolveIds }]),
      [],
    ),
  }
}
