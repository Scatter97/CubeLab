import { describe, expect, it } from 'vitest'
import {
  arrangeToolPanels, limitToolPanelResize, nearestFreeLayout,
  type OpenToolPanel, type ToolPanelArea,
} from './toolPanelArrangement'
import { toolPanelMinimum, type ToolPanelLayout } from './toolPanelLayout'
import { TOOL_OPTIONS } from './tools'

const area = (width: number, height: number, phone = false): ToolPanelArea => ({
  stage: { width, height },
  start: { x: 12, y: 12, width: width - 24, height: height - 24 },
  phone,
})
const box = (x: number, y: number, width = 200, height = 200): ToolPanelLayout => ({ x, y, width, height })
const panels = (count: number): OpenToolPanel[] =>
  TOOL_OPTIONS.slice(0, count).map(({ id }, slot) => ({ slot, tool: id }))

function expectApart(rects: readonly ToolPanelLayout[], stage: { width: number; height: number }) {
  rects.forEach((a, i) => {
    expect(a.x).toBeGreaterThanOrEqual(0)
    expect(a.y).toBeGreaterThanOrEqual(0)
    expect(a.x + a.width).toBeLessThanOrEqual(stage.width)
    expect(a.y + a.height).toBeLessThanOrEqual(stage.height)
    for (const b of rects.slice(i + 1)) {
      expect(a.x + a.width <= b.x || b.x + b.width <= a.x ||
        a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true)
    }
  })
}

describe('tool panel arrangement', () => {
  it('starts panels in the bottom corners and then above them', () => {
    expect([...arrangeToolPanels(panels(3), {}, area(1000, 700)).values()]).toEqual([
      box(768, 438, 220, 250), box(12, 438, 220, 250), box(768, 176, 220, 250),
    ])
  })

  it('keeps every free saved place exactly', () => {
    const layouts = { 0: box(0, 0), 1: box(200, 0, 200, 220), 2: box(400, 300, 300, 250) }
    const placed = arrangeToolPanels(panels(3), layouts, area(1000, 700))
    expect(Object.fromEntries(placed)).toEqual(layouts)
  })

  it('moves a panel saved under another to the nearest free spot', () => {
    const placed = arrangeToolPanels(panels(2), { 0: box(300, 200), 1: box(420, 210, 200, 220) }, area(1000, 700))
    expect(placed.get(0)).toEqual(box(300, 200))
    expect(placed.get(1)).toEqual(box(512, 210, 200, 220))
  })

  it('makes panels smaller before it leaves one out', () => {
    const stage = area(420, 300)
    const placed = arrangeToolPanels(panels(2), { 0: box(0, 0, 400, 300), 1: box(20, 0, 400, 300) }, stage)
    expect(placed.size).toBe(2)
    expectApart([...placed.values()], stage.stage)
  })

  it('leaves out only the panels without room', () => {
    const placed = arrangeToolPanels(panels(3), {}, area(320, 200))
    expect([...placed.keys()]).toEqual([0])
    expect(arrangeToolPanels(panels(3), {}, area(1000, 700)).size).toBe(3)
  })

  it('never overlaps or goes below the readable size, whatever was saved', () => {
    let seed = 7
    const random = (max: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return Math.floor(seed / 2147483648 * max)
    }
    for (let run = 0; run < 400; run += 1) {
      const place = area(250 + random(1400), 250 + random(800), random(2) === 0)
      const open = panels(1 + random(TOOL_OPTIONS.length))
      const layouts = Object.fromEntries(open.filter(() => random(4) > 0).map(({ slot }) =>
        [slot, box(random(1600), random(900), 100 + random(600), 100 + random(600))]))
      const placed = arrangeToolPanels(open, layouts, place)
      expect(placed.size).toBeGreaterThan(0)
      expectApart([...placed.values()], place.stage)
      for (const { slot, tool } of open) {
        const rect = placed.get(slot)
        if (!rect) continue
        expect(rect.width).toBeGreaterThanOrEqual(toolPanelMinimum(tool).width)
        expect(rect.height).toBeGreaterThanOrEqual(toolPanelMinimum(tool).height)
      }
      // Saving what is on screen changes nothing.
      const hidden = open.map(({ slot }) => slot).filter((slot) => !placed.has(slot))
      const again = arrangeToolPanels(open, { ...layouts, ...Object.fromEntries(placed) }, place, hidden)
      for (const [slot, rect] of placed) expect(again.get(slot)).toEqual(rect)
    }
  })
})

describe('moving a tool panel beside others', () => {
  const stage = { width: 1000, height: 700 }

  it('stops at the edge of another panel and passes to its far side', () => {
    const other = [box(400, 200)]
    expect(nearestFreeLayout(box(100, 200), other, stage)).toEqual(box(100, 200))
    expect(nearestFreeLayout(box(250, 200), other, stage)).toEqual(box(200, 200))
    expect(nearestFreeLayout(box(550, 220), other, stage)).toEqual(box(600, 220))
    expect(nearestFreeLayout(box(100, 0), [box(0, 0, 1000, 600)], stage)).toBeNull()
  })

  it('stops a resize at the panels beside and above', () => {
    const minimum = { width: 150, height: 170 }
    expect(limitToolPanelResize(box(100, 100, 500, 400), [box(400, 200)], minimum, 'right'))
      .toEqual(box(100, 100, 300, 400))
    expect(limitToolPanelResize(box(100, 100, 500, 400), [box(0, 100, 250, 400)], minimum, 'left'))
      .toEqual(box(250, 100, 350, 400))
    expect(limitToolPanelResize(box(100, 100, 500, 400), [box(100, 0, 500, 150)], minimum, 'right'))
      .toEqual(box(100, 150, 500, 350))
  })
})
