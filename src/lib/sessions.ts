import type {
  CompetitionFormat,
  Penalty,
  PuzzleEvent,
  Session,
  SessionFieldUpdates,
  SessionOrdering,
  SessionPreferenceKey,
  SessionPreferences,
  SessionsData,
  SessionTransfer,
  Solve,
} from '../types'
import { createId } from './id'
import { parsePhases, sessionPhases, solveForSession } from './phases'
import { mergeSolveFields, solveFieldTime } from './solveMerge'
import { normalizeTag, reapplyTags, renameInTags, withTag } from './solveTags'
import { effectiveTimeMs } from './stats'
import { unionCustomEvents } from './customEvents'
import { SESSION_PREFERENCE_KEYS } from './sessionPreferenceKeys'
import { mergeSessionTransfers } from './sessionTransfers'
import { MAX_SESSION_NAME_LENGTH, normalizeSessionName, sessionNameKey } from './sessionNames'
import {
  assignRoundMembership,
  isCompetitionFormat,
  isCompetitionSession,
  stripRoundMembership,
} from './competition'

export { MAX_SESSION_NAME_LENGTH, normalizeSessionName } from './sessionNames'
export const MAX_SOLVE_COMMENT_LENGTH = 500
/** Room for a few hundred algorithms in one session's Alg Helper. */
export const MAX_ALG_HELPER_LENGTH = 5_000
export const DEFAULT_SESSION_NAME = 'Session 1'
export const INSPECTION_PENALTY_LOCKED_REASON =
  'Applied from inspection and cannot be changed'

export function isInspectionPenaltyLocked(
  solve: Pick<Solve, 'inspectionPenalty'> | null | undefined,
): boolean {
  return solve?.inspectionPenalty === '+2' || solve?.inspectionPenalty === 'dnf'
}

export interface SessionNameCandidate {
  id: string
  name: string
}

export interface CreatedSession {
  data: SessionsData
  sessionId: string
}

export interface RemovedSolve {
  solve: Solve
  index: number
  sessionId: string
}

function fitSessionName(value: string, maxLength: number): string {
  const normalized = normalizeSessionName(value)
  if (normalized.length <= maxLength) return normalized
  return normalized.slice(0, maxLength).trim()
}

function numberedSessionName(
  root: string,
  counter: number,
  maxLength: number,
): string {
  const suffix = `(${counter})`
  const base =
    maxLength === Number.POSITIVE_INFINITY
      ? normalizeSessionName(root)
      : fitSessionName(root, Math.max(0, maxLength - suffix.length))
  return `${base || 'Session'}${suffix}`
}

function numberedRoot(value: string): { root: string; next: number } | null {
  const match = /^(.*?)\s*\((\d{1,9})\)$/.exec(value)
  if (!match) return null
  const root = normalizeSessionName(match[1] ?? '')
  if (!root) return null
  return { root, next: Number(match[2]) + 1 }
}

/**
 * Resolves a list of desired names to unique, case-insensitive names. The first
 * available original name is kept; later collisions use `name(1)`, `name(2)`,
 * and so on. Numbering also avoids original names that appear later in the
 * list, so importing `Practice` does not steal a later `Practice(1)`.
 */
export function resolveUniqueSessionNames(
  names: readonly string[],
  existingNames: readonly string[] = [],
  maxLength = MAX_SESSION_NAME_LENGTH,
): string[] {
  const prepared = names.map(
    (name) =>
      fitSessionName(name, maxLength) ||
      fitSessionName('Session', maxLength) ||
      'Session',
  )
  if (prepared.length === 0) return []

  const used = new Set(existingNames.map(sessionNameKey))
  const upcoming = new Map<string, number>()
  for (const name of prepared) {
    const key = sessionNameKey(name)
    upcoming.set(key, (upcoming.get(key) ?? 0) + 1)
  }

  const resolved: string[] = []
  for (const desired of prepared) {
    const desiredKey = sessionNameKey(desired)
    const remaining = (upcoming.get(desiredKey) ?? 0) - 1
    if (remaining > 0) upcoming.set(desiredKey, remaining)
    else upcoming.delete(desiredKey)

    if (!used.has(desiredKey)) {
      used.add(desiredKey)
      resolved.push(desired)
      continue
    }

    const numbered = numberedRoot(desired)
    const root = numbered?.root ?? desired
    let counter = numbered?.next ?? 1
    let candidate = ''
    let candidateKey = ''
    while (true) {
      candidate = numberedSessionName(root, counter, maxLength)
      candidateKey = sessionNameKey(candidate)
      if (!used.has(candidateKey) && !upcoming.has(candidateKey)) break
      counter += 1
    }
    used.add(candidateKey)
    resolved.push(candidate)
  }
  return resolved
}

/**
 * Dropdown labels for an existing collection. Stored names are not changed;
 * only duplicate labels receive the same numbered suffix used by imports.
 */
export function getSessionDisplayNames(
  sessions: readonly SessionNameCandidate[],
): string[] {
  return resolveUniqueSessionNames(
    sessions.map((session) => session.name),
    [],
    Number.POSITIVE_INFINITY,
  )
}

/**
 * Returns a user-facing validation message, or null when the name can be used.
 * Names are unique case-insensitively within the local collection.
 */
export function getSessionNameError(
  value: string,
  sessions: readonly SessionNameCandidate[],
  currentSessionId?: string,
): string | null {
  const name = normalizeSessionName(value)
  if (!name) return 'Enter a session name.'
  if (name.length > MAX_SESSION_NAME_LENGTH) {
    return `Use ${MAX_SESSION_NAME_LENGTH} characters or fewer.`
  }

  const normalized = name.toLowerCase()
  const duplicate = sessions.some(
    (session) =>
      session.id !== currentSessionId &&
      normalizeSessionName(session.name).toLowerCase() === normalized,
  )
  return duplicate ? 'Session name already exists. Please choose a different name.' : null
}

/** Finds the smallest unused "Session N" name. */
export function nextSessionName(
  sessions: readonly SessionNameCandidate[],
): string {
  const used = new Set(
    sessions.map((session) =>
      normalizeSessionName(session.name).toLowerCase(),
    ),
  )

  let index = 1
  while (used.has(`session ${index}`)) index += 1
  return `Session ${index}`
}

export function getActiveSession(data: SessionsData): Session | null {
  return (
    data.sessions.find((session) => session.id === data.activeSessionId) ??
    data.sessions[0] ??
    null
  )
}

/**
 * True only when a session is still the untouched placeholder CubeLab creates
 * on first run. Older placeholders did not persist `isAutoCreatedDefault`, so a
 * missing marker is accepted only when every other signal also says untouched.
 * An explicit `false` always means the session was deliberately created.
 */
export function isUntouchedDefaultSession(session: Session): boolean {
  if (session.isAutoCreatedDefault === false) return false

  return (
    normalizeSessionName(session.name) === DEFAULT_SESSION_NAME &&
    (session.event === undefined || session.event === '333') &&
    session.kind === undefined &&
    session.competitionFormat === undefined &&
    session.phases === undefined &&
    session.unofficial === undefined &&
    session.algHelper === undefined &&
    session.solves.length === 0 &&
    session.inspectionEnabled === undefined &&
    !(session.preferences && Object.keys(session.preferences).length > 0) &&
    session.createdAt === session.updatedAt
  )
}

/**
 * Returns sessions in their persisted user order. Known IDs keep the saved
 * sequence; sessions created by another device or an import without ordering
 * metadata are appended by creation time and stable ID instead of being lost.
 */
export function getOrderedSessions(data: SessionsData): Session[] {
  // Legacy collections without ordering metadata retain their stored array
  // order. Imports append there too, so csTimer rank order is preserved even
  // before the first explicit reorder creates a sessionOrder record.
  if (!data.sessionOrder) return [...data.sessions]
  const byId = new Map(data.sessions.map((session) => [session.id, session]))
  const ordered: Session[] = []
  const seen = new Set<string>()
  for (const id of data.sessionOrder.ids) {
    const session = byId.get(id)
    if (!session || seen.has(id)) continue
    seen.add(id)
    ordered.push(session)
  }
  const missing = data.sessions
    .filter((session) => !seen.has(session.id))
    .sort(
      (left, right) =>
        left.createdAt - right.createdAt || left.id.localeCompare(right.id),
    )
  return [...ordered, ...missing]
}

/**
 * Picks one ordering record deterministically and appends any session missing
 * from it. The newest `updatedAt` wins; an editor-ID then serialized-ID tiebreak
 * makes equal timestamps converge independently of merge orientation. Sessions
 * are never removed by ordering metadata, so concurrent additions survive.
 */
export function resolveSessionOrdering(
  local: SessionOrdering | undefined,
  remote: SessionOrdering | undefined,
  sessions: readonly Session[],
): SessionOrdering | undefined {
  if (!local && !remote) return undefined
  let winner: SessionOrdering
  if (!local) winner = remote!
  else if (!remote) winner = local
  else if (local.updatedAt !== remote.updatedAt) {
    winner = local.updatedAt > remote.updatedAt ? local : remote
  } else if (local.editorId !== remote.editorId) {
    winner = local.editorId < remote.editorId ? local : remote
  } else {
    winner =
      JSON.stringify(local.ids) <= JSON.stringify(remote.ids) ? local : remote
  }

  const byId = new Map(sessions.map((session) => [session.id, session]))
  const ids: string[] = []
  const seen = new Set<string>()
  for (const id of winner.ids) {
    if (!byId.has(id) || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  const missing = sessions
    .filter((session) => !seen.has(session.id))
    .sort(
      (left, right) =>
        left.createdAt - right.createdAt || left.id.localeCompare(right.id),
    )
  for (const session of missing) ids.push(session.id)
  return { ...winner, ids }
}

/**
 * Adds any sessions missing from an ordering record in their current array order
 * without advancing its edit timestamp. Used by imports, cross-tab adoption and
 * native restores so newly added sessions stay at the tail in source order.
 */
export function ensureSessionOrdering(data: SessionsData): SessionsData {
  if (!data.sessionOrder) return data
  const present = new Set(data.sessions.map((session) => session.id))
  const seen = new Set<string>()
  const ids: string[] = []
  for (const id of data.sessionOrder.ids) {
    if (!present.has(id) || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  for (const session of data.sessions) {
    if (seen.has(session.id)) continue
    seen.add(session.id)
    ids.push(session.id)
  }
  if (
    ids.length === data.sessionOrder.ids.length &&
    ids.every((id, index) => id === data.sessionOrder!.ids[index])
  ) {
    return data
  }
  return { ...data, sessionOrder: { ...data.sessionOrder, ids } }
}

/** Applies an ordering record to a session list without changing identities. */
export function sortSessionsByOrder(
  sessions: readonly Session[],
  ordering: SessionOrdering | undefined,
): Session[] {  if (!ordering) return [...sessions]
  const byId = new Map(sessions.map((session) => [session.id, session]))
  const ordered: Session[] = []
  const seen = new Set<string>()
  for (const id of ordering.ids) {
    const session = byId.get(id)
    if (!session || seen.has(id)) continue
    seen.add(id)
    ordered.push(session)
  }
  const missing = sessions
    .filter((session) => !seen.has(session.id))
    .sort(
      (left, right) =>
        left.createdAt - right.createdAt || left.id.localeCompare(right.id),
    )
  return [...ordered, ...missing]
}

function withSessionOrdering(
  data: SessionsData,
  ordered: readonly Session[],
  now: number,
  editorId: string,
): SessionsData {  return {
    ...data,
    sessions: [...ordered],
    sessionOrder: {
      ids: ordered.map((session) => session.id),
      updatedAt: now,
      editorId,
    },
  }
}

/**
 * Moves one session to a final position in the user order. `targetIndex` is
 * clamped to the collection and describes the position after the session has
 * been removed, which is what a drag-and-drop insertion indicator represents.
 * The whole ordered ID list is saved with one timestamp so two devices choose a
 * single deterministic winner, while sessions unknown to that list are appended
 * rather than deleted.
 */
export function moveSessionTo(
  data: SessionsData,
  sessionId: string,
  targetIndex: number,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  const ordered = getOrderedSessions(data)
  const index = ordered.findIndex((session) => session.id === sessionId)
  if (index < 0) return data
  const target = Math.max(
    0,
    Math.min(Math.trunc(targetIndex), ordered.length - 1),
  )
  if (target === index) return data
  const next = [...ordered]
  const [session] = next.splice(index, 1)
  if (!session) return data
  next.splice(target, 0, session)
  return withSessionOrdering(data, next, now, editorId)
}

/**
 * Moves one session up or down in the user order. The whole ordered ID list is
 * saved with one timestamp so two devices choose a single deterministic winner,
 * while sessions unknown to that list are appended rather than deleted.
 */
export function moveSession(
  data: SessionsData,
  sessionId: string,
  direction: -1 | 1,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  const ordered = getOrderedSessions(data)
  const index = ordered.findIndex((session) => session.id === sessionId)
  if (index < 0) return data
  return moveSessionTo(data, sessionId, index + direction, now, editorId)
}

/**
 * Appends imported sessions in their source order. Existing session order is
 * retained; the imported sequence becomes the tail of the collection.
 */
export function appendSessionsInOrder(
  data: SessionsData,
  imported: readonly Session[],
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  if (imported.length === 0) return data
  const existing = getOrderedSessions(data)
  const existingIds = new Set(existing.map((session) => session.id))
  const additions = imported.filter((session) => !existingIds.has(session.id))
  if (additions.length === 0) return data
  return withSessionOrdering(
    data,
    [...existing, ...additions],
    now,
    editorId,
  )
}

/** Removes a deleted session from ordering metadata without losing others. */
export function removeSessionFromOrder(
  data: SessionsData,
  sessionId: string,
): SessionsData {
  if (!data.sessionOrder) return data
  const ids = data.sessionOrder.ids.filter((id) => id !== sessionId)
  if (ids.length === data.sessionOrder.ids.length) return data
  return {
    ...data,
    sessionOrder: { ...data.sessionOrder, ids },
  }
}

export interface SessionSummary {
  /** Non-DNF solves. A +2 still counts as completed. */
  completed: number
  /** Every solve, including DNFs. */
  total: number
  /** Sum of completed effective times; +2 included, DNFs excluded. */
  totalTimeMs: number
}

/**
 * csTimer-style session summary: its header shows `(length - DNF) / length` and
 * a total built from the valid-solve mean, so +2 solves count and their two
 * seconds are included while DNFs are excluded from the time sum.
 */
export function getSessionSummary(solves: readonly Solve[]): SessionSummary {
  let completed = 0
  let totalTimeMs = 0
  for (const solve of solves) {
    const time = effectiveTimeMs(solve)
    if (time === null) continue
    completed += 1
    totalTimeMs += time
  }
  return { completed, total: solves.length, totalTimeMs }
}

export function countSolves(sessions: readonly Session[]): number {
  return sessions.reduce((total, session) => total + session.solves.length, 0)
}

function updateActiveSession(
  data: SessionsData,
  update: (session: Session) => Session,
): SessionsData {
  const active = getActiveSession(data)
  if (!active) return data

  const next = update(active)
  if (next === active && data.activeSessionId === active.id) return data

  return {
    ...data,
    activeSessionId: active.id,
    sessions: data.sessions.map((session) =>
      session.id === active.id ? next : session,
    ),
  }
}

export function createSession(
  data: SessionsData,
  name: string,
  options: {
    id?: string
    now?: number
    event?: PuzzleEvent
    inspectionEnabled?: boolean
    preferences?: SessionPreferences
    editorId?: string
    competitionFormat?: CompetitionFormat
    unofficial?: boolean
    phases?: readonly string[]
  } = {},
): CreatedSession | null {
  const normalized = normalizeSessionName(name)
  if (getSessionNameError(normalized, data.sessions)) return null

  const id = options.id ?? createId()
  if (data.sessions.some((session) => session.id === id)) return null

  const now = options.now ?? Date.now()
  const competitionFormat = isCompetitionFormat(options.competitionFormat)
    ? options.competitionFormat
    : undefined
  const phases = competitionFormat ? null : parsePhases(options.phases)
  const session: Session = {
    id,
    name: normalized,
    event: options.event ?? '333',
    createdAt: now,
    updatedAt: now,
    solves: [],
    ...(competitionFormat
      ? {
          kind: 'competition' as const,
          competitionFormat: { ...competitionFormat },
        }
      : {}),
    ...(phases ? { kind: 'phased' as const, phases } : {}),
    ...(options.unofficial ? { unofficial: true } : {}),
    ...(typeof options.inspectionEnabled === 'boolean'
      ? { inspectionEnabled: options.inspectionEnabled }
      : {}),
    ...(options.preferences ? { preferences: options.preferences } : {}),
  }

  const next: SessionsData = {
    ...data,
    activeSessionId: id,
    sessions: [...data.sessions, session],
  }

  return {
    data: data.sessionOrder
      ? withSessionOrdering(
          next,
          [...getOrderedSessions(data), session],
          now,
          options.editorId ?? 'legacy',
        )
      : next,
    sessionId: id,
  }
}

export function renameSession(
  data: SessionsData,
  sessionId: string,
  name: string,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData | null {
  const session = data.sessions.find((candidate) => candidate.id === sessionId)
  if (!session) return null

  const normalized = normalizeSessionName(name)
  if (getSessionNameError(normalized, data.sessions, sessionId)) return null
  if (session.name === normalized) return data

  return {
    ...data,
    sessions: data.sessions.map((candidate) =>
      candidate.id === sessionId
        ? {
            ...candidate,
            name: normalized,
            updatedAt: now,
            fieldUpdates: {
              ...candidate.fieldUpdates,
              name: { updatedAt: now, editorId },
            },
          }
        : candidate,
    ),
  }
}

export function deleteSession(
  data: SessionsData,
  sessionId: string,
): SessionsData | null {
  if (data.sessions.length <= 1) return null

  const index = data.sessions.findIndex((session) => session.id === sessionId)
  if (index < 0) return null

  const sessions = data.sessions.filter((session) => session.id !== sessionId)
  const fallback = sessions[Math.min(index, sessions.length - 1)]
  if (!fallback) return null

  const activeSessionId =
    data.activeSessionId === sessionId
      ? fallback.id
      : sessions.some((session) => session.id === data.activeSessionId)
        ? data.activeSessionId
        : fallback.id

  return removeSessionFromOrder(
    {
      ...data,
      activeSessionId,
      sessions,
    },
    sessionId,
  )
}

export function setActiveSession(
  data: SessionsData,
  sessionId: string,
): SessionsData {
  if (data.activeSessionId === sessionId) return data
  if (!data.sessions.some((session) => session.id === sessionId)) return data
  return { ...data, activeSessionId: sessionId }
}

/**
 * Developer action: replaces every session and solve with exactly one empty
 * default session. Application settings and custom-event definitions are
 * preserved because they live outside the replaced session collection.
 */
export function deleteAllSessions(
  data: SessionsData,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  const id = createId()
  const session: Session = {
    id,
    name: DEFAULT_SESSION_NAME,
    isAutoCreatedDefault: true,
    event: '333',
    createdAt: now,
    updatedAt: now,
    solves: [],
  }
  return {
    ...data,
    activeSessionId: id,
    sessions: [session],
    sessionOrder: { ids: [id], updatedAt: now, editorId },
    sessionTransfers: [],
  }
}

export function addSolve(
  data: SessionsData,
  solve: Solve,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  return updateActiveSession(data, (session) => {
    if (session.solves.some((candidate) => candidate.id === solve.id)) {
      return session
    }
    const fieldUpdates = solve.fieldUpdates ?? {
      rawMs: { updatedAt: solve.createdAt ?? now, editorId },
      penalty: { updatedAt: solve.createdAt ?? now, editorId },
      scramble: { updatedAt: solve.createdAt ?? now, editorId },
      comment: { updatedAt: now, editorId },
    }
    const prepared = isCompetitionSession(session)
      ? assignRoundMembership([solve], session, session.competitionFormat)[0] ?? solve
      : solve
    const stored = solveForSession(prepared, session)
    return {
      ...session,
      solves: [
        {
          ...stored,
          updatedAt: solve.updatedAt ?? now,
          fieldUpdates: {
            rawMs: fieldUpdates.rawMs ?? { updatedAt: solve.createdAt ?? now, editorId },
            penalty: fieldUpdates.penalty ?? { updatedAt: solve.createdAt ?? now, editorId },
            scramble: fieldUpdates.scramble ?? { updatedAt: solve.createdAt ?? now, editorId },
            comment: fieldUpdates.comment ?? { updatedAt: now, editorId },
          },
        },
        ...session.solves,
      ],
      updatedAt: now,
    }
  })
}

function sessionEventValue(session: Session): PuzzleEvent {
  return session.event ?? '333'
}

function recoverySessionBaseId(sessionId: string): string {
  return sessionId.startsWith('recovered:')
    ? sessionId
    : `recovered:${sessionId}`
}

function resolveReconciliationTarget(input: {
  byId: Map<string, Session>
  sessions: Session[]
  usedNames: Set<string>
  source: Session | undefined
  sessionId: string
  event: PuzzleEvent
}): Session | null {
  const direct = input.byId.get(input.sessionId)
  if (direct && sessionEventValue(direct) === input.event) return direct

  const baseId = recoverySessionBaseId(input.sessionId)
  let candidateId = baseId
  let counter = 2
  while (true) {
    const existing = input.byId.get(candidateId)
    if (!existing) {
      if (!input.source) return null
      const target: Session = {
        ...input.source,
        id: candidateId,
        name: recoveredExternalSessionName(input.source.name, input.usedNames),
        event: input.event,
        solves: [],
      }
      input.sessions.push(target)
      input.byId.set(candidateId, target)
      return target
    }
    if (sessionEventValue(existing) === input.event) return existing
    candidateId = `${baseId}:${counter}`
    counter += 1
  }
}

function recoveredExternalSessionName(
  baseName: string,
  usedNames: Set<string>,
): string {
  const suffix = ' (recovered)'
  let root = normalizeSessionName(baseName) || 'Session'
  if (root.length + suffix.length > MAX_SESSION_NAME_LENGTH) {
    root = root.slice(0, MAX_SESSION_NAME_LENGTH - suffix.length).trim()
  }
  let candidate = `${root}${suffix}`
  let counter = 2
  while (usedNames.has(candidate.toLowerCase())) {
    const numbered = ` ${counter}`
    candidate = `${root.slice(0, MAX_SESSION_NAME_LENGTH - suffix.length - numbered.length).trim()}${suffix}${numbered}`
    counter += 1
  }
  usedNames.add(candidate.toLowerCase())
  return candidate
}

/**
 * Reconciles a deferred external session collection with local solves that
 * were recorded while the timer was active. The external collection remains
 * authoritative for session structure, names, and the active selection; local
 * solves that did not exist in the pre-deferral baseline are merged back by
 * stable solve ID so a cross-tab session switch cannot drop a completed solve.
 * Older solves absent from the external collection are not resurrected.
 */
export function reconcileExternalSessions(input: {
  external: SessionsData
  local: SessionsData
  baseline: SessionsData
}): SessionsData {
  const baselineSolveIds = new Set<string>()
  for (const session of input.baseline.sessions) {
    for (const solve of session.solves) baselineSolveIds.add(solve.id)
  }

  const addedBySession = new Map<string, Solve[]>()
  for (const session of input.local.sessions) {
    const added = session.solves.filter(
      (solve) => !baselineSolveIds.has(solve.id),
    )
    if (added.length > 0) addedBySession.set(session.id, added)
  }

  const sessionTransfers = mergeSessionTransfers(
    input.external.sessionTransfers ?? [],
    input.local.sessionTransfers ?? [],
  )
  if (addedBySession.size === 0) {
    if (sessionTransfers.length === 0) return input.external
    if (
      JSON.stringify(sessionTransfers) ===
      JSON.stringify(input.external.sessionTransfers ?? [])
    ) {
      return input.external
    }
    return { ...input.external, sessionTransfers }
  }

  const sessions = input.external.sessions.map((session) => ({
    ...session,
    solves: [...session.solves],
  }))
  const byId = new Map(sessions.map((session) => [session.id, session]))
  const usedNames = new Set(
    sessions.map((session) => normalizeSessionName(session.name).toLowerCase()),
  )

  for (const [sessionId, added] of addedBySession) {
    const source = input.local.sessions.find((session) => session.id === sessionId)
    const addedByEvent = new Map<PuzzleEvent, Solve[]>()
    for (const solve of added) {
      const event = solve.event ?? '333'
      const solves = addedByEvent.get(event) ?? []
      solves.push(solve)
      addedByEvent.set(event, solves)
    }

    for (const [event, eventSolves] of addedByEvent) {
      const target = resolveReconciliationTarget({
        byId,
        sessions,
        usedNames,
        source,
        sessionId,
        event,
      })
      if (!target) continue

      const existingIds = new Set(target.solves.map((solve) => solve.id))
      const newSolves = eventSolves.filter(
        (solve) => !existingIds.has(solve.id),
      )
      if (newSolves.length === 0) continue
      const prepared = isCompetitionSession(target)
        ? assignRoundMembership(newSolves, target, target.competitionFormat)
        : stripRoundMembership(newSolves)
      target.solves = [...target.solves, ...prepared].sort(
        (left, right) =>
          right.createdAt - left.createdAt || left.id.localeCompare(right.id),
      )
      target.updatedAt = Math.max(
        target.updatedAt,
        ...newSolves.map((solve) => solve.updatedAt ?? solve.createdAt),
      )
    }
  }

  const activeSessionId = sessions.some(
    (session) => session.id === input.external.activeSessionId,
  )
    ? input.external.activeSessionId
    : sessions[0]?.id ?? input.external.activeSessionId
  const customEvents = unionCustomEvents(
    input.external.customEvents ?? [],
    input.local.customEvents ?? [],
  )
  const sessionOrder = resolveSessionOrdering(
    input.local.sessionOrder,
    input.external.sessionOrder,
    sessions,
  )
  return {
    activeSessionId,
    sessions: sessionOrder
      ? sortSessionsByOrder(sessions, sessionOrder)
      : sessions,
    ...(customEvents.length > 0 ? { customEvents } : {}),
    ...(sessionOrder ? { sessionOrder } : {}),
    ...(sessionTransfers.length > 0 ? { sessionTransfers } : {}),
  }
}

/** Edits one field of a solve. `change` returns null when nothing would change. */
function editSolveField(
  data: SessionsData,
  solveId: string,
  field: 'comment' | 'tags',
  change: (solve: Solve) => Solve | null,
  now: number,
  editorId: string,
): SessionsData {
  // An automatic save can land just after the user switches sessions, so the
  // solve is not always in the active one.
  const owner = data.sessions.find((session) =>
    session.solves.some((candidate) => candidate.id === solveId),
  )
  const solve = owner?.solves.find((candidate) => candidate.id === solveId)
  const edited = solve && change(solve)
  if (!owner || !edited) return data

  const next: Session = {
    ...owner,
    solves: owner.solves.map((candidate) =>
      candidate === solve
        ? {
            ...edited,
            updatedAt: now,
            fieldUpdates: {
              ...(candidate.fieldUpdates ?? {}),
              [field]: { updatedAt: now, editorId },
            },
          }
        : candidate,
    ),
    updatedAt: now,
  }
  return {
    ...data,
    sessions: data.sessions.map((session) => session === owner ? next : session),
  }
}

export function setSolveComment(
  data: SessionsData,
  solveId: string,
  comment: string,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  const normalized = comment.slice(0, MAX_SOLVE_COMMENT_LENGTH)
  return editSolveField(data, solveId, 'comment', (solve) =>
    solve.comment === normalized ? null : { ...solve, comment: normalized }, now, editorId)
}

/**
 * Adds or removes one tag, leaving the solve's other tags as they are now. A tag
 * already used elsewhere keeps that spelling, so "Lockup" joins "lockup".
 */
export function setSolveTag(
  data: SessionsData,
  solveId: string,
  tag: string,
  present: boolean,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  return editSolveField(data, solveId, 'tags', (solve) => withTag(solve, tag, present), now, editorId)
}

/** The tags of one solve before and after a rename. */
export interface TagChange {
  id: string
  before: readonly string[]
  after: readonly string[]
}

/**
 * Replaces the tags of many solves at once. The time each list was last changed
 * moves by only 1 ms: enough to win over an older copy of the solve, without
 * making every renamed tag look recently used.
 */
function replaceTags(
  data: SessionsData, change: (solve: Solve) => readonly string[] | null, now: number, editorId: string,
): SessionsData {
  let changed = false
  const sessions = data.sessions.map((session) => {
    let touched = false
    const solves = session.solves.map((solve) => {
      const tags = change(solve)
      if (!tags) return solve
      touched = true
      const { tags: _tags, ...rest } = solve
      const next: Solve = {
        ...rest,
        updatedAt: now,
        fieldUpdates: {
          ...(solve.fieldUpdates ?? {}),
          tags: { updatedAt: solveFieldTime(solve, 'tags') + 1, editorId },
        },
        ...(tags.length > 0 ? { tags: [...tags] } : {}),
      }
      return next
    })
    if (!touched) return session
    changed = true
    return { ...session, solves, updatedAt: now }
  })
  return changed ? { ...data, sessions } : data
}

/** Renames a tag on every solve that has it, in all sessions. */
export function renameTag(
  data: SessionsData, from: string, to: string, now = Date.now(), editorId = 'legacy',
): { data: SessionsData; changes: TagChange[] } | null {
  const name = normalizeTag(to)
  if (!name) return null
  const changes: TagChange[] = []
  const next = replaceTags(data, ({ id, tags }) => {
    if (!tags) return null
    const after = renameInTags(tags, from, name)
    if (after.join() === tags.join()) return null
    changes.push({ id, before: tags, after })
    return after
  }, now, editorId)
  return changes.length > 0 ? { data: next, changes } : null
}

/** Takes a rename back on the solves it changed. Tags added or removed since then stay that way. */
export function undoTagRename(
  data: SessionsData, changes: readonly TagChange[], now = Date.now(), editorId = 'legacy',
): SessionsData {
  const byId = new Map(changes.map((change) => [change.id, change]))
  return replaceTags(data, ({ id, tags = [] }) => {
    const change = byId.get(id)
    if (!change) return null
    // The new name was removed since, so there is nothing to name back.
    const added = change.after.filter((tag) => !change.before.includes(tag))
    if (!added.every((tag) => tags.includes(tag))) return null
    const restored = reapplyTags(change.after, change.before, tags)
    return restored.join() === tags.join() ? null : restored
  }, now, editorId)
}

/** Marks a session unofficial (left out of Analytics) or official again. */
export function setSessionUnofficial(
  data: SessionsData,
  sessionId: string,
  unofficial: boolean,
  now = Date.now(),
): SessionsData {
  const session = data.sessions.find((candidate) => candidate.id === sessionId)
  if (!session || (session.unofficial ?? false) === unofficial) return data
  return {
    ...data,
    sessions: data.sessions.map((candidate) => {
      if (candidate.id !== sessionId) return candidate
      const next: Session = { ...candidate, updatedAt: now }
      if (unofficial) next.unofficial = true
      else delete next.unofficial
      return next
    }),
  }
}

/** Saves a session's Alg Helper text. Empty text removes it. */
export function setSessionAlgHelper(
  data: SessionsData,
  sessionId: string,
  text: string,
  now = Date.now(),
): SessionsData {
  const session = data.sessions.find((candidate) => candidate.id === sessionId)
  const value = text.trim().slice(0, MAX_ALG_HELPER_LENGTH)
  if (!session || (session.algHelper ?? '') === value) return data
  return {
    ...data,
    sessions: data.sessions.map((candidate) => {
      if (candidate.id !== sessionId) return candidate
      const next: Session = { ...candidate, updatedAt: now }
      if (value) next.algHelper = value
      else delete next.algHelper
      return next
    }),
  }
}

export function setSessionInspection(
  data: SessionsData,
  sessionId: string,
  inspectionEnabled: boolean | undefined,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  const session = data.sessions.find((candidate) => candidate.id === sessionId)
  if (!session) return data

  const currentPreference = session.preferences?.inspectionEnabled
  const currentTopLevel = session.inspectionEnabled
  if (inspectionEnabled === undefined) {
    if (currentTopLevel === undefined && currentPreference === undefined) return data
  } else if (currentTopLevel === inspectionEnabled && currentPreference === undefined) {
    return data
  }

  const fieldUpdates: SessionFieldUpdates = {
    ...session.fieldUpdates,
    // `inspectionEnabled` metadata deliberately survives a cleared override so
    // synchronization treats "use global" as a newer edit instead of
    // resurrecting an older boolean from another device.
    inspectionEnabled: { updatedAt: now, editorId },
    ...(session.fieldUpdates?.preferences
      ? { preferences: { ...session.fieldUpdates.preferences } }
      : {}),
  }
  if (inspectionEnabled === undefined || currentPreference !== undefined) {
    // Clearing must also stamp the legacy preference form so an older remote
    // override cannot silently win over an explicit "use global" action.
    fieldUpdates.preferences = {
      ...(fieldUpdates.preferences ?? {}),
      inspectionEnabled: { updatedAt: now, editorId },
    }
  }

  return {
    ...data,
    sessions: data.sessions.map((candidate) => {
      if (candidate.id !== sessionId) return candidate
      const next: Session = {
        ...candidate,
        updatedAt: now,
        fieldUpdates,
      }
      if (inspectionEnabled === undefined) {
        delete next.inspectionEnabled
      } else {
        next.inspectionEnabled = inspectionEnabled
      }
      if (next.preferences) {
        const preferences: SessionPreferences = { ...next.preferences }
        delete preferences.inspectionEnabled
        if (Object.keys(preferences).length > 0) next.preferences = preferences
        else delete next.preferences
      }
      return next
    }),
  }
}

/**
 * Updates only the supplied session preference fields. Undefined values remove
 * an override and are still timestamped so a merge does not silently resurrect
 * the old value from another device.
 */
export function setSessionPreferences(
  data: SessionsData,
  sessionId: string,
  changes: Partial<SessionPreferences>,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  const session = data.sessions.find((candidate) => candidate.id === sessionId)
  if (!session) return data

  const preferences: SessionPreferences = { ...(session.preferences ?? {}) }
  const preferenceUpdates: Partial<Record<SessionPreferenceKey, { updatedAt: number; editorId: string }>> = {
    ...(session.fieldUpdates?.preferences ?? {}),
  }
  let changed = false

  for (const key of SESSION_PREFERENCE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(changes, key)) continue
    const next = changes[key]
    if (next === undefined) {
      if (!Object.prototype.hasOwnProperty.call(preferences, key)) continue
      delete preferences[key]
    } else if (preferences[key] !== next) {
      preferences[key] = next as never
    } else {
      continue
    }
    changed = true
    preferenceUpdates[key] = { updatedAt: now, editorId }
  }

  if (!changed) return data

  const fieldUpdates: SessionFieldUpdates = {
    ...session.fieldUpdates,
    ...(Object.keys(preferenceUpdates).length > 0
      ? { preferences: preferenceUpdates }
      : { preferences: undefined }),
  }
  if (Object.keys(preferenceUpdates).length === 0) delete fieldUpdates.preferences

  return {
    ...data,
    sessions: data.sessions.map((candidate) => {
      if (candidate.id !== sessionId) return candidate
      const next: Session = {
        ...candidate,
        updatedAt: now,
        fieldUpdates,
      }
      if (Object.keys(preferences).length > 0) next.preferences = preferences
      else delete next.preferences
      return next
    }),
  }
}

export function setSolvePenalty(
  data: SessionsData,
  solveId: string,
  penalty: Penalty,
  now = Date.now(),
  editorId = 'legacy',
): SessionsData {
  return updateActiveSession(data, (session) => {
    const solve = session.solves.find((candidate) => candidate.id === solveId)
    if (!solve || solve.penalty === penalty || isInspectionPenaltyLocked(solve)) return session

    return {
      ...session,
      solves: session.solves.map((candidate) =>
        candidate.id === solveId
          ? {
              ...candidate,
              penalty,
              updatedAt: now,
              fieldUpdates: {
                ...(candidate.fieldUpdates ?? {}),
                penalty: { updatedAt: now, editorId },
              },
            }
          : candidate,
      ),
      updatedAt: now,
    }
  })
}

export function removeSolve(
  data: SessionsData,
  solveId: string,
  now = Date.now(),
): { data: SessionsData; removed: RemovedSolve } | null {
  const active = getActiveSession(data)
  if (!active) return null

  const index = active.solves.findIndex((solve) => solve.id === solveId)
  const solve = active.solves[index]
  if (!solve) return null

  return {
    data: {
      ...data,
      activeSessionId: active.id,
      sessions: data.sessions.map((session) =>
        session.id === active.id
          ? {
              ...session,
              solves: session.solves.filter(
                (candidate) => candidate.id !== solveId,
              ),
              updatedAt: now,
            }
          : session,
      ),
    },
    removed: { solve, index, sessionId: active.id },
  }
}

export function removeSolves(
  data: SessionsData,
  solveIds: readonly string[],
  now = Date.now(),
): { data: SessionsData; removed: RemovedSolve[] } | null {
  const active = getActiveSession(data)
  if (!active || solveIds.length === 0) return null
  const wanted = new Set(solveIds)
  const removed: RemovedSolve[] = []
  active.solves.forEach((solve, index) => {
    if (wanted.has(solve.id)) removed.push({ solve, index, sessionId: active.id })
  })
  if (removed.length === 0) return null
  return {
    data: {
      ...data,
      activeSessionId: active.id,
      sessions: data.sessions.map((session) =>
        session.id === active.id
          ? {
              ...session,
              solves: session.solves.filter((candidate) => !wanted.has(candidate.id)),
              updatedAt: now,
            }
          : session,
      ),
    },
    removed,
  }
}

export function restoreSolves(
  data: SessionsData,
  removed: readonly RemovedSolve[],
  now = Date.now(),
): SessionsData | null {
  if (removed.length === 0) return data
  let next: SessionsData | null = data
  for (const item of [...removed].sort((left, right) => left.index - right.index)) {
    next = restoreSolve(next, item.sessionId, item.solve, item.index, now)
    if (!next) return null
  }
  return next
}

export function restoreSolve(
  data: SessionsData,
  sessionId: string,
  solve: Solve,
  index: number,
  now = Date.now(),
): SessionsData | null {
  const session = data.sessions.find((candidate) => candidate.id === sessionId)
  if (!session) return null
  if ((session.event ?? '333') !== solve.event) return null
  if (session.solves.some((candidate) => candidate.id === solve.id)) return null

  const solves = [...session.solves]
  solves.splice(Math.max(0, Math.min(index, solves.length)), 0, solve)

  return {
    ...data,
    sessions: data.sessions.map((candidate) =>
      candidate.id === sessionId
        ? { ...candidate, solves, updatedAt: now }
        : candidate,
    ),
  }
}

export function clearActiveSolves(
  data: SessionsData,
  now = Date.now(),
): SessionsData {
  return updateActiveSession(data, (session) =>
    session.solves.length === 0
      ? session
      : { ...session, solves: [], updatedAt: now },
  )
}

export interface ClearedAllSolves {
  data: SessionsData
  removed: RemovedSolve[]
}

/**
 * Removes every solve from every session while preserving session identity,
 * names, event assignments, preferences, the active selection and custom event
 * definitions. This is the pure reset used by Developer settings.
 */
export function clearAllSolves(
  data: SessionsData,
  now = Date.now(),
): ClearedAllSolves {
  const removed: RemovedSolve[] = []
  const sessions = data.sessions.map((session) => {
    if (session.solves.length === 0) return session
    session.solves.forEach((solve, index) => {
      removed.push({ solve, index, sessionId: session.id })
    })
    return { ...session, solves: [], updatedAt: now }
  })

  if (removed.length === 0) return { data, removed }
  return {
    data: {
      ...data,
      sessions,
    },
    removed,
  }
}

/** Phased solves stay with solves that have the same number of phases. */
export function getPhaseMergeError(source: Session, target: Session): string | null {
  const from = sessionPhases(source)?.length ?? 0
  const to = sessionPhases(target)?.length ?? 0
  if (from === to) return null
  if (from && to) return `Has ${from} phases and the destination has ${to}, so it cannot be merged.`
  return from
    ? 'Has phase times, which only a phased session can keep, so it cannot be merged.'
    : 'Has no phase times, so it cannot be merged into a phased session.'
}

/**
 * Explains why a proposed merge cannot run. The caller can show this before
 * writing any redirect or session data, so a rejected merge changes nothing.
 */
export function getSessionMergeError(
  data: SessionsData,
  targetId: string,
  sourceIds: readonly string[],
): string | null {
  const target = data.sessions.find((session) => session.id === targetId)
  if (!target) return 'Choose an existing destination session.'
  const uniqueSources = [...new Set(sourceIds)]
  if (uniqueSources.length === 0) return 'Choose at least one source session.'
  if (uniqueSources.includes(targetId)) {
    return 'The destination session cannot also be a source.'
  }

  const targetEvent = target.event ?? '333'
  for (const sourceId of uniqueSources) {
    const source = data.sessions.find((session) => session.id === sourceId)
    if (!source) return 'One of the selected source sessions no longer exists.'
    const phaseError = getPhaseMergeError(source, target)
    if (phaseError) return phaseError
    if ((source.event ?? '333') !== targetEvent) {
      return 'Merge only sessions with the same event. Different events keep separate statistics and personal bests.'
    }
    if (
      [...target.solves, ...source.solves].some(
        (solve) => solve.event !== targetEvent,
      )
    ) {
      return 'Merge only sessions whose solves all match the destination event.'
    }
  }
  return null
}

/**
 * Merges one or more same-event source sessions into a destination. Solve
 * identities and every stored field are retained; duplicate IDs are folded with
 * the shared field-merge rules. Solves keep newest-first chronological order
 * with a stable ID tiebreak for equal timestamps. Sources are removed only
 * after their solves have been placed in the destination.
 */
export function mergeSessions(
  data: SessionsData,
  targetId: string,
  sourceIds: readonly string[],
  now = Date.now(),
): SessionsData | null {
  if (getSessionMergeError(data, targetId, sourceIds)) return null
  const target = data.sessions.find((session) => session.id === targetId)
  if (!target) return null
  const uniqueSources = [...new Set(sourceIds)]
  const sourceIdSet = new Set(uniqueSources)
  const sources = data.sessions.filter((session) =>
    sourceIdSet.has(session.id),
  )

  const targetSolveIds = new Set(target.solves.map((solve) => solve.id))
  const incomingIds = new Set<string>()
  const solvesById = new Map<string, Solve>()
  for (const solve of target.solves) solvesById.set(solve.id, solve)
  for (const source of sources) {
    for (const solve of source.solves) {
      if (!targetSolveIds.has(solve.id)) incomingIds.add(solve.id)
      const existing = solvesById.get(solve.id)
      solvesById.set(
        solve.id,
        existing ? mergeSolveFields(existing, solve) : solve,
      )
    }
  }

  let mergedSolves = [...solvesById.values()]
  if (isCompetitionSession(target)) {
    // Source solves lose any prior membership and re-enter through the same
    // grouping rule. Target solves keep their existing rounds.
    const incoming = mergedSolves.filter((solve) => incomingIds.has(solve.id))
    const assigned = assignRoundMembership(
      incoming,
      target,
      target.competitionFormat,
    )
    const assignedById = new Map(assigned.map((solve) => [solve.id, solve]))
    mergedSolves = mergedSolves.map(
      (solve) => assignedById.get(solve.id) ?? solve,
    )
  } else if (
    mergedSolves.some(
      (solve) =>
        solve.roundId !== undefined || solve.roundIndex !== undefined,
    )
  ) {
    mergedSolves = stripRoundMembership(mergedSolves)
  }
  mergedSolves.sort((left, right) => {
    if (right.createdAt !== left.createdAt) {
      return right.createdAt - left.createdAt
    }
    return right.id.localeCompare(left.id)
  })

  // The sources go away, so what was typed in their Alg Helper moves along.
  const algHelper = [...new Set([target, ...sources].flatMap((session) => session.algHelper ?? []))]
    .join('\n')
    .slice(0, MAX_ALG_HELPER_LENGTH)

  let next: SessionsData = {
    ...data,
    activeSessionId: targetId,
    sessions: data.sessions
      .map((session) =>
        session.id === targetId
          ? { ...session, ...(algHelper ? { algHelper } : {}), solves: mergedSolves, updatedAt: now }
          : session,
      )
      .filter((session) => !sourceIdSet.has(session.id)),
  }
  for (const sourceId of uniqueSources) {
    next = removeSessionFromOrder(next, sourceId)
  }
  return next
}

export function mergeSessionsById(
  data: SessionsData,
  targetId: string,
  sourceId: string,
  now = Date.now(),
): SessionsData | null {
  return mergeSessions(data, targetId, [sourceId], now)
}

/**
 * One-way competition to practice conversion. Round membership is flattened in
 * place and the session keeps its identity, name, event, solves, preferences and
 * sync metadata. Practice sessions are never converted the other way.
 */
export function convertSessionToPractice(
  data: SessionsData,
  sessionId: string,
  now = Date.now(),
): SessionsData | null {
  const session = data.sessions.find((candidate) => candidate.id === sessionId)
  if (!session || !isCompetitionSession(session)) return null

  return {
    ...data,
    sessions: data.sessions.map((candidate) => {
      if (candidate.id !== sessionId) return candidate
      const next: Session = {
        ...candidate,
        solves: stripRoundMembership(candidate.solves),
        updatedAt: now,
      }
      delete next.kind
      delete next.competitionFormat
      return next
    }),
  }
}

export interface SplitSessionResult {
  data: SessionsData
  sessionId: string
}

/**
 * Moves selected solves into a new session while keeping the source session,
 * even when every solve moves. The new session copies the source event and
 * per-session settings, receives a new stable ID, and is inserted directly
 * after the source in the persisted order. A durable transfer record lets
 * synchronization distinguish this partial move from a whole-session redirect.
 */
export function splitSession(
  data: SessionsData,
  sessionId: string,
  name: string,
  solveIds: readonly string[],
  options: {
    id?: string
    now?: number
    editorId?: string
    competitionFormat?: CompetitionFormat
  } = {},
): SplitSessionResult | null {
  const source = data.sessions.find((session) => session.id === sessionId)
  if (!source || source.solves.length === 0) return null
  const competitionFormat = isCompetitionFormat(options.competitionFormat)
    ? options.competitionFormat
    : undefined
  // Practice to competition is never offered: it would invent rounds for
  // solves that never happened as rounds.
  if (competitionFormat && !isCompetitionSession(source)) return null
  const uniqueSolveIds = [...new Set(solveIds)]
  if (uniqueSolveIds.length === 0 || uniqueSolveIds.length !== solveIds.length) {
    return null
  }
  // Splitting keeps the phases, so no moved solve loses its splits.
  const sourcePhases = sessionPhases(source)
  const selectedIds = new Set(uniqueSolveIds)
  const sourceSolveIds = new Set(source.solves.map((solve) => solve.id))
  if (uniqueSolveIds.some((id) => !sourceSolveIds.has(id))) return null

  const normalizedName = normalizeSessionName(name)
  if (getSessionNameError(normalizedName, data.sessions)) return null

  const id = options.id ?? createId()
  if (data.sessions.some((session) => session.id === id)) return null
  const now = options.now ?? Date.now()
  const editorId = options.editorId ?? 'legacy'

  const movedSolves = source.solves.filter((solve) => selectedIds.has(solve.id))
  const remainingSolves = source.solves.filter(
    (solve) => !selectedIds.has(solve.id),
  )
  if (movedSolves.length !== uniqueSolveIds.length) return null

  const nextSource: Session = {
    ...source,
    solves: remainingSolves,
    updatedAt: now,
  }
  const preparedSolves = competitionFormat
    ? assignRoundMembership(movedSolves, { solves: [] }, competitionFormat)
    : stripRoundMembership(movedSolves)
  const newSession: Session = {
    id,
    name: normalizedName,
    event: source.event ?? '333',
    createdAt: now,
    updatedAt: now,
    solves: preparedSolves,
    ...(competitionFormat
      ? {
          kind: 'competition' as const,
          competitionFormat: { ...competitionFormat },
        }
      : {}),
    ...(sourcePhases ? { kind: 'phased' as const, phases: [...sourcePhases] } : {}),
    ...(source.unofficial ? { unofficial: true } : {}),
    ...(source.inspectionEnabled !== undefined
      ? { inspectionEnabled: source.inspectionEnabled }
      : {}),
    ...(source.preferences && Object.keys(source.preferences).length > 0
      ? { preferences: { ...source.preferences } }
      : {}),
  }

  const ordered = getOrderedSessions(data).map((session) =>
    session.id === sessionId ? nextSource : session,
  )
  const sourceIndex = ordered.findIndex((session) => session.id === sessionId)
  if (sourceIndex < 0) return null
  ordered.splice(sourceIndex + 1, 0, newSession)

  const transfer: SessionTransfer = {
    id: createId(),
    fromSessionId: sessionId,
    toSessionId: id,
    solveIds: [...uniqueSolveIds],
    transferredAt: now,
    byDeviceId: editorId,
  }
  const sessionTransfers = mergeSessionTransfers(
    data.sessionTransfers ?? [],
    [transfer],
  )

  return {
    data: {
      ...data,
      activeSessionId: id,
      sessions: ordered,
      sessionTransfers,
      ...(data.sessionOrder
        ? {
            sessionOrder: {
              ids: ordered.map((session) => session.id),
              updatedAt: now,
              editorId,
            },
          }
        : {}),
    },
    sessionId: id,
  }
}
