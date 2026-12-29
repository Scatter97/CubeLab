import { describe, expect, it } from 'vitest'
import { CUBE_FACES, cubeNetForScramble } from '../cubeNet'
import {
  HOLDS, PIECES_BY_SIZE, SPOTS, heldColors, isCenter, readCube, spotName, stickersOf, turnCube,
  type BlindPiece, type CubeReading,
} from './cube'
import {
  checkMemo, isOdd, lettersNeeded, nextSpots, shoot, shortestMemo, withSwappedEdges, type Tracing,
} from './memo'

/** Repeatable random numbers, so a failure can be run again. */
function randomFrom(seed: number) {
  let state = seed
  return (below: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff
    return (state >> 8) % below
  }
}

function randomScramble(size: number, random: (below: number) => number) {
  const moves = size === 3 ? ['U', 'L', 'F', 'R', 'B', 'D', 'Rw', 'Uw'] : ['U', 'L', 'F', 'R', 'B', 'D', 'Rw', 'Uw', 'Fw', 'Lw']
  return Array.from({ length: size === 3 ? 25 : 45 }, () => moves[random(moves.length)]! + ['', "'", '2'][random(3)]!).join(' ')
}

const read = (scramble: string, size = 3): CubeReading[] => readCube(scramble, size, 'U', 'F')!
const trace = (reading: CubeReading, piece: BlindPiece, buffer: number): Tracing =>
  ({ piece, state: reading.pieces[piece]!, buffer })
const spot = (piece: BlindPiece, name: string) =>
  Array.from({ length: SPOTS }, (_, index) => index).find((index) => spotName(piece, index) === name)!
const letters = (spots: readonly number[]) => spots.map((index) => String.fromCharCode(65 + index)).join('')

describe('spots', () => {
  it('follows the Speffz order', () => {
    const named = (piece: BlindPiece, text: string) => letters(text.split(' ').map((name) => spot(piece, name)))
    expect(named('corners', 'UBL UBR UFR UFL LUB LUF FUL RUF BUR DFL DBL')).toBe('ABCDEFIMQUX')
    expect(named('edges', 'UB UR UF UL LU FU FR RU BU DF DL')).toBe('ABCDEIJMQUX')
    // The first of the two wings beside a corner is the clockwise one.
    expect(named('wings', 'UBl URb UFr ULf FUl FDr DFl')).toBe('ABCDIKU')
    expect(named('xCenters', 'Ubl Ubr Ufr Ufl Dfl')).toBe('ABCDU')
    expect(named('tCenters', 'Ub Ur Uf Ul Df')).toBe('ABCDU')
  })

  it('lists the stickers of a piece in the same direction on every corner', () => {
    expect(letters(stickersOf('corners', 0))).toBe('AER')
    expect(letters(stickersOf('corners', 2))).toBe('CMJ')
    expect(letters(stickersOf('edges', 1))).toBe('BM')
    expect(stickersOf('wings', 5)).toEqual([5])
  })
})

describe('holding the cube', () => {
  it('turns a cube the way a scramble does', () => {
    for (const size of [3, 4, 5]) {
      const scramble = randomScramble(size, randomFrom(size))
      const net = cubeNetForScramble(scramble, size)!.faces
      for (const hold of HOLDS) {
        expect(turnCube(net, hold), hold).toEqual(cubeNetForScramble(`${scramble} ${hold}`, size)!.faces)
      }
    }
  })

  it('has every hold once', () => {
    const holds = CUBE_FACES.flatMap((top) => CUBE_FACES.map((front) => heldColors(top, front)))
    expect(holds.filter(Boolean)).toHaveLength(24)
    expect(new Set(holds.filter(Boolean).map((colors) => JSON.stringify(colors))).size).toBe(24)
    expect(heldColors('U', 'F')).toEqual({ U: 'U', L: 'L', F: 'F', R: 'R', B: 'B', D: 'D' })
    expect(heldColors('D', 'F')).toEqual({ U: 'D', L: 'R', F: 'F', R: 'L', B: 'B', D: 'U' })
    expect(heldColors('U', 'D')).toBeNull()
  })

  it('goes by the centers after a scramble that turns the whole cube', () => {
    const plain = read("R U F'")[0]!
    const turned = read("R U F' x y2")[0]!
    expect(turned.pieces).toEqual(plain.pieces)
    expect(turned.hold).not.toBe('')
    expect(plain.hold).toBe('')
  })

  it('offers a 4×4 in all 24 holds, one of them solved when the cube is', () => {
    const readings = read("U U'", 4)
    expect(readings).toHaveLength(24)
    const solved = readings.filter((reading) =>
      PIECES_BY_SIZE[4]!.every((piece) => lettersNeeded(trace(reading, piece, 0)) === 0))
    expect(solved.map((reading) => reading.hold)).toEqual([''])
  })

  it('refuses what is not a blindfolded cube', () => {
    expect(readCube('', 3, 'U', 'F')).toBeNull()
    expect(readCube('(1,0)/ (3,3)/', 3, 'U', 'F')).toBeNull()
    expect(readCube('R U', 2, 'U', 'F')).toBeNull()
    expect(readCube('R U', 6, 'U', 'F')).toBeNull()
    expect(readCube('R U', 3, 'U', 'U')).toBeNull()
  })
})

describe('tracing by hand', () => {
  it('traces a single R from UBL and UR', () => {
    const reading = read('R')[0]!
    // R takes UFR to UBR, UBR to DBR, DBR to DFR and DFR to UFR.
    const corners = trace(reading, 'corners', spot('corners', 'UBL'))
    expect(lettersNeeded(corners)).toBe(5)
    // The UR edge moved to BR: BR to DR, DR to FR, FR to UR.
    const edges = trace(reading, 'edges', spot('edges', 'UR'))
    expect(shortestMemo(edges).map((index) => spotName('edges', index))).toEqual(['FR', 'DR', 'BR'])
    // UBL is solved, so the person picks where to start. From UBR: its top sticker came from FUR.
    const memo = ['UBR', 'FUR', 'DFR', 'BDR', 'UBR'].map((name) => spot('corners', name))
    expect(checkMemo(corners, memo)).toEqual({ result: 'right', extra: 0 })
    expect(checkMemo(corners, memo.with(3, spot('corners', 'RDB')))).toEqual({ result: 'wrong', index: 3, spots: [memo[3]] })
  })

  it('counts two letters for a flipped edge and none for a solved cube', () => {
    const solved = Array.from({ length: SPOTS }, (_, index) => index)
    const flipped = [...solved]
    for (const name of ['UB', 'UF']) {
      const [one, other] = stickersOf('edges', spot('edges', name)) as [number, number]
      flipped[one] = other
      flipped[other] = one
    }
    expect(lettersNeeded({ piece: 'edges', state: solved, buffer: 2 })).toBe(0)
    expect(shortestMemo({ piece: 'edges', state: solved, buffer: 2 })).toEqual([])
    expect(lettersNeeded({ piece: 'edges', state: flipped, buffer: 2 })).toBe(2)
    expect(lettersNeeded({ piece: 'edges', state: flipped, buffer: 1 })).toBe(4)
  })
})

describe('shortest memo', () => {
  it.each([3, 4, 5])('solves random %i×%i scrambles from any buffer', (size) => {
    const random = randomFrom(size * 7)
    for (let round = 0; round < (size === 3 ? 40 : 6); round += 1) {
      const readings = read(randomScramble(size, random), size)
      expect(readings).toHaveLength(size === 4 ? 24 : 1)
      const reading = readings[random(readings.length)]!
      for (const piece of PIECES_BY_SIZE[size]!) {
        const start = trace(reading, piece, random(SPOTS))
        const memo = shortestMemo(start)
        expect(memo).toHaveLength(lettersNeeded(start))
        expect(checkMemo(start, memo)).toEqual({ result: 'right', extra: 0 })
        const end = memo.reduce(shoot, start)
        expect(end.state.every((home, index) => (isCenter(piece) ? home >> 2 === index >> 2 : home === index))).toBe(true)
      }
      if (size !== 4) {
        const corners = trace(reading, 'corners', 0)
        expect(isOdd(corners)).toBe(lettersNeeded(trace(reading, 'edges', 1)) % 2 === 1)
      }
    }
  })

  it('needs as few letters as a full search finds', () => {
    // Everything four corners can do, reached one letter at a time from the solved cube.
    const targets = ['UBR', 'UFR', 'UFL'].flatMap((name) => stickersOf('corners', spot('corners', name)))
    const solved: Tracing = { piece: 'corners', state: Array.from({ length: SPOTS }, (_, index) => index), buffer: 0 }
    const seen = new Map([[solved.state.join(), 0]])
    const queue = [solved]
    for (const tracing of queue) {
      const fewest = seen.get(tracing.state.join())!
      expect(lettersNeeded(tracing)).toBe(fewest)
      for (const target of targets) {
        const next = shoot(tracing, target)
        if (seen.has(next.state.join())) continue
        seen.set(next.state.join(), fewest + 1)
        queue.push(next)
      }
    }
    expect(seen.size).toBe(24 * 27)
  })

  it('needs as few center letters as a full search finds', () => {
    const random = randomFrom(11)
    const solved = Array.from({ length: SPOTS }, (_, index) => (index >> 2) * 4)
    for (let round = 0; round < 10; round += 1) {
      const state = [...solved]
      for (let swap = 0; swap < 2; swap += 1) {
        const [a, b] = [random(12), random(12)]
        ;[state[a], state[b]] = [state[b]!, state[a]!]
      }
      const start: Tracing = { piece: 'xCenters', state, buffer: 0 }
      let level = [start]
      let fewest = 0
      const seen = new Set([start.state.join()])
      while (!level.some((tracing) => tracing.state.join() === solved.join())) {
        fewest += 1
        level = level.flatMap((tracing) => Array.from({ length: 12 }, (_, target) => shoot(tracing, target)).filter((next) => {
          if (seen.has(next.state.join())) return false
          seen.add(next.state.join())
          return true
        }))
      }
      expect(lettersNeeded(start)).toBe(fewest)
      expect(checkMemo(start, shortestMemo(start))).toEqual({ result: 'right', extra: 0 })
    }
  })

  it('takes the cheapest pairs without adding letters', () => {
    const random = randomFrom(5)
    const cost = (first: number, second: number) => (first * 7 + second * 13) % 10
    const total = (memo: number[]) => memo.reduce((sum, second, index) =>
      index % 2 === 1 ? sum + cost(memo[index - 1]!, second) : sum, 0)
    let cheaper = 0
    for (let round = 0; round < 30; round += 1) {
      const start = trace(read(randomScramble(3, random))[0]!, 'edges', 2)
      const plain = shortestMemo(start)
      const picked = shortestMemo(start, cost)
      expect(picked).toHaveLength(plain.length)
      expect(checkMemo(start, picked).result).toBe('right')
      expect(total(picked)).toBeLessThanOrEqual(total(plain))
      if (total(picked) < total(plain)) cheaper += 1
    }
    expect(cheaper).toBeGreaterThan(0)
  })
})

describe('checking a memo', () => {
  const start = trace(read("R U2 F' L D B2 U' R2 F D' L2 B U F2")[0]!, 'edges', spot('edges', 'UF'))
  const memo = shortestMemo(start)

  it('names the first wrong letter and what belongs there', () => {
    const forced = memo.findIndex((_, index) => index > 1 && nextSpots(memo.slice(0, index).reduce(shoot, start)).length === 1)
    const altered = [...memo]
    altered[forced] = (memo[forced]! + 1) % SPOTS === start.buffer ? (memo[forced]! + 2) % SPOTS : (memo[forced]! + 1) % SPOTS
    expect(checkMemo(start, altered)).toEqual({ result: 'wrong', index: forced, spots: [memo[forced]] })
  })

  it('takes a cycle that was left early for another one', () => {
    const random = randomFrom(11)
    let early = 0
    for (let round = 0; round < 60; round += 1) {
      const edges = trace(read(randomScramble(3, random))[0]!, 'edges', 2)
      const others = shortestMemo(edges)
      for (let at = 1; at < others.length - 3; at += 1) {
        const before = others.slice(0, at).reduce(shoot, edges)
        // The first letter that goes to another unsolved cycle instead of where the piece belongs.
        const other = Array.from({ length: SPOTS }, (_, index) => index).find((index) =>
          !nextSpots(before).includes(index) && !stickersOf('edges', 2).includes(index)
          && lettersNeeded(shoot(before, index)) === lettersNeeded(before) - 1)
        if (other === undefined) continue
        const rest = shortestMemo(shoot(before, other))
        const whole = [...others.slice(0, at), other, ...rest]
        expect(checkMemo(edges, whole)).toEqual({ result: 'right', extra: 0 })
        if (rest.length < 2) continue
        early += 1
        expect(checkMemo(edges, whole.slice(0, -1))).toMatchObject({ left: 1 })
        break
      }
    }
    expect(early).toBeGreaterThan(5)
  })

  it('says when letters are missing at the end', () => {
    const check = checkMemo(start, memo.slice(0, -2))
    expect(check).toMatchObject({ result: 'unfinished', left: 2, spots: [memo.at(-2)] })
    expect(checkMemo(start, [])).toMatchObject({ result: 'unfinished', left: memo.length })
  })

  it('refuses letters after everything is solved, and the buffer itself', () => {
    expect(checkMemo(start, [...memo, memo[0]!])).toEqual({ result: 'wrong', index: memo.length, spots: [] })
    expect(checkMemo(start, [...memo, start.buffer])).toEqual({ result: 'wrong', index: memo.length, spots: [] })
  })

  it('accepts a longer memo that still solves everything', () => {
    // Another sticker of the first piece turns the wrong way and has to be put right.
    const detour = stickersOf('edges', memo[0]!)[1]!
    const longer = [detour, ...shortestMemo(shoot(start, detour))]
    expect(longer.length).toBeGreaterThan(memo.length)
    expect(checkMemo(start, longer)).toEqual({ result: 'right', extra: longer.length - memo.length })
  })

  it('tells pieces that only need turning from a mistake', () => {
    const state = Array.from({ length: SPOTS }, (_, index) => index)
    const [one, other] = stickersOf('edges', spot('edges', 'UB')) as [number, number]
    const [first, second] = stickersOf('edges', spot('edges', 'DF')) as [number, number]
    ;[state[one], state[other], state[first], state[second]] = [other, one, second, first]
    const flipped: Tracing = { piece: 'edges', state, buffer: spot('edges', 'UF') }
    expect(checkMemo(flipped, [])).toEqual({ result: 'turned', spots: [one, first].map((index) => Math.min(...stickersOf('edges', index))) })
    // The right piece named by its other sticker is a mistake, not a flip to do later.
    const edges = trace(read('R')[0]!, 'edges', spot('edges', 'UR'))
    const last = stickersOf('edges', spot('edges', 'BR'))[1]!
    expect(checkMemo(edges, [spot('edges', 'FR'), spot('edges', 'DR'), last])).toMatchObject({ result: 'wrong', index: 2 })
  })

  it('traces odd scrambles with two edges left swapped', () => {
    const edges = trace(read('R')[0]!, 'edges', spot('edges', 'UF'))
    const swapped = withSwappedEdges(edges, 'UF-UR')
    // An odd swap fewer or more, so the edges are even now.
    expect(lettersNeeded(edges) % 2).toBe(1)
    expect(lettersNeeded(swapped) % 2).toBe(0)
    expect(withSwappedEdges(swapped, 'UF-UR')).toEqual(edges)
  })
})
