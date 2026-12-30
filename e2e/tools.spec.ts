import { expect, test } from '@playwright/test'
import { dragWithinWindow } from './interactions'

const TIMER = '[data-testid="timer-surface"]'
const SEEDED_AT = Date.UTC(2026, 10, 21, 13, 18)
const SEEDED_SOLVE = {
  id: 'tools-solve',
  event: '333',
  rawMs: 12_340,
  penalty: 'none',
  scramble: "R U R' U' F2 D L2 B' R2 U2",
  comment: '',
  createdAt: SEEDED_AT,
}
const SEEDED_SESSIONS = {
  version: 4,
  activeSessionId: 'tools-session',
  sessions: [
    {
      id: 'tools-session',
      name: 'Tools',
      event: '333',
      createdAt: SEEDED_AT,
      updatedAt: SEEDED_AT,
      solves: [SEEDED_SOLVE],
    },
  ],
}

async function waitForApp(page: import('@playwright/test').Page) {
  await page.addInitScript((data) => {
    if (sessionStorage.getItem('tools-seeded')) return
    sessionStorage.setItem('tools-seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify(data))
  }, SEEDED_SESSIONS)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('current-tool-button').click()
  await expect(page.getByTestId('tool-panel')).toBeVisible()
}

async function selectTool(page: import('@playwright/test').Page, name: string) {
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name, exact: true }).click()
}

test('tool panel offers the csTimer-style extras without arming the timer', async ({ page, browserName }) => {
  await waitForApp(page)
  await page.getByTestId('tool-select-button').click()
  await expect(page.getByRole('menuitemradio')).toHaveCount(15)
  await page.keyboard.press('Escape')

  await selectTool(page, 'Confirm Time')
  const panel = page.getByTestId('tool-panel')
  const tool = panel.getByTestId('confirm-time-tool')
  const ok = panel.getByTestId('confirm-time-ok')
  const plusTwo = panel.getByTestId('confirm-time-plus-two')
  const dnf = panel.getByTestId('confirm-time-dnf')
  const row = page.getByTestId('history-row').first()
  await expect(tool.getByRole('button')).toHaveText(['OK', '+2', 'DNF'])
  await expect(ok).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')

  await plusTwo.click()
  await expect(plusTwo).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toContainText('14.34')
  await dnf.click()
  await expect(dnf).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toContainText('DNF')
  await ok.click()
  await expect(ok).toHaveAttribute('aria-pressed', 'true')
  await expect(row).toContainText('12.34')

  await selectTool(page, 'Statistics')
  await expect(panel.getByText('Solves', { exact: true })).toBeVisible()
  await expect(panel.getByText('Best', { exact: true })).toBeVisible()

  await selectTool(page, 'Time Distribution')
  await expect(page.locator('.tool-bar-row').first()).toBeVisible()

  await selectTool(page, 'Daily Statistics')
  await expect(page.locator('.tool-table')).toContainText('Valid/total')
  await expect(page.locator('.tool-table').getByRole('cell').first()).toHaveText(/^\d+\/\d+$/)

  await selectTool(page, 'Heat Map')
  await expect(panel.getByLabel('Heat map scope')).toBeVisible()

  await selectTool(page, 'Metronome')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  // Firefox stops its audio clock without a sound device, and tests have none.
  if (browserName !== 'firefox') await expect(page.getByText(/[1-9]\d* beats/)).toBeVisible({ timeout: 4_000 })
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('metronome applies changes live, keeps its settings and beeps during a solve with the panel closed', async ({ page, browserName }) => {
  test.skip(browserName === 'firefox', 'Firefox stops its audio clock without a sound device, and tests have none.')
  await page.addInitScript(() => {
    const tones: Array<{ frequency: number; at: number }> = []
    ;(window as unknown as { __tones: typeof tones }).__tones = tones
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when?: number) {
      tones.push({ frequency: this.frequency.value, at: when ?? 0 })
      return start.call(this, when)
    }
  })
  await waitForApp(page)
  await selectTool(page, 'Metronome')
  const tool = page.getByTestId('metronome-tool')
  const interval = tool.getByLabel('Interval (ms)')
  const beats = tool.getByTestId('metronome-beats')

  await interval.fill('250')
  await expect(tool.getByTestId('metronome-readout')).toHaveText(
    'Every 0.25 s 240 per minute',
  )
  await tool.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(beats).toHaveText(/^[3-9] beats$/, { timeout: 4_000 })
  // The interval stays editable while the click track runs.
  await interval.fill('200')
  await expect(tool.getByRole('button', { name: 'Stop', exact: true })).toBeVisible()
  await tool.getByRole('button', { name: 'Stop', exact: true }).click()
  const clicks = await page.evaluate(() =>
    (window as unknown as { __tones: Array<{ frequency: number; at: number }> }).__tones
      .filter((tone) => tone.frequency === 880)
      .map((tone) => tone.at),
  )
  expect(clicks.length).toBeGreaterThanOrEqual(3)
  expect(clicks[1]! - clicks[0]!).toBeCloseTo(0.25, 3)
  expect(clicks[2]! - clicks[1]!).toBeCloseTo(0.25, 3)

  for (const seconds of [5, 10, 15, 20]) {
    await tool.getByRole('button', { name: `Remove ${seconds} s` }).click()
  }
  // At the default width the "+" opens the cue list with its field focused.
  await tool.getByRole('button', { name: 'Add', exact: true }).click()
  const cueList = page.getByRole('dialog', { name: 'Time cues' })
  const cueField = cueList.getByLabel('Cue time in seconds')
  await expect(cueField).toBeFocused()
  await cueField.fill('0.6, 0.3')
  await cueField.press('Enter')
  await expect(cueList.getByRole('listitem')).toHaveText(['0.3 s×', '0.6 s×'])
  await page.keyboard.press('Escape')
  await expect(cueList).toHaveCount(0)
  await expect(tool.getByRole('listitem')).toHaveText(['0.3 s×', '0.6 s×'])
  await tool.getByRole('switch', { name: 'Time cues' }).click()
  await expect(tool.getByRole('switch', { name: 'Time cues' })).toBeChecked()
  await page.getByTestId('tool-panel-close').click()
  await expect(page.getByTestId('tool-panel')).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  // The panel is closed, so a button says that the cues are still on.
  const indicator = page.getByTestId('time-cues-indicator')
  await expect(indicator).toBeEnabled()
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await expect(indicator).toBeDisabled()
  await page.waitForTimeout(900)
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('2')

  const beeps = await page.evaluate(() =>
    (window as unknown as { __tones: Array<{ frequency: number; at: number }> }).__tones
      .filter((tone) => tone.frequency === 1320)
      .map((tone) => tone.at),
  )
  expect(beeps).toHaveLength(2)
  expect(beeps[1]! - beeps[0]!).toBeCloseTo(0.3, 3)

  await indicator.click()
  await expect(indicator).toHaveCount(0)
  const reopened = page.getByTestId('metronome-tool')
  await expect(reopened.getByLabel('Interval (ms)')).toHaveValue('200')
  await expect(reopened.getByRole('listitem')).toHaveText(['0.3 s×', '0.6 s×'])
  await expect(
    reopened.getByRole('switch', { name: 'Time cues' }),
  ).toBeChecked()
})

test('metronome never scrolls and keeps every cue time reachable at any panel size', async ({ page }) => {
  await waitForApp(page)
  await selectTool(page, 'Metronome')
  const panel = page.getByTestId('tool-panel')
  const tool = page.getByTestId('metronome-tool')

  const resizeBy = async (dx: number, dy: number) => {
    const handle = await page.getByTestId('tool-panel-resize-handle').boundingBox()
    expect(handle).not.toBeNull()
    if (!handle) return
    const x = handle.x + handle.width / 2
    const y = handle.y + handle.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await dragWithinWindow(page, x + dx, y + dy, 4)
    await page.mouse.up()
    await expect(panel).not.toHaveAttribute('data-interaction')
  }
  // Nothing may overflow the tool body, and it must not be scrollable.
  const expectFits = async () => {
    const report = await tool.evaluate((root) => {
      const bounds = root.getBoundingClientRect()
      const rows = Array.from(root.querySelectorAll('.metronome-body > *'))
        .filter((row) => getComputedStyle(row).display !== 'none')
        .map((row) => row.getBoundingClientRect())
      return {
        overflow: getComputedStyle(root).overflow,
        scrollable:
          root.scrollHeight > root.clientHeight ||
          root.scrollWidth > root.clientWidth,
        outside: rows.filter(
          (row) =>
            row.top < bounds.top - 0.5 ||
            row.bottom > bounds.bottom + 0.5 ||
            row.left < bounds.left - 0.5 ||
            row.right > bounds.right + 0.5,
        ).length,
      }
    })
    expect(report).toEqual({ overflow: 'hidden', scrollable: false, outside: 0 })
  }

  // Default size: the cue chips show, with the ones that do not fit behind "+N".
  await expectFits()
  await expect(tool.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
  await expect(tool.getByRole('list', { name: 'Cue times' })).toBeVisible()

  // Roomier: every row is present.
  await resizeBy(-130, -110)
  await expectFits()
  await expect(tool.getByLabel('Interval', { exact: true })).toBeVisible()
  await expect(tool.getByLabel('Volume')).toBeVisible()

  // Smallest: rows drop instead of scrolling; the essentials stay.
  await resizeBy(600, 600)
  await expectFits()
  await expect(tool.getByLabel('Interval (ms)')).toBeVisible()
  await expect(tool.getByRole('button', { name: 'Start', exact: true })).toBeVisible()
  await expect(tool.getByRole('button', { name: 'Tap tempo' })).toBeVisible()
  await expect(tool.getByRole('switch', { name: 'Time cues' })).toBeVisible()
  await expect(tool.getByLabel('Interval', { exact: true })).toBeHidden()
  await expect(tool.getByRole('list', { name: 'Cue times' })).toBeHidden()

  // The count button opens the full, editable list outside the clipped body.
  await tool.getByTestId('metronome-cue-count').click()
  const list = page.getByRole('dialog', { name: 'Time cues' })
  await expect(list.getByRole('listitem')).toHaveText(['5 s×', '10 s×', '15 s×', '20 s×'])
  const field = list.getByLabel('Cue time in seconds')
  await field.fill('7.5')
  await field.press('Enter')
  await list.getByRole('button', { name: 'Remove 20 s' }).click()
  await expect(list.getByRole('listitem')).toHaveText(['5 s×', '7.5 s×', '10 s×', '15 s×'])
  const viewport = page.viewportSize()
  const box = await list.boundingBox()
  expect(box).not.toBeNull()
  if (box && viewport) {
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width)
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height)
  }
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await expect(tool.getByTestId('metronome-cue-count')).toBeFocused()
  await expect(tool.getByTestId('metronome-cue-count')).toHaveText('4 times')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('every tool stays readable at its minimum size', async ({ page }) => {
  await waitForApp(page)
  const panel = page.getByTestId('tool-panel')
  const minimums = [
    ['Draw Scramble', 150, 170],
    ['Seeded Scrambles', 180, 220],
    ['Time Trend', 180, 200],
    ['Confirm Time', 150, 170],
    ['Add Comment', 150, 120],
    ['Add Tags', 180, 156],
    ['Statistics', 180, 200],
    ['Time Distribution', 150, 170],
    ['Daily Statistics', 180, 200],
    ['Heat Map', 180, 200],
    ['Metronome', 150, 170],
    ['Cross Solver', 210, 240],
    ['Letter Pairs', 210, 240],
    ['Today', 210, 240],
  ] as const
  // The smallest tool, so that every other one has to grow.
  await selectTool(page, 'Add Comment')
  const handle = (await page.getByTestId('tool-panel-resize-handle').boundingBox())!
  await page.mouse.move(handle.x + 6, handle.y + 6)
  await page.mouse.down()
  await dragWithinWindow(page, handle.x + 600, handle.y + 600, 4)
  await page.mouse.up()
  await expect(panel).not.toHaveAttribute('data-interaction')
  const smallest = (await panel.boundingBox())!

  for (const [name, width, height] of minimums) {
    await selectTool(page, name)
    const box = (await panel.boundingBox())!
    expect([name, Math.round(box.width), Math.round(box.height)]).toEqual([name, width, height])
    // A larger tool grows away from the anchored bottom-right corner.
    expect(Math.abs(box.x + box.width - smallest.x - smallest.width)).toBeLessThanOrEqual(1)
    expect(Math.abs(box.y + box.height - smallest.y - smallest.height)).toBeLessThanOrEqual(1)
    const hidden = await panel.locator('.scramble-draw-stage').evaluate((stage) =>
      [stage, ...stage.querySelectorAll('.tool-scroll, .tag-tool, .comment-tool, .time-trend, .tool-stat-grid > div')]
        .filter((node) => node.scrollHeight > node.clientHeight + 1 || node.scrollWidth > node.clientWidth + 1)
        .map((node) => node.className || node.tagName))
    expect([name, hidden]).toEqual([name, []])
  }
})

test('Confirm Time buttons fill the panel and grow with it', async ({ page }) => {
  await waitForApp(page)
  await selectTool(page, 'Confirm Time')
  const tool = page.getByTestId('confirm-time-tool')
  await expect(tool.getByRole('textbox')).toHaveCount(0)
  const measure = () => tool.evaluate((element) => {
    const area = element.querySelector('.confirm-time-results')!.getBoundingClientRect()
    const buttons = [...element.querySelectorAll('button')]
    const boxes = buttons.map((button) => button.getBoundingClientRect())
    return {
      filled: boxes.reduce((sum, box) => sum + box.width * box.height, 0) / (area.width * area.height),
      sideBySide: boxes[0].top === boxes[2].top,
      smallest: Math.min(...boxes.map((box) => box.width * box.height)),
      font: parseFloat(getComputedStyle(buttons[0]).fontSize),
      clipped: buttons.some((button) => button.scrollWidth > button.clientWidth || button.scrollHeight > button.clientHeight),
    }
  })
  const resize = async (dx: number, dy: number) => {
    const handle = (await page.getByTestId('tool-panel-resize-handle').boundingBox())!
    await page.mouse.move(handle.x + 6, handle.y + 6)
    await page.mouse.down()
    await dragWithinWindow(page, handle.x + 6 + dx, handle.y + 6 + dy, 4)
    await page.mouse.up()
    await expect(page.getByTestId('tool-panel')).not.toHaveAttribute('data-interaction')
  }

  await resize(600, 600)
  const small = await measure()
  await resize(-60, -160)
  const tall = await measure()
  await resize(-200, 100)
  const wide = await measure()

  for (const size of [small, tall, wide]) {
    expect(size.filled).toBeGreaterThan(0.75)
    expect(size.clipped).toBe(false)
  }
  expect(tall.sideBySide).toBe(false)
  expect(wide.sideBySide).toBe(true)
  for (const size of [tall, wide]) {
    expect(size.smallest).toBeGreaterThan(small.smallest)
    expect(size.font).toBeGreaterThan(small.font)
  }
})

test('typing with Add Comment open comments on the latest solve and leaves Space to the timer', async ({ page }) => {
  await waitForApp(page)
  await selectTool(page, 'Add Comment')
  await page.getByTestId('current-tool-button').click()
  const second = page.locator('#tool-panel-2')
  await second.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Confirm Time', exact: true }).click()
  const timer = page.locator(TIMER)
  const comment = page.getByRole('textbox', { name: 'Comment on the latest solve' })
  const rowComment = page.getByTestId('history-row').first().locator('.history-comment')

  // The first letter opens the box and is kept, also from a focused result button.
  await page.getByTestId('confirm-time-plus-two').click()
  await page.keyboard.type('good cross')
  await expect(comment).toBeFocused()
  await expect(comment).toHaveValue('good cross')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(rowComment).toHaveText('good cross')

  // Enter leaves the box, and typing again continues at the end.
  await page.keyboard.press('Enter')
  await expect(comment).not.toBeFocused()
  await page.keyboard.type('!')
  await expect(comment).toHaveValue('good cross!')
  await page.keyboard.press('Escape')
  await expect(comment).not.toBeFocused()
  await expect(rowComment).toHaveText('good cross!')

  // An open solve menu keeps its keys in its own comment box, not the tool's.
  await page.getByTestId('history-main').first().click()
  const menu = page.getByRole('menu', { name: 'Solve 1 actions' })
  await expect(menu).toBeVisible()
  await page.keyboard.type('x')
  await expect(comment).not.toBeFocused()
  await expect(menu.getByRole('textbox', { name: 'Solve comment' })).toBeFocused()
  await expect(menu.getByRole('textbox', { name: 'Solve comment' })).toHaveValue('good cross!x')
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()
  await expect(comment).toHaveValue('good cross!x')

  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await page.waitForTimeout(100)
  // A palm stop lands on neighbouring keys as well.
  await page.keyboard.press('Space')
  await page.keyboard.press('b')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  await expect(comment).toHaveValue('')
  await expect(comment).not.toBeFocused()

  await page.waitForTimeout(600)
  await page.keyboard.type('b')
  await expect(comment).toHaveValue('b')
})

test('Add Tags tags the latest solve and gives the keyboard back to the timer', async ({ page }) => {
  await waitForApp(page)
  await selectTool(page, 'Add Tags')
  const timer = page.locator(TIMER)
  const tool = page.getByTestId('tag-tool')
  const tags = page.getByTestId('history-row').first().locator('.solve-tags')
  const solve = async (count: string) => {
    await page.keyboard.down('Space')
    await expect(timer).toHaveAttribute('data-phase', 'ready')
    await page.keyboard.up('Space')
    await expect(timer).toHaveAttribute('data-phase', 'running')
    // Nothing in the tool works during a solve.
    await expect(tool.getByRole('textbox')).toHaveCount(0)
    for (const button of await tool.getByRole('button').all()) await expect(button).toBeDisabled()
    await page.waitForTimeout(100)
    await page.keyboard.press('Space')
    await expect(timer).toHaveAttribute('data-phase', 'idle')
    await expect(page.getByTestId('solve-count')).toHaveText(count)
    // The timer ignores a press for 250 ms after a stop.
    await page.waitForTimeout(300)
  }

  await tool.getByRole('button', { name: 'Add tag PLL Skip' }).click()
  await expect(tags).toContainText('PLL Skip')
  await solve('2')

  // Spaces typed in the box belong to the tag. Enter saves it and closes the box.
  await tool.getByRole('button', { name: 'New tag' }).click()
  await expect(tool.getByRole('textbox', { name: 'New tag' })).toBeFocused()
  await page.keyboard.type('my new cube')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await page.keyboard.press('Enter')
  await expect(tool.getByRole('textbox')).toHaveCount(0)
  await expect(tags).toHaveText('my new cube')
  await expect(page.locator('body')).toBeFocused()
  await solve('3')

  // Escape keeps what was typed, as it does for a comment.
  await tool.getByRole('button', { name: 'New tag' }).click()
  await page.keyboard.type('pop')
  await page.keyboard.press('Escape')
  await expect(tags).toHaveText('pop')
  await tool.getByRole('button', { name: 'Remove tag pop' }).click()
  await expect(tags).toHaveCount(0)
  await solve('4')
})

test('the small tools open small, and stay so beside and above other panels', async ({ page }) => {
  await waitForApp(page)
  await selectTool(page, 'Add Comment')
  const add = page.getByTestId('current-tool-button')
  const panels = page.getByTestId('tool-panel')
  expect((await panels.boundingBox())!.height).toBe(120)
  await add.click()
  await panels.last().getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Add Tags', exact: true }).click()
  expect((await panels.last().boundingBox())!.height).toBe(156)
  const bottoms = await panels.evaluateAll(all => all.map(panel => panel.getBoundingClientRect().bottom))
  expect(bottoms[0]).toBeCloseTo(bottoms[1], 0)
  // Another tool in the same panel gets its normal height back.
  await panels.first().getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Statistics', exact: true }).click()
  expect((await panels.first().boundingBox())!.height).toBeGreaterThanOrEqual(200)
})

test('a saved choice to hide the old comment box changes nothing now', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('hidden-seeded')) return
    sessionStorage.setItem('hidden-seeded', '1')
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 40, settings: { inspectionEnabled: false, showConfirmTimeComment: false },
    }))
  })
  await waitForApp(page)
  await selectTool(page, 'Confirm Time')
  await expect(page.getByTestId('confirm-time-tool').getByRole('textbox')).toHaveCount(0)
  await selectTool(page, 'Add Comment')
  await expect(page.getByRole('textbox', { name: 'Comment on the latest solve' })).toBeEnabled()
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-timer').click()
  await expect(page.getByTestId('timer-type-to-comment')).toBeVisible()
  await expect(page.getByText('Confirm Time comment box')).toHaveCount(0)
})

test('typed time entry never moves typing into the Add Comment box', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('typed-seeded')) return
    sessionStorage.setItem('typed-seeded', '1')
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 26, settings: { inspectionEnabled: false, solveEntryMode: 'typing' },
    }))
  })
  await waitForApp(page)
  await selectTool(page, 'Add Comment')
  const comment = page.getByRole('textbox', { name: 'Comment on the latest solve' })
  await page.locator('.session-caption').click()
  await page.keyboard.type('a')
  await expect(comment).not.toBeFocused()
  await expect(comment).toHaveValue('')

  // The box itself still works, and digits go back to the time once it is left.
  await comment.click()
  await page.keyboard.type('pop 2')
  await page.keyboard.press('Enter')
  await page.keyboard.type('9')
  await expect(comment).toHaveValue('pop 2')
  await expect(page.getByTestId('time-entry')).toHaveValue('9')
})

test('saving a comment or a penalty never blinks the open tool', async ({ page }) => {
  await waitForApp(page)
  const watch = () => page.evaluate(() => {
    const view = window as unknown as { __locks: number; __lockWatch?: MutationObserver }
    view.__lockWatch?.disconnect()
    view.__locks = 0
    view.__lockWatch = new MutationObserver((changes) => { view.__locks += changes.length })
    view.__lockWatch.observe(document.querySelector('[data-testid="tool-panel"]')!, {
      subtree: true, attributes: true, attributeFilter: ['disabled', 'data-timer-active'],
    })
  })
  const locks = () => page.evaluate(() => (window as unknown as { __locks: number }).__locks)
  const row = page.getByTestId('history-row').first()

  for (const [name, text] of [['Add Comment', 'one'], ['Add Tags', 'tagged'], ['Confirm Time', 'result'], ['Time Trend', 'two'], ['Heat Map', 'three']] as const) {
    await selectTool(page, name)
    await page.getByTestId('history-main').first().click()
    await page.getByRole('menuitem', { name: /^(Add|Edit) comment$/ }).click()
    await watch()
    await page.getByRole('textbox', { name: 'Solve comment' }).fill(text)
    await expect(row.locator('.history-comment')).toHaveText(text)
    await page.keyboard.press('Escape')
    // The tools follow a frame or two after the row.
    await page.waitForTimeout(100)
    expect([name, await locks()]).toEqual([name, 0])
  }

  await selectTool(page, 'Confirm Time')
  await watch()
  await page.getByTestId('confirm-time-plus-two').click()
  await expect(row).toContainText('14.34')
  await expect(page.getByTestId('confirm-time-plus-two')).toBeFocused()
  await page.waitForTimeout(100)
  expect(await locks()).toBe(0)

  await selectTool(page, 'Add Comment')
  await watch()
  const comment = page.getByRole('textbox', { name: 'Comment on the latest solve' })
  await comment.fill('four')
  await expect(row.locator('.history-comment')).toHaveText('four')
  await expect(comment).toBeFocused()
  await page.waitForTimeout(100)
  expect(await locks()).toBe(0)
})

test('remembers the last selected tool after reload', async ({ page }) => {
  await waitForApp(page)
  await selectTool(page, 'Time Trend')
  await expect(page.getByTestId('tool-select-button')).toContainText('Time Trend')
  await page.getByTestId('tool-panel-close').click()
  await expect(page.getByTestId('tool-panel')).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('tool-panel')).toHaveCount(0)
  await page.getByTestId('current-tool-button').click()
  await expect(page.getByTestId('tool-select-button')).toContainText('Time Trend')
  await expect(page.getByTestId('time-trend-svg')).toBeVisible()
  await expect(page.getByTestId('time-trend-legend')).toContainText('ao12')
  await expect(page.getByTestId('time-trend-expand')).toHaveCount(0)
})

test('every tool reflows during a resize gesture before release', async ({ page }) => {
  await waitForApp(page)
  const panel = page.getByTestId('tool-panel')
  const tools = [
    ['Draw Scramble', '.scramble-draw-stage'],
    ['Cross Solver', '.cross-solver-kinds'],
    ['Letter Pairs', '.blind-prompt'],
    ['Today', '.tool-today'],
    ['Seeded Scrambles', '.seeded-scrambles-actions'],
    ['Time Trend', '.time-trend-chart'],
    ['Confirm Time', '[data-testid="confirm-time-tool"]'],
    ['Add Comment', '[data-testid="comment-tool"]'],
    ['Add Tags', '[data-testid="tag-tool"]'],
    ['Statistics', '.tool-stat-grid'],
    ['Time Distribution', '.tool-bars'],
    ['Daily Statistics', '.tool-table'],
    ['Heat Map', '.daily-calendar'],
    ['Metronome', '.metronome-tempo'],
    ['Scramble Sheet', '.scramble-sheet-setup'],
  ] as const

  // Start wide enough that no tool reaches its narrowest size on the way.
  const start = (await page.getByTestId('tool-panel-resize-handle').boundingBox())!
  await page.mouse.move(start.x + 6, start.y + 6)
  await page.mouse.down()
  await page.mouse.move(start.x - 34, start.y - 34, { steps: 2 })
  await page.mouse.up()

  for (const [name, selector] of tools) {
    await selectTool(page, name)
    const content = panel.locator(selector)
    await expect(content).toBeVisible()
    const before = await content.boundingBox()
    const panelBefore = await panel.boundingBox()
    expect(before).not.toBeNull()
    expect(panelBefore).not.toBeNull()
    if (!before || !panelBefore) return

    const handle = await page.getByTestId('tool-panel-resize-handle').boundingBox()
    expect(handle).not.toBeNull()
    if (!handle) return
    const centre = {
      x: handle.x + handle.width / 2,
      y: handle.y + handle.height / 2,
    }
    await page.mouse.move(centre.x, centre.y)
    await page.mouse.down()
    // Small enough that the last tool still starts above the narrowest panel.
    await page.mouse.move(centre.x + 3, centre.y + 3, { steps: 2 })
    await expect(panel).toHaveAttribute('data-interaction', 'resize')
    await expect(panel).toHaveClass(/is-live-resize/)
    await expect
      .poll(async () => (await content.boundingBox())?.width ?? Infinity)
      .toBeLessThan(before.width)
    await page.mouse.up()
    await expect(panel).not.toHaveAttribute('data-interaction')
    const panelAfter = await panel.boundingBox()
    expect(panelAfter).not.toBeNull()
    if (panelAfter) {
      expect(
        Math.abs(
          panelAfter.x + panelAfter.width -
            (panelBefore.x + panelBefore.width),
        ),
      ).toBeLessThanOrEqual(1)
      expect(
        Math.abs(
          panelAfter.y + panelAfter.height -
            (panelBefore.y + panelBefore.height),
        ),
      ).toBeLessThanOrEqual(1)
      expect(panelAfter.width).toBeLessThan(panelBefore.width)
      expect(panelAfter.height).toBeLessThan(panelBefore.height)
    }
    await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  }
})

test('statistics keeps an all-DNF session visible and shows only valid distribution entries', async ({ page }) => {
  const at = Date.UTC(2026, 10, 22, 12, 0, 0)
  const dnfSolve = {
    ...SEEDED_SOLVE,
    createdAt: at,
    penalty: 'dnf',
  }
  const data = {
    version: 7,
    activeSessionId: 'dnf-session',
    sessions: [{
      id: 'dnf-session',
      name: 'DNF session',
      event: '333',
      createdAt: at,
      updatedAt: at,
      solves: [
        { ...dnfSolve, id: 'dnf-1' },
        { ...dnfSolve, id: 'dnf-2', createdAt: at - 1_000 },
        { ...dnfSolve, id: 'dnf-3', createdAt: at - 2_000 },
      ],
    }],
  }
  await page.addInitScript(session => {
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify(session))
  }, data)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('current-tool-button').click()
  await selectTool(page, 'Statistics')

  const panel = page.getByTestId('tool-panel')
  const rows = panel.locator('.tool-stat-grid > div')
  await expect(rows.nth(0)).toContainText('3')
  await expect(rows.nth(1)).toContainText('0')
  await expect(rows.nth(2)).toContainText('3')
  await expect(panel.getByTestId('statistics-all-dnf')).toHaveText(
    '100% DNF. That’s consistency.',
  )

  await selectTool(page, 'Time Distribution')
  await expect(panel.getByText('No valid solves to distribute.')).toBeVisible()
  await expect(panel.getByTestId('statistics-all-dnf')).toHaveCount(0)
})

async function expectDistributionToFit(table: import('@playwright/test').Locator) {
  await expect.poll(() => table.evaluate(el => {
    const bounds = el.getBoundingClientRect()
    return el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth &&
      [...el.querySelectorAll('[role="row"]')].every(row => {
        const rect = row.getBoundingClientRect()
        const [range, count, pair] = [...row.children].map(cell => cell.getBoundingClientRect())
        // Firefox reports edges that touch with a rounding error below 0.001 px.
        return range.right <= count.left + 0.01 && count.right <= pair.left + 0.01 &&
          Math.abs(count.top + count.height / 2 - pair.top - pair.height / 2) < 1 &&
          rect.top >= bounds.top - 0.5 && rect.bottom <= bounds.bottom + 0.5 &&
          [...row.children].every(cell => {
            const box = cell.getBoundingClientRect()
            return parseFloat(getComputedStyle(cell).fontSize) >= 10 &&
              box.top >= rect.top - 0.5 && box.bottom <= rect.bottom + 0.5 &&
              box.left >= bounds.left - 0.5 && box.right <= bounds.right + 0.5 &&
              cell.scrollWidth <= cell.clientWidth + 1
          })
      })
  })).toBe(true)
}

test('distribution drops slowest ranges first and restores them when enlarged', async ({ page }) => {
  const solves = [12, 11, 13, 12, 10, 14, 15, 16, 17, 18].map((seconds, i) => ({
    ...SEEDED_SOLVE, id: 'range-' + i, rawMs: seconds * 1000, createdAt: SEEDED_AT - i * 1000,
  }))
  await page.addInitScript(data => {
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify(data))
  }, { ...SEEDED_SESSIONS, sessions: [{ ...SEEDED_SESSIONS.sessions[0], solves }] })
  await page.goto('/')
  // A scramble that arrives later changes the stage, which ends a resize.
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('current-tool-button').click()
  await selectTool(page, 'Time Distribution')
  const table = page.getByRole('table', { name: 'Time distribution' })
  const rows = table.locator('.tool-bar-row')
  await expect(rows).toHaveCount(9)
  await expectDistributionToFit(table)
  const original = await rows.allTextContents()
  await expect(rows.nth(2)).toContainText('2/4')
  const handle = page.getByTestId('tool-panel-resize-handle')
  const resize = async (dx: number, dy: number) => {
    const rect = (await handle.boundingBox())!
    const x = rect.x + rect.width / 2
    const y = rect.y + rect.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await dragWithinWindow(page, x + dx, y + dy, 4)
    await expect(page.getByTestId('tool-panel')).toHaveClass(/is-live-resize/)
    await expectDistributionToFit(table)
    await page.mouse.up()
    await expectDistributionToFit(table)
    const visible = await rows.allTextContents()
    expect(visible).toEqual(original.slice(0, visible.length))
  }

  const barWidth = () => rows.first().locator('.tool-bar-track').evaluate(el => el.clientWidth)
  const rowHeight = () => rows.first().evaluate(el => el.clientHeight)
  const initialWidth = await barWidth()
  const initialHeight = await rowHeight()
  await resize(-160, 0)
  expect(await barWidth()).toBeGreaterThan(initialWidth)
  await resize(0, -130)
  expect(await rowHeight()).toBeGreaterThan(initialHeight)
  await expect(rows).toHaveCount(original.length)
  await resize(0, 230)
  await expect(rows).toHaveCount(7)
  await expect(rows.last()).toContainText('16–16.99')
  await resize(250, 0)
  await expect(rows).toHaveCount(7)
  await expect(rows.last()).toContainText('16–16.99')
  await expect(rows.first().locator('.tool-bar-track')).toBeHidden()
  await expect(rows.last()).toBeInViewport()
  await expect(table.getByText('Count', { exact: true })).toBeInViewport()
  await resize(-230, -210)
  await expect(rows).toHaveCount(original.length)
  expect(await rows.allTextContents()).toEqual(original)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

async function openDistribution(page: import('@playwright/test').Page, count: number, startMs: number) {
  await page.addInitScript(({ data, count, startMs }) => {
    const session = data.sessions[0]!
    session.solves = Array.from({ length: count }, (_, i) => ({
      ...session.solves[0]!, id: 'phone-' + i,
      rawMs: startMs + (i % 6) * 10_000, createdAt: session.createdAt - i * 1000,
    }))
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify(data))
  }, { data: SEEDED_SESSIONS, count, startMs })
  await page.goto('/')
  await page.getByTestId('current-tool-button').click()
  await selectTool(page, 'Time Distribution')
  return page.getByRole('table', { name: 'Time distribution' })
}

test('phone distribution fits four-digit totals without overlapping rows', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  const table = await openDistribution(page, 1200, 10_000)
  await expect(table.locator('.distribution-pair').last()).toHaveText('1,200/1,200')
  await expectDistributionToFit(table)

  // At minimum width the streak must stay beside its count, including
  // when both sides of the slash contain thousands separators.
  const panel = page.getByTestId('tool-panel')
  await panel.evaluate(el => {
    el.style.width = '150px'
    el.style.height = '170px'
  })
  await expect(table.locator('.distribution-pair').last()).toHaveText('1,200/1,200')
  await expectDistributionToFit(table)
})

test('distribution keeps five-digit totals aligned with long ranges', async ({ page }) => {
  const table = await openDistribution(page, 10_000, 110_000)
  const panel = page.getByTestId('tool-panel')
  for (const width of [150, 217, 224]) {
    await panel.evaluate((el, px) => { el.style.width = px + 'px' }, width)
    await expect(table.locator('.distribution-pair').last()).toHaveText(
      width === 150 ? '10000/10000' : '10,000/10,000',
    )
    await expectDistributionToFit(table)
  }
})

test('tool handle switches corners during a drag without covering the close button', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await waitForApp(page)
  const panel = page.getByTestId('tool-panel')
  const resize = panel.getByTestId('tool-panel-resize-handle')
  const header = (await panel.getByTestId('tool-panel-drag-handle').boundingBox())!
  const stage = (await page.locator('.timer-stage').boundingBox())!
  const start = header.x + 32
  const y = header.y + header.height / 2
  await expect(resize).toHaveCSS('cursor', 'nwse-resize')
  await page.mouse.move(start, y)
  await page.mouse.down()
  await page.mouse.move(stage.x + 64, y, { steps: 6 })
  await expect(resize).toHaveCSS('cursor', 'nesw-resize')
  const left = (await panel.boundingBox())!
  const corner = (await resize.boundingBox())!
  const close = (await panel.getByTestId('tool-panel-close').boundingBox())!
  expect(Math.abs(corner.x + corner.width - left.x - left.width)).toBeLessThan(2)
  expect(Math.abs(corner.y - left.y)).toBeLessThan(2)
  expect(close.x + close.width).toBeLessThanOrEqual(corner.x)
  // Close moves to the corner opposite the handle.
  expect(close.x - left.x).toBeLessThan(12)
  await page.mouse.move(start, y, { steps: 6 })
  await expect(resize).toHaveCSS('cursor', 'nwse-resize')
  await page.mouse.up()
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('adds independent panels at opposite corners, remembers changes and reuses a closed spot', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await waitForApp(page)
  const add = page.getByTestId('current-tool-button')
  const panels = page.getByTestId('tool-panel')
  const first = panels.nth(0)
  const second = panels.nth(1)
  const original = (await first.boundingBox())!
  await add.click()
  await expect(panels).toHaveCount(2)
  const left = (await second.boundingBox())!
  expect(left.x + left.width).toBeLessThan(original.x)
  expect(left.y + left.height).toBeCloseTo(original.y + original.height, 0)
  await expect(first).toHaveAttribute('data-tool', 'drawScramble')
  await expect(second).toHaveAttribute('data-tool', 'timeTrend')
  await second.getByTestId('tool-select-button').click()
  await expect(second.getByRole('menuitemradio', { name: 'Draw Scramble' })).toBeDisabled()
  await second.getByRole('menuitemradio', { name: 'Statistics', exact: true }).click()
  await expect(first.getByTestId('scramble-net')).toBeVisible()
  const handle = (await second.getByTestId('tool-panel-resize-handle').boundingBox())!
  await page.mouse.move(handle.x + 6, handle.y + 6)
  await page.mouse.down()
  await page.mouse.move(handle.x - 24, handle.y + 31, { steps: 4 })
  await page.mouse.up()
  const resized = (await second.boundingBox())!
  expect(resized.width).toBeCloseTo(left.width - 30, 0)
  expect(resized.x).toBeCloseTo(left.x, 0)
  expect(resized.y + resized.height).toBeCloseTo(left.y + left.height, 0)
  expect(await first.boundingBox()).toEqual(original)
  await add.click()
  await expect(panels).toHaveCount(3)
  const third = (await panels.nth(2).boundingBox())!
  expect(third.y + third.height).toBeLessThan((await first.boundingBox())!.y)
  expect(await panels.evaluateAll(nodes => new Set(nodes.map(node => node.id)).size)).toBe(3)
  await first.getByTestId('tool-panel-close').click()
  await expect(panels).toHaveCount(2)
  await expect(add).toBeFocused()
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible()
  await expect(panels).toHaveCount(2)
  const stats = page.locator('.tool-panel[data-tool="statistics"]')
  await expect(stats).toBeVisible()
  // The panel settles once the layout around it is measured.
  await expect(async () => {
    const box = (await stats.boundingBox())!
    for (const side of ['x', 'y', 'width', 'height'] as const) expect(box[side]).toBeCloseTo(resized[side], 0)
  }).toPass({ timeout: 5_000 })
  await expect(stats.getByTestId('tool-panel-resize-handle')).toHaveCSS('cursor', 'nesw-resize')
  await add.click()
  await expect(panels).toHaveCount(3)
  expect(await page.locator('.tool-panel[data-tool="drawScramble"]').boundingBox()).toEqual(original)
  await stats.getByTestId('tool-panel-close').click()
  await expect(panels).toHaveCount(2)
  await expect(page.getByTestId('scramble-net')).toBeVisible()
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('two phone panels keep both close buttons and the left Function menu reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await waitForApp(page)
  await page.getByTestId('current-tool-button').click()
  const panels = page.getByTestId('tool-panel')
  await expect(panels).toHaveCount(2)
  await panels.last().getByTestId('tool-select-button').click()
  await expect(page.getByTestId('tool-select-menu')).toBeInViewport({ ratio: 1 })
  await page.getByRole('menuitemradio', { name: 'Confirm Time' }).click()
  await panels.first().getByTestId('tool-panel-close').click()
  await expect(panels).toHaveAttribute('data-tool', 'confirmTime')
  await panels.last().getByTestId('tool-panel-close').click()
  await expect(panels).toHaveCount(0)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('crowded panels can be brought forward and the add button returns after closing one', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await waitForApp(page)
  const add = page.getByTestId('current-tool-button')
  const panels = page.getByTestId('tool-panel')
  for (let i = 1; i < 15; i++) await add.click()
  await expect(panels).toHaveCount(15)
  await expect(add).toBeDisabled()
  for (const close of await panels.getByTestId('tool-panel-close').all()) {
    await close.click({ trial: true })
  }
  const trend = page.locator('.tool-panel[data-tool="timeTrend"]')
  await trend.getByTestId('tool-select-button').click()
  await expect(trend).toHaveAttribute('data-front', 'true')
  await expect(trend.getByRole('menuitemradio', { disabled: true })).toHaveCount(14)
  await page.keyboard.press('Escape')
  await trend.getByTestId('tool-panel-close').click()
  await expect(panels).toHaveCount(14)
  await expect(add).toBeEnabled()
  await add.click()
  await expect(trend).toBeVisible()
  await trend.getByTestId('tool-panel-close').click({ trial: true })
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})
