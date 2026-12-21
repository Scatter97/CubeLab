// @vitest-environment node
import { Alg } from 'cubing/alg'
import { puzzles } from 'cubing/puzzles'
import { describe, expect, it } from 'vitest'
import {
  FTO_FACES,
  FTO_STICKER_SLOTS,
  ftoNetForScramble,
  type FtoFace,
} from './ftoNet'
import { FTO_STICKER_LAYOUT } from './ftoNetLayout'

const SOLVED = FTO_STICKER_SLOTS.map((slot) => slot.face)

/** Applies the svg's `translate`/`scale`/`rotate` list to a point. */
function transform(point: [number, number], list: string): [number, number] {
  let [x, y] = point
  for (const [, name, args] of [...list.matchAll(/(\w+)\(([^)]*)\)/g)].reverse()) {
    const [a, b = 0] = args!.split(/[ ,]+/).map(Number) as [number, number?]
    if (name === 'translate') [x, y] = [x + a, y + b]
    else if (name === 'scale') [x, y] = [x * a, y * b]
    else {
      const angle = (a * Math.PI) / 180
      ;[x, y] = [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]
    }
  }
  return [x, y]
}

/**
 * cubing.js draws the same two-square layout, so its own diagram gives an
 * independent slot-to-piece map: element IDs name orbit, location, orientation.
 */
async function cubingSlots() {
  const svg = await puzzles.fto!.svg!()
  const stickers: { id: string; face: FtoFace; x: number; y: number }[] = []
  for (const group of svg.matchAll(/<g id="(\w+)" transform="([^"]*)"[^>]*>([\s\S]*?)<\/g>/g)) {
    for (const polygon of group[3]!.matchAll(/<polygon id="([^"]+)"([^>]*)>/g)) {
      const attributes = polygon[2]!
      const numbers = /points="([^"]*)"/.exec(attributes)![1]!.trim().split(/[ ,]+/).map(Number)
      const local: [number, number] = [
        (numbers[0]! + numbers[2]! + numbers[4]!) / 3,
        (numbers[1]! + numbers[3]! + numbers[5]!) / 3,
      ]
      const own = /transform="([^"]*)"/.exec(attributes)?.[1] ?? ''
      const [x, y] = transform(transform(local, own), group[2]!)
      stickers.push({ id: polygon[1]!, face: group[1] as FtoFace, x, y })
    }
  }
  return stickers
}

describe('ftoNetForScramble', () => {
  it('starts with nine stickers per face and rejects unsupported text', () => {
    expect(FTO_STICKER_SLOTS).toHaveLength(72)
    for (const text of ['', '  ', 'U Rw', 'BD', 'x', "U''", 'U3', 'R++']) {
      expect(ftoNetForScramble(text), text).toBeNull()
    }
  })

  it('treats three turns as the identity and 2 as the inverse', () => {
    for (const face of FTO_FACES) {
      expect(ftoNetForScramble(`${face} ${face} ${face}`)).toEqual(SOLVED)
      expect(ftoNetForScramble(`${face} ${face}'`)).toEqual(SOLVED)
      expect(ftoNetForScramble(`${face}2`)).toEqual(ftoNetForScramble(`${face}'`))
      expect(ftoNetForScramble(`${face}2'`)).toEqual(ftoNetForScramble(face))
      // 27 stickers move, but the nine on the turned face keep its colour.
      const changed = ftoNetForScramble(face)!.filter((color, index) => color !== SOLVED[index])
      expect(changed).toHaveLength(18)
    }
  })

  it('matches cubing.js sticker for sticker', async () => {
    const stickers = await cubingSlots()
    expect(stickers).toHaveLength(72)
    // Match each slot to the cubing.js sticker nearest its drawn position.
    const extent = (values: number[]) => [Math.min(...values), Math.max(...values)] as const
    const drawn = FTO_STICKER_LAYOUT.map((sticker) => sticker.center)
    const [[x0, x1], [y0, y1]] = [extent(drawn.map((p) => p[0])), extent(drawn.map((p) => p[1]))]
    const [[u0, u1], [v0, v1]] = [
      extent(stickers.map((s) => s.x)),
      extent(stickers.map((s) => s.y)),
    ]
    const ids = drawn.map(([x, y], index) => {
      const u = u0 + ((x - x0) / (x1 - x0)) * (u1 - u0)
      const v = v0 + ((y - y0) / (y1 - y0)) * (v1 - v0)
      const nearest = stickers.reduce((best, item) =>
        Math.hypot(item.x - u, item.y - v) < Math.hypot(best.x - u, best.y - v) ? item : best,
      )
      expect(nearest.face).toBe(FTO_STICKER_SLOTS[index]!.face)
      return nearest.id
    })
    expect(new Set(ids).size).toBe(72)
    const homeFace = new Map(stickers.map((sticker) => [sticker.id, sticker.face]))

    const kpuzzle = await puzzles.fto!.kpuzzle()
    const orbits = new Map(kpuzzle.definition.orbits.map((orbit) => [orbit.orbitName, orbit]))
    const expected = (scramble: string) => {
      const pattern = kpuzzle.defaultPattern().applyAlg(new Alg(scramble)).patternData
      return ids.map((id) => {
        const [, orbit, location, orientation] = /^(\w+)-l(\d+)-o(\d+)$/.exec(id)!
        const state = pattern[orbit!]!
        const count = orbits.get(orbit!)!.numOrientations
        const twist = (count - state.orientation[Number(location)]! + Number(orientation)) % count
        return homeFace.get(`${orbit}-l${state.pieces[Number(location)]}-o${twist}`)
      })
    }

    for (const face of FTO_FACES) {
      expect(ftoNetForScramble(face), face).toEqual(expected(face))
      expect(ftoNetForScramble(`${face}'`), `${face}'`).toEqual(expected(`${face}'`))
    }
    // Deterministic pseudo-random scrambles, so a failure is reproducible.
    let seed = 20261221
    const next = (limit: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor((seed / 2147483648) * limit)
    }
    for (let run = 0; run < 100; run += 1) {
      const scramble = Array.from(
        { length: 30 },
        () => `${FTO_FACES[next(8)]}${next(2) ? "'" : ''}`,
      ).join(' ')
      expect(ftoNetForScramble(scramble), scramble).toEqual(expected(scramble))
    }
  })
})
