/**
 * Geometry for the Draw Scramble tool panel.
 *
 * Layouts are stored in stage-relative pixels so a panel restored on another
 * viewport can be clamped inside the timer stage instead of disappearing
 * off-screen. All values are kept as whole pixels.
 */

import type { CurrentTool } from './tools'

export interface ToolPanelLayout {
  x: number
  y: number
  width: number
  height: number
  /**
   * Set after a resize so the chosen overlap/position survives projection.
   * A following drag clears it and returns to normal readout avoidance.
   */
  keepPosition?: boolean
}

export interface StageSize {
  width: number
  height: number
}

export interface PanelRect {
  x: number
  y: number
  width: number
  height: number
}

export const TOOL_PANEL_MIN_WIDTH = 150
export const TOOL_PANEL_MIN_HEIGHT = 170
export const TOOL_PANEL_GAP = 12

export interface ToolPanelMinimum {
  width: number
  height: number
}

const DEFAULT_MINIMUM: ToolPanelMinimum = {
  width: TOOL_PANEL_MIN_WIDTH,
  height: TOOL_PANEL_MIN_HEIGHT,
}

/** Tools whose content needs more room than the shared minimum to be readable. */
const TOOL_MINIMUMS: Partial<Record<CurrentTool, ToolPanelMinimum>> = {
  timeTrend: { width: 180, height: 200 },
  statistics: { width: 180, height: 200 },
  dailyStats: { width: 180, height: 200 },
  heatMap: { width: 180, height: 200 },
}

export function toolPanelMinimum(tool: CurrentTool): ToolPanelMinimum {
  return TOOL_MINIMUMS[tool] ?? DEFAULT_MINIMUM
}

const LAYOUT_KEYS = ['x', 'y', 'width', 'height'] as const

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

export function isToolPanelLayout(value: unknown): value is ToolPanelLayout {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  return LAYOUT_KEYS.every((key) => isFiniteNonNegative(record[key]))
}

/** Parse a persisted layout, rejecting corrupt or partial records. */
export function parseToolPanelLayout(raw: string | null): ToolPanelLayout | null {
  if (!raw) return null
  try {
    const value: unknown = JSON.parse(raw)
    if (!isToolPanelLayout(value)) return null
    return {
      x: value.x,
      y: value.y,
      width: value.width,
      height: value.height,
      ...(value.keepPosition === true ? { keepPosition: true } : {}),
    }
  } catch {
    return null
  }
}

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

/**
 * Keep a layout inside the timer stage. Sizes never drop below the usable
 * minimum, and the top-left corner is pulled back whenever the stage shrinks.
 * A layout below the minimum grows from its bottom-right corner, like a resize.
 */
export function clampToolPanelLayout(
  layout: ToolPanelLayout,
  stage: StageSize,
  minimum: ToolPanelMinimum = DEFAULT_MINIMUM,
): ToolPanelLayout {
  const width = clampNumber(
    Math.round(layout.width),
    minimum.width,
    Math.max(minimum.width, Math.round(stage.width)),
  )
  const height = clampNumber(
    Math.round(layout.height),
    minimum.height,
    Math.max(minimum.height, Math.round(stage.height)),
  )
  return {
    x: clampNumber(
      Math.round(layout.x - Math.max(0, minimum.width - layout.width)),
      0,
      Math.max(0, Math.round(stage.width) - width),
    ),
    y: clampNumber(
      Math.round(layout.y - Math.max(0, minimum.height - layout.height)),
      0,
      Math.max(0, Math.round(stage.height) - height),
    ),
    width,
    height,
  }
}

/** Resize from a top corner, keeping the opposite bottom corner fixed. */
export function resizeToolPanelLayout(
  origin: ToolPanelLayout,
  width: number,
  height: number,
  stage: StageSize,
  minimum: ToolPanelMinimum = DEFAULT_MINIMUM,
  edge: 'left' | 'right' = 'left',
): ToolPanelLayout {
  const stageWidth = Math.round(stage.width)
  const left = clampNumber(Math.round(origin.x), 0, stageWidth - minimum.width)
  const right = Math.min(
    stageWidth,
    Math.round(origin.x + origin.width),
  )
  const bottom = Math.min(
    Math.round(stage.height),
    Math.round(origin.y + origin.height),
  )
  const nextWidth = clampNumber(
    Math.round(width),
    minimum.width,
    edge === 'right' ? stageWidth - left : right,
  )
  const nextHeight = clampNumber(
    Math.round(height),
    minimum.height,
    Math.max(minimum.height, bottom),
  )
  return {
    x: edge === 'right' ? left : Math.max(0, right - nextWidth),
    y: Math.max(0, bottom - nextHeight),
    width: nextWidth,
    height: nextHeight,
  }
}

function overlaps(a: PanelRect, b: PanelRect): boolean {
  return a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
}

/**
 * Keep an ordinary floating tool off the timer readout. A deliberately dragged
 * panel is moved to the nearest non-overlapping side instead of covering the
 * digits. Training panels pass no protected rect and keep their own dock rules.
 */
export function avoidTimerOverlap(
  layout: ToolPanelLayout,
  stage: StageSize,
  timer: PanelRect | null,
  minimum: ToolPanelMinimum = DEFAULT_MINIMUM,
): ToolPanelLayout {
  const clamped = clampToolPanelLayout(layout, stage, minimum)
  if (!timer || timer.width <= 0 || timer.height <= 0) return clamped
  if (!overlaps(clamped, timer)) return clamped

  const gap = TOOL_PANEL_GAP
  let candidates: ToolPanelLayout[] = [
    { ...clamped, y: timer.y - clamped.height - gap },
    { ...clamped, y: timer.y + timer.height + gap },
    { ...clamped, x: timer.x - clamped.width - gap },
    { ...clamped, x: timer.x + timer.width + gap },
  ]
    .map((candidate) => clampToolPanelLayout(candidate, stage, minimum))
    .filter((candidate) => !overlaps(candidate, timer))

  if (candidates.length === 0) {
    // When the requested size cannot fit on any clear side, crop along one
    // axis rather than painting over the readout. Width is preferred so the
    // panel stays readable; the caller keeps its original requested layout.
    const above = timer.y - gap
    const below = stage.height - (timer.y + timer.height) - gap
    if (above >= minimum.height) {
      const height = Math.min(clamped.height, above)
      candidates.push(
        clampToolPanelLayout(
          { ...clamped, y: timer.y - height - gap, height },
          stage,
          minimum,
        ),
      )
    }
    if (below >= minimum.height) {
      const height = Math.min(clamped.height, below)
      candidates.push(
        clampToolPanelLayout(
          { ...clamped, y: timer.y + timer.height + gap, height },
          stage,
          minimum,
        ),
      )
    }
    candidates = candidates.filter((candidate) => !overlaps(candidate, timer))
  }

  if (candidates.length === 0) {
    const left = timer.x - gap
    const right = stage.width - (timer.x + timer.width) - gap
    if (left >= minimum.width) {
      const width = Math.min(clamped.width, left)
      candidates.push(
        clampToolPanelLayout(
          { ...clamped, x: timer.x - width - gap, width },
          stage,
          minimum,
        ),
      )
    }
    if (right >= minimum.width) {
      const width = Math.min(clamped.width, right)
      candidates.push(
        clampToolPanelLayout(
          { ...clamped, x: timer.x + timer.width + gap, width },
          stage,
          minimum,
        ),
      )
    }
    candidates = candidates.filter((candidate) => !overlaps(candidate, timer))
  }

  if (candidates.length === 0) return clamped
  return candidates.reduce((best, candidate) => {
    const bestDistance = (best.x - clamped.x) ** 2 + (best.y - clamped.y) ** 2
    const candidateDistance =
      (candidate.x - clamped.x) ** 2 + (candidate.y - clamped.y) ** 2
    return candidateDistance < bestDistance ? candidate : best
  })
}

/** Bottom-right placement used when the panel has no saved layout yet. */
export function defaultToolPanelLayout(
  stage: StageSize,
  size: { width: number; height: number },
): ToolPanelLayout {
  return clampToolPanelLayout(
    {
      x: Math.round(stage.width) - Math.round(size.width) - TOOL_PANEL_GAP,
      y: Math.round(stage.height) - Math.round(size.height) - TOOL_PANEL_GAP,
      width: Math.round(size.width),
      height: Math.round(size.height),
    },
    stage,
  )
}
