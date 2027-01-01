import { describe, expect, it } from 'vitest'
import { createCelebration, type Box } from './celebration'
import { CUBE_FACE_COLORS } from './cubeColors'
import { SeededRandom } from './seededRandom'

const FACES = Object.values(CUBE_FACE_COLORS)
const SOLVED = 'green'
const TIME = { x: 480, y: 325 }

interface Sticker extends Box { color: string }

/** What is on the panel at one moment. */
function at(time: number, { width = 956, height = 635, from = TIME, avoid = [] as Box[] } = {}) {
  const draw = createCelebration({
    width, height, from, avoid, faces: FACES, solved: SOLVED, edge: 'black', random: new SeededRandom('stickers').random,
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
    const distance = ({ left, right, top, bottom }: Box) => Math.hypot((left + right) / 2 - TIME.x, (top + bottom) / 2 - TIME.y)
    expect(stickers.length).toBeGreaterThan(0)
    expect(Math.max(...stickers.map(distance))).toBeLessThan(Math.max(...at(650).stickers.map(distance)) - 50)
  })

  it('runs behind the time but not behind what has to stay free', () => {
    const scramble: Box = { left: 200, top: 0, right: 956, bottom: 90 }
    const time: Box = { left: TIME.x - 20, top: TIME.y - 20, right: TIME.x + 20, bottom: TIME.y + 20 }
    for (const moment of [650, 1100, 1650]) {
      const { stickers } = at(moment, { avoid: [scramble] })
      expect(stickers.some(sticker => touches(sticker, time))).toBe(true)
      expect(stickers.filter(sticker => touches(sticker, scramble))).toEqual([])
    }
  })

  it('leaves no hole in the panel', () => {
    for (const size of [{ width: 956, height: 635 }, { width: 378, height: 472 }, { width: 590, height: 276 }]) {
      const { stickers } = at(650, { ...size, from: { x: size.width / 2, y: size.height * 0.45 } })
      for (let x = 20; x < size.width; x += 40) for (let y = 20; y < size.height; y += 40) {
        // Two stickers are never further apart than a few pixels.
        expect(stickers.some(sticker => touches(sticker, { left: x - 6, right: x + 6, top: y - 6, bottom: y + 6 }))).toBe(true)
      }
    }
  })
})
