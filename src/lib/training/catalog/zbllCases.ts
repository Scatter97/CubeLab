/**
 * COLL and ZBLL case identities. Both start with a solved F2L and oriented
 * last-layer edges.
 *
 * - COLL names the corners only: 40 classes up to turns of U before and after.
 * - ZBLL names corners and edges: 472 classes, numbered inside their COLL case.
 *
 * Everything here is derived from the cube. No third-party algorithm, table or
 * artwork is stored. States that are already oriented are PLL cases and stay
 * out of both sets.
 */

import type { TrainingCaseDefinition } from './types'

export const COLL_SET_ID = 'coll'
export const ZBLL_SET_ID = 'zbll'
export const COLL_CASE_COUNT = 40
export const ZBLL_CASE_COUNT = 472

export interface LastLayerSignature {
  /** Piece at UFR, UBR, UBL, UFL, numbered in the same order. */
  readonly corners: readonly number[]
  readonly twists: readonly number[]
  /** Piece at UF, UR, UB, UL, numbered in the same order. */
  readonly edges: readonly number[]
}

const QUARTERS = [0, 1, 2, 3] as const
const turned = (values: readonly number[], k: number) => values.map((_, i) => values[(i + k) % 4]!)
const renamed = (pieces: readonly number[], k: number) => pieces.map((piece) => (piece + 4 - k) % 4)

function smallest({ corners, twists, edges }: LastLayerSignature, withEdges: boolean): string {
  let best = ''
  for (const before of QUARTERS) {
    const twist = turned(twists, before).join('')
    for (const after of QUARTERS) {
      const key = `${twist}|${renamed(turned(corners, before), after).join('')}` +
        (withEdges ? `|${renamed(turned(edges, before), after).join('')}` : '')
      if (!best || key < best) best = key
    }
  }
  return best
}

export const collSignature = (state: LastLayerSignature) => smallest(state, false)
export const zbllSignature = (state: LastLayerSignature) => smallest(state, true)

const digits = (value: string) => [...value].map(Number)

/** Reads the `corners|twists|edges` form used by `representativeSignature`. */
export function parseLastLayerSignature(value: string): LastLayerSignature {
  if (!/^[0-3]{4}\|[0-2]{4}\|[0-3]{4}$/.test(value)) throw new RangeError(`Invalid last-layer signature "${value}".`)
  const [corners, twists, edges] = value.split('|') as [string, string, string]
  return { corners: digits(corners), twists: digits(twists), edges: digits(edges) }
}

/** `corners|twists` as the case is shown, for each COLL case. */
export const COLL_REPRESENTATIVES: readonly (readonly [name: string, state: string])[] = [
  ['T1', '0123|0210'], ['T2', '0213|0210'], ['T3', '0312|0210'], ['T4', '0231|0210'],
  ['T5', '0132|0210'], ['T6', '0321|0210'], ['U1', '0123|0120'], ['U2', '0213|0120'],
  ['U3', '0312|0120'], ['U4', '0231|0120'], ['U5', '0132|0120'], ['U6', '0321|0120'],
  ['L1', '0123|1020'], ['L2', '0231|1020'], ['L3', '0132|1020'], ['L4', '0213|1020'],
  ['L5', '0312|1020'], ['L6', '0321|1020'], ['Pi1', '0123|2112'], ['Pi2', '0213|2112'],
  ['Pi3', '0312|2112'], ['Pi4', '0231|2112'], ['Pi5', '0132|2112'], ['Pi6', '0321|2112'],
  ['H1', '0123|1212'], ['H2', '0213|1212'], ['H3', '0132|1212'], ['H4', '0321|1212'],
  ['S1', '0123|2220'], ['S2', '0213|2220'], ['S3', '0312|2220'], ['S4', '0231|2220'],
  ['S5', '0132|2220'], ['S6', '0321|2220'], ['AS1', '0123|0111'], ['AS2', '0231|0111'],
  ['AS3', '0132|0111'], ['AS4', '0213|0111'], ['AS5', '0312|0111'], ['AS6', '0321|0111'],
]

const FAMILIES: Readonly<Record<string, string>> = {
  T: 'T', U: 'U', L: 'L', Pi: 'Pi', H: 'H', S: 'Sune', AS: 'Antisune',
}

const PERMUTATIONS: readonly string[] = QUARTERS.flatMap((a) => QUARTERS.flatMap((b) => QUARTERS.flatMap((c) =>
  QUARTERS.filter((d) => new Set([a, b, c, d]).size === 4).map((d) => `${a}${b}${c}${d}`))))

function isOdd(pieces: readonly number[]): boolean {
  let odd = false
  for (let i = 0; i < 4; i += 1) for (let j = i + 1; j < 4; j += 1) if (pieces[i]! > pieces[j]!) odd = !odd
  return odd
}

function definition(setId: 'coll' | 'zbll', name: string, family: string, canonicalSignature: string, representativeSignature: string): TrainingCaseDefinition {
  return {
    id: `${setId}:${name.toLowerCase()}`, setId, kind: setId === 'coll' ? 'coll-corners' : 'zbll-last-layer',
    name: `${setId.toUpperCase()} ${name}`, groupId: FAMILIES[family]!, canonicalSignature, representativeSignature,
    isSkip: false, selectable: true, alternativeAlgorithmIds: [], reference: { kind: 'mathematical-definition' },
  }
}

const familyOf = (name: string) => /^[A-Za-z]+/.exec(name)![0]

export const deriveCollCases = (): readonly TrainingCaseDefinition[] => COLL_REPRESENTATIVES.map(([name, state]) => {
  // The first edge arrangement that a real cube allows with these corners.
  const [corners] = state.split('|') as [string]
  const edges = PERMUTATIONS.find((value) => isOdd(digits(value)) === isOdd(digits(corners)))!
  const representative = `${state}|${edges}`
  return definition('coll', name, familyOf(name), collSignature(parseLastLayerSignature(representative)), representative)
})

export const deriveZbllCases = (): readonly TrainingCaseDefinition[] => COLL_REPRESENTATIVES.flatMap(([name, state]) => {
  const [corners] = state.split('|') as [string]
  const seen = new Set<string>()
  const cases: TrainingCaseDefinition[] = []
  for (const edges of PERMUTATIONS) {
    if (isOdd(digits(edges)) !== isOdd(digits(corners))) continue
    const representative = `${state}|${edges}`
    const signature = zbllSignature(parseLastLayerSignature(representative))
    if (seen.has(signature)) continue
    seen.add(signature)
    cases.push(definition('zbll', `${name}-${String(cases.length + 1).padStart(2, '0')}`, familyOf(name), signature, representative))
  }
  return cases
})

/** The COLL case a ZBLL case belongs to, such as `coll:t1` for `zbll:t1-07`. */
export const collCaseOf = (zbllCaseId: string) => zbllCaseId.replace(/^zbll:(.+)-\d+$/, 'coll:$1')
