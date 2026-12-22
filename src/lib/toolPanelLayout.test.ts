import { describe, expect, it } from 'vitest'
import {
  TOOL_PANEL_GAP,
  TOOL_PANEL_MIN_HEIGHT,
  TOOL_PANEL_MIN_WIDTH,
  avoidTimerOverlap,
  clampToolPanelLayout,
  defaultToolPanelLayout,
  parseToolPanelLayout,
  resizeToolPanelLayout,
  toolPanelMinimum,
} from './toolPanelLayout'

describe('parseToolPanelLayout', () => {
  it('accepts a complete persisted layout', () => {
    expect(
      parseToolPanelLayout('{"x":12,"y":24,"width":220,"height":260}'),
    ).toEqual({ x: 12, y: 24, width: 220, height: 260 })
  })

  it('preserves a resized position lock', () => {
    expect(
      parseToolPanelLayout(
        '{"x":12,"y":24,"width":220,"height":260,"keepPosition":true}',
      ),
    ).toEqual({ x: 12, y: 24, width: 220, height: 260, keepPosition: true })
  })

  it('rejects missing, corrupt, and negative values', () => {
    expect(parseToolPanelLayout(null)).toBeNull()
    expect(parseToolPanelLayout('')).toBeNull()
    expect(parseToolPanelLayout('not json')).toBeNull()
    expect(parseToolPanelLayout('{"x":1,"y":2,"width":3}')).toBeNull()
    expect(
      parseToolPanelLayout('{"x":-1,"y":2,"width":3,"height":4}'),
    ).toBeNull()
    expect(
      parseToolPanelLayout('{"x":1,"y":2,"width":3,"height":null}'),
    ).toBeNull()
  })
})

describe('clampToolPanelLayout', () => {
  const stage = { width: 800, height: 500 }

  it('leaves a layout that already fits untouched', () => {
    expect(clampToolPanelLayout({ x: 40, y: 30, width: 220, height: 240 }, stage))
      .toEqual({ x: 40, y: 30, width: 220, height: 240 })
  })

  it('enforces the minimum size', () => {
    const layout = clampToolPanelLayout(
      { x: 10, y: 10, width: 40, height: 40 },
      stage,
    )
    expect(layout.width).toBe(TOOL_PANEL_MIN_WIDTH)
    expect(layout.height).toBe(TOOL_PANEL_MIN_HEIGHT)
  })

  it('pulls an oversized layout back inside the stage', () => {
    const layout = clampToolPanelLayout(
      { x: 700, y: 450, width: 400, height: 300 },
      stage,
    )
    expect(layout.width).toBe(400)
    expect(layout.height).toBe(300)
    expect(layout.x).toBe(stage.width - 400)
    expect(layout.y).toBe(stage.height - 300)
  })

  it('never grows a layout beyond the stage bounds', () => {
    const layout = clampToolPanelLayout(
      { x: 0, y: 0, width: 900, height: 700 },
      stage,
    )
    expect(layout.width).toBe(stage.width)
    expect(layout.height).toBe(stage.height)
    expect(layout.x).toBe(0)
    expect(layout.y).toBe(0)
  })

  it('keeps the panel inside a shrunken stage', () => {
    const layout = clampToolPanelLayout(
      { x: 400, y: 200, width: 220, height: 240 },
      { width: 320, height: 260 },
    )
    expect(layout.x).toBe(320 - 220)
    expect(layout.y).toBe(260 - 240)
    expect(layout.width).toBe(220)
    expect(layout.height).toBe(240)
  })

  it('rounds fractional values to whole pixels', () => {
    expect(
      clampToolPanelLayout(
        { x: 10.6, y: 20.2, width: 200.4, height: 240.8 },
        stage,
      ),
    ).toEqual({ x: 11, y: 20, width: 200, height: 241 })
  })
})

describe('avoidTimerOverlap', () => {
  const stage = { width: 800, height: 500 }
  const timer = { x: 300, y: 150, width: 200, height: 120 }

  it('leaves a panel outside the timer display untouched', () => {
    expect(
      avoidTimerOverlap({ x: 40, y: 30, width: 220, height: 240 }, stage, timer),
    ).toEqual({ x: 40, y: 30, width: 220, height: 240 })
  })

  it('moves an overlapping panel to the nearest clear side', () => {
    expect(
      avoidTimerOverlap({ x: 320, y: 170, width: 220, height: 240 }, stage, timer),
    ).toEqual({ x: 512, y: 170, width: 220, height: 240 })
  })

  it('allows panels without a measured timer to keep their layout', () => {
    expect(
      avoidTimerOverlap({ x: 320, y: 170, width: 220, height: 240 }, stage, null),
    ).toEqual({ x: 320, y: 170, width: 220, height: 240 })
  })
})

describe('toolPanelMinimum', () => {
  const stage = { width: 800, height: 500 }
  const saved = { x: 638, y: 318, width: 150, height: 170 }

  it('grows a saved layout from its bottom-right corner for a larger tool', () => {
    const { width, height } = toolPanelMinimum('timeTrend')
    expect(clampToolPanelLayout(saved, stage, { width, height })).toEqual({
      x: 788 - width, y: 488 - height, width, height,
    })
    expect(clampToolPanelLayout(saved, stage, toolPanelMinimum('drawScramble'))).toEqual(saved)
  })

  it('stops a resize at the minimum of the tool', () => {
    const minimum = toolPanelMinimum('timeTrend')
    const next = resizeToolPanelLayout(
      { x: 100, y: 100, width: 220, height: 250 }, 10, 10, stage, minimum,
    )
    expect(next).toMatchObject(minimum)
    expect(next.x + next.width).toBe(320)
    expect(next.y + next.height).toBe(350)
  })
})

describe('resizeToolPanelLayout', () => {
  const stage = { width: 800, height: 500 }

  it('keeps the bottom-left fixed for a right handle, including both size limits', () => {
    const origin = { x: 40, y: 100, width: 220, height: 250 }
    const minimum = toolPanelMinimum('timeTrend')
    expect(resizeToolPanelLayout(origin, 900, 500, stage, minimum, 'right'))
      .toEqual({ x: 40, y: 0, width: 760, height: 350 })
    expect(resizeToolPanelLayout(origin, 10, 10, stage, minimum, 'right'))
      .toEqual({ x: 40, y: 150, ...minimum })
  })

  it('keeps the bottom-right fixed while changing size', () => {
    expect(
      resizeToolPanelLayout(
        { x: 100, y: 100, width: 220, height: 250 },
        300,
        200,
        stage,
      ),
    ).toEqual({ x: 20, y: 150, width: 300, height: 200 })
  })

  it('caps growth at the stage edges while keeping the bottom-right fixed', () => {
    expect(
      resizeToolPanelLayout(
        { x: 600, y: 400, width: 150, height: 90 },
        900,
        500,
        stage,
      ),
    ).toEqual({ x: 0, y: 0, width: 750, height: 490 })
  })

  it('enforces the minimum size', () => {
    const next = resizeToolPanelLayout(
      { x: 100, y: 100, width: 220, height: 250 },
      10,
      10,
      stage,
    )
    expect(next.width).toBe(TOOL_PANEL_MIN_WIDTH)
    expect(next.height).toBe(TOOL_PANEL_MIN_HEIGHT)
    expect(next.x + next.width).toBe(320)
    expect(next.y + next.height).toBe(350)
  })
})

describe('defaultToolPanelLayout', () => {
  it('anchors a new panel to the bottom-right corner', () => {
    expect(
      defaultToolPanelLayout({ width: 800, height: 500 }, { width: 220, height: 240 }),
    ).toEqual({
      x: 800 - 220 - TOOL_PANEL_GAP,
      y: 500 - 240 - TOOL_PANEL_GAP,
      width: 220,
      height: 240,
    })
  })

  it('clamps the default when the stage is smaller than the panel', () => {
    const layout = defaultToolPanelLayout(
      { width: 200, height: 180 },
      { width: 320, height: 300 },
    )
    expect(layout.x).toBe(0)
    expect(layout.y).toBe(0)
    expect(layout.width).toBe(200)
    expect(layout.height).toBe(180)
  })
})
