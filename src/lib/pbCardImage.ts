/** Draws a PB card as a PNG, in the colours of the theme on screen. */
import type { PbCard, PbCardSolve, ScrambleDrawing } from './pbCard'
import { trendAxis, trendAxisTime, trendOutlierLimit } from './timeTrend'

export const PB_CARD_SIZE = 1080
const MARGIN = 64
const WIDTH = PB_CARD_SIZE - 2 * MARGIN
/** Everything below the header has to end here. */
const BOTTOM = PB_CARD_SIZE - MARGIN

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
    '--timer-bg', '--timer-display', '--text', '--text-soft', '--text-muted', '--accent', '--line',
    '--trend-single', '--trend-pb', '--cube-net-line',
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

function write(
  context: Context, text: string, x: number, y: number,
  { font, color, align = 'left', width }: { font: string; color: string; align?: CanvasTextAlign; width?: number },
) {
  context.font = font
  context.fillStyle = color
  context.textAlign = align
  // The browser narrows text that is wider than this.
  context.fillText(text, x, y, width)
}

/** Breaks between moves. A line break in the scramble, as in Megaminx, stays. */
function wrap(context: Context, text: string, width: number): string[] {
  return text.split(/\r?\n/).flatMap(paragraph => {
    const lines: string[] = []
    let line = ''
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word
      if (line && context.measureText(next).width > width) {
        lines.push(line)
        line = word
      } else line = next
    }
    lines.push(line)
    return lines
  })
}

/** The largest text that fits the box, or null when even the smallest does not. */
function fitText(context: Context, text: string, font: string, box: Pick<Box, 'width' | 'height'>, largest: number, smallest: number) {
  for (let size = largest; size >= smallest; size -= 1) {
    context.font = `${size}px ${font}`
    const lines = wrap(context, text, box.width)
    const leading = Math.round(size * 1.45)
    if (lines.length * leading <= box.height && lines.every(line => context.measureText(line).width <= box.width)) {
      return { size, lines, leading }
    }
  }
  return null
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

function drawGraph(context: Context, card: PbCard, look: Look, box: Box) {
  const { history } = card
  const times = history.map(point => point.ms)
  const axis = trendAxis(times, 4, trendOutlierLimit(times))
  const labelFont = `22px ${look.mono}`
  context.font = labelFont
  const labels = Math.max(...axis.ticks.map(tick => context.measureText(trendAxisTime(tick)).width))
  const marker = 11
  const plot = { left: box.x + labels + 18, right: box.x + box.width - marker - 4, top: box.y + marker, bottom: box.y + box.height - 52 }
  const x = (index: number) => plot.left + (plot.right - plot.left) * index / (history.length - 1)
  const y = (ms: number) => plot.bottom - (plot.bottom - plot.top) * (Math.min(ms, axis.max) - axis.min) / (axis.max - axis.min)

  context.strokeStyle = look.color('--line')
  context.lineWidth = 1.5
  for (const tick of axis.ticks) {
    context.beginPath()
    context.moveTo(plot.left, y(tick))
    context.lineTo(plot.right, y(tick))
    context.stroke()
    write(context, trendAxisTime(tick), plot.left - 18, y(tick) + 8, { font: labelFont, color: look.color('--text-muted'), align: 'right' })
  }

  // Dots, because joining thousands of results up only fills the graph in.
  const dots = history.length > 1500 ? { radius: 2.5, alpha: 0.35 } : history.length > 150 ? { radius: 3.5, alpha: 0.5 } : { radius: 6, alpha: 0.7 }
  const drawDot = (cx: number, cy: number, { radius, alpha }: typeof dots) => {
    context.globalAlpha = alpha
    context.fillStyle = look.color('--trend-single')
    context.beginPath()
    context.arc(cx, cy, radius, 0, 2 * Math.PI)
    context.fill()
    context.globalAlpha = 1
  }
  // Past this many, the dots cover each other and only cost time.
  const step = Math.ceil(history.length / 8_000)
  times.forEach((ms, index) => {
    // The slowest outliers are above the scale, as in Time Trend.
    if (ms !== null && ms <= axis.max && index % step === 0) drawDot(x(index), y(ms), dots)
  })

  // The best so far holds level until a faster result replaces it.
  const bests: { x: number; y: number }[] = []
  let best = Infinity
  times.forEach((ms, index) => {
    if (ms === null || ms >= best) return
    best = ms
    bests.push({ x: x(index), y: y(ms) })
  })
  context.strokeStyle = look.color('--trend-pb')
  context.lineWidth = 5
  context.lineJoin = 'round'
  context.beginPath()
  bests.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y)
    else {
      context.lineTo(point.x, bests[index - 1]!.y)
      context.lineTo(point.x, point.y)
    }
  })
  context.stroke()
  const last = bests[bests.length - 1]!
  for (const [radius, color] of [[marker + 4, '--timer-bg'], [marker, '--trend-pb']] as const) {
    context.fillStyle = look.color(color)
    context.beginPath()
    context.arc(last.x, last.y, radius, 0, 2 * Math.PI)
    context.fill()
  }

  const caption = { font: `24px ${look.ui}`, color: look.color('--text-muted') }
  const baseline = box.y + box.height - 6
  write(context, card.historyLabel, plot.left, baseline, caption)
  let right = plot.right
  write(context, `Best ${card.kind}`, right, baseline, { ...caption, align: 'right' })
  right -= context.measureText(`Best ${card.kind}`).width + 14
  context.beginPath()
  context.moveTo(right - 34, baseline - 8)
  context.lineTo(right, baseline - 8)
  context.stroke()
  right -= 34 + 30
  const every = card.solves.length === 1 ? 'Every solve' : `Every ${card.kind}`
  write(context, every, right, baseline, { ...caption, align: 'right' })
  drawDot(right - context.measureText(every).width - 20, baseline - 8, { radius: 6, alpha: 0.7 })
}

function drawNet(context: Context, net: ScrambleDrawing, look: Look, box: Box) {
  const scale = Math.min(box.width / net.width, box.height / net.height)
  const left = box.x + box.width - net.width * scale
  context.strokeStyle = look.color('--cube-net-line')
  context.lineWidth = Math.min(1.5, scale * 0.04)
  for (const sticker of net.stickers) {
    context.beginPath()
    for (const [x, y] of sticker.points) context.lineTo(left + x * scale, box.y + y * scale)
    context.closePath()
    context.fillStyle = look.color(sticker.color)
    context.fill()
    context.stroke()
  }
}

function drawSingle(context: Context, card: PbCard, look: Look, box: Box) {
  const text = card.solves[0]!.scramble
  let { width, height } = box
  if (card.net) {
    // Without a graph there is room for a large net below the scramble.
    const below = card.history.length < 2
    const netHeight = below ? box.height - 170 : box.height
    const netWidth = Math.min(netHeight * card.net.width / card.net.height, box.width * (below ? 1 : 0.42))
    drawNet(context, card.net, look, {
      x: box.x + (box.width - netWidth) / (below ? 2 : 1), y: box.y + box.height - netHeight, width: netWidth, height: netHeight,
    })
    if (below) height -= netHeight + 40
    else width -= netWidth + 40
  }
  if (!text) return
  const area = { width, height }
  const smallest = 14
  let fitted = fitText(context, text, look.mono, area, 32, smallest)
  if (!fitted) {
    // Only the largest N×N scrambles get here. Say that the text goes on.
    context.font = `${smallest}px ${look.mono}`
    const leading = Math.round(smallest * 1.45)
    const lines = wrap(context, text, width - 20).slice(0, Math.floor(height / leading))
    lines[lines.length - 1] += ' …'
    fitted = { size: smallest, lines, leading }
  }
  const { size, lines, leading } = fitted
  lines.forEach((line, index) => write(context, line, box.x, box.y + size + index * leading,
    { font: `${size}px ${look.mono}`, color: look.color('--text') }))
}

const solveLabel = (solve: PbCardSolve) => solve.excluded ? `(${solve.time})` : solve.time

/** One solve per line with its scramble, if they all fit at a readable size. */
function drawSolveLines(context: Context, card: PbCard, look: Look, box: Box): boolean {
  if (card.solves.length > 5 || card.solves.some(solve => !solve.scramble)) return false
  const row = Math.min(box.height / card.solves.length, 76)
  const timeFont = `600 30px ${look.mono}`
  context.font = timeFont
  const column = Math.max(...card.solves.map(solve => context.measureText(solveLabel(solve)).width))
  const area = { width: box.width - column - 32, height: row - 4 }
  // One size for all of them, so that the longest scramble decides it.
  const size = Math.min(...card.solves.map(solve => fitText(context, solve.scramble, look.mono, area, 24, 15)?.size ?? 0))
  if (!size) return false
  card.solves.forEach((solve, index) => {
    const middle = box.y + row * (index + 0.5)
    write(context, solveLabel(solve), box.x + column, middle + 10,
      { font: timeFont, color: look.color(solve.excluded ? '--text-muted' : '--text'), align: 'right' })
    const { lines, leading } = fitText(context, solve.scramble, look.mono, area, size, size)!
    lines.forEach((line, lineIndex) => write(context, line, box.x + column + 32,
      middle + size * 0.36 + (lineIndex - (lines.length - 1) / 2) * leading,
      { font: `${size}px ${look.mono}`, color: look.color('--text-soft') }))
  })
  return true
}

function drawAverage(context: Context, card: PbCard, look: Look, box: Box) {
  if (drawSolveLines(context, card, look, box)) return
  if (card.solves.length <= 25) {
    const columns = card.solves.length <= 5 ? card.solves.length : card.solves.length <= 12 ? 4 : 5
    const rows = Math.ceil(card.solves.length / columns)
    const row = Math.min(box.height / rows, 68)
    const column = box.width / columns
    context.font = `32px ${look.mono}`
    const widest = Math.max(...card.solves.map(solve => context.measureText(solveLabel(solve)).width))
    const size = Math.floor(Math.min(32, 32 * (column - 20) / widest))
    card.solves.forEach((solve, index) => write(context, solveLabel(solve),
      box.x + column * (index % columns), box.y + size + row * Math.floor(index / columns),
      { font: `${size}px ${look.mono}`, color: look.color(solve.excluded ? '--text-muted' : '--text') }))
    return
  }
  const facts = [['Solves', card.solves.length.toLocaleString()],
    ...(card.range ? [['Fastest', card.range.fastest], ['Slowest', card.range.slowest]] : [])]
  facts.forEach(([name = '', value = ''], index) => {
    const x = box.x + box.width / 3 * index
    write(context, name, x, box.y + 24, { font: `26px ${look.ui}`, color: look.color('--text-muted') })
    write(context, value, x, box.y + 82, { font: `600 44px ${look.mono}`, color: look.color('--text') })
  })
}

export function drawPbCard(context: Context, card: PbCard, look: Look): void {
  context.textBaseline = 'alphabetic'
  context.fillStyle = look.color('--timer-bg')
  context.fillRect(0, 0, PB_CARD_SIZE, PB_CARD_SIZE)

  drawMark(context, MARGIN - 6, 54, 52, look.color('--accent'))
  write(context, 'CubeLab', MARGIN + 58, 92, { font: `600 32px ${look.ui}`, color: look.color('--text') })
  if (card.date) {
    write(context, card.date, PB_CARD_SIZE - MARGIN, 92, { font: `28px ${look.ui}`, color: look.color('--text-muted'), align: 'right' })
  }

  write(context, `Personal best ${card.name}`, MARGIN, 184, { font: `600 44px ${look.ui}`, color: look.color('--accent'), width: WIDTH })
  context.font = `600 200px ${look.mono}`
  const timeSize = Math.floor(Math.min(200, 200 * WIDTH / context.measureText(card.time).width))
  // The digits have space on their left. Pull them back to line up with the text.
  const timeBottom = 226 + timeSize * 0.73
  write(context, card.time, MARGIN - timeSize * 0.05, timeBottom, { font: `600 ${timeSize}px ${look.mono}`, color: look.color('--timer-display') })
  let y = timeBottom
  if (card.improvement) {
    y += 58
    write(context, card.improvement, MARGIN, y, { font: `34px ${look.ui}`, color: look.color('--text-soft') })
  }
  y += 42
  if (card.history.length > 1) {
    const height = card.solves.length > 25 ? 420 : 312
    drawGraph(context, card, look, { x: MARGIN, y, width: WIDTH, height })
    y += height + 34
  }
  const rest = { x: MARGIN, y, width: WIDTH, height: BOTTOM - y }
  if (card.solves.length === 1) drawSingle(context, card, look, rest)
  else drawAverage(context, card, look, rest)
}

export async function renderPbCard(card: PbCard): Promise<Blob> {
  const look = currentLook()
  // A web font that no text on the page uses yet has not loaded.
  await Promise.all(['400', '600'].map(weight => document.fonts.load(`${weight} 30px ${look.mono}`).catch(() => [])))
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
