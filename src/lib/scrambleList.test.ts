import { describe, expect, it } from 'vitest'
import { parseScrambles, SCRAMBLE_LIST_LIMIT } from './scrambleList'

const A = "R U2 F' L2 D B2 R' U F2 L D2 B U' R2 F L' D' B2 U"
const B = "F2 D' L B U2 R' F L2 U' B2 D R F' U2 L' B D2 R2 F"

describe('parseScrambles', () => {
  it('takes one scramble from each line and drops numbers and blank lines', () => {
    expect(parseScrambles(`${A}\n${B}`, '333')).toEqual([A, B])
    expect(parseScrambles(`1. ${A}\r\n2) ${B}\r\n\r\n#3: ${A}\n`, '333')).toEqual([A, B, A])
  })

  it('joins a single scramble that was wrapped', () => {
    expect(parseScrambles("  R U  R'\nU'  ", '333')).toEqual(["R U R' U'"])
    const long = Array.from({ length: 100 }, (_, index) => index % 2 ? 'Rw' : 'U2')
    const wrapped = [long.slice(0, 50), long.slice(50)].map((moves) => moves.join(' ')).join('\n')
    expect(parseScrambles(wrapped, '777')).toEqual([long.join(' ')])
    // Megaminx scrambles are printed on seven lines.
    const minx = Array.from({ length: 7 }, () => "R++ D-- R++ D++ R-- D-- R++ D++ R-- D-- U'")
    expect(parseScrambles(minx.join('\n'), 'minx')).toEqual([minx.join(' ')])
    expect(parseScrambles(`${minx.join('\n')}\n\n${minx.join('\n')}`, 'minx')).toEqual([minx.join(' '), minx.join(' ')])
  })

  it('continues a numbered scramble on the lines below it', () => {
    expect(parseScrambles("1. R U F\n   D2 L\n2. F2 B", '555')).toEqual(['R U F D2 L', 'F2 B'])
  })

  it('keeps Square-1 pairs and short practice scrambles', () => {
    const square = '(1, 0)/ (3, 3)/ (0, 3)/ (-1, 2)/ (4, -3)/ (3, 0)/ (-3, 1)/ (0, 2)/ (5, 0)/'
    expect(parseScrambles(`${square}\n${square}`, 'sq1')).toEqual([square, square])
  })

  it('separates scrambles with several cubes at blank lines', () => {
    const cubes = `1) ${A}\n2) ${B}`
    const joined = `1) ${A} 2) ${B}`
    expect(parseScrambles(cubes, '333mbf')).toEqual([joined])
    expect(parseScrambles(`${cubes}\n\n${cubes}`, '333mbf')).toEqual([joined, joined])
  })

  it('returns nothing for blank text and stops at the limit', () => {
    expect(parseScrambles(' \n \n', '333')).toEqual([])
    expect(parseScrambles(Array(SCRAMBLE_LIST_LIMIT + 5).fill(A).join('\n'), '333')).toHaveLength(SCRAMBLE_LIST_LIMIT)
  })
})
