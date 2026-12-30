/** The built-in algorithm and setup moves of every trainable case. */

import { BUILT_IN_ALGORITHM_BY_ID, BUILT_IN_DEFAULT_VARIANT, builtInAlgorithmForCase } from './defaultAlgorithms'
import { LLL_ALGORITHMS } from './lllAlgorithms'
import { COLL_ALGORITHMS, F2L_ALGORITHMS, F2L_SETUPS, ZBLL_ALGORITHMS } from './moreAlgorithms'
import { VLS_ALGORITHMS } from './vlsAlgorithms'
import { trainingCase } from './trainingCases'
import type { TrainingAlgorithmRecord } from './types'
import { collCaseOf } from './zbllCases'

const SUFFIX = `:alg:${BUILT_IN_DEFAULT_VARIANT}`
const records = new Map<string, TrainingAlgorithmRecord>()

/** Records for F2L, VLS, COLL, ZBLL and 1LLL are made when first asked for, so they cost nothing at startup. */
function ownAlgorithm(caseId: string): TrainingAlgorithmRecord | undefined {
  const known = records.get(caseId)
  if (known) return known
  const definition = trainingCase(caseId)
  const notation = F2L_ALGORITHMS[caseId] ?? VLS_ALGORITHMS[caseId] ?? COLL_ALGORITHMS[caseId] ?? ZBLL_ALGORITHMS[caseId] ?? LLL_ALGORITHMS[caseId]
  if (!definition || !notation) return undefined
  const record: TrainingAlgorithmRecord = {
    id: caseId + SUFFIX, version: 1, caseId, setId: definition.setId, source: 'bundled', label: definition.name,
    notation, normalizedNotation: notation, immutable: true,
    provenance: { sourceKind: 'independently-authored', normalizedNotation: notation, redistribution: 'permitted',
      redistributionNotes: 'Found by CubeLab\'s own search. No third-party algorithm list was used.' },
    verification: { status: 'verified', method: 'cube-state', verifiedAt: '2026-12-29', frameNormalized: true,
      solvesCase: true, checkedAufs: ['', 'U', 'U2', "U'"] },
  }
  records.set(caseId, record)
  return record
}

export const builtInAlgorithm = (id: string): TrainingAlgorithmRecord | undefined =>
  BUILT_IN_ALGORITHM_BY_ID.get(id) ?? (id.endsWith(SUFFIX) ? ownAlgorithm(id.slice(0, -SUFFIX.length)) : undefined)

export const builtInAlgorithmOf = (caseId: string): TrainingAlgorithmRecord | undefined =>
  builtInAlgorithmForCase(caseId) ?? ownAlgorithm(caseId)

let edgeVariants: Map<string, string[]> | undefined

/**
 * Algorithms whose inverse sets the case up, for cases where the rest of the last
 * layer should differ from one attempt to the next. Empty when the case is the
 * whole last layer, or when its own algorithm is the setup.
 */
export function setupAlgorithms(caseId: string): readonly string[] {
  if (caseId.startsWith('coll:')) {
    if (!edgeVariants) {
      edgeVariants = new Map()
      for (const [id, notation] of Object.entries(ZBLL_ALGORITHMS)) {
        const corners = collCaseOf(id)
        edgeVariants.set(corners, [...edgeVariants.get(corners) ?? [], notation])
      }
    }
    return edgeVariants.get(caseId) ?? []
  }
  return F2L_SETUPS[caseId] ?? []
}
