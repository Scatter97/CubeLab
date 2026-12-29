/**
 * The celebration after a personal best: confetti like cube stickers, small
 * cubes, and one firework for each solve in the result. It only moves and draws
 * things. The page gives it a canvas, the time that passed and the colors.
 */

import type { CubeFace } from './cubeNet'

interface Options {
  width: number
  height: number
  /** The middle of the time that was a best. The first burst comes from there. */
  origin: Point
  /** Solves in each new best: 1, 5 or 12. */
  sizes: readonly number[]
  /** Sticker colors, for the confetti and the small cubes. */
  faces: Readonly<Record<CubeFace, string>>
  /** Layers of the small cubes. */
  layers: number
  random?: () => number
}

type Vector = readonly [number, number, number]

interface Point { x: number; y: number }
interface Moving extends Point { vx: number; vy: number; age: number; life: number }
interface Paper extends Moving { width: number; height: number; color: string; angle: number; spin: number; turn: number; turning: number }
interface Cube extends Moving { half: number; turn: Vector; turning: Vector }
interface Spark extends Moving { color: string }
interface Rocket extends Point { from: number; at: number; rise: number; color: string }

const DARK = '#15181d'
const EDGE = 'rgba(0, 0, 0, 0.4)'
/** The new-best gold of the label, for the flash and some of the sparks. */
const GOLD = '255, 190, 60'
const FADE = 0.7
const LIGHT: Vector = [-0.4, -0.65, 0.65]

/** Each face's outward direction and the directions of its rows and columns. */
const FACES: readonly (readonly [CubeFace, Vector, Vector, Vector])[] = [
  ['U', [0, -1, 0], [1, 0, 0], [0, 0, 1]],
  ['D', [0, 1, 0], [1, 0, 0], [0, 0, 1]],
  ['F', [0, 0, 1], [1, 0, 0], [0, 1, 0]],
  ['B', [0, 0, -1], [1, 0, 0], [0, 1, 0]],
  ['R', [1, 0, 0], [0, 0, 1], [0, 1, 0]],
  ['L', [-1, 0, 0], [0, 0, 1], [0, 1, 0]],
]

function rotate([x, y, z]: Vector, [a, b, c]: Vector): Vector {
  const y1 = y * Math.cos(a) - z * Math.sin(a)
  const z1 = y * Math.sin(a) + z * Math.cos(a)
  const x2 = x * Math.cos(b) + z1 * Math.sin(b)
  const z2 = z1 * Math.cos(b) - x * Math.sin(b)
  return [x2 * Math.cos(c) - y1 * Math.sin(c), x2 * Math.sin(c) + y1 * Math.cos(c), z2]
}

const fading = ({ age, life }: Moving) => Math.min(1, Math.max(0, (life - age) / FADE))

export function createCelebration({ width, height, origin, sizes, faces, layers, random = Math.random }: Options) {
  const colors = Object.values(faces)
  // More would be too small to see.
  const rows = Math.min(7, layers)
  // Phones get smaller pieces, and fewer of them.
  const unit = Math.min(1.25, Math.max(0.6, Math.min(width, height) / 850))
  const amount = Math.min(1.2, Math.max(0.5, (width * height) / 1_300_000))
  const between = (low: number, high: number) => low + (high - low) * random()
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)]!

  /** When each burst of confetti starts, one for each kind. */
  const volleys = sizes.map((_, index) => 0.05 + index * 0.75)
  const shower = 1.6 + volleys.length * 0.5
  const count = sizes.reduce((sum, size) => sum + size, 0)
  const lastRocket = 0.25 + Math.min(4, (count - 1) * 0.28)
  const rockets: Rocket[] = Array.from({ length: count }, (_, index) => {
    const x = width * between(0.1, 0.9)
    return {
      x,
      from: x + between(-90, 90) * unit,
      y: height * between(0.1, 0.42),
      at: count === 1 ? 0.25 : 0.25 + (lastRocket - 0.25) * (index / (count - 1)),
      rise: between(0.55, 0.8),
      color: pick(colors),
    }
  })
  /** Seconds until everything has faded. */
  const length = Math.max(shower + 2.6, lastRocket + 2.2)

  let papers: Paper[] = []
  let cubes: Cube[] = []
  let sparks: Spark[] = []
  let time = 0
  let due = 0

  function paper(x: number, y: number, angle: number, speed: number) {
    const size = between(9, 15) * unit
    const strip = random() < 0.2
    papers.push({
      x, y,
      vx: Math.cos(angle) * speed * unit,
      vy: Math.sin(angle) * speed * unit,
      age: 0,
      life: length - time,
      width: strip ? size * 0.45 : size,
      height: strip ? size * 1.9 : size,
      color: pick(colors),
      angle: between(0, 2 * Math.PI),
      spin: between(-3, 3),
      turn: between(0, 2 * Math.PI),
      turning: between(4, 11) * (random() < 0.5 ? -1 : 1),
    })
  }

  function fire() {
    for (let index = 0; index < 34 * amount; index += 1) {
      paper(-10, height, between(-1.4, -0.75), between(900, 2500))
      paper(width + 10, height, Math.PI - between(-1.4, -0.75), between(900, 2500))
    }
    for (let index = 0; index < 44 * amount; index += 1) {
      paper(origin.x, origin.y, between(0, 2 * Math.PI), between(300, 1500))
    }
    for (let index = 0; index < 4; index += 1) {
      cubes.push({
        x: origin.x, y: origin.y,
        vx: between(140, 560) * unit * (index % 2 ? 1 : -1),
        vy: between(-1150, -650) * unit,
        age: 0,
        life: Math.min(length - time, between(3, 3.8)),
        half: between(12, 21) * unit,
        turn: [between(0, 6), between(0, 6), between(0, 6)],
        turning: [between(-5, 5), between(-5, 5), between(-3, 3)],
      })
    }
  }

  function explode({ x, y, color }: Rocket) {
    const total = Math.round(26 + 14 * amount)
    const gold = random() < 0.5
    for (let index = 0; index < total; index += 1) {
      const angle = (index / total) * 2 * Math.PI + between(-0.08, 0.08)
      // Most sparks fly in a ring, as from a real shell, and some fill it.
      const speed = (index % 3 ? between(400, 480) : between(120, 380)) * unit
      sparks.push({
        x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        age: 0, life: between(0.8, 1.3), color: gold && index % 2 ? `rgb(${GOLD})` : color,
      })
    }
  }

  /** `slowing` is how much of its speed air takes from it. Paper sinks at a steady pace, cubes and sparks fall. */
  function move(item: Moving, seconds: number, slowing: number, sink: number) {
    const kept = Math.exp(-slowing * seconds)
    item.vx *= kept
    item.vy = sink + (item.vy - sink) * kept
    item.x += item.vx * seconds
    item.y += item.vy * seconds
    item.age += seconds
  }

  const lasts = (item: Moving) => item.age < item.life && item.y < height + 60 * unit

  function step(milliseconds: number): boolean {
    const seconds = milliseconds / 1000
    const before = time
    time += seconds
    const reached = (at: number) => before < at && time >= at
    for (const at of volleys) if (reached(at)) fire()
    for (const rocket of rockets) if (reached(rocket.at + rocket.rise)) explode(rocket)
    if (time > 0.3 && time < shower) {
      due += seconds * 46 * amount * volleys.length ** 0.5
      for (; due >= 1; due -= 1) paper(width * random(), -15 * unit, Math.PI / 2, between(250, 420))
    }

    for (const item of papers) {
      move(item, seconds, 2.4, 330 * unit)
      item.x += Math.sin(item.turn * 0.5) * 26 * unit * seconds
      item.angle += item.spin * seconds
      item.turn += item.turning * seconds
    }
    for (const item of cubes) {
      move(item, seconds, 0.5, 3200 * unit)
      const [a, b, c] = item.turning
      item.turn = [item.turn[0] + a * seconds, item.turn[1] + b * seconds, item.turn[2] + c * seconds]
      const floor = height - item.half * 1.2
      if (item.y > floor && item.vy > 0) {
        item.y = floor
        item.vy *= -0.5
        item.turning = [a * 0.7, b * 0.7, c * 0.7]
      }
    }
    for (const item of sparks) move(item, seconds, 2.3, 120 * unit)
    papers = papers.filter(lasts)
    cubes = cubes.filter(lasts)
    sparks = sparks.filter(lasts)
    return time < length
  }

  function drawFlash(context: CanvasRenderingContext2D) {
    for (const at of volleys) {
      const part = (time - at) / 0.7
      if (part <= 0 || part >= 1) continue
      const radius = (80 + 420 * Math.sqrt(part)) * unit
      const glow = context.createRadialGradient(origin.x, origin.y, 0, origin.x, origin.y, radius)
      glow.addColorStop(0, `rgba(${GOLD}, ${0.5 * (1 - part)})`)
      glow.addColorStop(1, `rgba(${GOLD}, 0)`)
      context.fillStyle = glow
      context.beginPath()
      context.arc(origin.x, origin.y, radius, 0, 2 * Math.PI)
      context.fill()
    }
  }

  /** A thin dark edge keeps yellow and white visible on a light page. */
  function drawStreak(context: CanvasRenderingContext2D, color: string, thickness: number, from: Point, to: Point) {
    context.beginPath()
    context.moveTo(from.x, from.y)
    context.lineTo(to.x, to.y)
    context.strokeStyle = EDGE
    context.lineWidth = thickness + unit
    context.stroke()
    context.strokeStyle = color
    context.lineWidth = thickness
    context.stroke()
  }

  function drawFireworks(context: CanvasRenderingContext2D) {
    context.lineCap = 'round'
    for (const { from, x, y, at, rise, color } of rockets) {
      const part = (time - at) / rise
      if (part <= 0 || part >= 1) continue
      const place = (value: number) => {
        const eased = 1 - (1 - Math.max(0, value)) ** 2
        return { x: from + (x - from) * eased, y: height + (y - height) * eased }
      }
      drawStreak(context, color, 3 * unit, place(part - 0.1), place(part))
    }
    for (const spark of sparks) {
      const { x, y, vx, vy, age, life, color } = spark
      context.globalAlpha = (1 - age / life) ** 0.7
      drawStreak(context, color, 2.4 * unit, { x: x - vx * 0.05, y: y - vy * 0.05 }, spark)
    }
  }

  function drawPaper(context: CanvasRenderingContext2D, item: Paper) {
    const { width: wide, height: high } = item
    const side = Math.cos(item.turn)
    context.save()
    context.globalAlpha = fading(item)
    context.translate(item.x, item.y)
    context.rotate(item.angle)
    context.scale(1, side)
    context.fillStyle = item.color
    context.fillRect(-wide / 2, -high / 2, wide, high)
    if (side < 0) {
      context.fillStyle = 'rgba(0, 0, 0, 0.25)'
      context.fillRect(-wide / 2, -high / 2, wide, high)
    }
    context.strokeRect(-wide / 2, -high / 2, wide, high)
    context.restore()
  }

  function drawCube(context: CanvasRenderingContext2D, item: Cube) {
    const { half, x, y } = item
    context.globalAlpha = fading(item)
    for (const [face, out, across, down] of FACES) {
      const normal = rotate(out, item.turn)
      if (normal[2] <= 0) continue
      const u = rotate(across, item.turn)
      const v = rotate(down, item.turn)
      const quad = (a: number, b: number, size: number) => {
        for (const [corner, [i, j]] of [[-1, -1], [1, -1], [1, 1], [-1, 1]].entries()) {
          const s = (a + i! * size) * half
          const t = (b + j! * size) * half
          context[corner ? 'lineTo' : 'moveTo'](
            x + normal[0] * half + u[0] * s + v[0] * t,
            y + normal[1] * half + u[1] * s + v[1] * t,
          )
        }
        context.closePath()
      }
      context.beginPath()
      quad(0, 0, 1)
      context.fillStyle = DARK
      context.fill()
      context.beginPath()
      for (let row = 0; row < rows; row += 1) {
        for (let column = 0; column < rows; column += 1) {
          quad((2 * column + 1) / rows - 1, (2 * row + 1) / rows - 1, 0.84 / rows)
        }
      }
      context.fillStyle = faces[face]
      context.fill()
      const lit = normal[0] * LIGHT[0] + normal[1] * LIGHT[1] + normal[2] * LIGHT[2]
      context.beginPath()
      quad(0, 0, 1)
      context.fillStyle = `rgba(0, 0, 0, ${Math.max(0, 0.45 * (1 - lit))})`
      context.fill()
    }
  }

  function draw(context: CanvasRenderingContext2D) {
    context.save()
    drawFlash(context)
    drawFireworks(context)
    context.strokeStyle = EDGE
    context.lineWidth = unit
    for (const item of papers) drawPaper(context, item)
    for (const item of cubes) drawCube(context, item)
    context.restore()
  }

  return { step, draw }
}
