/**
 * 1LLL case identities. Each starts with a solved F2L. The last layer may be
 * unoriented, and the case is that whole last layer up to a U turn before and
 * after. The solved last layer is a skip and is not trainable.
 *
 * Families follow the starting OLL, or PLL when the last layer is already
 * oriented. Everything here is derived from the cube. No third-party algorithm,
 * table or artwork is stored. Stored IDs such as `1lll:27-01` must never be
 * renumbered.
 */

import { OLL_SKIP_ORIENTATION_SIGNATURE } from '../cube3'
import { OLL_STANDARD_CASES } from './standardCases'
import type { TrainingCaseDefinition } from './types'

export const LLL_SET_ID = '1lll'

export interface FullLastLayerSignature {
  /** Piece at UFR, UBR, UBL, UFL, numbered in the same order. */
  readonly corners: readonly number[]
  readonly twists: readonly number[]
  /** Piece at UF, UR, UB, UL, numbered in the same order. */
  readonly edges: readonly number[]
  readonly flips: readonly number[]
}

const QUARTERS = [0, 1, 2, 3] as const
const turned = (values: readonly number[], k: number) => values.map((_, i) => values[(i + k) % 4]!)
const renamed = (pieces: readonly number[], k: number) => pieces.map((piece) => (piece + 4 - k) % 4)

function smallest({ corners, twists, edges, flips }: FullLastLayerSignature): string {
  let best = ''
  for (const before of QUARTERS) {
    const twist = turned(twists, before).join('')
    const flip = turned(flips, before).join('')
    for (const after of QUARTERS) {
      const key = `${renamed(turned(corners, before), after).join('')}|${twist}|${renamed(turned(edges, before), after).join('')}|${flip}`
      if (!best || key < best) best = key
    }
  }
  return best
}

export const lllSignature = (state: FullLastLayerSignature) => smallest(state)

const digits = (value: string) => [...value].map(Number)

/** Reads the `corners|twists|edges|flips` form used by `representativeSignature`. */
export function parseLllSignature(value: string): FullLastLayerSignature {
  if (!/^[0-3]{4}\|[0-2]{4}\|[0-3]{4}\|[01]{4}$/.test(value)) throw new RangeError(`Invalid 1LLL signature "${value}".`)
  const [corners, twists, edges, flips] = value.split('|') as [string, string, string, string]
  return { corners: digits(corners), twists: digits(twists), edges: digits(edges), flips: digits(flips) }
}

const PERMUTATIONS: readonly string[] = QUARTERS.flatMap((a) => QUARTERS.flatMap((b) => QUARTERS.flatMap((c) =>
  QUARTERS.filter((d) => new Set([a, b, c, d]).size === 4).map((d) => `${a}${b}${c}${d}`))))

function isOdd(pieces: readonly number[]): boolean {
  let odd = false
  for (let i = 0; i < 4; i += 1) for (let j = i + 1; j < 4; j += 1) if (pieces[i]! > pieces[j]!) odd = !odd
  return odd
}

function canonicalOll(twists: readonly number[], flips: readonly number[]): string {
  let best = ''
  for (const turn of QUARTERS) {
    const key = `${turned(twists, turn).join('')}|${turned(flips, turn).join('')}`
    if (!best || key < best) best = key
  }
  return best
}

const OLL_BY_SIGNATURE = new Map(OLL_STANDARD_CASES.map((item) => [item.canonicalSignature, item]))
const SKIP = lllSignature({ corners: [0, 1, 2, 3], twists: [0, 0, 0, 0], edges: [0, 1, 2, 3], flips: [0, 0, 0, 0] })

function familyOf(twists: readonly number[], flips: readonly number[]): { groupId: string; prefix: string } {
  const oll = canonicalOll(twists, flips)
  if (oll === OLL_SKIP_ORIENTATION_SIGNATURE) return { groupId: 'PLL', prefix: 'pll' }
  const named = OLL_BY_SIGNATURE.get(oll)
  if (!named) throw new RangeError(`No OLL case for orientation ${oll}.`)
  const number = named.id.slice('oll:'.length).padStart(2, '0')
  return { groupId: named.name, prefix: number }
}

let cached: readonly TrainingCaseDefinition[] | undefined

export const deriveLllCases = (): readonly TrainingCaseDefinition[] => {
  if (cached) return cached
  const seen = new Map<string, string>()
  for (const corners of PERMUTATIONS) {
    for (const edges of PERMUTATIONS) {
      if (isOdd(digits(edges)) !== isOdd(digits(corners))) continue
      for (let twistCode = 0; twistCode < 27; twistCode += 1) {
        const firstTwists = [twistCode % 3, Math.floor(twistCode / 3) % 3, Math.floor(twistCode / 9)]
        const twists = [...firstTwists, (6 - firstTwists.reduce((sum, value) => sum + value, 0)) % 3]
        for (let flipCode = 0; flipCode < 8; flipCode += 1) {
          const firstFlips = [flipCode % 2, Math.floor(flipCode / 2) % 2, Math.floor(flipCode / 4)]
          const flips = [...firstFlips, firstFlips.reduce((sum, value) => sum + value, 0) % 2]
          const representative = `${corners}|${twists.join('')}|${edges}|${flips.join('')}`
          const signature = lllSignature(parseLllSignature(representative))
          if (signature === SKIP) continue
          const known = seen.get(signature)
          if (!known || representative < known) seen.set(signature, representative)
        }
      }
    }
  }

  const grouped = new Map<string, { signature: string; representative: string; groupId: string; prefix: string }[]>()
  for (const [signature, representative] of seen) {
    const { twists, flips } = parseLllSignature(representative)
    const family = familyOf(twists, flips)
    grouped.set(family.prefix, [...grouped.get(family.prefix) ?? [], { signature, representative, ...family }])
  }

  const prefixes = [...grouped.keys()].sort((left, right) => left === 'pll' ? 1 : right === 'pll' ? -1 : left.localeCompare(right))
  cached = prefixes.flatMap((prefix) => grouped.get(prefix)!
    .toSorted((left, right) => left.signature.localeCompare(right.signature))
    .map((item, index) => {
      const number = String(index + 1).padStart(2, '0')
      const label = item.groupId === 'PLL' ? 'PLL' : item.groupId.replace('OLL ', '')
      return {
        id: `1lll:${item.prefix}-${number}`, setId: LLL_SET_ID, kind: '1lll-last-layer' as const,
        name: `1LLL ${label}-${number}`,
        groupId: item.groupId, canonicalSignature: item.signature, representativeSignature: item.representative,
        isSkip: false, selectable: true, alternativeAlgorithmIds: [], reference: { kind: 'mathematical-definition' as const },
      }
    }))
  return cached
}

export const lllCaseCount = () => deriveLllCases().length
