/**
 * Pure, deterministic merge for CubeLab backups.
 *
 * Combines an incoming backup into a primary collection without discarding
 * primary-only records or fabricating metadata on identical duplicates:
 *
 * 1. Solves match first by stable `solve.id`, folding differing edits with
 *    `mergeSolveFields`.
 * 2. Remaining solves match one-to-one by content key
 *    `(event, createdAt, rawMs, scramble, phaseSplitsMs)` so re-imported or
 *    cross-device csTimer-derived solves do not duplicate while pre-existing
 *    duplicates within one side stay intact.
 * 3. Remaining unmatched solves join their matching session ID, a single
 *    compatible overlap session, or a new uniquely named session.
 * 4. Training history (v1) and Local multiplayer match history (v1) union by ID
 *    with validation through `assertTrainingData` and `assertMatchesData`.
 * 5. Primary settings always stay intact.
 */
import type {
  FieldUpdate,
  PuzzleEvent,
  Session,
  SessionPreferenceKey,
  SessionsData,
  Settings,
  Solve,
} from '../types'
import { assignRoundMembership, isCompetitionSession, stripRoundMembership } from './competition'
import { unionCustomEvents } from './customEvents'
import { createId } from './id'
import { isActiveTombstone, type Tombstone } from './localDeletions'
import {
  assertMatchesData,
  cloneMatchesData,
  createEmptyMatchesData,
  type MatchDeletionTombstone,
} from './multiplayer/storage'
import type { MatchRecord, MatchesData } from './multiplayer/types'
import { solveForSession } from './phases'
import { sessionNameKey } from './sessionNames'
import { SESSION_PREFERENCE_KEYS } from './sessionPreferenceKeys'
import {
  appendSessionsInOrder,
  getPhaseMergeError,
  isUntouchedDefaultSession,
  MAX_ALG_HELPER_LENGTH,
  resolveUniqueSessionNames,
} from './sessions'
import { mergeSessionTransfers, resolveSessionTransferOwners } from './sessionTransfers'
import { mergeSolveFields } from './solveMerge'
import { findSessionEventMismatches } from './storage'
import { cloneTrainingData } from './training/backupSection'
import { trainingOutcome } from './training/results'
import { stripRetiredAlgorithmTracking } from './training/retiredAlgorithmTracking'
import { assertTrainingData } from './training/schema'
import { createEmptyTrainingData } from './training/storage'
import {
  TRAINING_SETS,
  TRAINING_STORED_SETS,
  type PerTrainingSet,
  type TrainingAlgorithmSnapshot,
  type TrainingAttempt,
  type TrainingCalibration,
  type TrainingCustomAlgorithm,
  type TrainingData,
  type TrainingPreset,
  type TrainingSetId,
  type TrainingVisit,
} from './training/types'
import type { TrainingTombstone } from './trainingDeletion'

export interface PortableMergeData {
  sessions: SessionsData
  settings: Settings
  training?: TrainingData
  matches?: MatchesData
}

export interface BackupMergeOptions {
  primary: PortableMergeData
  incoming: PortableMergeData
  solveTombstones?: readonly Tombstone[]
  trainingTombstones?: readonly TrainingTombstone[]
  matchTombstones?: readonly MatchDeletionTombstone[]
  includeDeleted?: boolean
  now?: number
  editorId?: string
}

export interface BackupMergeReport {
  solvesAdded: number
  solvesDuplicateExact: number
  solvesDuplicateCombined: number
  solvesSkippedDeleted: number
  sessionsAdded: number
  sessionsRenamed: number
  sessionsUpdated: number
  sessionsSkippedDeleted: number
  trainingAttemptsAdded: number
  trainingAttemptsDuplicate: number
  trainingAttemptsSkippedDeleted: number
  trainingVisitsAdded: number
  trainingCalibrationsAdded: number
  trainingPresetsAdded: number
  trainingCustomAlgorithmsAdded: number
  matchesAdded: number
  matchesDuplicate: number
  matchesUpdated: number
  matchesSkippedDeleted: number
  hasOverlap: boolean
  hasIncomingAdditions: boolean
  hasPrimaryOnlyRecords: boolean
  hasChanges: boolean
}

export interface BackupMergeResult {
  data: PortableMergeData
  report: BackupMergeReport
}

interface SolveSlot {
  sessionIndex: number
  solveIndex: number
  sessionId: string
  solve: Solve
  consumed: boolean
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key]
      if (entry !== undefined) out[key] = canonicalValue(entry)
    }
    return out
  }
  return value
}

function sameJsonValue(left: unknown, right: unknown): boolean {
  if (left === right) return true
  if (left === undefined || right === undefined) return left === right
  return JSON.stringify(canonicalValue(left)) === JSON.stringify(canonicalValue(right))
}

function sameStringArray(
  left: readonly string[] | undefined,
  right: readonly string[] | undefined,
): boolean {
  const a = left ?? []
  const b = right ?? []
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function sameNumberArray(
  left: readonly number[] | undefined,
  right: readonly number[] | undefined,
): boolean {
  const a = left ?? []
  const b = right ?? []
  return a.length === b.length && a.every((item, index) => item === b[index])
}

function sameSolveRecord(left: Solve, right: Solve): boolean {
  return (
    left.id === right.id &&
    left.event === right.event &&
    left.rawMs === right.rawMs &&
    left.penalty === right.penalty &&
    left.inspectionPenalty === right.inspectionPenalty &&
    left.scramble === right.scramble &&
    left.comment === right.comment &&
    left.createdAt === right.createdAt &&
    left.updatedAt === right.updatedAt &&
    left.roundId === right.roundId &&
    left.roundIndex === right.roundIndex &&
    sameStringArray(left.tags, right.tags) &&
    sameNumberArray(left.phaseSplitsMs, right.phaseSplitsMs) &&
    sameJsonValue(left.importSource, right.importSource) &&
    sameJsonValue(left.fieldUpdates, right.fieldUpdates)
  )
}

function sameContentEditableFields(left: Solve, right: Solve): boolean {
  return (
    left.penalty === right.penalty &&
    left.inspectionPenalty === right.inspectionPenalty &&
    left.comment === right.comment &&
    sameStringArray(left.tags, right.tags) &&
    sameJsonValue(left.importSource, right.importSource)
  )
}

export function solveContentKey(solve: Solve): string {
  return `${solve.event}\u0000${solve.createdAt}\u0000${solve.rawMs}\u0000${solve.scramble}\u0000${solve.phaseSplitsMs?.join(',') ?? ''}`
}

function sessionEvent(session: Session): PuzzleEvent {
  return session.event ?? '333'
}

function areSessionsCompatible(left: Session, right: Session): boolean {
  if (sessionEvent(left) !== sessionEvent(right)) return false
  if (getPhaseMergeError(left, right) !== null) return false
  const leftComp = isCompetitionSession(left)
  const rightComp = isCompetitionSession(right)
  if (leftComp !== rightComp) return false
  if (leftComp && rightComp) {
    return (
      left.competitionFormat.type === right.competitionFormat.type &&
      left.competitionFormat.size === right.competitionFormat.size
    )
  }
  return true
}

function isFieldUpdateNewer(
  incoming: FieldUpdate | undefined,
  existing: FieldUpdate | undefined,
): boolean {
  if (!incoming || !Number.isFinite(incoming.updatedAt) || typeof incoming.editorId !== 'string') {
    return false
  }
  if (!existing || !Number.isFinite(existing.updatedAt) || typeof existing.editorId !== 'string') {
    return true
  }
  if (incoming.updatedAt !== existing.updatedAt) {
    return incoming.updatedAt > existing.updatedAt
  }
  return incoming.editorId < existing.editorId
}

function sortSolvesNewestFirst(solves: Solve[]): Solve[] {
  return solves.sort((left, right) => {
    if (right.createdAt !== left.createdAt) {
      return right.createdAt - left.createdAt
    }
    return right.id.localeCompare(left.id)
  })
}

function mergeSessionMetadata(
  existing: Session,
  incoming: Session,
  usedNames: Set<string>,
): boolean {
  let changed = false

  if (
    incoming.fieldUpdates?.name &&
    incoming.name !== existing.name &&
    isFieldUpdateNewer(incoming.fieldUpdates.name, existing.fieldUpdates?.name)
  ) {
    const currentKey = sessionNameKey(existing.name)
    const nextKey = sessionNameKey(incoming.name)
    if (nextKey === currentKey || !usedNames.has(nextKey)) {
      usedNames.delete(currentKey)
      existing.name = incoming.name
      usedNames.add(nextKey)
      existing.fieldUpdates = {
        ...existing.fieldUpdates,
        name: { ...incoming.fieldUpdates.name },
      }
      changed = true
    }
  }

  if (
    incoming.fieldUpdates?.inspectionEnabled &&
    incoming.inspectionEnabled !== existing.inspectionEnabled &&
    isFieldUpdateNewer(
      incoming.fieldUpdates.inspectionEnabled,
      existing.fieldUpdates?.inspectionEnabled,
    )
  ) {
    if (incoming.inspectionEnabled === undefined) delete existing.inspectionEnabled
    else existing.inspectionEnabled = incoming.inspectionEnabled
    existing.fieldUpdates = {
      ...existing.fieldUpdates,
      inspectionEnabled: { ...incoming.fieldUpdates.inspectionEnabled },
    }
    changed = true
  }

  if (incoming.fieldUpdates?.preferences) {
    for (const key of SESSION_PREFERENCE_KEYS) {
      const incUpdate = incoming.fieldUpdates.preferences[key]
      if (!incUpdate) continue
      const curUpdate = existing.fieldUpdates?.preferences?.[key]
      const incVal = incoming.preferences?.[key]
      const curVal = existing.preferences?.[key]
      if (incVal === curVal) continue
      if (!isFieldUpdateNewer(incUpdate, curUpdate)) continue

      const nextPrefs = { ...(existing.preferences ?? {}) }
      if (incVal === undefined) {
        delete nextPrefs[key]
      } else {
        (nextPrefs as Record<SessionPreferenceKey, unknown>)[key] = incVal
      }
      if (Object.keys(nextPrefs).length > 0) existing.preferences = nextPrefs
      else delete existing.preferences

      existing.fieldUpdates = {
        ...existing.fieldUpdates,
        preferences: {
          ...(existing.fieldUpdates?.preferences ?? {}),
          [key]: { ...incUpdate },
        },
      }
      changed = true
    }
  }

  if (incoming.algHelper && incoming.algHelper !== existing.algHelper) {
    const combined = [...new Set([existing, incoming].flatMap((session) => session.algHelper ?? []))]
      .join('\n')
      .slice(0, MAX_ALG_HELPER_LENGTH)
    if (combined && combined !== existing.algHelper) {
      existing.algHelper = combined
      changed = true
    }
  }

  return changed
}

function activeSolveTombstones(tombstones: readonly Tombstone[] | undefined): {
  solveIds: Set<string>
  sessionIds: Set<string>
} {
  const solveIds = new Set<string>()
  const sessionIds = new Set<string>()
  for (const tombstone of tombstones ?? []) {
    if (!isActiveTombstone(tombstone)) continue
    if (tombstone.kind === 'solve') {
      solveIds.add(tombstone.id)
    } else if (tombstone.kind === 'session') {
      sessionIds.add(tombstone.id)
      for (const knownId of tombstone.knownSolveIds ?? []) {
        solveIds.add(knownId)
      }
    }
  }
  return { solveIds, sessionIds }
}

function activeTrainingTombstones(tombstones: readonly TrainingTombstone[] | undefined): {
  attemptIds: Set<string>
  visitIds: Set<string>
  presetIds: Set<string>
} {
  const attemptIds = new Set<string>()
  const visitIds = new Set<string>()
  const presetIds = new Set<string>()
  for (const tombstone of tombstones ?? []) {
    const active = tombstone.restoredAt === undefined || tombstone.restoredAt < tombstone.deletedAt
    if (!active) continue
    if (tombstone.kind === 'attempt') {
      attemptIds.add(tombstone.id)
    } else if (tombstone.kind === 'visit') {
      visitIds.add(tombstone.id)
      for (const attemptId of tombstone.attemptIds ?? []) {
        attemptIds.add(attemptId)
      }
    } else if (tombstone.kind === 'preset') {
      presetIds.add(tombstone.id)
    }
  }
  return { attemptIds, visitIds, presetIds }
}

function activeMatchTombstones(tombstones: readonly MatchDeletionTombstone[] | undefined): Set<string> {
  const ids = new Set<string>()
  for (const tombstone of tombstones ?? []) {
    const active = tombstone.restoredAt === undefined || tombstone.restoredAt < tombstone.deletedAt
    if (active) ids.add(tombstone.id)
  }
  return ids
}

function mergeSessionsSection(input: {
  primary: SessionsData
  incoming: SessionsData
  solveTombstones?: readonly Tombstone[]
  includeDeleted: boolean
  now: number
  editorId: string
  report: BackupMergeReport
}): { data: SessionsData; transferMoves: number } {
  const { includeDeleted, now, editorId, report } = input
  const primary = cloneJson(input.primary)
  const incoming = cloneJson(input.incoming)
  const deleted = includeDeleted
    ? { solveIds: new Set<string>(), sessionIds: new Set<string>() }
    : activeSolveTombstones(input.solveTombstones)

  const primarySessions = primary.sessions
  const primarySlots: SolveSlot[] = []
  const primaryById = new Map<string, SolveSlot>()
  const primaryBySessionId = new Map<string, Session>()
  for (let sessionIndex = 0; sessionIndex < primarySessions.length; sessionIndex += 1) {
    const session = primarySessions[sessionIndex]!
    primaryBySessionId.set(session.id, session)
    for (let solveIndex = 0; solveIndex < session.solves.length; solveIndex += 1) {
      const solve = session.solves[solveIndex]!
      const slot: SolveSlot = {
        sessionIndex,
        solveIndex,
        sessionId: session.id,
        solve,
        consumed: false,
      }
      primarySlots.push(slot)
      if (!primaryById.has(solve.id)) primaryById.set(solve.id, slot)
    }
  }

  const matchedTargetIdsBySession = incoming.sessions.map(() => new Set<string>())
  const unmatchedBySession = incoming.sessions.map(() => [] as Solve[])
  const modifiedSessionIds = new Set<string>()
  const pendingEventMoves: Array<{ fromSessionId: string; solve: Solve }> = []

  // Stage 1: match by stable solve ID across all incoming sessions first.
  const stage1Unmatched: Array<{ sessionIndex: number; solve: Solve }> = []
  for (let sIndex = 0; sIndex < incoming.sessions.length; sIndex += 1) {
    const incSession = incoming.sessions[sIndex]!
    for (const incSolve of incSession.solves) {
      const slot = primaryById.get(incSolve.id)
      if (!slot) {
        stage1Unmatched.push({ sessionIndex: sIndex, solve: incSolve })
        continue
      }
      slot.consumed = true
      matchedTargetIdsBySession[sIndex]!.add(slot.sessionId)
      if (sameSolveRecord(slot.solve, incSolve)) {
        report.solvesDuplicateExact += 1
        continue
      }
      const targetSession = primarySessions[slot.sessionIndex]!
      const folded = mergeSolveFields(slot.solve, incSolve)
      if (folded.event !== sessionEvent(targetSession)) {
        const currentSolve = slot.solve
        if (sameSolveRecord(currentSolve, folded)) {
          report.solvesDuplicateExact += 1
        } else {
          // Move after Stage 3 so existing compatible sessions are already indexed.
          pendingEventMoves.push({ fromSessionId: targetSession.id, solve: folded })
          slot.solve = folded
          targetSession.solves[slot.solveIndex] = folded
          modifiedSessionIds.add(targetSession.id)
          report.solvesDuplicateCombined += 1
        }
        continue
      }
      const normalized = solveForSession(folded, targetSession)
      if (sameSolveRecord(slot.solve, normalized)) {
        report.solvesDuplicateExact += 1
      } else {
        slot.solve = normalized
        targetSession.solves[slot.solveIndex] = normalized
        modifiedSessionIds.add(targetSession.id)
        report.solvesDuplicateCombined += 1
      }
    }
  }

  // Stage 2: one-to-one content-key matching on remaining primary slots.
  const primaryByContentKey = new Map<string, SolveSlot[]>()
  for (const slot of primarySlots) {
    if (slot.consumed) continue
    const key = solveContentKey(slot.solve)
    const bucket = primaryByContentKey.get(key)
    if (bucket) bucket.push(slot)
    else primaryByContentKey.set(key, [slot])
  }

  for (const { sessionIndex: sIndex, solve: incSolve } of stage1Unmatched) {
    const incSession = incoming.sessions[sIndex]!
    const pool = primaryByContentKey.get(solveContentKey(incSolve))
    if (!pool || pool.length === 0) {
      unmatchedBySession[sIndex]!.push(incSolve)
      continue
    }
    let pickIndex = pool.findIndex((candidate) => candidate.sessionId === incSession.id)
    if (pickIndex < 0) pickIndex = 0
    const [slot] = pool.splice(pickIndex, 1)
    if (!slot) {
      unmatchedBySession[sIndex]!.push(incSolve)
      continue
    }
    slot.consumed = true
    matchedTargetIdsBySession[sIndex]!.add(slot.sessionId)
    if (sameContentEditableFields(slot.solve, incSolve)) {
      report.solvesDuplicateExact += 1
      continue
    }
    const targetSession = primarySessions[slot.sessionIndex]!
    const foldedRaw = mergeSolveFields(slot.solve, { ...incSolve, id: slot.solve.id })
    const folded = isCompetitionSession(targetSession)
      ? {
          ...foldedRaw,
          ...(slot.solve.roundId !== undefined ? { roundId: slot.solve.roundId } : {}),
          ...(slot.solve.roundIndex !== undefined ? { roundIndex: slot.solve.roundIndex } : {}),
        }
      : stripRoundMembership([foldedRaw])[0]!
    const normalized = solveForSession(
      { ...folded, event: sessionEvent(targetSession) },
      targetSession,
    )
    if (sameSolveRecord(slot.solve, normalized)) {
      report.solvesDuplicateExact += 1
    } else {
      slot.solve = normalized
      targetSession.solves[slot.solveIndex] = normalized
      modifiedSessionIds.add(targetSession.id)
      report.solvesDuplicateCombined += 1
    }
  }

  if (primarySlots.some((slot) => !slot.consumed)) {
    report.hasPrimaryOnlyRecords = true
  }

  // Stage 3: place unmatched incoming solves and add new sessions where needed.
  const usedNames = new Set(primarySessions.map((session) => sessionNameKey(session.name)))
  const addedSessions: Session[] = []
  const placeholder =
    primarySessions.length === 1 &&
    isUntouchedDefaultSession(primarySessions[0]!) &&
    primarySessions[0]!.solves.length === 0
      ? primarySessions[0]!
      : null
  let droppedPlaceholderId: string | null = null

  const placeIntoSession = (target: Session, solves: Solve[]) => {
    if (solves.length === 0) return
    const prepared = isCompetitionSession(target)
      ? assignRoundMembership(solves, target, target.competitionFormat)
      : stripRoundMembership(solves)
    const normalized = prepared.map((solve) => solveForSession(solve, target))
    target.solves.push(...normalized)
    modifiedSessionIds.add(target.id)
  }

  const dropPlaceholderIfNeeded = () => {
    if (!placeholder || droppedPlaceholderId !== null) return
    const index = primarySessions.findIndex((session) => session.id === placeholder.id)
    if (index < 0) return
    primarySessions.splice(index, 1)
    primaryBySessionId.delete(placeholder.id)
    usedNames.delete(sessionNameKey(placeholder.name))
    droppedPlaceholderId = placeholder.id
  }

  const ensureUniqueName = (desired: string): { name: string; renamed: boolean } => {
    const existingNames = primarySessions.map((session) => session.name)
    const [resolved] = resolveUniqueSessionNames([desired], existingNames)
    const finalName = resolved ?? desired
    return {
      name: finalName,
      renamed: sessionNameKey(finalName) !== sessionNameKey(desired),
    }
  }

  const addNewSession = (
    template: Session,
    solves: Solve[],
    options: { desiredName?: string; forceNewId?: boolean; forceRenamed?: boolean } = {},
  ) => {
    dropPlaceholderIfNeeded()
    const desiredName = options.desiredName ?? template.name
    const { name, renamed } = ensureUniqueName(desiredName)
    const id =
      options.forceNewId || primaryBySessionId.has(template.id) ? createId() : template.id
    const preparedSolves = isCompetitionSession(template)
      ? solves.map((solve) => solveForSession(solve, template))
      : stripRoundMembership(solves).map((solve) => solveForSession(solve, template))
    const session: Session = {
      ...template,
      id,
      name,
      solves: preparedSolves,
    }
    if (session.isAutoCreatedDefault && preparedSolves.length > 0) {
      delete session.isAutoCreatedDefault
    }
    primarySessions.push(session)
    primaryBySessionId.set(session.id, session)
    usedNames.add(sessionNameKey(session.name))
    addedSessions.push(session)
    report.sessionsAdded += 1
    if (renamed || options.forceRenamed) report.sessionsRenamed += 1
    report.solvesAdded += preparedSolves.length
  }

  for (let sIndex = 0; sIndex < incoming.sessions.length; sIndex += 1) {
    const incSession = incoming.sessions[sIndex]!
    const unmatched = unmatchedBySession[sIndex]!
    const newSolves: Solve[] = []
    for (const solve of unmatched) {
      if (!includeDeleted && deleted.solveIds.has(solve.id)) {
        report.solvesSkippedDeleted += 1
        continue
      }
      newSolves.push(solve)
    }

    const matchedTargetIds = matchedTargetIdsBySession[sIndex]!
    const directExisting = primaryBySessionId.get(incSession.id)

    // Case 3a: direct session ID match.
    if (directExisting) {
      if (areSessionsCompatible(directExisting, incSession)) {
        const metaChanged = mergeSessionMetadata(directExisting, incSession, usedNames)
        if (newSolves.length > 0) {
          placeIntoSession(directExisting, newSolves)
          report.solvesAdded += newSolves.length
        }
        if (metaChanged || newSolves.length > 0) {
          modifiedSessionIds.add(directExisting.id)
          report.sessionsUpdated += 1
        }
      } else if (newSolves.length > 0) {
        addNewSession(incSession, newSolves, {
          desiredName: `${incSession.name} (merged)`,
          forceNewId: true,
          forceRenamed: true,
        })
      }
      continue
    }

    // Case 3b: no direct session ID match.
    if (!includeDeleted && deleted.sessionIds.has(incSession.id) && newSolves.length === 0) {
      report.sessionsSkippedDeleted += 1
      continue
    }

    if (isUntouchedDefaultSession(incSession) && newSolves.length === 0) {
      continue
    }

    if (newSolves.length === 0) {
      if (incSession.solves.length > 0) {
        // Every solve was either a duplicate or skipped because of local deletion.
        continue
      }
      if (!usedNames.has(sessionNameKey(incSession.name))) {
        addNewSession(incSession, [])
      }
      continue
    }

    if (matchedTargetIds.size === 1) {
      const [onlyTargetId] = matchedTargetIds
      const overlapTarget = onlyTargetId ? primaryBySessionId.get(onlyTargetId) : undefined
      if (overlapTarget && areSessionsCompatible(overlapTarget, incSession)) {
        placeIntoSession(overlapTarget, newSolves)
        report.solvesAdded += newSolves.length
        report.sessionsUpdated += 1
        continue
      }
    }

    addNewSession(incSession, newSolves)
  }

  // Stage 4: union & apply session transfers, guarantee event homogeneity, sort & order.
  const sessionTransfers = mergeSessionTransfers(
    primary.sessionTransfers ?? [],
    incoming.sessionTransfers ?? [],
  )
  let transferMoves = 0
  if (sessionTransfers.length > 0) {
    const owners = resolveSessionTransferOwners(sessionTransfers, (id) => id)
    for (const session of primarySessions) {
      const remaining: Solve[] = []
      const outgoing = new Map<string, Solve[]>()
      for (const solve of session.solves) {
        const destId = owners.get(solve.id)
        const dest = destId && destId !== session.id ? primaryBySessionId.get(destId) : undefined
        if (dest && areSessionsCompatible(session, dest)) {
          const list = outgoing.get(dest.id) ?? []
          list.push(solve)
          outgoing.set(dest.id, list)
        } else {
          remaining.push(solve)
        }
      }
      if (outgoing.size > 0) {
        session.solves = remaining
        modifiedSessionIds.add(session.id)
        for (const [destId, solves] of outgoing) {
          const dest = primaryBySessionId.get(destId)!
          placeIntoSession(dest, solves)
          transferMoves += solves.length
        }
      }
    }
  }

  // Re-home any solve whose event was reclassified during Stage 1 field merge.
  if (pendingEventMoves.length > 0) {
    for (const move of pendingEventMoves) {
      const source = primaryBySessionId.get(move.fromSessionId)
      if (!source) continue
      const index = source.solves.findIndex((candidate) => candidate.id === move.solve.id)
      if (index < 0) continue
      const [removed] = source.solves.splice(index, 1)
      if (!removed) continue
      modifiedSessionIds.add(source.id)

      const targetEvent = removed.event
      let destination = primarySessions.find(
        (candidate) =>
          sessionEvent(candidate) === targetEvent &&
          !isCompetitionSession(candidate) &&
          (removed.phaseSplitsMs
            ? candidate.kind === 'phased' &&
              candidate.phases?.length === removed.phaseSplitsMs.length + 1
            : candidate.kind !== 'phased'),
      )
      if (!destination) {
        const baseId = `recovered:${source.id}:${targetEvent}`
        let candidateId = baseId
        let counter = 2
        while (primaryBySessionId.has(candidateId)) {
          candidateId = `${baseId}:${counter}`
          counter += 1
        }
        const { name } = ensureUniqueName(`${source.name} (recovered)`)
        destination = {
          id: candidateId,
          name,
          event: targetEvent,
          ...(removed.phaseSplitsMs
            ? {
                kind: 'phased' as const,
                phases: Array.from(
                  { length: removed.phaseSplitsMs.length + 1 },
                  (_, idx) => `Phase ${idx + 1}`,
                ),
              }
            : {}),
          createdAt: now,
          updatedAt: now,
          solves: [],
        }
        primarySessions.push(destination)
        primaryBySessionId.set(destination.id, destination)
        usedNames.add(sessionNameKey(destination.name))
        addedSessions.push(destination)
        report.sessionsAdded += 1
        report.sessionsRenamed += 1
      }
      placeIntoSession(destination, [removed])
    }
  }

  for (const session of primarySessions) {
    if (!modifiedSessionIds.has(session.id) && !addedSessions.includes(session)) continue
    session.solves = sortSolvesNewestFirst(session.solves)
    if (modifiedSessionIds.has(session.id)) {
      const latestSolveTime = session.solves.reduce(
        (max, solve) => Math.max(max, solve.updatedAt ?? solve.createdAt),
        session.updatedAt,
      )
      session.updatedAt = latestSolveTime
    }
  }

  const customEvents = unionCustomEvents(primary.customEvents ?? [], incoming.customEvents ?? [])
  const activeSessionId = primaryBySessionId.has(primary.activeSessionId)
    ? primary.activeSessionId
    : primaryBySessionId.has(incoming.activeSessionId)
      ? incoming.activeSessionId
      : primarySessions[0]?.id ?? primary.activeSessionId

  let result: SessionsData = {
    activeSessionId,
    sessions: primarySessions,
    ...(customEvents.length > 0 ? { customEvents } : {}),
    ...(primary.sessionOrder
      ? {
          sessionOrder: {
            ...primary.sessionOrder,
            ids: primary.sessionOrder.ids.filter((id) => primaryBySessionId.has(id)),
          },
        }
      : {}),
    ...(sessionTransfers.length > 0 ? { sessionTransfers } : {}),
  }

  if (result.sessionOrder && addedSessions.length > 0) {
    result = appendSessionsInOrder(result, addedSessions, now, editorId)
  }

  const mismatches = findSessionEventMismatches(result)
  if (mismatches.length > 0) {
    throw new Error(`Merged sessions failed event check: ${mismatches[0]}`)
  }

  return { data: result, transferMoves }
}

function matchesAlgorithmSnapshot(
  actual: TrainingAlgorithmSnapshot | null,
  captured: TrainingAlgorithmSnapshot | null,
): boolean {
  if (actual === null || captured === null) return actual === captured
  return (
    actual.id === captured.id &&
    actual.revision === captured.revision &&
    actual.notation === captured.notation
  )
}

function isAttemptCompatibleWithVisit(attempt: TrainingAttempt, visit: TrainingVisit): boolean {
  if (visit.lifecycle && !visit.categoryIds.includes(attempt.categoryId)) return false
  if (visit.session) {
    if (attempt.rulesVersion !== 1) return false
    const entry = visit.session.cases.find((item) => item.caseId === attempt.caseId)
    if (!entry) return false
    if (!matchesAlgorithmSnapshot(attempt.setup.generatorAlgorithm, entry.algorithm)) return false
    if (
      attempt.preferredAlgorithmAtStart !== null &&
      !matchesAlgorithmSnapshot(attempt.preferredAlgorithmAtStart, entry.algorithm)
    ) {
      return false
    }
  }
  return true
}

function clampVisitBounds(
  visit: TrainingVisit,
  attemptTimes: readonly number[],
  options: { preserveExisting?: boolean } = {},
): TrainingVisit {
  if (attemptTimes.length === 0) return visit
  const minTime = Math.min(...attemptTimes)
  const maxTime = Math.max(...attemptTimes)
  const startedAt = options.preserveExisting
    ? Math.min(visit.startedAt, minTime)
    : Math.min(visit.startedAt, minTime)
  let endedAt =
    visit.endedAt === null ? null : Math.max(visit.endedAt, maxTime, startedAt)
  let lifecycle = visit.lifecycle
  if (lifecycle) {
    const lastActivityAt = Math.max(lifecycle.lastActivityAt, maxTime, startedAt)
    if (endedAt !== null && lastActivityAt > endedAt) endedAt = lastActivityAt
    lifecycle = { ...lifecycle, lastActivityAt }
  }
  return {
    ...visit,
    startedAt,
    endedAt,
    ...(lifecycle ? { lifecycle } : {}),
  }
}

function mergeTrainingSection(input: {
  primary: TrainingData | undefined
  incoming: TrainingData | undefined
  tombstones?: readonly TrainingTombstone[]
  includeDeleted: boolean
  report: BackupMergeReport
}): TrainingData | undefined {
  if (!input.incoming) return input.primary
  const { includeDeleted, report } = input
  const pri = input.primary ? cloneTrainingData(input.primary) : createEmptyTrainingData()
  const inc = stripRetiredAlgorithmTracking(cloneTrainingData(input.incoming))
  const deleted = includeDeleted
    ? { attemptIds: new Set<string>(), visitIds: new Set<string>(), presetIds: new Set<string>() }
    : activeTrainingTombstones(input.tombstones)

  // Custom algorithms (note: retired tracking strips them when finalized).
  const customAlgorithms: TrainingCustomAlgorithm[] = [...pri.customAlgorithms]
  const customAlgIds = new Set(customAlgorithms.map((item) => item.id))
  for (const algorithm of inc.customAlgorithms) {
    if (customAlgIds.has(algorithm.id)) continue
    customAlgorithms.push(algorithm)
    customAlgIds.add(algorithm.id)
    report.trainingCustomAlgorithmsAdded += 1
  }

  // Presets.
  const presets: TrainingPreset[] = [...pri.presets]
  const presetIndexById = new Map(presets.map((preset, index) => [preset.id, index]))
  for (const incPreset of inc.presets) {
    const existingIndex = presetIndexById.get(incPreset.id)
    if (existingIndex !== undefined) {
      const existing = presets[existingIndex]!
      if (incPreset.updatedAt > existing.updatedAt) {
        presets[existingIndex] = incPreset
      }
      continue
    }
    if (!includeDeleted && deleted.presetIds.has(incPreset.id)) continue
    presetIndexById.set(incPreset.id, presets.length)
    presets.push(incPreset)
    report.trainingPresetsAdded += 1
  }

  // Calibrations.
  const calibrations: TrainingCalibration[] = [...pri.calibrations]
  const calibrationIds = new Set(calibrations.map((item) => item.id))
  for (const calibration of inc.calibrations) {
    if (calibrationIds.has(calibration.id)) continue
    calibrations.push(calibration)
    calibrationIds.add(calibration.id)
    report.trainingCalibrationsAdded += 1
  }

  // Visits indexed before attempt matching so orphaned open-visit attempts are skipped safely.
  const priVisits: TrainingVisit[] = [...pri.visits]
  const priVisitIndexById = new Map(priVisits.map((visit, index) => [visit.id, index]))
  const incVisitById = new Map(inc.visits.map((visit) => [visit.id, visit]))

  // Attempts.
  const attempts: TrainingAttempt[] = [...pri.attempts]
  const priAttemptIndexById = new Map(attempts.map((attempt, index) => [attempt.id, index]))
  const matchedPrimaryAttemptIds = new Set<string>()
  const newAttempts: TrainingAttempt[] = []
  let trainingAttemptsUpdated = false

  for (const incAttempt of inc.attempts) {
    const existingIndex = priAttemptIndexById.get(incAttempt.id)
    if (existingIndex !== undefined) {
      matchedPrimaryAttemptIds.add(incAttempt.id)
      report.trainingAttemptsDuplicate += 1
      const existing = attempts[existingIndex]!
      if ((incAttempt.resultCorrectedAt ?? 0) > (existing.resultCorrectedAt ?? 0)) {
        const { estimateUnavailableReason: _oldReason, ...existingRest } = existing
        attempts[existingIndex] = {
          ...existingRest,
          result: incAttempt.result,
          resultCorrectedAt: incAttempt.resultCorrectedAt,
          estimatedRecognitionExecutionMs: incAttempt.estimatedRecognitionExecutionMs,
          ...(incAttempt.estimateUnavailableReason !== undefined
            ? { estimateUnavailableReason: incAttempt.estimateUnavailableReason }
            : {}),
        }
        trainingAttemptsUpdated = true
      }
      continue
    }
    if (
      !includeDeleted &&
      (deleted.attemptIds.has(incAttempt.id) || deleted.visitIds.has(incAttempt.visitId))
    ) {
      report.trainingAttemptsSkippedDeleted += 1
      continue
    }
    const priVisitExists = priVisitIndexById.has(incAttempt.visitId)
    const incVisit = incVisitById.get(incAttempt.visitId)
    // Never adopt an attempt from an open incoming visit or without a valid visit.
    if (!priVisitExists && (!incVisit || incVisit.endedAt === null)) continue
    newAttempts.push(incAttempt)
  }

  if (attempts.some((attempt) => !matchedPrimaryAttemptIds.has(attempt.id))) {
    report.hasPrimaryOnlyRecords = true
  }

  // Group new attempts by incoming visitId and attach/create visits cleanly.
  const newAttemptsByVisitId = new Map<string, TrainingAttempt[]>()
  for (const attempt of newAttempts) {
    const bucket = newAttemptsByVisitId.get(attempt.visitId) ?? []
    bucket.push(attempt)
    newAttemptsByVisitId.set(attempt.visitId, bucket)
  }

  const allVisitIds = new Set([
    ...priVisits.map((visit) => visit.id),
    ...inc.visits.map((visit) => visit.id),
  ])

  const acceptedNewAttempts: TrainingAttempt[] = []
  for (const incVisit of inc.visits) {
    if (incVisit.endedAt === null) continue
    const visitNewAttempts = newAttemptsByVisitId.get(incVisit.id) ?? []
    const priIndex = priVisitIndexById.get(incVisit.id)

    if (priIndex !== undefined) {
      const priVisit = priVisits[priIndex]!
      if (visitNewAttempts.length === 0) continue
      const compatible: TrainingAttempt[] = []
      const incompatible: TrainingAttempt[] = []
      for (const attempt of visitNewAttempts) {
        if (isAttemptCompatibleWithVisit(attempt, priVisit)) compatible.push(attempt)
        else incompatible.push(attempt)
      }
      if (compatible.length > 0) {
        const mergedIds = [...new Set([...priVisit.attemptIds, ...compatible.map((a) => a.id)])]
        const categoryIds = priVisit.lifecycle
          ? priVisit.categoryIds
          : [...new Set([...priVisit.categoryIds, ...compatible.map((a) => a.categoryId)])]
        priVisits[priIndex] = clampVisitBounds(
          {
            ...priVisit,
            attemptIds: mergedIds,
            categoryIds,
          },
          compatible.map((a) => a.createdAt),
          { preserveExisting: true },
        )
        acceptedNewAttempts.push(...compatible)
      }
      if (incompatible.length > 0) {
        let newVisitId = `${incVisit.id}:merged`
        let counter = 2
        while (allVisitIds.has(newVisitId)) {
          newVisitId = `${incVisit.id}:merged:${counter}`
          counter += 1
        }
        allVisitIds.add(newVisitId)
        const reassigned = incompatible.map((attempt) => ({ ...attempt, visitId: newVisitId }))
        const newVisit = clampVisitBounds(
          {
            ...incVisit,
            id: newVisitId,
            attemptIds: reassigned.map((a) => a.id),
          },
          reassigned.map((a) => a.createdAt),
        )
        priVisitIndexById.set(newVisit.id, priVisits.length)
        priVisits.push(newVisit)
        report.trainingVisitsAdded += 1
        acceptedNewAttempts.push(...reassigned)
      }
      continue
    }

    if (!includeDeleted && deleted.visitIds.has(incVisit.id)) continue
    const validIdSet = new Set(visitNewAttempts.map((a) => a.id))
    const keptIds = incVisit.attemptIds.filter((id) => validIdSet.has(id))
    if (keptIds.length === 0 && incVisit.attemptIds.length > 0) continue
    if (
      keptIds.length === 0 &&
      (incVisit.lifecycle?.reportPending || incVisit.lifecycle?.reportDestination)
    ) {
      continue
    }
    const keptAttempts = visitNewAttempts.filter((a) => keptIds.includes(a.id))
    const addedVisit = clampVisitBounds(
      { ...incVisit, attemptIds: keptIds },
      keptAttempts.map((a) => a.createdAt),
    )
    priVisitIndexById.set(addedVisit.id, priVisits.length)
    priVisits.push(addedVisit)
    report.trainingVisitsAdded += 1
    acceptedNewAttempts.push(...keptAttempts)
  }

  // Handle any new attempts whose visit already exists in primary even if absent from inc.visits.
  for (const [visitId, list] of newAttemptsByVisitId) {
    if (incVisitById.has(visitId)) continue
    const priIndex = priVisitIndexById.get(visitId)
    if (priIndex === undefined) continue
    const priVisit = priVisits[priIndex]!
    const compatible = list.filter((attempt) => isAttemptCompatibleWithVisit(attempt, priVisit))
    if (compatible.length === 0) continue
    const mergedIds = [...new Set([...priVisit.attemptIds, ...compatible.map((a) => a.id)])]
    const categoryIds = priVisit.lifecycle
      ? priVisit.categoryIds
      : [...new Set([...priVisit.categoryIds, ...compatible.map((a) => a.categoryId)])]
    priVisits[priIndex] = clampVisitBounds(
      { ...priVisit, attemptIds: mergedIds, categoryIds },
      compatible.map((a) => a.createdAt),
      { preserveExisting: true },
    )
    acceptedNewAttempts.push(...compatible)
  }

  attempts.push(...acceptedNewAttempts)
  report.trainingAttemptsAdded += acceptedNewAttempts.length

  // Recognition counts: keep lifetime high-water mark obeying schema minimums.
  let recognitionCounts: PerTrainingSet<number> | undefined
  if (pri.recognitionCounts || inc.recognitionCounts) {
    const counts: Partial<Record<TrainingSetId, number>> = {}
    for (const setId of TRAINING_SETS) {
      const priVal = pri.recognitionCounts?.[setId]
      const incVal = inc.recognitionCounts?.[setId]
      const retained = attempts.filter(
        (attempt) =>
          attempt.setId === setId &&
          attempt.mode === 'recognition' &&
          trainingOutcome(attempt) !== 'unsupported',
      ).length
      let maxOffset = 0
      for (const calibration of calibrations) {
        if (calibration.setId === setId) {
          maxOffset = Math.max(maxOffset, calibration.recognitionAttemptsAtMeasurement)
        }
      }
      for (const attempt of attempts) {
        if (attempt.calibration && attempt.calibration.setId === setId) {
          maxOffset = Math.max(maxOffset, attempt.calibration.recognitionAttemptsAtMeasurement)
        }
      }
      const required = Math.max(priVal ?? 0, incVal ?? 0, retained, maxOffset)
      if (
        (TRAINING_STORED_SETS as readonly string[]).includes(setId) ||
        priVal !== undefined ||
        incVal !== undefined ||
        required > 0
      ) {
        counts[setId] = required
      }
    }
    recognitionCounts = counts as PerTrainingSet<number>
  }

  const merged: TrainingData = stripRetiredAlgorithmTracking({
    version: 1,
    ...(recognitionCounts ? { recognitionCounts } : {}),
    preferences: pri.preferences,
    presets,
    customAlgorithms,
    attempts,
    calibrations,
    visits: priVisits,
    activeVisitId: pri.activeVisitId,
  })
  assertTrainingData(merged)

  if (trainingAttemptsUpdated) {
    // Reflect result corrections in overlap/change signal without inflating additions.
    report.hasChanges = true
  }

  return merged
}

function compareMatchProgress(left: MatchRecord, right: MatchRecord): number {
  if (left.revision !== right.revision) return left.revision - right.revision
  if (left.updatedAt !== right.updatedAt) return left.updatedAt - right.updatedAt
  return left.rounds.length - right.rounds.length
}

function mergeMatchesSection(input: {
  primary: MatchesData | undefined
  incoming: MatchesData | undefined
  tombstones?: readonly MatchDeletionTombstone[]
  includeDeleted: boolean
  report: BackupMergeReport
}): MatchesData | undefined {
  if (!input.incoming) return input.primary
  const { includeDeleted, report } = input
  const pri = input.primary ? cloneMatchesData(input.primary) : createEmptyMatchesData()
  const inc = cloneMatchesData(input.incoming)
  const deletedIds = includeDeleted ? new Set<string>() : activeMatchTombstones(input.tombstones)

  const matches: MatchRecord[] = [...pri.matches]
  const priIndexById = new Map(matches.map((match, index) => [match.id, index]))
  const matchedPrimaryIds = new Set<string>()

  for (const incMatch of inc.matches) {
    const existingIndex = priIndexById.get(incMatch.id)
    if (existingIndex !== undefined) {
      matchedPrimaryIds.add(incMatch.id)
      const existing = matches[existingIndex]!
      if (compareMatchProgress(incMatch, existing) > 0) {
        matches[existingIndex] = incMatch
        report.matchesUpdated += 1
      } else {
        report.matchesDuplicate += 1
      }
      continue
    }
    if (!includeDeleted && deletedIds.has(incMatch.id)) {
      report.matchesSkippedDeleted += 1
      continue
    }
    priIndexById.set(incMatch.id, matches.length)
    matches.push(incMatch)
    report.matchesAdded += 1
  }

  if (pri.matches.some((match) => !matchedPrimaryIds.has(match.id))) {
    report.hasPrimaryOnlyRecords = true
  }

  matches.sort(
    (left, right) =>
      right.updatedAt - left.updatedAt ||
      right.createdAt - left.createdAt ||
      left.id.localeCompare(right.id),
  )

  const merged: MatchesData = {
    version: 1,
    matches,
    draft: pri.draft,
  }
  assertMatchesData(merged)
  return merged
}

export function mergeBackupData(options: BackupMergeOptions): BackupMergeResult {
  const includeDeleted = options.includeDeleted === true
  const now = options.now ?? Date.now()
  const editorId = options.editorId ?? 'local-merge'
  const report: BackupMergeReport = {
    solvesAdded: 0,
    solvesDuplicateExact: 0,
    solvesDuplicateCombined: 0,
    solvesSkippedDeleted: 0,
    sessionsAdded: 0,
    sessionsRenamed: 0,
    sessionsUpdated: 0,
    sessionsSkippedDeleted: 0,
    trainingAttemptsAdded: 0,
    trainingAttemptsDuplicate: 0,
    trainingAttemptsSkippedDeleted: 0,
    trainingVisitsAdded: 0,
    trainingCalibrationsAdded: 0,
    trainingPresetsAdded: 0,
    trainingCustomAlgorithmsAdded: 0,
    matchesAdded: 0,
    matchesDuplicate: 0,
    matchesUpdated: 0,
    matchesSkippedDeleted: 0,
    hasOverlap: false,
    hasIncomingAdditions: false,
    hasPrimaryOnlyRecords: false,
    hasChanges: false,
  }

  const { data: sessions, transferMoves } = mergeSessionsSection({
    primary: options.primary.sessions,
    incoming: options.incoming.sessions,
    solveTombstones: options.solveTombstones,
    includeDeleted,
    now,
    editorId,
    report,
  })
  const training = mergeTrainingSection({
    primary: options.primary.training,
    incoming: options.incoming.training,
    tombstones: options.trainingTombstones,
    includeDeleted,
    report,
  })
  const matches = mergeMatchesSection({
    primary: options.primary.matches,
    incoming: options.incoming.matches,
    tombstones: options.matchTombstones,
    includeDeleted,
    report,
  })

  report.hasOverlap =
    report.solvesDuplicateExact +
      report.solvesDuplicateCombined +
      report.trainingAttemptsDuplicate +
      report.matchesDuplicate +
      report.matchesUpdated >
    0
  report.hasIncomingAdditions =
    report.solvesAdded +
      report.trainingAttemptsAdded +
      report.trainingVisitsAdded +
      report.trainingCalibrationsAdded +
      report.trainingPresetsAdded +
      report.trainingCustomAlgorithmsAdded +
      report.matchesAdded >
    0
  report.hasChanges =
    report.hasChanges ||
    report.hasIncomingAdditions ||
    report.solvesDuplicateCombined > 0 ||
    report.sessionsAdded > 0 ||
    report.sessionsUpdated > 0 ||
    transferMoves > 0 ||
    report.matchesUpdated > 0

  return {
    data: {
      sessions,
      settings: options.primary.settings,
      ...(training ? { training } : {}),
      ...(matches ? { matches } : {}),
    },
    report,
  }
}

export function totalSkippedDeleted(report: BackupMergeReport): number {
  return (
    report.solvesSkippedDeleted +
    report.sessionsSkippedDeleted +
    report.trainingAttemptsSkippedDeleted +
    report.matchesSkippedDeleted
  )
}

export function formatMergeSummary(report: BackupMergeReport): string {
  const addedParts: string[] = []
  if (report.solvesAdded > 0) {
    addedParts.push(
      `${report.solvesAdded.toLocaleString()} ${report.solvesAdded === 1 ? 'solve' : 'solves'} added`,
    )
  }
  if (report.trainingAttemptsAdded > 0) {
    addedParts.push(
      `${report.trainingAttemptsAdded.toLocaleString()} Training ${report.trainingAttemptsAdded === 1 ? 'attempt' : 'attempts'} added`,
    )
  }
  if (report.matchesAdded > 0) {
    addedParts.push(
      `${report.matchesAdded.toLocaleString()} ${report.matchesAdded === 1 ? 'match' : 'matches'} added`,
    )
  }
  if (report.matchesUpdated > 0) {
    addedParts.push(
      `${report.matchesUpdated.toLocaleString()} ${report.matchesUpdated === 1 ? 'match' : 'matches'} updated`,
    )
  }
  if (report.solvesDuplicateCombined > 0) {
    addedParts.push(
      `${report.solvesDuplicateCombined.toLocaleString()} ${report.solvesDuplicateCombined === 1 ? 'edit' : 'edits'} combined`,
    )
  }
  const duplicates = report.solvesDuplicateExact + report.trainingAttemptsDuplicate + report.matchesDuplicate
  if (duplicates > 0 && addedParts.length > 0) {
    addedParts.push(
      `${duplicates.toLocaleString()} ${duplicates === 1 ? 'duplicate' : 'duplicates'} skipped`,
    )
  }
  if (addedParts.length === 0) {
    return report.hasChanges ? 'Backup merged.' : 'Backup merged: no new data to add.'
  }
  return `Backup merged: ${addedParts.join(', ')}.`
}
