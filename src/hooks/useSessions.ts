import { ACTIVITY_LOCK, holdShared, TAB_REFRESH, timingActive } from '../lib/repository/tabLocks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CompetitionFormat, CustomEventDefinition, NewSolve, Penalty, PuzzleEvent, Session, SessionOrdering, SessionPreferences, SessionsData, SessionTransfer, Solve } from '../types'
import { createId } from '../lib/id'
import { setCustomEventDefinitions } from '../lib/events'
import {
  correctImportedSolveEvents,
  createCustomEvent as createCustomEventInData,
  deleteCustomEvent as deleteCustomEventInData,
  reassignSessionsEvent as reassignSessionsEventInData,
  renameCustomEvent as renameCustomEventInData,
  setCustomEventPlaceholder as setCustomEventPlaceholderInData,
} from '../lib/customEvents'
import {
  addSolve as addSolveToData,
  clearActiveSolves,
  clearAllSolves as clearAllSolvesInData,
  convertSessionToPractice as convertSessionToPracticeInData,
  createSession as createSessionInData,
  deleteAllSessions as deleteAllSessionsInData,
  deleteSession as deleteSessionFromData,
  ensureSessionOrdering,
  getActiveSession,
  getOrderedSessions,
  mergeSessions as mergeSessionsInData,
  splitSession as splitSessionInData,
  moveSession as moveSessionInData,
  moveSessionTo as moveSessionToInData,
  removeSolve as removeSolveFromData,
  removeSolves as removeSolvesFromData,
  restoreSolves as restoreSolvesInData,
  renameSession as renameSessionInData,
  restoreSolve as restoreSolveInData,
  setActiveSession as setActiveSessionInData,
  setSessionAlgHelper as setSessionAlgHelperInData,
  setSessionInspection as setSessionInspectionInData,
  setSessionPreferences as setSessionPreferencesInData,
  setSessionUnofficial as setSessionUnofficialInData,
  setSolveComment as setSolveCommentInData,
  setSolveTag as setSolveTagInData,
  renameTag as renameTagInData,
  undoTagRename as undoTagRenameInData,
  type TagChange,
  setSolvePenalty,
  type RemovedSolve,
} from '../lib/sessions'
import { getApplicationRepository } from '../lib/repository/authority'
import {
  loadSessionsForStartup,
  readSessionsRaw,
  type SessionsSnapshot,
  saveSessions,
  saveSessionsSerialized,
  serializeSessionsData,
} from '../lib/storage'
import { isSiteResetInProgress } from '../lib/siteReset'
import { getLocalDeviceId } from '../lib/localDeletions'
import { settleTimerSolves, watchTimerSolve } from '../lib/backupSchedule'
import { notePersonalBests } from '../lib/personalBestBackup'
import { loadReplacementJournal } from '../lib/replacement'
import {
  acknowledgePendingCompletionForData,
  bufferAcceptedSolve,
  loadPendingCompletion,
  recordPendingCompletion,
  releaseSavedSolves,
} from '../lib/pendingCompletion'
import { createPendingEditLog } from '../lib/pendingEdits'
import { recentTags } from '../lib/solveTags'

// Shared so consumers' memo dependencies stay stable when no custom events
// have been defined.
const EMPTY_CUSTOM_EVENTS: CustomEventDefinition[] = []

export interface UseSessionsResult {
  sessions: Session[]
  customEvents: CustomEventDefinition[]
  sessionOrder?: SessionOrdering
  sessionTransfers?: SessionTransfer[]
  activeSession: Session
  activeSessionId: string
  storageOk: boolean
  addSolve: (input: NewSolve, event?: PuzzleEvent) => Solve
  /** Returns whether the edited collection was actually persisted. */
  setPenalty: (id: string, penalty: Penalty) => boolean | Promise<boolean>
  /** Returns whether the edited collection was actually persisted. */
  setComment: (id: string, comment: string) => boolean | Promise<boolean>
  /** Every tag in use right now, most used first. */
  getTags: () => string[]
  /** Adds or removes one tag. Returns whether the edit was actually persisted. */
  setTag: (id: string, tag: string, present: boolean) => boolean | Promise<boolean>
  /** Renames a tag on every solve. Returns what changed, or null when it was not saved. */
  renameTag: (from: string, to: string) => TagChange[] | null | Promise<TagChange[] | null>
  undoTagRename: (changes: readonly TagChange[]) => boolean | Promise<boolean>
  setInspection: (id: string, enabled: boolean | undefined) => void
  setUnofficial: (id: string, unofficial: boolean) => void
  /** Shows the text at once and keeps a recovery copy until it is saved. */
  setAlgHelper: (id: string, text: string) => void
  setPreferences: (id: string, changes: Partial<SessionPreferences>) => void
  deleteSolve: (id: string) => RemovedSolve | null | Promise<RemovedSolve | null>
  deleteSolves: (ids: readonly string[]) => RemovedSolve[] | null | Promise<RemovedSolve[] | null>
  restoreSolve: (
    solve: Solve,
    index: number,
    sessionId: string,
  ) => boolean | Promise<boolean>
  restoreSolves: (removed: readonly RemovedSolve[]) => boolean | Promise<boolean>
  clearSolves: () => boolean | Promise<boolean>
  resetAllSolveData: () =>
    | { ok: boolean; removed: RemovedSolve[] }
    | Promise<{ ok: boolean; removed: RemovedSolve[] }>
  createSession: (
    name: string,
    inspectionEnabled?: boolean,
    event?: PuzzleEvent,
    preferences?: SessionPreferences,
    competitionFormat?: CompetitionFormat,
    unofficial?: boolean,
    phases?: readonly string[],
  ) => string | null
  convertSessionToPractice: (id: string) => boolean | Promise<boolean>
  renameSession: (id: string, name: string) => boolean
  setSessionEvent: (id: string, event: PuzzleEvent) => boolean
  mergeSessions: (
    targetId: string,
    sourceIds: readonly string[],
  ) => boolean | Promise<boolean>
  splitSession: (
    sessionId: string,
    name: string,
    solveIds: readonly string[],
    competitionFormat?: CompetitionFormat,
  ) => string | null | Promise<string | null>
  moveSession: (id: string, direction: -1 | 1) => void
  moveSessionTo: (id: string, targetIndex: number) => void
  deleteSession: (id: string) => boolean | Promise<boolean>
  deleteAllSessions: () => boolean | Promise<boolean>
  selectSession: (id: string) => void
  replaceSessions: (data: SessionsData) => void
  /** Saves a replacement collection without publishing React state. */
  stageSessions: (data: SessionsData) => boolean | Promise<boolean>
  createCustomEvent: (name: string, placeholder?: string) => string | null
  renameCustomEvent: (id: string, name: string) => boolean
  setCustomEventPlaceholder: (id: string, placeholder: string) => boolean
  deleteCustomEvent: (
    id: string,
  ) =>
    | { ok: true }
    | { ok: false; error: string }
    | Promise<{ ok: true } | { ok: false; error: string }>
  reassignSessionsEvent: (sessionIds: readonly string[], event: PuzzleEvent) => boolean
  correctImportedEvents: () => number
}

function requireActiveSession(data: SessionsData): Session {
  const active = getActiveSession(data)
  if (!active) {
    throw new Error('CubeLab requires at least one local session')
  }
  return active
}

function sameSolveReferences(previous: SessionsData, next: SessionsData): boolean {
  if (previous.sessions.length !== next.sessions.length) return false
  for (const session of next.sessions) {
    const before = previous.sessions.find((item) => item.id === session.id)
    if (!before || session.solves.length < before.solves.length) return false
    const delta = session.solves.length - before.solves.length
    for (let index = 0; index < before.solves.length; index += 1) {
      if (before.solves[index] !== session.solves[index + delta]) return false
    }
  }
  return true
}

function persistedSolveIds(
  cached: Set<string> | null,
  previous: SessionsData | null,
  next: SessionsData,
): Set<string> {
  if (!cached || !previous || !sameSolveReferences(previous, next)) {
    const present = new Set<string>()
    for (const session of next.sessions) {
      for (const solve of session.solves) present.add(solve.id)
    }
    return present
  }
  for (const session of next.sessions) {
    const before = previous.sessions.find((item) => item.id === session.id)
    const delta = session.solves.length - (before?.solves.length ?? 0)
    for (let index = 0; index < delta; index += 1) {
      const id = session.solves[index]?.id
      if (id) cached.add(id)
    }
  }
  return cached
}

export function useSessions(initialSnapshot?: SessionsSnapshot): UseSessionsResult {
  const [snapshot] = useState(() => {
    const loaded = initialSnapshot ?? loadSessionsForStartup()
    // Labels are consumed by deeply nested presentation components. Publish the
    // persisted definitions before the first render that can observe them.
    setCustomEventDefinitions(loaded.data.customEvents)
    return loaded
  })
  const [data, setData] = useState<SessionsData>(snapshot.data)
  const dataRef = useRef(data)
  const [storageOk, setStorageOk] = useState(true)
  const initialWrite = useRef(true)
  const initialRaw = snapshot.raw
  const lastPersistedRawRef = useRef(initialRaw)
  const lastPersistedRevisionRef = useRef<number | null>(null)
  const persistedSolveIdsRef = useRef<Set<string> | null>(null)
  const lastPersistedDataRef = useRef(data)
  const persistGeneration = useRef(0)
  const writeTail = useRef(Promise.resolve())
  const timerIds = useRef(new Map<string, () => void>())
  useEffect(() => {
    const pending = timerIds.current
    return () => {
      for (const release of pending.values()) release()
      pending.clear()
    }
  }, [])
  const directWrites = useRef(0)
  const overlays = useRef<Array<(current: SessionsData) => SessionsData>>([])
  const [unsaved] = useState(() => createPendingEditLog('sessions'))
  // Resolved once per mount. Reading sync storage from the render body would
  // re-parse localStorage on every timer frame.
  const [editorId] = useState(() => getLocalDeviceId())

  const enqueueWrite = useCallback((work: () => Promise<void>) => {
    const run = writeTail.current.then(work, work)
    writeTail.current = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }, [])

  useEffect(() => {
    const present = new Set<string>()
    for (const session of dataRef.current.sessions) {
      for (const solve of session.solves) present.add(solve.id)
    }
    const pending = loadPendingCompletion()
    const pendingIds = new Set<string>()
    if (pending.status === 'ok') {
      for (const entry of pending.completion.entries) {
        for (const solve of entry.solves) pendingIds.add(solve.id)
      }
    }
    settleTimerSolves(present, pendingIds)
  }, [])

  const applyData = useCallback((next: SessionsData) => {
    setCustomEventDefinitions(next.customEvents)
    dataRef.current = next
    setData(next)
  }, [])

  const rememberPersisted = useCallback((next: SessionsData, raw?: string) => {
    const previous = lastPersistedDataRef.current
    lastPersistedDataRef.current = next
    if (raw !== undefined) lastPersistedRawRef.current = raw
    acknowledgePendingCompletionForData(next)
    const present = persistedSolveIds(persistedSolveIdsRef.current, previous, next)
    persistedSolveIdsRef.current = present
    const pending = loadPendingCompletion()
    const pendingIds = new Set<string>()
    if (pending.status === 'ok') {
      for (const entry of pending.completion.entries) {
        for (const solve of entry.solves) pendingIds.add(solve.id)
      }
    }
    settleTimerSolves(present, pendingIds)
  }, [])

  useEffect(() => {
    const refresh = () => {
      void enqueueWrite(async () => {
        const repo = getApplicationRepository()
        if (!repo || timingActive() || directWrites.current || dataRef.current !== lastPersistedDataRef.current) return
        const committed = repo.getSessionsData()
        const local = dataRef.current
        if (committed.sessions === local.sessions) return
        const next = committed.sessions.some(s => s.id === local.activeSessionId)
          ? { ...committed, activeSessionId: local.activeSessionId } : committed
        lastPersistedDataRef.current = next
        lastPersistedRevisionRef.current = repo.contentRevision()
        persistedSolveIdsRef.current = null
        initialWrite.current = false
        applyData(next)
      })
    }
    const failed = () => setStorageOk(false)
    window.addEventListener(TAB_REFRESH, refresh)
    window.addEventListener('cubelab:refresh-failed', failed)
    return () => {
      window.removeEventListener(TAB_REFRESH, refresh)
      window.removeEventListener('cubelab:refresh-failed', failed)
    }
  }, [applyData, enqueueWrite])

  const persistSessions = useCallback((
    next: SessionsData,
    options: { requirePendingSolveId?: string; requireDirectWrite?: boolean } = {},
    generation = ++persistGeneration.current,
  ): boolean | Promise<boolean> => {
    if (isSiteResetInProgress()) return false
    const journal = loadReplacementJournal()
    const prepared =
      journal.status === 'invalid' ||
      (journal.status === 'ok' && journal.journal.phase === 'prepared')
    if (prepared) {
      // The completion buffer can only replay added solves. Destructive or
      // structural edits must not report success while a prepared candidate
      // still owns the durable key.
      if (options.requireDirectWrite) return false
      // Another tab's prepared candidate is still live. Keep this accepted
      // completion in the local-only buffer instead of overwriting it. An edit
      // that does not add its own solve cannot be reconstructed from that
      // buffer, so callers can require the edited solve to be an addition
      // before reporting success.
      return recordPendingCompletion(
        lastPersistedDataRef.current,
        next,
        undefined,
        { requiredSolveId: options.requirePendingSolveId },
      )
    }
    if (journal.status === 'ok') {
      const repositoryNow = getApplicationRepository()
      if (repositoryNow && lastPersistedRevisionRef.current === null) {
        lastPersistedRevisionRef.current = repositoryNow.contentRevision()
      }
      const changed = repositoryNow
        ? repositoryNow.contentRevision() !== lastPersistedRevisionRef.current
        : readSessionsRaw() !== lastPersistedRawRef.current
      if (changed) {
        if (options.requireDirectWrite) return false
        // A committed candidate (or a newer external collection) has not been
        // adopted yet. Do not publish this tab's older snapshot over it.
        return recordPendingCompletion(
          lastPersistedDataRef.current,
          next,
          undefined,
          { requiredSolveId: options.requirePendingSolveId },
        )
      }
    }
    const repository = getApplicationRepository()
    if (!repository) {
      // Serialize once and reuse the exact bytes storage now holds; a second
      // serialization of a large history would double the save cost.
      const persistedRaw = saveSessionsSerialized(next)
      if (persistedRaw === null) return false
      rememberPersisted(next, persistedRaw)
      return true
    }
    const edits = unsaved.mark()
    const ids = new Set([...timerIds.current.keys()].filter(id =>
      next.sessions.some(session => session.solves.some(solve => solve.id === id))))
    return repository.saveSessions(next, lastPersistedDataRef.current, ids).then((ok) => {
      for (const id of ids) {
        timerIds.current.get(id)?.()
        if (ok) timerIds.current.delete(id)
      }
      if (!ok) {
        // Retrying cannot succeed until a reload adopts the changed records.
        // Buffer unsaved timer solves so that reload replays them.
        if (ids.size && !options.requireDirectWrite && repository.sessionsChangedOutside()) {
          recordPendingCompletion(lastPersistedDataRef.current, next)
        }
        return false
      }
      releaseSavedSolves(repository.getSessionsData(), ids)
      unsaved.release(edits)
      notePersonalBests(repository, ids)
      if (generation === persistGeneration.current) {
        lastPersistedRevisionRef.current = repository.contentRevision()
        rememberPersisted(next)
        if (repository.getSessionsData() !== next) window.dispatchEvent(new Event(TAB_REFRESH))
      }
      return true
    })
  }, [rememberPersisted, unsaved])

  const commitPrepared = useCallback(<T,>(
    prepare: (current: SessionsData) => { next: SessionsData; value: T } | null,
    options: { requirePendingSolveId?: string; requireDirectWrite?: boolean },
    failure: T,
  ): T | Promise<T> => {
    const finish = (current: SessionsData): T | Promise<T> => {
      const prepared = prepare(current)
      if (!prepared) return failure
      if (prepared.next === current) return prepared.value
      const generation = ++persistGeneration.current
      const saved = persistSessions(prepared.next, options, generation)
      if (typeof saved === 'boolean') {
        if (!saved) {
          setStorageOk(false)
          return failure
        }
        applyData(prepared.next)
        setStorageOk(true)
        return prepared.value
      }
      directWrites.current += 1
      return saved.then(async (ok) => {
        try {
          if (!ok) {
            // Edits made meanwhile are on screen already and save next.
            overlays.current.length = 0
            setStorageOk(false)
            return failure
          }
          let published = prepared.next
          let stored = true
          // An edit can also arrive while these edits are being saved.
          while (overlays.current.length > 0) {
            const before = published
            for (const update of overlays.current.splice(0)) published = update(published)
            if (published !== before) stored = await persistSessions(published) === true
          }
          setStorageOk(stored)
          applyData(published)
          return prepared.value
        } finally {
          directWrites.current -= 1
        }
      })
    }
    if (!getApplicationRepository()) return finish(dataRef.current)
    return new Promise<T>((resolve) => {
      void enqueueWrite(async () => {
        resolve(await Promise.resolve(finish(dataRef.current)))
      })
    })
  }, [applyData, enqueueWrite, persistSessions])

  const commit = useCallback(
    (update: (current: SessionsData) => SessionsData): boolean => {
      const current = dataRef.current
      const next = update(current)
      if (next === current) return false
      if (getApplicationRepository() && directWrites.current > 0) {
        overlays.current.push(update)
      }
      applyData(next)
      return true
    },
    [applyData],
  )

  /** Shows a session edit now and keeps a copy until its save finishes. */
  const commitEdit = useCallback((update: (current: SessionsData) => SessionsData) => {
    const before = dataRef.current
    if (commit(update)) unsaved.record(before, dataRef.current)
  }, [commit, unsaved])

  useEffect(() => {
    if (getApplicationRepository()) {
      let cancelled = false
      void enqueueWrite(async () => {
        if (cancelled || directWrites.current > 0) return
        const latest = dataRef.current
        if (
          initialWrite.current &&
          initialRaw !== undefined &&
          serializeSessionsData(latest) === initialRaw
        ) {
          initialWrite.current = false
          return
        }
        if (!initialWrite.current && latest === lastPersistedDataRef.current) {
          setStorageOk(true)
          return
        }
        const saved = await Promise.resolve(persistSessions(latest))
        if (cancelled || dataRef.current !== latest) return
        initialWrite.current = false
        setStorageOk(saved === true)
      })
      return () => {
        cancelled = true
      }
    }
    if (
      initialWrite.current &&
      initialRaw !== undefined &&
      serializeSessionsData(data) === initialRaw
    ) {
      initialWrite.current = false
      return
    }
    if (!initialWrite.current && data === lastPersistedDataRef.current) {
      // A destructive mutation already wrote these exact bytes before
      // publishing them. Do not rewrite the same collection, but keep the
      // status truthful after a previous failed write recovers.
      // oxlint-disable-next-line react/set-state-in-effect
      setStorageOk(true)
      return
    }
    // Do not report a storage failure before the first user action: some
    // browsers block storage until a gesture, while the session still works in
    // memory. Subsequent writes surface the real status.
    const success = persistSessions(data)
    const generation = persistGeneration.current
    const publish = (saved: boolean) => {
      if (initialWrite.current) {
        initialWrite.current = false
        // Recovery of a previously-saved collection is also worth surfacing.
        if (
          data.sessions.length > 1 ||
          data.sessions.some((session) => session.solves.length > 0)
        ) {
          setStorageOk(saved)
        }
        return
      }
      setStorageOk(saved)
    }
    if (typeof success === 'boolean') {
      // oxlint-disable-next-line react/set-state-in-effect
      publish(success)
      return
    }
    let cancelled = false
    void success.then((saved) => {
      if (!cancelled && generation === persistGeneration.current) publish(saved)
    })
    return () => {
      cancelled = true
    }
  }, [data, enqueueWrite, initialRaw, persistSessions])

  const activeSession = requireActiveSession(data)
  const orderedSessions = useMemo(() => getOrderedSessions(data), [data])

  const addSolve = useCallback(
    (input: NewSolve, event?: PuzzleEvent): Solve => {
      const resolvedEvent = event ?? '333'
      const solve: Solve = {
        id: createId(),
        event: resolvedEvent,
        rawMs: Math.max(0, Math.floor(input.rawMs)),
        penalty: input.penalty,
        ...(input.inspectionPenalty && input.inspectionPenalty === input.penalty
          ? { inspectionPenalty: input.inspectionPenalty }
          : {}),
        scramble: input.scramble,
        comment: '',
        createdAt: Date.now(),
        ...(input.phaseSplitsMs ? { phaseSplitsMs: input.phaseSplitsMs.map(Math.floor) } : {}),
      }
      if (getApplicationRepository()) timerIds.current.set(solve.id, holdShared(ACTIVITY_LOCK))
      else watchTimerSolve(solve.id)
      commit((current) => addSolveToData(current, solve, undefined, editorId))
      // In the same task as the stop, before the solve can be painted.
      if (getApplicationRepository()) bufferAcceptedSolve(dataRef.current, solve.id)
      return solve
    },
    [commit, editorId],
  )

  const setPenalty = useCallback(
    (id: string, penalty: Penalty): boolean | Promise<boolean> => {
      // Persist before publishing a result change so a prepared replacement,
      // quota failure or other blocked write cannot present an unsaved penalty.
      return commitPrepared((current) => ({
        next: setSolvePenalty(current, id, penalty, undefined, editorId),
        value: true,
      }), { requirePendingSolveId: id }, false)
    },
    [commitPrepared, editorId],
  )

  const setComment = useCallback(
    (id: string, comment: string): boolean | Promise<boolean> => {
      // Do not report a saved comment before the edited collection is durable.
      // A completion buffer entry for a different solve is not this comment.
      return commitPrepared((current) => ({
        next: setSolveCommentInData(current, id, comment, undefined, editorId),
        value: true,
      }), { requirePendingSolveId: id }, false)
    },
    [commitPrepared, editorId],
  )

  const getTags = useCallback(() => recentTags(dataRef.current.sessions), [])

  const setTag = useCallback(
    (id: string, tag: string, present: boolean): boolean | Promise<boolean> => {
      return commitPrepared((current) => ({
        next: setSolveTagInData(current, id, tag, present, undefined, editorId),
        value: true,
      }), { requirePendingSolveId: id }, false)
    },
    [commitPrepared, editorId],
  )

  const renameTag = useCallback(
    (from: string, to: string): TagChange[] | null | Promise<TagChange[] | null> => {
      // One save for every solve, so a failed write changes none of them.
      return commitPrepared<TagChange[] | null>((current) => {
        const result = renameTagInData(current, from, to, undefined, editorId)
        return result && { next: result.data, value: result.changes }
      }, { requireDirectWrite: true }, null)
    },
    [commitPrepared, editorId],
  )

  const undoTagRename = useCallback(
    (changes: readonly TagChange[]): boolean | Promise<boolean> => {
      return commitPrepared((current) => ({
        next: undoTagRenameInData(current, changes, undefined, editorId),
        value: true,
      }), { requireDirectWrite: true }, false)
    },
    [commitPrepared, editorId],
  )

  const setInspection = useCallback(
    (id: string, enabled: boolean | undefined) => {
      commitEdit((current) =>
        setSessionInspectionInData(current, id, enabled, undefined, editorId),
      )
    },
    [commitEdit, editorId],
  )

  const setUnofficial = useCallback(
    (id: string, unofficial: boolean) => {
      commitEdit((current) => setSessionUnofficialInData(current, id, unofficial))
    },
    [commitEdit],
  )

  const setAlgHelper = useCallback(
    (id: string, text: string) => {
      commitEdit((current) => setSessionAlgHelperInData(current, id, text))
    },
    [commitEdit],
  )

  const setPreferences = useCallback(
    (id: string, changes: Partial<SessionPreferences>) => {
      commitEdit((current) =>
        setSessionPreferencesInData(current, id, changes, undefined, editorId),
      )
    },
    [commitEdit, editorId],
  )

  const deleteSolve = useCallback(
    (id: string): RemovedSolve | null | Promise<RemovedSolve | null> => {
      // Persist before publishing so a failed write cannot hide a solve whose
      // deletion was never saved.
      return commitPrepared((current) => {
        const result = removeSolveFromData(current, id)
        if (!result) return null
        return { next: result.data, value: result.removed }
      }, { requireDirectWrite: true }, null)
    },
    [commitPrepared],
  )

  const deleteSolves = useCallback(
    (ids: readonly string[]): RemovedSolve[] | null | Promise<RemovedSolve[] | null> => {
      return commitPrepared((current) => {
        const result = removeSolvesFromData(current, ids)
        if (!result) return null
        return { next: result.data, value: result.removed }
      }, { requireDirectWrite: true }, null)
    },
    [commitPrepared],
  )

  const restoreSolve = useCallback(
    (solve: Solve, index: number, sessionId: string): boolean | Promise<boolean> => {
      return commitPrepared((current) => {
        const next = restoreSolveInData(current, sessionId, solve, index)
        if (!next) return null
        return { next, value: true }
      }, { requireDirectWrite: true }, false)
    },
    [commitPrepared],
  )

  const restoreSolves = useCallback(
    (removed: readonly RemovedSolve[]): boolean | Promise<boolean> => {
      return commitPrepared((current) => {
        const next = restoreSolvesInData(current, removed)
        if (!next) return null
        return { next, value: true }
      }, { requireDirectWrite: true }, false)
    },
    [commitPrepared],
  )

  const clearSolves = useCallback((): boolean | Promise<boolean> => {
    return commitPrepared((current) => ({
      next: clearActiveSolves(current),
      value: true,
    }), { requireDirectWrite: true }, false)
  }, [commitPrepared])

  const resetAllSolveData = useCallback(():
    | { ok: boolean; removed: RemovedSolve[] }
    | Promise<{ ok: boolean; removed: RemovedSolve[] }> => {
    // Persist the cleared collection before publishing it so a failed write
    // cannot make the UI claim that every solve was removed.
    return commitPrepared<{ ok: boolean; removed: RemovedSolve[] }>((current) => {
      const result = clearAllSolvesInData(current)
      if (result.removed.length === 0) {
        return { next: current, value: { ok: true, removed: [] } }
      }
      return { next: result.data, value: { ok: true, removed: result.removed } }
    }, { requireDirectWrite: true }, { ok: false, removed: [] })
  }, [commitPrepared])

  const createSession = useCallback(
    (
      name: string,
      inspectionEnabled?: boolean,
      event?: PuzzleEvent,
      preferences?: SessionPreferences,
      competitionFormat?: CompetitionFormat,
      unofficial?: boolean,
      phases?: readonly string[],
    ): string | null => {
      const options = {
        id: createId(),
        now: Date.now(),
        inspectionEnabled,
        event,
        preferences,
        competitionFormat,
        unofficial,
        phases,
        editorId: editorId,
      }
      if (!createSessionInData(dataRef.current, name, options)) return null
      commitEdit((current) => createSessionInData(current, name, options)?.data ?? current)
      return options.id
    },
    [commitEdit, editorId],
  )

  const convertSessionToPractice = useCallback((id: string): boolean | Promise<boolean> => {
    return commitPrepared((current) => {
      const next = convertSessionToPracticeInData(current, id)
      if (!next || next === current) return null
      return { next, value: true }
    }, { requireDirectWrite: true }, false)
  }, [commitPrepared])

  const renameSession = useCallback((id: string, name: string): boolean => {
    const now = Date.now()
    if (!renameSessionInData(dataRef.current, id, name, now, editorId)) return false
    commitEdit((current) => renameSessionInData(current, id, name, now, editorId) ?? current)
    return true
  }, [commitEdit, editorId])

  const setSessionEvent = useCallback(
    (id: string, value: PuzzleEvent): boolean => {
      const now = Date.now()
      if (!reassignSessionsEventInData(dataRef.current, [id], value, now, editorId)) return false
      commitEdit((current) => reassignSessionsEventInData(current, [id], value, now, editorId) ?? current)
      return true
    },
    [commitEdit, editorId],
  )

  const mergeSessions = useCallback(
    (targetId: string, sourceIds: readonly string[]): boolean | Promise<boolean> => {
      // Persist before publishing so a failed write cannot remove a source
      // session in the interface while its solves were never saved.
      return commitPrepared((current) => {
        const next = mergeSessionsInData(current, targetId, sourceIds)
        if (!next || next === current) return null
        return { next, value: true }
      }, { requireDirectWrite: true }, false)
    },
    [commitPrepared],
  )

  const splitSession = useCallback(
    (
      sessionId: string,
      name: string,
      solveIds: readonly string[],
      competitionFormat?: CompetitionFormat,
    ): string | null | Promise<string | null> => {
      return commitPrepared((current) => {
        const result = splitSessionInData(
          current,
          sessionId,
          name,
          solveIds,
          { editorId: editorId, competitionFormat },
        )
        if (!result) return null
        return { next: result.data, value: result.sessionId }
      }, { requireDirectWrite: true }, null)
    },
    [commitPrepared, editorId],
  )

  const moveSession = useCallback(
    (id: string, direction: -1 | 1) => {
      commitEdit((current) =>
        moveSessionInData(current, id, direction, undefined, editorId),
      )
    },
    [commitEdit, editorId],
  )

  const moveSessionTo = useCallback(
    (id: string, targetIndex: number) => {
      commitEdit((current) =>
        moveSessionToInData(
          current,
          id,
          targetIndex,
          undefined,
          editorId,
        ),
      )
    },
    [commitEdit, editorId],
  )

  const deleteSession = useCallback((id: string): boolean | Promise<boolean> => {
    // Persist before publishing so a failed write cannot hide a session whose
    // deletion was never saved.
    return commitPrepared((current) => {
      const next = deleteSessionFromData(current, id)
      if (!next) return null
      return { next, value: true }
    }, { requireDirectWrite: true }, false)
  }, [commitPrepared])

  const deleteAllSessions = useCallback((): boolean | Promise<boolean> => {
    // Persist before publishing: a failed write must not make the interface
    // claim that every session was removed.
    return commitPrepared((current) => ({
      next: deleteAllSessionsInData(current, undefined, editorId),
      value: true,
    }), { requireDirectWrite: true }, false)
  }, [commitPrepared, editorId])

  const selectSession = useCallback((id: string) => {
    commitEdit((current) => setActiveSessionInData(current, id))
  }, [commitEdit])

  const prepareSessionsReplacement = useCallback(
    (next: SessionsData): SessionsData | null => {
      const activeSessionId = next.sessions.some(
        (session) => session.id === next.activeSessionId,
      )
        ? next.activeSessionId
        : next.sessions[0]?.id
      if (!activeSessionId) return null
      return ensureSessionOrdering({ ...next, activeSessionId })
    },
    [],
  )

  const replaceSessions = useCallback((next: SessionsData) => {
    const normalized = prepareSessionsReplacement(next)
    if (!normalized) return
    // Both import and Drive activation have already committed. Replaying this
    // as an ordinary edit would diff against the pre-restore collection.
    const repository = getApplicationRepository()
    if (repository) {
      lastPersistedDataRef.current = normalized
      lastPersistedRevisionRef.current = repository.contentRevision()
      persistedSolveIdsRef.current = null
      initialWrite.current = false
    } else {
      const currentRaw = readSessionsRaw()
      if (currentRaw !== undefined) lastPersistedRawRef.current = currentRaw
    }
    unsaved.clear()
    applyData(normalized)
  }, [applyData, prepareSessionsReplacement, unsaved])

  const stageSessions = useCallback((next: SessionsData): boolean | Promise<boolean> => {
    const normalized = prepareSessionsReplacement(next)
    if (!normalized) return false
    const repository = getApplicationRepository()
    if (!repository) {
      if (!saveSessions(normalized)) {
        setStorageOk(false)
        return false
      }
      setStorageOk(true)
      return true
    }
    return new Promise((resolve) => {
      void enqueueWrite(async () => {
        const ok = await repository.stageSessions(normalized)
        if (ok) rememberPersisted(normalized, repository.getCommittedSessionsRaw())
        setStorageOk(ok)
        resolve(ok)
      })
    })
  }, [enqueueWrite, prepareSessionsReplacement, rememberPersisted])

  const createCustomEvent = useCallback(
    (name: string, placeholder?: string): string | null => {
      const result = createCustomEventInData(dataRef.current, { name, placeholder })
      if (!result) return null
      applyData(result.data)
      return result.eventId
    },
    [applyData],
  )

  const renameCustomEvent = useCallback((id: string, name: string): boolean => {
    const next = renameCustomEventInData(
      dataRef.current,
      id,
      name,
      undefined,
      editorId,
    )
    if (!next) return false
    if (next !== dataRef.current) applyData(next)
    return true
  }, [applyData, editorId])

  const setCustomEventPlaceholder = useCallback(
    (id: string, placeholder: string): boolean => {
      const next = setCustomEventPlaceholderInData(
        dataRef.current,
        id,
        placeholder,
        undefined,
        editorId,
      )
      if (!next) return false
      if (next !== dataRef.current) applyData(next)
      return true
    },
    [applyData, editorId],
  )

  const deleteCustomEvent = useCallback(
    (
      id: string,
    ):
      | { ok: true }
      | { ok: false; error: string }
      | Promise<{ ok: true } | { ok: false; error: string }> => {
      const failure = {
        ok: false as const,
        error: 'The custom event could not be saved. Nothing was removed.',
      }
      return commitPrepared<{ ok: true } | { ok: false; error: string }>((current) => {
        const result = deleteCustomEventInData(current, id)
        if ('error' in result) return { next: current, value: { ok: false as const, error: result.error } }
        return { next: result.data, value: { ok: true as const } }
      }, { requireDirectWrite: true }, failure)
    },
    [commitPrepared],
  )

  const reassignSessionsEvent = useCallback(
    (sessionIds: readonly string[], event: PuzzleEvent): boolean => {
      const now = Date.now()
      if (!reassignSessionsEventInData(dataRef.current, sessionIds, event, now, editorId)) return false
      commitEdit((current) => reassignSessionsEventInData(current, sessionIds, event, now, editorId) ?? current)
      return true
    },
    [commitEdit, editorId],
  )

  const correctImportedEvents = useCallback((): number => {
    const result = correctImportedSolveEvents(
      dataRef.current,
      undefined,
      editorId,
    )
    if (result.movedCount > 0) applyData(result.data)
    return result.movedCount
  }, [applyData, editorId])

  return {
    sessions: orderedSessions,
    customEvents: data.customEvents ?? EMPTY_CUSTOM_EVENTS,
    ...(data.sessionOrder ? { sessionOrder: data.sessionOrder } : {}),
    ...(data.sessionTransfers && data.sessionTransfers.length > 0
      ? { sessionTransfers: data.sessionTransfers }
      : {}),
    activeSession,
    activeSessionId: activeSession.id,
    storageOk,
    addSolve,
    setPenalty,
    setComment,
    getTags,
    setTag,
    renameTag,
    undoTagRename,
    setInspection,
    setUnofficial,
    setAlgHelper,
    setPreferences,
    deleteSolve,
    deleteSolves,
    restoreSolve,
    restoreSolves,
    clearSolves,
    resetAllSolveData,
    createSession,
    convertSessionToPractice,
    renameSession,
    setSessionEvent,
    mergeSessions,
    splitSession,
    moveSession,
    moveSessionTo,
    deleteSession,
    deleteAllSessions,
    selectSession,
    replaceSessions,
    stageSessions,
    createCustomEvent,
    renameCustomEvent,
    setCustomEventPlaceholder,
    deleteCustomEvent,
    reassignSessionsEvent,
    correctImportedEvents,
  }
}
