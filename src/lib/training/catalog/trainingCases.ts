/** Every trainable case: the 78 OLL/PLL standard cases, the F2L, VLS, COLL, ZBLL and 1LLL cases and the cross colors. */

import type { TrainingSetId } from '../types'
import { deriveCrossCases } from './crossCases'
import { F2L_CASES } from './f2lCases'
import { deriveLllCases } from './lllCases'
import { OLL_STANDARD_CASES, PLL_NAMED_CASES } from './standardCases'
import type { TrainingCaseDefinition } from './types'
import { deriveVlsCases } from './vlsCases'
import { deriveCollCases, deriveZbllCases } from './zbllCases'

const LISTS: Readonly<Record<TrainingSetId, () => readonly TrainingCaseDefinition[]>> = {
  cross: deriveCrossCases, f2l: () => F2L_CASES, vls: deriveVlsCases, oll: () => OLL_STANDARD_CASES, pll: () => PLL_NAMED_CASES, coll: deriveCollCases, zbll: deriveZbllCases, '1lll': deriveLllCases,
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

/** Most of the 472 ZBLL cases, the 1LLL cases and 63 cross color choices would be empty rows in a table. */
export const listsPracticedOnly = (setId: TrainingSetId) => setId === 'zbll' || setId === '1lll' || setId === 'cross'

export function trainingCase(id: string): TrainingCaseDefinition | undefined {
  const setId = id.slice(0, id.indexOf(':'))
  return Object.hasOwn(LISTS, setId) ? trainingSet(setId as TrainingSetId).byId.get(id) : undefined
}
