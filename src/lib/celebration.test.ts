import { describe, expect, it } from 'vitest'
import { createCelebration, type Box } from './celebration'
import { CUBE_FACE_COLORS } from './cubeColors'
import { SeededRandom } from './seededRandom'

const FACES = Object.values(CUBE_FACE_COLORS)
const SOLVED = 'green'
const READOUT: Box = { left: 300, top: 170, right: 660, bottom: 480 }

interface Sticker extends Box { color: string }

/** What is on the panel at one moment. */
function at(time: number, { width = 956, height = 635, readout = READOUT, avoid = [] as Box[] } = {}) {
  const draw = createCelebration({
    width, height, readout, avoid, faces: FACES, solved: SOLVED, edge: 'black', random: new SeededRandom('stickers').random,
  })
  const stickers: Sticker[] = []
  const context = {
    fillStyle: '',
    beginPath: () => {}, fill: () => {}, stroke: () => {},
    roundRect(left: number, top: number, wide: number, high: number) {
      stickers.push({ left, top, right: left + wide, bottom: top + high, color: this.fillStyle })
    },
  }
  const more = draw(context as unknown as CanvasRenderingContext2D, time)
  return { stickers, more }
}

const colors = (stickers: readonly Sticker[]) => new Set(stickers.map(sticker => sticker.color))
const touches = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

describe('createCelebration', () => {
  it('scrambles the panel, solves it and leaves nothing behind in under three seconds', () => {
    expect(at(0).stickers).toEqual([])
    const scrambled = at(650)
    expect(colors(scrambled.stickers)).toEqual(new Set(FACES))
    const halfway = colors(at(1100).stickers)
    expect(halfway.has(SOLVED) && halfway.size > 1).toBe(true)
    const solved = at(1650)
    expect(colors(solved.stickers)).toEqual(new Set([SOLVED]))
    expect(solved.stickers).toHaveLength(scrambled.stickers.length)
    expect([scrambled.more, solved.more]).toEqual([true, true])
    expect(at(3000)).toEqual({ stickers: [], more: false })
  })

  it('starts at the time and spreads to the corners', () => {
    const { stickers } = at(200)
    const distance = ({ left, right, top, bottom }: Box) => Math.hypot((left + right) / 2 - 480, (top + bottom) / 2 - 325)
    expect(stickers.length).toBeGreaterThan(0)
    expect(Math.max(...stickers.map(distance))).toBeLessThan(Math.max(...at(650).stickers.map(distance)) - 50)
  })

  it('never covers the time or anything else that has to stay readable', () => {
    const scramble: Box = { left: 200, top: 0, right: 956, bottom: 90 }
    for (const time of [650, 1100, 1650, 1900]) {
      const { stickers } = at(time, { avoid: [scramble] })
      expect(stickers.length).toBeGreaterThan(0)
      expect(stickers.filter(sticker => touches(sticker, READOUT) || touches(sticker, scramble))).toEqual([])
    }
  })

  it('leaves the whole row free where only a strip would fit beside the time', () => {
    const readout: Box = { left: 24, top: 130, right: 354, bottom: 320 }
    const { stickers } = at(650, { width: 378, height: 472, readout })
    expect(stickers.filter(sticker => sticker.bottom > readout.top && sticker.top < readout.bottom)).toEqual([])
    expect(stickers.some(sticker => sticker.bottom < readout.top)).toBe(true)
    expect(stickers.some(sticker => sticker.top > readout.bottom)).toBe(true)
  })
})
