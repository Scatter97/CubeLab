import { describe, expect, it } from 'vitest'
import { createCelebration } from './celebration'
import { CUBE_FACE_COLORS } from './cubeColors'
import { SeededRandom } from './seededRandom'

const FRAME = 1000 / 60

interface Mark { name: string; values: number[]; color: unknown; line: number; alpha: number }

/** A canvas that writes down what is drawn on it. */
function recorder() {
  const marks: Mark[] = []
  const state: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1 }
  const context = new Proxy(state, {
    get: (target, name: string) => name in target ? target[name] : (...values: number[]) => {
      marks.push({ name, values, color: name === 'fillRect' ? target.fillStyle : target.strokeStyle,
        line: target.lineWidth as number, alpha: target.globalAlpha as number })
      return name === 'createRadialGradient' ? { addColorStop: () => {} } : undefined
    },
  })
  return { context: context as unknown as CanvasRenderingContext2D, marks }
}

/** Plays it to the end and returns what every fourth frame drew, and the last one. */
function play(sizes: number[], { width = 1440, height = 900, layers = 3, frame = FRAME } = {}) {
  const celebration = createCelebration({
    width, height, sizes, layers,
    origin: { x: width / 2, y: height / 2 },
    faces: CUBE_FACE_COLORS,
    random: new SeededRandom('confetti').random,
  })
  const frames: Mark[][] = []
  let steps = 0
  for (let more = true; more; steps += 1) {
    more = celebration.step(frame)
    if (steps > 1000) throw new Error('It never ends')
    if (more && steps % 4) continue
    const { context, marks } = recorder()
    celebration.draw(context)
    frames.push(marks.filter(({ name }) => name !== 'save' && name !== 'restore'))
  }
  return { frames, seconds: steps * frame / 1000 }
}

const count = (marks: readonly Mark[], name: string) => marks.filter(mark => mark.name === name).length
const most = (frames: readonly Mark[][], name: string) => Math.max(...frames.map(marks => count(marks, name)))

describe('createCelebration', () => {
  it('ends by itself after a few seconds, and leaves nothing behind', () => {
    const one = play([1])
    const all = play([1, 5, 12])
    expect(one.seconds).toBeGreaterThan(3)
    expect(one.seconds).toBeLessThan(all.seconds)
    expect(all.seconds).toBeLessThan(7)
    for (const { frames } of [one, all]) {
      expect(frames[15]!.some(mark => mark.alpha > 0.9)).toBe(true)
      expect(frames.at(-1)!.every(mark => mark.alpha < 0.05)).toBe(true)
    }
  })

  it('draws only real numbers, also after slow frames', () => {
    for (const frame of [FRAME, 100]) {
      const { frames } = play([1, 5, 12], { frame })
      expect(frames.flat().filter(mark => ![...mark.values, mark.alpha].every(Number.isFinite))).toEqual([])
    }
    expect(play([5], { frame: 100 }).seconds).toBeCloseTo(play([5]).seconds, 0)
  })

  it('sends up one firework for each solve in the results', () => {
    const height = 900
    const fireworks = (sizes: number[]) => {
      // A rocket flies on one line, so its line meets the bottom edge at the same place in every frame.
      const starts = new Set<number>()
      for (const marks of play(sizes, { height }).frames) {
        marks.forEach(({ name, line, color }, index) => {
          if (name !== 'stroke' || color === 'rgba(0, 0, 0, 0.4)' || Math.abs(line - 3 * height / 850) > 0.001) return
          const [x1, y1] = marks[index - 3]!.values as [number, number]
          const [x2, y2] = marks[index - 2]!.values as [number, number]
          starts.add(Math.round(x1 + (x2 - x1) * (height - y1) / (y2 - y1)))
        })
      }
      return starts.size
    }
    expect(fireworks([1])).toBe(1)
    expect(fireworks([5])).toBe(5)
    expect(fireworks([1, 5, 12])).toBe(18)
  })

  it('celebrates more for more kinds, and less on a phone', () => {
    const pieces = (sizes: number[], options = {}) => most(play(sizes, options).frames, 'strokeRect')
    expect(pieces([1, 5, 12])).toBeGreaterThan(pieces([1]) * 1.3)
    expect(pieces([1], { width: 390, height: 844 })).toBeLessThan(pieces([1]) * 0.7)
  })

  it('uses the sticker colors of the cube', () => {
    const colors = new Set(play([12]).frames.flat().filter(mark => mark.name === 'fillRect').map(mark => mark.color))
    expect(colors).toEqual(new Set([...Object.values(CUBE_FACE_COLORS), 'rgba(0, 0, 0, 0.25)']))
  })

  it('keeps the small cubes of a very large puzzle simple', () => {
    const { frames } = play([1], { layers: 25 })
    expect(most(frames, 'closePath')).toBe(most(play([1], { layers: 7 }).frames, 'closePath'))
    expect(most(frames, 'closePath')).toBeGreaterThan(most(play([1], { layers: 3 }).frames, 'closePath'))
  })
})
