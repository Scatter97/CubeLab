import type { FieldUpdate, Solve } from '../types'
import { isContestedRoundId, isValidRoundId, isValidRoundIndex } from './competition'

export function recordTime(item: { updatedAt?: number; createdAt?: number }): number {
  return item.updatedAt ?? item.createdAt ?? 0
}

export function solvesEqual(left: Solve, right: Solve): boolean {
  return (
    left.event === right.event &&
    left.rawMs === right.rawMs &&
    left.penalty === right.penalty &&
    left.inspectionPenalty === right.inspectionPenalty &&
    left.scramble === right.scramble &&
    left.comment === right.comment &&
    (left.updatedAt ?? left.createdAt) === (right.updatedAt ?? right.createdAt)
  )
}

type SolveMergeField = 'event' | 'rawMs' | 'penalty' | 'scramble' | 'comment' | 'tags'

/** A list of tags reads as text separated by commas, which no tag contains. */
function fieldText(solve: Solve, field: SolveMergeField): string {
  return String(solve[field] ?? '')
}

function getFieldUpdate(solve: Solve, field: SolveMergeField): FieldUpdate {
  const existing = solve.fieldUpdates?.[field]
  if (existing && Number.isFinite(existing.updatedAt) && typeof existing.editorId === 'string') {
    return existing
  }
  const fallbackTime =
    solve.fieldUpdates && Object.keys(solve.fieldUpdates).length > 0
      ? solve.createdAt
      : (solve.updatedAt ?? solve.createdAt ?? 0)
  return { updatedAt: fallbackTime, editorId: 'legacy' }
}

/** When this field of the solve last changed. */
export const solveFieldTime = (solve: Solve, field: SolveMergeField): number => getFieldUpdate(solve, field).updatedAt

function pickFieldWinner(local: Solve, remote: Solve, field: SolveMergeField): 'local' | 'remote' {
  const localUpdate = getFieldUpdate(local, field)
  const remoteUpdate = getFieldUpdate(remote, field)
  if (localUpdate.updatedAt !== remoteUpdate.updatedAt) {
    return localUpdate.updatedAt > remoteUpdate.updatedAt ? 'local' : 'remote'
  }
  if (localUpdate.editorId !== remoteUpdate.editorId) {
    return localUpdate.editorId < remoteUpdate.editorId ? 'local' : 'remote'
  }
  return fieldText(local, field) <= fieldText(remote, field) ? 'local' : 'remote'
}

export interface MergedRoundMembership {
  roundId?: string
  roundIndex?: number
}

type RoundMembershipSource = Pick<Solve, 'roundId' | 'roundIndex'>

/** Keeps round membership deterministic when the same solve id is folded locally. */
export function mergeRoundMembership(
  local: RoundMembershipSource | undefined,
  remote: RoundMembershipSource | undefined,
): MergedRoundMembership {
  const localRoundId = local && isValidRoundId(local.roundId) ? local.roundId : undefined
  const remoteRoundId = remote && isValidRoundId(remote.roundId) ? remote.roundId : undefined
  if (!local || !localRoundId) {
    if (!remote || !remoteRoundId) return {}
    return {
      roundId: remoteRoundId,
      ...(isValidRoundIndex(remote.roundIndex) ? { roundIndex: remote.roundIndex } : {}),
    }
  }
  if (!remote || !remoteRoundId) {
    return {
      roundId: localRoundId,
      ...(isValidRoundIndex(local.roundIndex) ? { roundIndex: local.roundIndex } : {}),
    }
  }
  if (localRoundId === remoteRoundId) {
    return {
      roundId: localRoundId,
      ...(isValidRoundIndex(local.roundIndex)
        ? { roundIndex: local.roundIndex }
        : isValidRoundIndex(remote.roundIndex)
          ? { roundIndex: remote.roundIndex }
          : {}),
    }
  }
  const localContested = isContestedRoundId(localRoundId)
  const remoteContested = isContestedRoundId(remoteRoundId)
  const useLocal =
    localContested !== remoteContested
      ? localContested
      : localContested && remoteContested
        ? localRoundId <= remoteRoundId
        : true
  const source = useLocal ? local : remote
  return {
    roundId: source.roundId,
    ...(isValidRoundIndex(source.roundIndex) ? { roundIndex: source.roundIndex } : {}),
  }
}

/**
 * Folds two copies of the same solve id. The newer field update wins. Equal
 * timestamps use the editor id, then the value, so the result does not depend
 * on argument order.
 */
export function mergeSolveFields(local: Solve, remote: Solve): Solve {
  const values = {
    rawMs: local.rawMs,
    penalty: local.penalty,
    scramble: local.scramble,
    comment: local.comment,
    tags: local.tags,
  }
  const fieldUpdates: NonNullable<Solve['fieldUpdates']> = { ...(local.fieldUpdates ?? {}) }
  const eventWinner =
    local.event === remote.event
      ? 'local'
      : pickFieldWinner(local, remote, 'event')
  const event = eventWinner === 'local' ? local.event : remote.event
  const eventUpdate =
    eventWinner === 'local' ? local.fieldUpdates?.event : remote.fieldUpdates?.event
  if (eventUpdate) fieldUpdates.event = eventUpdate
  else delete fieldUpdates.event

  const fields: Array<Exclude<SolveMergeField, 'event'>> = [
    'rawMs',
    'penalty',
    'scramble',
    'comment',
    'tags',
  ]
  for (const field of fields) {
    if (fieldText(local, field) === fieldText(remote, field)) {
      const localMeta = local.fieldUpdates?.[field]
      const remoteMeta = remote.fieldUpdates?.[field]
      if (localMeta && remoteMeta) {
        fieldUpdates[field] =
          localMeta.updatedAt > remoteMeta.updatedAt ||
          (localMeta.updatedAt === remoteMeta.updatedAt && localMeta.editorId <= remoteMeta.editorId)
            ? localMeta
            : remoteMeta
      } else if (localMeta) fieldUpdates[field] = localMeta
      else if (remoteMeta) fieldUpdates[field] = remoteMeta
      else delete fieldUpdates[field]
      continue
    }
    const winner = pickFieldWinner(local, remote, field)
    if (field === 'rawMs') values.rawMs = winner === 'local' ? local.rawMs : remote.rawMs
    if (field === 'penalty') values.penalty = winner === 'local' ? local.penalty : remote.penalty
    if (field === 'scramble') values.scramble = winner === 'local' ? local.scramble : remote.scramble
    if (field === 'comment') values.comment = winner === 'local' ? local.comment : remote.comment
    if (field === 'tags') values.tags = winner === 'local' ? local.tags : remote.tags
    fieldUpdates[field] = winner === 'local' ? getFieldUpdate(local, field) : getFieldUpdate(remote, field)
  }

  const lockedInspectionPenalty =
    local.inspectionPenalty === 'dnf' || remote.inspectionPenalty === 'dnf'
      ? ('dnf' as const)
      : local.inspectionPenalty === '+2' || remote.inspectionPenalty === '+2'
        ? ('+2' as const)
        : undefined
  if (lockedInspectionPenalty) {
    values.penalty = lockedInspectionPenalty
  }
  const importSource = local.importSource ?? remote.importSource
  const round = mergeRoundMembership(local, remote)
  // Splits belong to the time that won. Equal times keep whichever copy has them.
  const phaseSplitsMs = local.rawMs === remote.rawMs
    ? local.phaseSplitsMs ?? remote.phaseSplitsMs
    : values.rawMs === local.rawMs ? local.phaseSplitsMs : remote.phaseSplitsMs
  return {
    id: local.id,
    event,
    rawMs: values.rawMs,
    penalty: values.penalty,
    ...(lockedInspectionPenalty ? { inspectionPenalty: lockedInspectionPenalty } : {}),
    scramble: values.scramble,
    comment: values.comment,
    createdAt: Math.min(local.createdAt, remote.createdAt),
    updatedAt: Math.max(recordTime(local), recordTime(remote)),
    ...(Object.keys(fieldUpdates).length > 0 ? { fieldUpdates } : {}),
    ...(importSource ? { importSource } : {}),
    ...(round.roundId ? { roundId: round.roundId } : {}),
    ...(round.roundIndex !== undefined ? { roundIndex: round.roundIndex } : {}),
    ...(phaseSplitsMs ? { phaseSplitsMs } : {}),
    ...(values.tags?.length ? { tags: values.tags } : {}),
  }
}
