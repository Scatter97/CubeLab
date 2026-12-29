/**
 * F2L case identities for the front-right slot.
 *
 * The cross and the other three slots are solved. A case is where the slot's
 * corner and edge are and how each is turned, up to a turn of U: 41 cases, plus
 * the solved pair. The numbers follow the order cubers commonly use. The table
 * itself is derived from the cube and stores no third-party algorithm.
 */

import type { TrainingCaseDefinition } from './types'

export const F2L_SET_ID = 'f2l'
export const F2L_CASE_COUNT = 41

/** Positions: 0-3 are the U corners or edges in cube order, `slot` is the solved place. */
export interface F2lPair {
  readonly corner: number | 'slot'
  readonly twist: number
  readonly edge: number | 'slot'
  readonly flip: number
}

const show = ({ corner, twist, edge, flip }: F2lPair) =>
  `${corner === 'slot' ? 's' : corner}${twist}|${edge === 'slot' ? 's' : edge}${flip}`

export function parseF2lSignature(value: string): F2lPair {
  if (!/^[0-3s][0-2]\|[0-3s][01]$/.test(value)) throw new RangeError(`Invalid F2L signature "${value}".`)
  const place = (character: string) => character === 's' ? 'slot' as const : Number(character)
  return { corner: place(value[0]!), twist: Number(value[1]), edge: place(value[3]!), flip: Number(value[4]) }
}

/** The smallest of the four forms a turn of U can give. */
export function f2lSignature(pair: F2lPair): string {
  const place = (at: number | 'slot', k: number) => at === 'slot' ? at : (at + k) % 4
  return [0, 1, 2, 3].map((k) => show({ ...pair, corner: place(pair.corner, k), edge: place(pair.edge, k) })).sort()[0]!
}

/** Case number and the pair as the case is shown. */
export const F2L_REPRESENTATIVES: readonly (readonly [number: number, state: string])[] = [
  [1, '02|10'], [2, '01|01'], [3, '02|31'], [4, '01|20'], [5, '02|20'],
  [6, '01|31'], [7, '02|30'], [8, '01|21'], [9, '02|21'], [10, '01|30'],
  [11, '02|11'], [12, '01|00'], [13, '02|01'], [14, '01|10'], [15, '02|00'],
  [16, '01|11'], [17, '00|10'], [18, '00|01'], [19, '00|20'], [20, '00|31'],
  [21, '00|30'], [22, '00|21'], [23, '00|00'], [24, '00|11'], [25, 's0|10'],
  [26, 's0|01'], [27, 's1|10'], [28, 's2|01'], [29, 's1|01'], [30, 's2|10'],
  [31, '00|s1'], [32, '00|s0'], [33, '02|s0'], [34, '01|s0'], [35, '02|s1'],
  [36, '01|s1'], [37, 's0|s1'], [38, 's1|s0'], [39, 's2|s0'], [40, 's1|s1'],
  [41, 's2|s1'],
]

function groupOf({ corner, edge }: F2lPair): string {
  if (corner !== 'slot') return edge === 'slot' ? 'edge-in-slot' : 'both-on-top'
  return edge === 'slot' ? 'both-in-slot' : 'corner-in-slot'
}

export const F2L_CASES: readonly TrainingCaseDefinition[] = F2L_REPRESENTATIVES.map(([number, state]) => ({
  id: `f2l:${number}`, setId: F2L_SET_ID, kind: 'f2l-pair', name: `F2L ${number}`, groupId: groupOf(parseF2lSignature(state)),
  canonicalSignature: f2lSignature(parseF2lSignature(state)), representativeSignature: state,
  isSkip: false, selectable: true, alternativeAlgorithmIds: [], reference: { kind: 'mathematical-definition' },
}))
