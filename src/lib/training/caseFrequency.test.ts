// @vitest-environment node
import { expect, it } from 'vitest'
import { lastLayerChance } from './caseFrequency'
import { canonicalOllSignature } from './caseSignature'
import { enumerateOllOrientationStates, enumeratePllPermutationStates } from './caseSpace'
import { OLL_STANDARD_CASES, PLL_NAMED_CASES } from './catalog/standardCases'
import { loadCube3Model } from './cube3'
import { identifyPllCase } from './pllIdentity'

function counts(keys: readonly string[]) {
  const total = new Map<string, number>()
  for (const key of keys) total.set(key, (total.get(key) ?? 0) + 1)
  return total
}

it('gives every OLL and PLL case its share of all last-layer states', async () => {
  const model = await loadCube3Model()
  const oll = counts(enumerateOllOrientationStates(model).map(canonicalOllSignature))
  const pll = counts(enumeratePllPermutationStates(model).map(identifyPllCase))
  expect(Object.fromEntries(OLL_STANDARD_CASES.map((item) => [item.id, Math.round(lastLayerChance(item.id) * 216)])))
    .toEqual(Object.fromEntries(OLL_STANDARD_CASES.map((item) => [item.id, oll.get(item.canonicalSignature)])))
  expect(Object.fromEntries(PLL_NAMED_CASES.map((item) => [item.id, Math.round(lastLayerChance(item.id) * 288)])))
    .toEqual(Object.fromEntries(PLL_NAMED_CASES.map((item) => [item.id, pll.get(item.id as never)])))
})
