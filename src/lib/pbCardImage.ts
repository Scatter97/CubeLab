/**
 * Draws a PB card as a PNG, in the colours of the theme on screen. The best so far is a
 * staircase in the accent colour: every step down is a new best, and this one is the last.
 */
import { bestSteps, type PbCard, type ScrambleDrawing } from './pbCard'
import { formatTime } from './format'

export const PB_CARD_SIZE = 1080
const MARGIN = 64
const WIDTH = PB_CARD_SIZE - 2 * MARGIN
/** The staircase and its dots stay below the header. */
const SKY = 150
/** Where the newest step begins. The new best stands on it. */
const LAST_STEP = 800
/** The last line of text stands here. */
const BASELINE = 1018

interface Box { x: number; y: number; width: number; height: number }

interface Look {
  ui: string
  mono: string
  /** The colour behind a CSS variable, as the page shows it now. */
  color: (variable: string) => string
}

function currentLook(): Look {
  const styles = getComputedStyle(document.documentElement)
  // Own colours can be a color-mix(), which only an element resolves.
  const probe = document.createElement('span')
  probe.hidden = true
  document.body.append(probe)
  const colors = new Map<string, string>()
  const color = (variable: string) => {
    let value = colors.get(variable)
    if (value === undefined) {
      probe.style.color = `var(${variable})`
      value = getComputedStyle(probe).color
      colors.set(variable, value)
    }
    return value
  }
  for (const variable of [
    '--timer-bg', '--text', '--accent', '--on-accent', '--trend-single', '--cube-net-line',
    ...['u', 'd', 'f', 'b', 'r', 'l'].map(face => `--cube-face-${face}`),
    ...['l', 'br', 'bl'].map(face => `--fto-face-${face}`),
  ]) color(variable)
  probe.remove()
  return {
    ui: styles.getPropertyValue('--font-ui').trim() || 'sans-serif',
    mono: styles.getPropertyValue('--font-mono').trim() || 'monospace',
    color,
  }
}

type Context = CanvasRenderingContext2D

/** Relative luminance of a computed colour: rgb(), or color(srgb) for a mixed one. */
function luminance(color: string): number {
  const scale = color.startsWith('color(') ? 1 : 255
  const [r = 0, g = 0, b = 0] = (color.match(/-?[\d.]+(?:e-?\d+)?/g) ?? []).slice(0, 3).map(value => {
    const channel = Number(value) / scale
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The first colour that can be read on this background. Own colours can hide the theme's text. */
export function readable(background: string, ...colors: string[]): string {
  const behind = luminance(background)
  const contrast = (color: string) => {
    const front = luminance(color)
    return (Math.max(front, behind) + 0.05) / (Math.min(front, behind) + 0.05)
  }
  return colors.find(color => contrast(color) >= 3)
    ?? ['rgb(255, 255, 255)', 'rgb(16, 22, 28)'].toSorted((a, b) => contrast(b) - contrast(a))[0]!
}

function write(
  context: Context, text: string, x: number, y: number,
  { size, weight = 400, family, color, align = 'left', width }:
  { size: number; weight?: number; family: string; color: string; align?: CanvasTextAlign; width?: number },
) {
  context.font = `${weight} ${size}px ${family}`
  const natural = context.measureText(text).width
  if (width && natural > width) context.font = `${weight} ${Math.floor(size * width / natural)}px ${family}`
  context.fillStyle = color
  context.textAlign = align
  context.fillText(text, x, y)
}

interface FittedTime { text: string; size: number; advances: number[]; family: string }

/** A large time with its characters closer together, no wider than `width`. */
function fitTime(context: Context, text: string, family: string, size: number, width: number, tighten: number): FittedTime {
  context.font = `600 100px ${family}`
  const relative = [...text].map(character => context.measureText(character).width / 100 - tighten)
  const fitted = Math.min(size, Math.floor(width / relative.reduce((sum, advance) => sum + advance, 0)))
  return { text, size: fitted, advances: relative.map(advance => advance * fitted), family }
}

function writeTime(context: Context, { text, size, advances, family }: FittedTime, x: number, y: number, color: string) {
  context.font = `600 ${size}px ${family}`
  context.fillStyle = color
  context.textAlign = 'left'
  // The digits have space on their left. Pull them back to line up with the text.
  let left = x - size * 0.06
  ;[...text].forEach((character, index) => {
    context.fillText(character, left, y)
    left += advances[index]!
  })
}

/** Breaks between words. Each paragraph starts a line of its own, as in Megaminx. */
function wrap(context: Context, paragraphs: readonly string[][], joiner: string, width: number): string[] {
  return paragraphs.flatMap(words => {
    const lines: string[] = []
    let line = ''
    for (const word of words) {
      const next = line ? line + joiner + word : word
      if (line && context.measureText(next).width > width) {
        lines.push(line)
        line = word
      } else line = next
    }
    return [...lines, line]
  })
}

interface Details { lines: string[]; size: number; leading: number }

/** The scramble, or the solves of an average: as large as fits, in a few lines if it can be. */
function fitDetails(context: Context, card: PbCard, family: string): Details {
  const single = card.solves.length === 1
  if (card.solves.length > 12) {
    return { lines: card.range ? [`Solves from ${card.range.fastest} to ${card.range.slowest}`] : [], size: 34, leading: 50 }
  }
  const paragraphs = single
    ? card.solves[0]!.scramble.split(/\r?\n/).map(line => line.trim().split(/\s+/)).filter(words => words[0])
    : [card.solves.map(solve => solve.excluded ? `(${solve.time})` : solve.time)]
  const joiner = single ? ' ' : '  '
  const attempt = (size: number, height: number): Details | null => {
    context.font = `500 ${size}px ${family}`
    let lines = wrap(context, paragraphs, joiner, WIDTH)
    const leading = Math.round(size * 1.45)
    if (lines.length * leading > height || lines.some(line => context.measureText(line).width > WIDTH)) return null
    // Even lines look better than a last one with a single move.
    for (let width = WIDTH - 20; lines.length > 1; width -= 20) {
      const even = wrap(context, paragraphs, joiner, width)
      if (even.length > lines.length || even.some(line => context.measureText(line).width > width)) break
      lines = even
    }
    return { lines, size, leading }
  }
  // One line if it can be read, then two, then as many as it takes.
  for (const [largest, smallest, height] of [[single ? 30 : 34, 25, 50], [30, 26, 90], [26, 14, 300]] as const) {
    for (let size = largest; size >= smallest; size -= 1) {
      const details = attempt(size, height)
      if (details) return details
    }
  }
  // Only the largest N×N scrambles get here. Say that the text goes on.
  context.font = `500 14px ${family}`
  const lines = wrap(context, paragraphs, joiner, WIDTH - 20).slice(0, 15)
  lines[lines.length - 1] += ' …'
  return { lines, size: 14, leading: 20 }
}

function drawMark(context: Context, x: number, y: number, size: number, color: string) {
  context.save()
  context.translate(x, y)
  context.scale(size / 48, size / 48)
  context.strokeStyle = color
  context.fillStyle = color
  context.lineJoin = 'round'
  context.lineWidth = 2.2
  context.stroke(new Path2D('M24 4.8 42 14.7v18.6L24 43.2 6 33.3V14.7L24 4.8Z'))
  context.globalAlpha = 0.92
  context.fill(new Path2D('m15 19.1 9-4.7 9 4.7-9 4.8-9-4.8Z'))
  context.globalAlpha = 0.3
  context.fill(new Path2D('m15 19.1 9 4.8v9.3l-9-4.7v-9.4Z'))
  context.globalAlpha = 0.15
  context.fill(new Path2D('m33 19.1-9 4.8v9.3l9-4.7v-9.4Z'))
  context.restore()
}

function drawStairs(context: Context, card: PbCard, look: Look, floor: number) {
  const { history } = card
  const steps = bestSteps(history)
  const newest = steps[steps.length - 1]!
  // The first few results are often far slower than the rest, so the scale starts after them.
  const early = steps.findLast(step => step.index < Math.ceil(history.length * 0.05)) ?? steps[0]!
  const slowest = early.ms * 1.12
  const x = (index: number) => LAST_STEP * index / (history.length - 1)
  const y = (ms: number) => Math.max(SKY, floor - (floor - SKY - 20) * (ms - newest.ms) / (slowest - newest.ms))

  // Long averages follow the staircase so closely that their dots would only blur it.
  if (card.solves.length <= 12) {
    const radius = history.length > 1500 ? 3.5 : history.length > 150 ? 4.5 : 7
    // Past this many, the dots cover each other and only cost time.
    const every = Math.ceil(history.length / 8_000)
    context.fillStyle = look.color('--trend-single')
    context.globalAlpha = history.length > 1500 ? 0.35 : 0.45
    history.forEach(({ ms }, index) => {
      if (ms === null || ms > slowest * 1.02 || index % every || index === newest.index) return
      context.beginPath()
      context.arc(x(index), Math.max(SKY, y(ms)), radius, 0, 2 * Math.PI)
      context.fill()
    })
    context.globalAlpha = 1
  }

  context.fillStyle = look.color('--accent')
  context.beginPath()
  context.moveTo(x(steps[0]!.index), PB_CARD_SIZE)
  for (const [position, step] of steps.entries()) {
    context.lineTo(x(step.index), y(steps[Math.max(0, position - 1)]!.ms))
    context.lineTo(x(step.index), y(step.ms))
  }
  context.lineTo(PB_CARD_SIZE, floor)
  context.lineTo(PB_CARD_SIZE, PB_CARD_SIZE)
  context.fill()
  context.fillRect(0, floor, PB_CARD_SIZE, PB_CARD_SIZE - floor)

  // Earlier bests go under their own steps, the widest first, wherever there is room.
  const size = 28
  const font = { size, weight: 500, family: look.mono, color: readable(look.color('--accent'), look.color('--on-accent')) }
  context.font = `500 ${size}px ${look.mono}`
  const at = (position: number) => steps.findLast(step => x(step.index) <= position)!
  const placed: { left: number; right: number }[] = []
  const treads = steps.slice(0, -1).map((step, index) => ({ left: Math.max(24, x(step.index) + 12), width: x(steps[index + 1]!.index) - x(step.index) }))
  for (const { left } of treads.toSorted((a, b) => b.width - a.width)) {
    // On a steep part the text spans several steps and names the one above its middle.
    let text = formatTime(at(left).ms)
    const right = left + context.measureText(text).width
    const middle = at((left + right) / 2)
    text = formatTime(middle.ms)
    const top = y(at(right).ms) + 12
    if (right > LAST_STEP - 8 || top - y(middle.ms) > 46 || top + size > floor + 28) continue
    if (placed.some(other => left < other.right + 22 && other.left < right + 22)) continue
    placed.push({ left, right })
    write(context, text, left, top + size * 0.86, font)
  }

  const color = readable(look.color('--timer-bg'), look.color('--accent'), look.color('--text'))
  write(context, 'New PB', LAST_STEP + 24, floor - 80, { size: 32, weight: 600, family: look.ui, color })
  writeTime(context, fitTime(context, card.time, look.mono, 56, PB_CARD_SIZE - LAST_STEP - 48, 0.04), LAST_STEP + 27, floor - 16, color)
}

function drawNet(context: Context, net: ScrambleDrawing, look: Look, box: Box) {
  const scale = Math.min(box.width / net.width, box.height / net.height)
  const left = box.x + (box.width - net.width * scale) / 2
  const top = box.y + (box.height - net.height * scale) / 2
  context.strokeStyle = look.color('--cube-net-line')
  context.lineWidth = Math.min(1.5, scale * 0.04)
  for (const sticker of net.stickers) {
    context.beginPath()
    for (const [x, y] of sticker.points) context.lineTo(left + x * scale, top + y * scale)
    context.closePath()
    context.fillStyle = look.color(sticker.color)
    context.fill()
    context.stroke()
  }
}

export function drawPbCard(context: Context, card: PbCard, look: Look): void {
  const background = look.color('--timer-bg')
  const accent = look.color('--accent')
  const text = readable(background, look.color('--text'))
  const onAccent = readable(accent, look.color('--on-accent'))
  context.textBaseline = 'alphabetic'
  context.fillStyle = background
  context.fillRect(0, 0, PB_CARD_SIZE, PB_CARD_SIZE)

  // The text stands on the bottom edge, and the staircase gets the height it leaves.
  const details = fitDetails(context, card, look.mono)
  const first = BASELINE - Math.max(0, details.lines.length - 1) * details.leading
  const improvement = details.lines.length ? first - details.size - 37 : BASELINE
  const time = card.improvement ? improvement - 59 : improvement - 6
  const largest = 300 - Math.min(90, Math.max(0, BASELINE - first - 40) * 0.4)
  const digits = fitTime(context, card.time, look.mono, largest, WIDTH, 0.07)
  const title = time - digits.size * 0.73 - 41
  const floor = title - 82

  if (bestSteps(card.history).length > 1) drawStairs(context, card, look, floor)
  else {
    context.fillStyle = accent
    context.fillRect(0, floor, PB_CARD_SIZE, PB_CARD_SIZE - floor)
    const room = { x: MARGIN, y: SKY, width: WIDTH, height: floor - SKY - 44 }
    if (card.net) drawNet(context, card.net, look, room)
    else drawMark(context, (PB_CARD_SIZE - room.height) / 2, room.y, room.height, readable(background, accent, text))
  }

  drawMark(context, MARGIN - 6, 44, 52, readable(background, accent, text))
  write(context, 'CubeLab', MARGIN + 56, 83, { size: 34, weight: 600, family: look.ui, color: text })
  if (card.date) write(context, card.date, PB_CARD_SIZE - MARGIN, 82, { size: 30, family: look.ui, color: text, align: 'right' })

  write(context, `Personal best ${card.name}`, MARGIN, title, { size: 48, weight: 600, family: look.ui, color: onAccent, width: WIDTH })
  writeTime(context, digits, MARGIN, time, onAccent)
  if (card.improvement) write(context, card.improvement, MARGIN, improvement, { size: 40, family: look.ui, color: onAccent, width: WIDTH })
  details.lines.forEach((line, index) => write(context, line, MARGIN, first + index * details.leading,
    { size: details.size, weight: 500, family: card.solves.length > 12 ? look.ui : look.mono, color: onAccent }))
}

export async function renderPbCard(card: PbCard): Promise<Blob> {
  const look = currentLook()
  // A web font that no text on the page uses yet has not loaded.
  await Promise.all(['500', '600'].map(weight => document.fonts.load(`${weight} 30px ${look.mono}`).catch(() => [])))
  const canvas = document.createElement('canvas')
  canvas.width = PB_CARD_SIZE
  canvas.height = PB_CARD_SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('This browser cannot draw the picture.')
  drawPbCard(context, card, look)
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('This browser cannot save the picture.')), 'image/png')
  })
}
