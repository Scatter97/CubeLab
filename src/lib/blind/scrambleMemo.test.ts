import { describe, expect, it } from 'vitest'
import type { BlindSetup } from '../../types'
import { readCube } from './cube'
import { isOdd } from './memo'
import { bestMemo, checkTypedMemo, describeCheck, type PieceCheck } from './scrambleMemo'
import { BLIND_METHODS, blindSetupFor } from './setup'
import { pairsOf, wordFor } from './words'

const threeStyle = blindSetupFor(BLIND_METHODS[2]!)
const SCRAMBLE = "R U2 F' L D B2 U' R2 F D' L2 B U F2 Rw Uw'"
const BIG = "R U2 Fw' L D B2 Uw' R2 F Rw2 D' L2 Bw U F2 Rw Uw' B2 Lw D2 R'"
const say = (piece: 'corners' | 'edges', check: PieceCheck | undefined, setup = threeStyle) => describeCheck(piece, check!, setup)

describe('best memo', () => {
  it.each([[3, SCRAMBLE], [4, BIG], [5, BIG]] as const)('is right by its own check on size %i', (size, scramble) => {
    for (const method of BLIND_METHODS) {
      for (const hold of [{}, { top: 'D', front: 'R' }] as Partial<BlindSetup>[]) {
        const setup = { ...blindSetupFor(method), ...hold }
        const memo = bestMemo(scramble, size, setup)!
        const typed = Object.fromEntries(memo.pieces.map(({ piece, letters }) => [piece, letters]))
        const { pieces } = checkTypedMemo(scramble, size, setup, typed)!
        for (const { piece, letters } of memo.pieces) {
          if (letters) expect(pieces[piece], `${method.id} ${piece}`).toMatchObject({ result: 'right', extra: 0 })
        }
      }
    }
  })

  it('finds the hold a 4×4 memo was made for', () => {
    const memo = bestMemo(BIG, 4, threeStyle)!
    const typed = Object.fromEntries(memo.pieces.map(({ piece, letters }) => [piece, pairsOf(letters).join(' ')]))
    expect(checkTypedMemo(BIG, 4, threeStyle, typed)!.hold).toBe(memo.hold)
    const total = (hold: string) => bestMemo(`${BIG} ${hold}`, 4, threeStyle)!.pieces.reduce((sum, { letters }) => sum + letters.length, 0)
    // Turning the cube first cannot find a shorter one.
    expect(new Set(['', 'x', "y'", 'z2'].map(total)).size).toBe(1)
  })

  it('uses the lettering and the words of the person', () => {
    const letters = '1234567890ABCDEFGHIJKLMN'
    const own = { ...threeStyle, letters: { ...threeStyle.letters, corners: letters } }
    const memo = bestMemo(SCRAMBLE, 3, own)!
    expect([...memo.pieces[0]!.letters].every((letter) => letters.includes(letter))).toBe(true)
    expect(checkTypedMemo(SCRAMBLE, 3, own, { corners: memo.pieces[0]!.letters })!.pieces.corners).toMatchObject({ result: 'right' })
  })

  it('returns nothing for a scramble it cannot read', () => {
    expect(bestMemo('', 3, threeStyle)).toBeNull()
    expect(bestMemo('R++ D--', 3, threeStyle)).toBeNull()
    expect(checkTypedMemo('R U', 7, threeStyle, { corners: 'A' })).toBeNull()
  })
})

describe('typed memo', () => {
  const best = bestMemo(SCRAMBLE, 3, threeStyle)!
  const edges = best.pieces.find(({ piece }) => piece === 'edges')!.letters

  it('takes the words for the pairs', () => {
    const words = pairsOf(edges).map((pair) => (pair.length === 2 ? wordFor(pair, {}) : pair)).join(', ')
    const { pieces } = checkTypedMemo(SCRAMBLE, 3, threeStyle, { edges: words, corners: '  ' })!
    expect(pieces).toEqual({ edges: { result: 'right', extra: 0, letters: edges, swapped: false } })
    expect(say('edges', pieces.edges)).toBe('Right.')
  })

  it('explains what is wrong', () => {
    const check = (text: string) => say('edges', checkTypedMemo(SCRAMBLE, 3, threeStyle, { edges: text })!.pieces.edges)
    expect(check('AZ')).toBe('Z is not one of your letters.')
    expect(check(`${edges}${edges[0]}`)).toMatch(/^Letter \d+, [A-X]( in [A-X]{2})?, is one too many\. Everything is solved before it\.$/)
    expect(check(edges.slice(0, -1))).toBe(`Right so far, but 1 letter is missing. Next is ${edges.at(-1)}.`)
    // The last letter closes a cycle, so only one is right.
    const wrong = edges.at(-1) === 'A' ? 'E' : 'A'
    const typed = edges.slice(0, -1) + wrong
    const pair = typed.length % 2 ? '' : ` in ${pairsOf(typed).at(-1)}`
    expect(check(typed)).toBe(`Letter ${typed.length}, ${wrong}${pair}, is wrong. It should be ${edges.at(-1)}.`)
  })

  it('leaves the buffer out of the pieces that still have to be turned', () => {
    const m2 = blindSetupFor(BLIND_METHODS[1]!)
    const scramble = "F2 R2 F L' B' U2 F2 B' L2 R2 D L' F B L' B2 D' U2 R2 F"
    const whole = bestMemo(scramble, 3, m2)!.pieces[1]!.letters
    const answers = Array.from({ length: whole.length - 1 }, (_, index) => whole.slice(0, index) + whole.slice(index + 2))
      .map((text) => describeCheck('edges', checkTypedMemo(scramble, 3, m2, { edges: text })!.pieces.edges!, m2))
    expect(answers).toContain('Right so far. Still flipped in place: UB.')
  })

  it('finds the hold of a 4×4 memo with a wrong letter, or only its start', () => {
    const scramble = "B' Fw U2 Fw D L U D Fw D' Rw2 F Uw2 R2 D' R' U F2 Uw' F2 U' B2 D2 Rw U' Rw Rw' Uw Uw2 R2 R' L' Rw2 F Fw U2 B' L2 R' B'"
    const { hold } = bestMemo(scramble, 4, threeStyle)!
    const check = (corners: string) => checkTypedMemo(scramble, 4, threeStyle, { corners })!
    expect(hold).toBe("x' y'")
    expect(check('BWADLPRHS')).toMatchObject({ hold, pieces: { corners: { result: 'right' } } })
    expect(check('EWADLPRHS')).toMatchObject({ hold, pieces: { corners: { result: 'wrong', index: 0 } } })
    expect(check('BWAD')).toMatchObject({ hold, pieces: { corners: { result: 'unfinished' } } })
  })

  it('takes a right start in any hold of a 4×4', () => {
    const scramble = "Uw' B2 Uw' R' D B2 Uw2 D B R' F2 D' F D' Uw' R U2 D' L F U' L' R' U F D2 R2 D' F Uw B' D2 Rw' F2 L' Fw' Uw2 D Rw D2 R2 U B Uw'"
    const whole = 'FBUPRJWQADKMGSHNTIEALVLOXO'
    expect(checkTypedMemo(scramble, 4, threeStyle, { wings: whole })).toMatchObject({ hold: "x'", pieces: { wings: { result: 'right' } } })
    // Another hold needs fewer letters after these two, but they are wrong there.
    expect(checkTypedMemo(scramble, 4, threeStyle, { wings: whole.slice(0, 2) })).toMatchObject({ hold: "x'", pieces: { wings: { result: 'unfinished' } } })
  })

  it('reads words as words when one of them is wrong or only the first is typed', () => {
    const pochmann = blindSetupFor(BLIND_METHODS[0]!)
    const check = (scramble: string, piece: 'corners' | 'edges', text: string) =>
      say(piece, checkTypedMemo(scramble, 3, pochmann, { [piece]: text })!.pieces[piece], pochmann)
    const first = "D2 R B' L2 U L' R B F' U' L' U' L B2 R2 F L2 F B2 D' U' L2 D L' D Uw'"
    expect(check(first, 'edges', 'Clock')).toBe('Right so far, but 11 letters are missing. Next is R.')
    expect(check(first, 'edges', 'Clock')).toBe(check(first, 'edges', 'CL'))
    const second = "R' U' B' F2 L' F U' D' F B U R' D' R' D' F2 R U' R B R' L U R2 U' Fw Uw'"
    expect(check(second, 'corners', 'Wig, Velvet jacket, Xenon')).toBe('Letter 2, G in WG, is wrong. It should be F.')
    const big = "R2 D2 Uw' Fw2 B U2 B' D' F' R D2 B2 Rw' L' Uw' Fw' U B2 Rw L Uw' F U L' D F Uw2 Rw' U B2 U' R F R2 Uw' L' R B Uw L' Uw' D R2 B2"
    const inHold = (corners: string) => checkTypedMemo(big, 4, threeStyle, { corners })!
    expect(inHold('Laser, Tile, Bone, Sheep')).toEqual(inHold('LR TI BN SH'))
    expect(inHold('Laser, Tile, Bone, Sheep').hold).toBe('z y2')
  })

  it('finds the right pairs among many words that each stand for two', () => {
    const words = { FD: 'Daffodil', VG: 'Glove', UB: 'Bull', JA: 'Ajar', PH: 'Harp', WH: 'Hawk' }
    const scramble = "L2 D F2 L' U B' L2 U2 D R2 D' B' U R L2 U L2 R' U D B2 U2 D' U' F Rw' Uw'"
    const { pieces } = checkTypedMemo(scramble, 3, { ...threeStyle, words }, { edges: 'Daffodil, Glove, Bull, Ajar, Harp, Hawk' })!
    expect(pieces.edges).toMatchObject({ result: 'right', letters: 'DFVGBUJAPHWH' })
  })

  it('names the letter that broke the tracing, not a later one that would mend it', () => {
    const pochmann = blindSetupFor(BLIND_METHODS[0]!)
    const scramble = "D2 L2 D L' U' L' R' F U B2 D2 B2 D R' U L' R2 L2 U2 B U D B2 L2 B' Rw2 Uw'"
    const check = (edges: string) => say('edges', checkTypedMemo(scramble, 3, pochmann, { edges })!.pieces.edges, pochmann)
    expect(check('AD NI LR OP KD GX')).toBe('Right.')
    expect(check('XD NI LR OP KD GX')).toBe('Letter 1, X in XD, is wrong. It should be A.')
  })

  it('describes the rest', () => {
    const base = { letters: 'AB', swapped: false }
    expect(say('corners', { ...base, result: 'right', extra: 2 })).toBe('Right, but 2 letters longer than it has to be.')
    expect(say('corners', { ...base, result: 'turned', spots: [0, 2, 21] })).toBe('Right so far. Still twisted in place: UBL, DFR.')
    expect(say('edges', { ...base, result: 'turned', spots: [0] })).toBe('Right so far. Still flipped in place: UB.')
    expect(say('edges', { ...base, result: 'unfinished', left: 5, spots: [0, 1, 16] }))
      .toBe('Right so far, but 5 letters are missing. Next is any unsolved edge, such as A.')
    expect(describeCheck('xCenters', { ...base, result: 'wrong', index: 1, spots: [4, 5, 6] }, threeStyle))
      .toBe('Letter 2, B in AB, is wrong. It should be E, F or G.')
    expect(say('edges', { ...base, result: 'right', extra: 0, swapped: true }, { ...threeStyle, edgeSwap: 'UF-UR' }))
      .toBe('Right, with UF and UR swapped.')
  })

  it('takes an odd scramble with and without the swapped edges', () => {
    const swapping: BlindSetup = { ...threeStyle, edgeSwap: 'UF-UR' }
    const odd = `${SCRAMBLE} R`
    const isOddScramble = (scramble: string) => isOdd({ piece: 'corners', state: readCube(scramble, 3, 'U', 'F')![0]!.pieces.corners!, buffer: 2 })
    const scramble = isOddScramble(SCRAMBLE) ? SCRAMBLE : odd
    expect(isOddScramble(scramble)).toBe(true)
    const swapped = bestMemo(scramble, 3, swapping)!
    const plain = bestMemo(scramble, 3, threeStyle)!
    expect(swapped.swapped).toBe(true)
    expect(plain.swapped).toBe(false)
    expect(swapped.pieces[1]!.letters.length % 2).toBe(0)
    expect(plain.pieces[1]!.letters.length % 2).toBe(1)
    for (const [memo, expected] of [[swapped, true], [plain, false]] as const) {
      expect(checkTypedMemo(scramble, 3, swapping, { edges: memo.pieces[1]!.letters })!.pieces.edges)
        .toMatchObject({ result: 'right', swapped: expected })
    }
    // Without the setting, a swapped memo leaves two edges wrong.
    expect(checkTypedMemo(scramble, 3, threeStyle, { edges: swapped.pieces[1]!.letters })!.pieces.edges!.result).not.toBe('right')
  })
})
