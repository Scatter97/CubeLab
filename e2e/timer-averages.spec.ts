import { expect, test, type Page } from '@playwright/test'

// Synthetic history only; each test runs in a fresh browser context.
async function seed(page: Page, solves: number, settings: Record<string, unknown>) {
  await page.addInitScript(([solves, settings]) => {
    if (sessionStorage.getItem('seeded-averages')) return
    sessionStorage.setItem('seeded-averages', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'main', sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
        solves: Array.from({ length: solves as number }, (_, i) => ({
          id: 'solve-' + i, rawMs: 12000 + i * 100, event: '333', createdAt: now - i * 1000,
          penalty: 'none', comment: '', scramble: 'R U',
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 21, settings: { inspectionEnabled: false, ...(settings as object) },
    }))
  }, [solves, settings] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

async function setTimerAverage(page: Page, label: 'ao5' | 'ao12', checked: boolean) {
  await page.getByTestId('settings-button').click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByTestId('settings-category-timer').click()
  await dialog.getByRole('checkbox', { name: `${label} below the timer` }).setChecked(checked)
  await dialog.getByTestId('settings-done').click()
  await expect(dialog).toBeHidden()
}

const center = async (page: Page, selector: string) => {
  const box = await page.locator(selector).boundingBox()
  if (!box) throw new Error(selector + ' has no box')
  return box.y + box.height / 2
}

/** Vertical room between the time and the averages, and the averages and the bar. */
const averagesFit = (page: Page, above = '[data-testid="timer-display"]') => page.evaluate((above) => {
  const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
  const stage = rect('.timer-stage'), top = rect(above), averages = rect('.quick-stats'), bar = rect('.meter-zone')
  return {
    below: averages.top - top.bottom,
    aboveBar: bar.top - averages.bottom,
    offCenter: Math.abs(averages.left + averages.right - top.left - top.right) / 2,
    inStage: averages.left >= stage.left && averages.right <= stage.right && averages.bottom <= stage.bottom,
    fontSize: parseFloat(getComputedStyle(document.querySelector('.quick-stats')!).fontSize),
    text: document.querySelector('.quick-stats')!.textContent,
  }
}, above)

/** Whether ao5 and ao12 are on separate rows, and share a right edge. */
const rowsOf = (page: Page) => page.evaluate(() => {
  const [ao5, ao12] = [...document.querySelectorAll('.quick-stats > *')].map(row => row.lastElementChild!.getBoundingClientRect())
  return { rows: ao12.top >= ao5.bottom - 1 ? 2 : 1, rightAligned: Math.abs(ao5.right - ao12.right) < 1 }
})

const averageLook = (page: Page) => page.locator('.quick-stats strong').first().evaluate(element => {
  const { color, fontWeight } = getComputedStyle(element)
  return { color, fontWeight }
})

test('a new user sees ao5 and ao12 directly below the time in the default layout', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
  await expect(page.getByTestId('timer-workspace')).toHaveAttribute('data-layout', 'separate')
  const fit = await averagesFit(page)
  expect(fit).toMatchObject({ inStage: true, text: 'ao5—ao12—' })
  expect(fit.below).toBeGreaterThan(0)
  expect(fit.below).toBeLessThan(40)
  expect(fit.fontSize).toBeGreaterThan(24)
  expect(await rowsOf(page)).toEqual({ rows: 2, rightAligned: true })
})

for (const { name, width, height, settings } of [
  { name: 'separate', width: 1440, height: 900, settings: { timerLayout: 'separate' } },
  { name: 'separate in a short window', width: 1024, height: 600, settings: { timerLayout: 'separate' } },
  { name: 'merged with seven-segment digits', width: 1280, height: 640, settings: { timerLayout: 'merged', timerFont: 'segmented' } },
  { name: 'phone', width: 375, height: 812, settings: { timerLayout: 'cstimer' } },
  { name: 'phone on its side', width: 812, height: 375, settings: {} },
]) {
  test(`the averages sit between the time and the progress bar: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await seed(page, 12, settings)
    await expect(page.locator('.quick-stats')).toHaveText(/ao5\s*12\.\d\d\s*ao12\s*12\.\d\d/)
    const fit = await averagesFit(page)
    expect(fit.inStage).toBe(true)
    expect(fit.offCenter).toBeLessThan(2)
    expect(fit.below).toBeGreaterThan(0)
    expect(fit.aboveBar).toBeGreaterThanOrEqual(0)
    expect(fit.fontSize).toBeGreaterThanOrEqual(14)
    // The surface hides its drawing, so the footer reads them out.
    await expect(page.getByRole('group', { name: 'Current averages' })).toHaveText(/^ao5 12\.\d\d, ao12 12\.\d\d$/)
  })
}

for (const { name, width, height } of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'short window', width: 1024, height: 420 },
  { name: 'phone', width: 375, height: 812 },
]) {
  test(`typed entry keeps the averages below its help: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await seed(page, 12, { solveEntryMode: 'typing' })
    const fit = await averagesFit(page, '[data-testid="time-entry-hint"]')
    expect(fit.inStage).toBe(true)
    expect(fit.below).toBeGreaterThan(0)
  })
}

for (const timerLayout of ['separate', 'merged', 'cstimer']) {
  test(`the one-line style can be chosen, persists and switches back in the ${timerLayout} layout`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await seed(page, 12, { timerLayout })
    const chooseStyle = async (name: string) => {
      await page.getByTestId('settings-button').click()
      const dialog = page.getByRole('dialog', { name: 'Settings' })
      await dialog.getByTestId('settings-category-timer').click()
      await dialog.getByTestId('timer-average-style').click()
      await page.getByRole('option', { name }).click()
      await dialog.getByTestId('settings-done').click()
      await expect(dialog).toBeHidden()
    }
    const stacked = { fit: await averagesFit(page), look: await averageLook(page) }
    expect((await rowsOf(page))).toEqual({ rows: 2, rightAligned: true })

    await chooseStyle('CubeLab (one small line)')
    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
    expect((await rowsOf(page)).rows).toBe(1)
    const inline = await averagesFit(page)
    expect(inline).toMatchObject({ inStage: true })
    expect(inline.below).toBeGreaterThan(0)
    expect(inline.aboveBar).toBeGreaterThanOrEqual(0)
    expect(inline.fontSize).toBeLessThan(stacked.fit.fontSize)
    expect((await averageLook(page)).color).not.toBe(stacked.look.color)

    await chooseStyle('csTimer (two large rows)')
    expect(await rowsOf(page)).toEqual({ rows: 2, rightAligned: true })
    expect(await averageLook(page)).toEqual(stacked.look)
  })
}

test('turning both averages off leaves the default layout\'s time in place', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seed(page, 12, { timerLayout: 'separate' })
  const before = await center(page, '.timer-display')
  await setTimerAverage(page, 'ao12', false)
  await expect(page.locator('.quick-stats')).toHaveText(/^ao5\s*12\.\d\d$/)
  await setTimerAverage(page, 'ao5', false)
  await expect(page.locator('.quick-stats')).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'Current averages' })).toHaveCount(0)
  expect(await center(page, '.timer-display')).toBeCloseTo(before, 0)
})

for (const timerLayout of ['separate', 'merged', 'cstimer']) {
  test(`ao5 and ao12 placeholders show before any solve in the ${timerLayout} layout`, async ({ page }) => {
    await seed(page, 0, { timerLayout })
    await expect(page.locator('.quick-stats')).toHaveText(/ao5\s*—\s*ao12\s*—/)
  })
}

test('turning the csTimer averages off recenters the time and raises the bar, and persists', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seed(page, 12, { timerLayout: 'cstimer' })
  const averages = page.locator('.quick-stats')
  await expect(averages).toHaveText(/ao5\s*12\.\d\d\s*ao12\s*12\.\d\d/)
  const workspace = page.getByTestId('timer-workspace')
  await expect(workspace).toHaveAttribute('data-averages', '2')
  const both = { time: await center(page, '.timer-display'), bar: await center(page, '.meter-zone') }
  const firstRow = await averages.locator('> *').first().boundingBox()
  const timeBox = await page.getByTestId('timer-display').boundingBox()
  const gapBelowTime = firstRow!.y - (timeBox!.y + timeBox!.height)

  await setTimerAverage(page, 'ao12', false)
  await expect(workspace).toHaveAttribute('data-averages', '1')
  await expect(averages).toHaveText(/^ao5\s*12\.\d\d$/)
  const one = { time: await center(page, '.timer-display'), bar: await center(page, '.meter-zone') }
  expect(one.time).toBeGreaterThan(both.time + 10)
  expect(one.bar).toBeLessThan(both.bar - 10)
  // The remaining row keeps its distance from the time.
  const row = await averages.boundingBox()
  const movedTime = await page.getByTestId('timer-display').boundingBox()
  expect(Math.abs(row!.y - (movedTime!.y + movedTime!.height) - gapBelowTime)).toBeLessThan(2)

  await setTimerAverage(page, 'ao5', false)
  await expect(workspace).toHaveAttribute('data-averages', '0')
  await expect(averages).toHaveCount(0)
  const none = { time: await center(page, '.timer-display'), bar: await center(page, '.meter-zone') }
  expect(none.time).toBeGreaterThan(one.time + 10)
  expect(Math.abs(none.time - 450)).toBeLessThan(20)
  expect(none.bar).toBeLessThan(one.bar - 10)
  // The bar takes the rows' place below the time instead of leaving a gap.
  const barBox = await page.locator('.meter-zone').boundingBox()
  const finalTime = await page.getByTestId('timer-display').boundingBox()
  expect(Math.abs(barBox!.y - (finalTime!.y + finalTime!.height) - gapBelowTime)).toBeLessThan(2)

  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
  await expect(workspace).toHaveAttribute('data-averages', '0')
  await expect(averages).toHaveCount(0)
  await setTimerAverage(page, 'ao5', true)
  await expect(averages).toHaveText(/^ao5\s*12\.\d\d$/)
})

test('a hidden Statistics row does not hide its average below the timer', async ({ page }) => {
  await seed(page, 4, { statVisibility: { single: true, mo3: true, ao5: false, ao12: false }, showTimerAo5: true, showTimerAo12: true })
  await expect(page.getByTestId('best-ao5')).toHaveCount(0)
  await expect(page.locator('.quick-stats')).toHaveText(/ao5\s*—\s*ao12\s*—/)
})

for (const { name, width, height, touch, settings } of [
  { name: 'separate', width: 1440, height: 900, touch: false, settings: { timerLayout: 'separate', timerInputMode: 'both' } },
  { name: 'merged in one line', width: 1440, height: 900, touch: false, settings: { timerLayout: 'merged', timerAverageStyle: 'inline' } },
  { name: 'csTimer', width: 1440, height: 900, touch: false, settings: { timerLayout: 'cstimer', timerInputMode: 'both' } },
  { name: 'typed entry', width: 1440, height: 900, touch: false, settings: { solveEntryMode: 'typing' } },
  { name: 'phone', width: 375, height: 812, touch: true, settings: {} },
]) {
  test.describe(name, () => {
    test.use({ hasTouch: touch, viewport: { width, height } })
    test(`pressing an average opens its solves and leaves the timer alone: ${name}`, async ({ page }) => {
      await seed(page, 12, { ...settings, holdDurationMs: 0 })
      const row = page.locator('.quick-stats > *')
      const surface = page.getByTestId('timer-surface')
      const typing = await page.getByTestId('time-entry').count() > 0
      if (!typing) await expect(surface).toBeEnabled({ timeout: 30000 })
      const press = async (index: number) => {
        const box = (await row.nth(index).boundingBox())!
        const x = box.x + box.width / 2, y = box.y + box.height / 2
        await (touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y))
      }
      for (const [index, title] of ['ao5 · Solves #8–12', 'ao12 · Solves #1–12'].entries()) {
        await press(index)
        const dialog = page.getByRole('dialog', { name: title })
        await expect(dialog).toBeVisible()
        if (!typing) await expect(surface).toHaveAttribute('data-phase', 'idle')
        await dialog.getByRole('button', { name: 'OK', exact: true }).click()
        await expect(dialog).toBeHidden()
      }
      if (typing) return

      // The same buttons work from the keyboard.
      const key = page.getByRole('group', { name: 'Current averages' }).getByRole('button', { name: /ao5/ })
      await key.press('Enter')
      await expect(page.getByRole('dialog', { name: 'ao5 · Solves #8–12' })).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('dialog')).toHaveCount(0)

      // Space still times. A press on the averages then stops the solve, where a press can.
      await page.keyboard.press('Space', { delay: 100 })
      await expect(surface).toHaveAttribute('data-phase', 'running')
      const visible = await row.first().isVisible()
      if (visible && (touch || settings.timerInputMode === 'both')) await press(0)
      else await page.keyboard.press('Space')
      await expect(surface).toHaveAttribute('data-phase', 'idle')
      await expect(page.getByRole('dialog')).toHaveCount(0)
    })
  })
}

test('averages without enough solves are not clickable', async ({ page }) => {
  await seed(page, 6, { timerLayout: 'cstimer' })
  const averages = page.getByRole('group', { name: 'Current averages' })
  await expect(averages.getByRole('button')).toHaveCount(1)
  await expect(averages.getByRole('button')).toHaveAccessibleName(/ao5/)
})

for (const { name, settings } of [
  { name: 'separate', settings: { timerLayout: 'separate' } },
  { name: 'csTimer', settings: { timerLayout: 'cstimer' } },
  { name: 'one line', settings: { timerAverageStyle: 'inline' } },
  { name: 'typed entry', settings: { solveEntryMode: 'typing' } },
]) {
  test(`pointing at an average draws one line under its label and time: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await seed(page, 12, settings)
    const rows = page.locator('.quick-stats > *')
    for (const index of [0, 1]) {
      const row = rows.nth(index)
      const box = (await row.boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      const line = (element: Element) => {
        const { content, width, height } = getComputedStyle(element, '::after')
        const label = element.firstElementChild!.getBoundingClientRect(), value = element.lastElementChild!.getBoundingClientRect()
        return { shown: content !== 'none', height, spansBoth: Math.abs(parseFloat(width) - (value.right - label.left)) < 1 }
      }
      await expect.poll(() => row.evaluate(line)).toEqual({ shown: true, height: '1px', spansBoth: true })
      expect((await rows.nth(1 - index).evaluate(line)).shown).toBe(false)
      await expect(row).toHaveCSS('text-decoration-line', 'none')
      // The line takes no room, so nothing moves.
      expect(await row.boundingBox()).toEqual(box)
    }
  })
}
