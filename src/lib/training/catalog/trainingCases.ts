/** Every trainable case: the 78 OLL/PLL standard cases and the F2L, COLL and ZBLL cases. */

import type { TrainingSetId } from '../types'
import { F2L_CASES } from './f2lCases'
import { OLL_STANDARD_CASES, PLL_NAMED_CASES } from './standardCases'
import type { TrainingCaseDefinition } from './types'
import { deriveCollCases, deriveZbllCases } from './zbllCases'

const LISTS: Readonly<Record<TrainingSetId, () => readonly TrainingCaseDefinition[]>> = {
  f2l: () => F2L_CASES, oll: () => OLL_STANDARD_CASES, pll: () => PLL_NAMED_CASES, coll: deriveCollCases, zbll: deriveZbllCases,
}

const sets = new Map<string, { cases: readonly TrainingCaseDefinition[]; byId: ReadonlyMap<string, TrainingCaseDefinition> }>()

/** Lists are made when a set is first used. This module loads at every app start. */
function trainingSet(setId: TrainingSetId) {
  let known = sets.get(setId)
  if (!known) {
    const cases = LISTS[setId]()
    known = { cases, byId: new Map(cases.map((definition) => [definition.id, definition])) }
    sets.set(setId, known)
  }
  return known
}

export const trainingCasesOf = (setId: TrainingSetId) => trainingSet(setId).cases

export function trainingCase(id: string): TrainingCaseDefinition | undefined {
  const setId = id.slice(0, id.indexOf(':'))
  return Object.hasOwn(LISTS, setId) ? trainingSet(setId as TrainingSetId).byId.get(id) : undefined
}
