/**
 * Places the open tool panels so that none covers another.
 *
 * A panel's own place (saved, or its starting corner) is kept whenever it is
 * free. Otherwise the panel takes the nearest free spot, then a smaller size,
 * then every panel gets smaller. One that still has no room waits unseen. The
 * result is only shown: saved places change when the person moves something.
 *
 * With Let tool panels overlap on, every panel has its own place instead.
 */
import {
  clampToolPanelLayout,
  isCompactTool,
  toolPanelMinimum,
  TOOL_PANEL_GAP,
  type StageSize,
  type ToolPanelLayout,
  type ToolPanelMinimum,
} from './toolPanelLayout'
import type { CurrentTool } from './tools'

export interface ToolPanelArea {
  stage: StageSize
  /** Where panels without a saved place start: clear of Times and the footer. */
  start: ToolPanelLayout
  /** The middle of the time, and the free space above it. */
  above?: { center: number; top: number; bottom: number }
  phone: boolean
}

export interface OpenToolPanel {
  slot: number
  tool: CurrentTool
}

export type ToolPanelLayouts = Readonly<Record<number, ToolPanelLayout | null | undefined>>

/** Slots with no room are left out. */
export type ToolPanelArrangement = ReadonlyMap<number, ToolPanelLayout>

const PANEL_WIDTH = 220
const PANEL_MAX_HEIGHT = 250
const PANEL_FIT_HEIGHT = 200
/** Alg Helper starts wide enough for most algorithms on one line. */
const ALG_HELPER_WIDTH = 380
const ALG_HELPER_HEIGHT = 140
/** From the wanted size down to the smallest readable one. */
const SIZE_STEPS = [1, 0.75, 0.5, 0.25, 0] as const

function overlaps(a: ToolPanelLayout, b: ToolPanelLayout, gap = 0): boolean {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
}

function isFree(layout: ToolPanelLayout, others: readonly ToolPanelLayout[], gap = 0): boolean {
  return !others.some((other) => overlaps(layout, other, gap))
}

/** The free spot nearest to `wanted` at the same size, or none. */
export function nearestFreeLayout(
  wanted: ToolPanelLayout,
  others: readonly ToolPanelLayout[],
  stage: StageSize,
  gap = 0,
): ToolPanelLayout | null {
  if (isFree(wanted, others, gap)) return wanted
  // The nearest free spot is level with `wanted`, or against a panel or the stage edge.
  const spots = (from: number, size: number, length: number, edges: readonly (readonly [number, number])[]) => {
    const last = Math.max(0, Math.round(length) - size)
    return [from, 0, last, ...edges.flatMap(([start, end]) => [start - size - gap, end + gap])]
      .filter((spot) => spot >= 0 && spot <= last)
  }
  const xs = spots(wanted.x, wanted.width, stage.width, others.map((o) => [o.x, o.x + o.width]))
  const ys = spots(wanted.y, wanted.height, stage.height, others.map((o) => [o.y, o.y + o.height]))
  let best: ToolPanelLayout | null = null
  let bestDistance = Infinity
  for (const x of xs) {
    for (const y of ys) {
      const distance = (x - wanted.x) ** 2 + (y - wanted.y) ** 2
      if (distance >= bestDistance) continue
      const spot = { ...wanted, x, y }
      if (!isFree(spot, others, gap)) continue
      best = spot
      bestDistance = distance
    }
  }
  return best
}

/** Stop a resize at the panels beside and above. The bottom corner stays fixed. */
export function limitToolPanelResize(
  wanted: ToolPanelLayout,
  others: readonly ToolPanelLayout[],
  minimum: ToolPanelMinimum,
  edge: 'left' | 'right',
): ToolPanelLayout | null {
  if (isFree(wanted, others)) return wanted
  const right = wanted.x + wanted.width
  const bottom = wanted.y + wanted.height
  const widths = [wanted.width, ...others.map((o) => edge === 'right' ? o.x - wanted.x : right - o.x - o.width)]
    .filter((width) => width >= minimum.width && width <= wanted.width)
  const heights = [wanted.height, ...others.map((o) => bottom - o.y - o.height)]
    .filter((height) => height >= minimum.height && height <= wanted.height)
  let best: ToolPanelLayout | null = null
  for (const width of widths) {
    for (const height of heights) {
      if (best && width + height <= best.width + best.height) continue
      const size = { x: edge === 'right' ? wanted.x : right - width, y: bottom - height, width, height }
      if (isFree(size, others)) best = size
    }
  }
  return best
}

/** Rows of starting places, two panels in each. */
const toolPanelRow = (slot: number) => Math.floor(slot / 2)

/**
 * Alg Helper starts above the time. Other panels start in the bottom corners, right first, and then above those. Where
 * they may overlap, rows that do not fit are drawn closer together.
 */
function startLayout({ slot, tool }: OpenToolPanel, rows: number, area: ToolPanelArea, overlap: boolean): ToolPanelLayout {
  const { stage, start, phone } = area
  const minimum = toolPanelMinimum(tool)
  if (tool === 'algHelper') {
    const width = Math.max(minimum.width, Math.min(ALG_HELPER_WIDTH, stage.width - 2 * TOOL_PANEL_GAP))
    const { center, top, bottom } = area.above ?? { center: stage.width / 2, top: start.y, bottom: stage.height }
    const height = Math.max(minimum.height, Math.min(ALG_HELPER_HEIGHT, Math.floor(bottom - top)))
    return { x: Math.max(0, Math.round(center - width / 2)), y: Math.round(top), width, height }
  }
  const bottom = start.y + start.height
  const rowHeight = Math.min(
    start.height,
    PANEL_MAX_HEIGHT,
    Math.max(PANEL_FIT_HEIGHT, phone ? stage.height * 0.38 : bottom / rows - TOOL_PANEL_GAP),
  )
  const width = Math.max(minimum.width, phone ? Math.min(stage.width / 4, PANEL_WIDTH) : PANEL_WIDTH)
  const height = Math.max(minimum.height, isCompactTool(tool) ? 0 : Math.floor(rowHeight))
  const row = toolPanelRow(slot)
  const fullStep = Math.floor(rowHeight) + TOOL_PANEL_GAP
  const step = overlap && rows > 1
    ? Math.min(fullStep, Math.max(0, Math.floor((start.height - rowHeight) / (rows - 1))))
    : fullStep
  // A small tool keeps its header level with its row, clear of the row below.
  const lift = row > 0 ? Math.max(0, Math.min(Math.floor(rowHeight) - height, fullStep - step)) : 0
  return {
    x: slot % 2 ? start.x : start.x + start.width - width,
    y: Math.max(0, bottom - row * step - lift - height),
    width,
    height,
  }
}

/** Shrink toward the bottom corner on the panel's own side, like a resize. */
function shrink(layout: ToolPanelLayout, minimum: ToolPanelMinimum, step: number, stage: StageSize): ToolPanelLayout {
  if (step === 1) return layout
  const width = Math.round(minimum.width + (layout.width - minimum.width) * step)
  const height = Math.round(minimum.height + (layout.height - minimum.height) * step)
  const onLeft = layout.x + layout.width / 2 < stage.width / 2
  return {
    x: onLeft ? layout.x : layout.x + layout.width - width,
    y: layout.y + layout.height - height,
    width,
    height,
  }
}

export function arrangeToolPanels(
  /** Earlier panels get first choice. */
  panels: readonly OpenToolPanel[],
  layouts: ToolPanelLayouts,
  area: ToolPanelArea,
  /** Slots that only take room the others leave, so that none moves for them. */
  last: readonly number[] = [],
  /** Panels may cover each other, so all of them have room. */
  overlap = false,
): ToolPanelArrangement {
  const { stage } = area
  const first = panels.filter((panel) => !last.includes(panel.slot))
  const inOrder = [...first, ...panels.filter((panel) => last.includes(panel.slot))]
  const rows = 1 + toolPanelRow(Math.max(0, ...panels.map((panel) => panel.slot)))
  const wanted = inOrder.map((panel) => {
    const minimum = toolPanelMinimum(panel.tool)
    const layout = layouts[panel.slot] ?? startLayout(panel, rows, area, overlap)
    return { slot: panel.slot, minimum, layout: clampToolPanelLayout(layout, stage, minimum) }
  })
  if (overlap) return new Map(wanted.map(({ slot, layout }) => [slot, layout]))

  const attempt = (largest: number, packed = false) => {
    const placed = new Map<number, ToolPanelLayout>()
    for (const { slot, minimum, layout } of wanted) {
      const others = [...placed.values()]
      for (const step of SIZE_STEPS) {
        if (step > largest) continue
        const size = shrink(layout, minimum, step, stage)
        const from = packed
          ? { ...size, x: Math.max(0, Math.round(stage.width) - size.width), y: Math.max(0, Math.round(stage.height) - size.height) }
          : size
        const spot = isFree(from, others) ? from
          : nearestFreeLayout(from, others, stage, packed ? 0 : TOOL_PANEL_GAP) ?? nearestFreeLayout(from, others, stage)
        if (!spot) continue
        placed.set(slot, spot)
        break
      }
    }
    return placed
  }

  const firstPlaced = (placed: ToolPanelArrangement) => first.filter((panel) => placed.has(panel.slot)).length
  let best = attempt(1)
  for (const step of [...SIZE_STEPS.slice(1), 'packed'] as const) {
    if (firstPlaced(best) === first.length) break
    const next = step === 'packed' ? attempt(0, true) : attempt(step)
    if (firstPlaced(next) > firstPlaced(best)) best = next
  }
  return best
}

/** Overlapping panels: lower rows are drawn over the ones above, which keeps every header in reach. */
export function toolPanelLayer(slot: number): number {
  return Math.max(4, 11 - toolPanelRow(slot))
}

export function sameLayout(a: ToolPanelLayout | undefined, b: ToolPanelLayout | undefined): boolean {
  return a === b || Boolean(a && b &&
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)
}
