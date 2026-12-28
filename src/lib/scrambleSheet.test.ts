import { expect, it } from 'vitest'
import { joinMultiScramble } from './multiScramble'
import { parseScrambles } from './scrambleList'
import { parseSheetCount, scrambleSheetText, SCRAMBLE_SHEET_MAX } from './scrambleSheet'

const A = "R U2 F' L2 D B2 R' U F2 L D2 B U' R2 F L' D' B2 U"
const B = "F2 D' L B U2 R' F L2 U' B2 D R F' U2 L' B D2 R2 F"

it('accepts whole counts up to the maximum', () => {
  expect(['1', ' 12 ', String(SCRAMBLE_SHEET_MAX)].map(parseSheetCount)).toEqual([1, 12, SCRAMBLE_SHEET_MAX])
  expect(['', '0', '-3', '1.5', '1e2', String(SCRAMBLE_SHEET_MAX + 1)].map(parseSheetCount)).toEqual(Array(6).fill(null))
})

it('writes a numbered list that the scramble box reads back', () => {
  const text = scrambleSheetText([A, B], '333')
  expect(text).toBe(`1. ${A}\n2. ${B}`)
  expect(parseScrambles(text, '333')).toEqual([A, B])
})

it('separates scrambles with several cubes by a blank line', () => {
  const cubes = joinMultiScramble([A, B])
  const text = scrambleSheetText([cubes, cubes], '333mbf')
  expect(text).toBe(`${cubes}\n\n${cubes}`)
  expect(parseScrambles(text, '333mbf')).toHaveLength(2)
})
