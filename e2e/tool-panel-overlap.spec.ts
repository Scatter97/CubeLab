import { expect, test, type Page } from '@playwright/test'

const TIMER = '[data-testid="timer-surface"]'
const LAYOUT = 'cubelab:toolPanelLayout:v1'

async function ready(page: Page) {
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

/** Visible panels by id. Checks that none covers another or leaves the stage. */
async function panelsApart(page: Page) {
  const { stage, panels } = await page.evaluate(() => {
    const rect = (node: Element) => {
      const { x, y, width, height } = node.getBoundingClientRect()
      return { id: node.id, x, y, width, height }
    }
    return {
      stage: rect(document.querySelector('.timer-stage')!),
      panels: [...document.querySelectorAll('.tool-panel')].map(rect).filter(({ width }) => width > 0),
    }
  })
  panels.forEach((a, i) => {
    expect(a.x).toBeGreaterThanOrEqual(stage.x - 1)
    expect(a.x + a.width).toBeLessThanOrEqual(stage.x + stage.width + 1)
    expect(a.y + a.height).toBeLessThanOrEqual(stage.y + stage.height + 1)
    for (const b of panels.slice(i + 1)) {
      const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
      const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
      expect([a.id, b.id, Math.min(across, down) > 0.5]).toEqual([a.id, b.id, false])
    }
  })
  return Object.fromEntries(panels.map((panel) => [panel.id, panel]))
}

async function addPanel(page: Page) {
  await page.getByTestId('current-tool-button').click()
}

test('a dragged or resized panel stops at another one, and both keep their places', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await ready(page)
  await addPanel(page)
  await addPanel(page)
  const before = await panelsApart(page)
  const grip = (await page.locator('#tool-panel-2').getByTestId('tool-panel-drag-handle').boundingBox())!
  const start = { x: grip.x + 50, y: grip.y + 6 }
  const right = before['tool-panel']!
  const left = before['tool-panel-2']!
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  // Most of the way onto the other panel, checked at every step.
  for (let step = 1; step <= 10; step += 1) {
    await page.mouse.move(start.x + (right.x - left.x - 60) * step / 10, start.y)
    await panelsApart(page)
  }
  await page.mouse.up()
  const dropped = await panelsApart(page)
  expect(dropped['tool-panel']).toEqual(right)
  expect(Math.abs(dropped['tool-panel-2']!.x + left.width - right.x)).toBeLessThanOrEqual(1)

  const corner = (await page.locator('#tool-panel').getByTestId('tool-panel-resize-handle').boundingBox())!
  await page.mouse.move(corner.x + 6, corner.y + 6)
  await page.mouse.down()
  await page.mouse.move(corner.x - 100, corner.y - 40, { steps: 5 })
  await panelsApart(page)
  await page.mouse.up()
  const resized = await panelsApart(page)
  expect(resized['tool-panel-2']).toEqual(dropped['tool-panel-2'])
  expect(resized['tool-panel']!.height).toBeGreaterThan(right.height + 30)

  await page.reload()
  await ready(page)
  await expect(async () => expect(await panelsApart(page)).toEqual(resized)).toPass({ timeout: 5_000 })
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('panels saved on top of each other open apart, and the saved places stay', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const layout = JSON.stringify({ x: 200, y: 60, width: 240, height: 240 })
  await page.addInitScript(([key, value]) => {
    for (const slot of ['', ':2', ':3']) {
      localStorage.setItem(`${key}${slot}`, value!)
      localStorage.setItem(`cubelab:toolPanelOpen:v1${slot}`, 'true')
    }
  }, [LAYOUT, layout])
  await page.goto('/')
  await ready(page)
  await expect(page.getByTestId('tool-panel')).toHaveCount(3)
  expect(Object.keys(await panelsApart(page))).toHaveLength(3)
  expect(await page.evaluate((key) => localStorage.getItem(`${key}:3`), LAYOUT)).toBe(layout)
})

test('a full stage refuses another panel, and a small window hides panels until there is room', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await ready(page)
  const panels = page.getByTestId('tool-panel')
  const toast = page.locator('.toast')
  let open = 0
  while (open < 15) {
    await addPanel(page)
    if (await panels.count() === open) break
    open += 1
    await panelsApart(page)
  }
  expect(open).toBeGreaterThanOrEqual(4)
  expect(open).toBeLessThan(15)
  await expect(toast).toContainText('No room for another tool panel')
  const full = await panelsApart(page)
  expect(Object.keys(full)).toHaveLength(open)

  await page.setViewportSize({ width: 960, height: 560 })
  await expect(toast).toContainText('until there is room')
  const fewer = Object.keys(await panelsApart(page)).length
  expect(fewer).toBeGreaterThan(0)
  expect(fewer).toBeLessThan(open)
  await expect(panels).toHaveCount(open)

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(async () => expect(await panelsApart(page)).toEqual(full)).toPass({ timeout: 5_000 })
  await panels.first().getByTestId('tool-panel-close').click()
  await expect(panels).toHaveCount(open - 1)
  await addPanel(page)
  await expect(panels).toHaveCount(open)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('a panel hidden for lack of room takes its 3D cube along and brings it back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:currentTool:v1', 'crossSolver')
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
    localStorage.setItem('cubelab:currentTool:v1:2', 'drawScramble')
    localStorage.setItem('cubelab:toolPanelOpen:v1:2', 'true')
    localStorage.setItem('cubelab:drawScrambleMode:v1', '3d')
    localStorage.setItem('cubelab:drawScrambleModeChosen:v1', '1')
  })
  await page.goto('/')
  await ready(page)
  const host = page.locator('.scramble-draw-3d-floating-host')
  const size = async () => (await host.boundingBox())?.width ?? 0
  await expect(host).toBeVisible({ timeout: 30_000 })
  await expect.poll(size).toBeGreaterThan(50)
  await page.setViewportSize({ width: 320, height: 480 })
  await expect(page.locator('#tool-panel-2')).toBeHidden()
  await expect.poll(size).toBe(0)
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.locator('#tool-panel-2')).toBeVisible()
  await expect.poll(size).toBeGreaterThan(50)
  await panelsApart(page)
})

for (const [name, viewport] of [['phone', { width: 390, height: 844 }], ['csTimer', { width: 1280, height: 720 }]] as const) {
  test(`panels stay apart in the ${name} layout, also with a larger tool`, async ({ page }) => {
    await page.setViewportSize(viewport)
    if (name === 'csTimer') await page.addInitScript(() =>
      localStorage.setItem('cubelab:settings:v1', JSON.stringify({
        version: 20, settings: { inspectionEnabled: false, timerLayout: 'cstimer' },
      })))
    await page.goto('/')
    await ready(page)
    const add = page.getByTestId('current-tool-button').or(page.getByTestId('cstimer-tools-toggle'))
    for (let i = 0; i < 3; i += 1) await add.click()
    await expect(page.getByTestId('tool-panel').first()).toBeVisible()
    await panelsApart(page)
    await page.locator('#tool-panel').getByTestId('tool-select-button').click()
    await page.getByRole('menuitemradio', { name: 'Cross Solver', exact: true }).click()
    await panelsApart(page)
    await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  })
}

async function setOverlap(page: Page, on: boolean) {
  await page.getByTestId('settings-button').click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByRole('searchbox').fill('tool panels overlap')
  const control = dialog.getByTestId('tool-panel-overlap-setting')
  await expect(control).toBeChecked({ checked: !on })
  await control.click()
  await expect(control).toBeChecked({ checked: on })
  await page.keyboard.press('Escape')
  if (await dialog.isVisible()) await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
}

test('the setting lets panels overlap, and turning it off moves them apart until it is on again', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/')
  await ready(page)
  await addPanel(page)
  await addPanel(page)
  const right = page.locator('#tool-panel')
  const left = page.locator('#tool-panel-2')
  await setOverlap(page, true)
  const target = (await right.boundingBox())!
  const grip = (await left.getByTestId('tool-panel-drag-handle').boundingBox())!
  await page.mouse.move(grip.x + 50, grip.y + 6)
  await page.mouse.down()
  await page.mouse.move(target.x + 10, target.y - 54, { steps: 8 })
  await page.mouse.up()
  const dropped = (await left.boundingBox())!
  expect(dropped.x + dropped.width).toBeGreaterThan(target.x + 100)
  expect(dropped.y + dropped.height).toBeGreaterThan(target.y + 100)
  expect(await right.boundingBox()).toEqual(target)

  // The panel in use is in front, in both directions.
  const inFront = () => page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.tool-panel')?.id,
    [target.x + 60, target.y + 60])
  expect(await inFront()).toBe('tool-panel-2')
  await page.mouse.click(target.x + target.width - 50, target.y + target.height - 40)
  await expect.poll(inFront).toBe('tool-panel')
  await page.keyboard.press('Escape')

  await page.reload()
  await ready(page)
  await expect.poll(() => left.boundingBox()).toEqual(dropped)
  const saved = () => page.evaluate((key) => [localStorage.getItem(key), localStorage.getItem(`${key}:2`)], LAYOUT)
  const before = await saved()
  await setOverlap(page, false)
  expect(Object.keys(await panelsApart(page))).toHaveLength(2)
  expect(await saved()).toEqual(before)
  await setOverlap(page, true)
  await expect.poll(() => left.boundingBox()).toEqual(dropped)
  expect(await right.boundingBox()).toEqual(target)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('with overlap on, every tool opens and every header stays in reach', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.addInitScript(() => localStorage.setItem('cubelab:settings:v1', JSON.stringify({
    version: 41, settings: { inspectionEnabled: false, toolPanelOverlap: true },
  })))
  await page.goto('/')
  await ready(page)
  const add = page.getByTestId('current-tool-button')
  const panels = page.getByTestId('tool-panel')
  for (let open = 1; await add.isEnabled(); open += 1) {
    await add.click()
    await expect(panels).toHaveCount(open)
  }
  expect(await panels.count()).toBeGreaterThanOrEqual(15)
  // The newest panel is in front, over the ones below it, until another is used.
  await page.locator('#tool-panel').getByTestId('tool-panel-drag-handle').click()
  for (const close of await panels.getByTestId('tool-panel-close').all()) await close.click({ trial: true })
  await page.setViewportSize({ width: 960, height: 560 })
  for (const panel of await panels.all()) await expect(panel).toBeVisible()
  await expect(page.locator('.toast')).toHaveCount(0)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})
