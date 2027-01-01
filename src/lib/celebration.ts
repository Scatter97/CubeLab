/**
 * The celebration after a personal best: the timer panel fills with scrambled
 * stickers, they flip to one color as on a solved cube, and then they are gone.
 * It only places and draws things. The page gives it a canvas and the time.
 */

export interface Box { left: number; top: number; right: number; bottom: number }

interface Options {
  width: number
  height: number
  /** The time with everything around it. The stickers start here and leave it free. */
  readout: Box
  /** Other things on the panel that stay readable. */
  avoid?: readonly Box[]
  /** The sticker colors of the scrambled cube. */
  faces: readonly string[]
  /** The color of the solved one. */
  solved: string
  edge: string
  random?: () => number
}

/** All times in milliseconds. */
const SPREAD = 380
const GROW = 180
const SOLVE = 700
const SWEEP = 620
const FLIP = 190
const CLEAR = 1750
const SHRINK = 200
const LENGTH = CLEAR + SPREAD + SHRINK

const MARGIN = 14
const part = (value: number) => Math.min(1, Math.max(0, value))
const slowing = (value: number) => 1 - (1 - part(value)) ** 3

export function createCelebration({ width, height, readout, avoid = [], faces, solved, edge, random = Math.random }: Options) {
  const size = Math.min(56, Math.max(31, width / 20), height / 5.5)
  const middle = { x: (readout.left + readout.right) / 2, y: (readout.top + readout.bottom) / 2 }
  // As much room on both sides of the time. A lone strip beside it would only look cut off.
  const reach = (readout.right - readout.left) / 2 + MARGIN
  const wide = Math.min(middle.x, width - middle.x) - reach < size
  const free: Box[] = [
    {
      left: wide ? -Infinity : middle.x - reach,
      right: wide ? Infinity : middle.x + reach,
      top: readout.top - MARGIN,
      bottom: readout.bottom + MARGIN,
    },
    ...avoid,
  ]
  const columns = Math.ceil(width / size / 2) + 1
  const far = Math.hypot(width, height) / 2
  const half = size * 0.45
  const radius = Math.min(3, size / 10)

  const stickers: { x: number; y: number; color: string; away: number; turns: number }[] = []
  for (let y = middle.y % size - size / 2; y < height + half; y += size) {
    for (let column = -columns; column <= columns; column += 1) {
      const x = width / 2 + column * size
      if (x + half <= 0 || x - half >= width || y + half <= 0) continue
      if (free.some(box => x + half > box.left && x - half < box.right && y + half > box.top && y - half < box.bottom)) continue
      stickers.push({
        x, y,
        color: faces[Math.floor(random() * faces.length)]!,
        away: part(Math.hypot(x - middle.x, y - middle.y) / far) * SPREAD,
        turns: SOLVE + part(x / width * 0.55 + y / height * 0.45) * SWEEP,
      })
    }
  }

  /** Draws it as it is `time` milliseconds after the start, and says whether more follows. */
  return function draw(context: CanvasRenderingContext2D, time: number): boolean {
    context.strokeStyle = edge
    context.lineWidth = 1
    for (const { x, y, color, away, turns } of stickers) {
      const scale = slowing((time - away) / GROW) * (1 - slowing((time - CLEAR - away) / SHRINK))
      const turned = part((time - turns) / FLIP)
      const high = half * scale
      const across = high * Math.abs(Math.cos(turned * Math.PI))
      if (across < 0.25) continue
      context.fillStyle = turned < 0.5 ? color : solved
      context.beginPath()
      context.roundRect(x - across, y - high, across * 2, high * 2, Math.min(radius, across))
      context.fill()
      context.stroke()
    }
    return time < LENGTH
  }
}
