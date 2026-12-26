import { describe, expect, it } from 'vitest'
import { joinMultiScramble, splitMultiScramble } from './multiScramble'

describe('multi-cube scrambles', () => {
  const cubes = ["R U Fw'", 'L2 D Uw2', "B' R2"]

  it('numbers one cube per line and splits it back', () => {
    const text = joinMultiScramble(cubes)
    expect(text).toBe("1) R U Fw'\n2) L2 D Uw2\n3) B' R2")
    expect(splitMultiScramble(text)).toEqual(cubes)
  })

  it('splits pasted text without line breaks and csTimer literal breaks', () => {
    expect(splitMultiScramble("1) R U Fw' 2) L2 D Uw2 3) B' R2")).toEqual(cubes)
    expect(splitMultiScramble("1) R U Fw'\\n2) L2 D Uw2\\n3) B' R2")).toEqual(cubes)
  })

  it('treats text without numbers as one cube', () => {
    expect(splitMultiScramble(" R U F' ")).toEqual(["R U F'"])
  })
})

it('keeps positive Square-1 coordinates inside Mini Guildford', () => {
  const legs = ['Square-1 · (0, 3) / (1, 2) /', 'Clock · UR4+ DR3-']
  expect(splitMultiScramble(joinMultiScramble(legs))).toEqual(legs)
})
