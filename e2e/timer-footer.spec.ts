import { expect, test, type Page } from '@playwright/test'

// Synthetic history only; each test runs in a fresh browser context.
async function seed(page: Page, timerLayout: string) {
  await page.addInitScript(timerLayout => {
    if (sessionStorage.getItem('seeded-footer')) return
    sessionStorage.setItem('seeded-footer', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'main', sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
        solves: Array.from({ length: 12 }, (_, i) => ({
          id: 'solve-' + i, rawMs: 12000 + i * 100, event: '333', createdAt: now - i * 1000,
          penalty: 'none', comment: '', scramble: 'R U',
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 21, settings: { inspectionEnabled: false, timerLayout } }))
  }, timerLayout)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

async function setFooter(page: Page, shown: boolean) {
  await page.getByTestId('settings-button').click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByTestId('settings-category-appearance').click()
  const toggle = dialog.getByRole('switch', { name: 'Show timer footer' })
  await toggle.setChecked(shown)
  await dialog.getByTestId('settings-done').click()
  await expect(dialog).toBeHidden()
}

const bottom = (page: Page, selector: string) => page.locator(selector).first().evaluate(element => element.getBoundingClientRect().bottom)

for (const { name, layout, width, height } of [
  { name: 'separate', layout: 'separate', width: 1440, height: 900 },
  { name: 'merged', layout: 'merged', width: 1440, height: 900 },
  { name: 'csTimer', layout: 'cstimer', width: 1440, height: 900 },
  { name: 'phone', layout: 'separate', width: 375, height: 812 },
]) {
  test(`hiding the timer footer gives the timer its space and persists: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await seed(page, layout)
    const version = page.locator('.workspace .app-version')
    // csTimer's timer already fills the window; the panel handle stops at the footer.
    const edge = layout === 'cstimer' ? '.times-width-handle' : '.timer-stage'
    await expect(version).toBeVisible()
    const before = await bottom(page, edge)

    await setFooter(page, false)
    for (const reload of [false, true]) {
      if (reload) {
        await page.reload()
        await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
      }
      await expect(version).toHaveCount(0)
      expect(await bottom(page, edge)).toBeGreaterThan(before + 15)
      await expect(page.locator('.quick-stats')).toHaveText(/ao5\s*12\.\d\d\s*ao12\s*12\.\d\d/)
    }
    if (name === 'separate') {
      expect(Math.abs(await bottom(page, edge) - await bottom(page, '.side-column'))).toBeLessThan(1)
      await expect(page.getByRole('group', { name: 'Current averages' })).toHaveCount(1)
      await expect(page.locator('.history-heading').getByTestId('session-solve-progress')).toHaveText('12 / 12')
    }
    await page.screenshot({ path: test.info().outputPath('hidden.png') })

    await setFooter(page, true)
    await expect(version).toBeVisible()
    expect(await bottom(page, edge)).toBeCloseTo(before, 0)
  })
}

test('hiding the footer removes version footers across Analytics and Training too', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seed(page, 'cstimer')
  await expect(page.getByTestId('app-version')).toHaveCount(1)

  await setFooter(page, false)
  await expect(page.getByTestId('app-version')).toHaveCount(0)

  // Analytics Solves footer is hidden.
  await page.getByTestId('analytics-nav').click()
  await expect(page.getByRole('heading', { name: 'Analytics' })).toBeVisible()
  await expect(page.getByTestId('app-version')).toHaveCount(0)

  // csTimer Training Hub footer is hidden.
  await page.getByTestId('training-nav').click()
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
  await expect(page.getByTestId('app-version')).toHaveCount(0)

  // Active Training workspace version is hidden.
  await page.getByRole('button', { name: 'Begin training' }).click()
  await expect(page.locator('.session-caption')).toBeVisible()
  await expect(page.getByTestId('app-version')).toHaveCount(0)

  // Turning it back on restores the version on Analytics, Training, and Timer.
  await setFooter(page, true)
  await expect(page.getByTestId('app-version')).toHaveCount(1)
  await page.getByTestId('analytics-nav').click()
  await expect(page.getByTestId('app-version')).toHaveCount(1)
})

for (const { name, width, height, settings } of [
  { name: 'separate', width: 1440, height: 900, settings: {} },
  { name: 'merged with seven-segment digits', width: 1440, height: 900, settings: { timerLayout: 'merged', timerFont: 'segmented' } },
  { name: 'one-line averages', width: 1440, height: 900, settings: { timerAverageStyle: 'inline' } },
  { name: 'ao5 only', width: 1440, height: 900, settings: { showTimerAo12: false } },
  { name: 'no averages or progress bar', width: 1440, height: 900, settings: { showTimerAo5: false, showTimerAo12: false, showHoldProgressBar: false } },
  { name: 'phone', width: 375, height: 812, settings: {} },
  { name: 'short window', width: 1024, height: 420, settings: {} },
  { name: 'phone on its side', width: 812, height: 375, settings: {} },
]) {
  test(`the time and averages are centered together without the footer: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.addInitScript(settings => {
      localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 30, settings: {
        inspectionEnabled: false, showTimerFooter: false, ...settings,
      } }))
    }, settings)
    await page.goto('/')
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
    const rect = (selector: string) => page.locator(selector).evaluate(element => {
      const { top, bottom } = element.getBoundingClientRect()
      return { top, bottom, middle: (top + bottom) / 2 }
    })
    const stage = await rect('.timer-stage')
    const digits = await rect('.timer-display')
    const averages = await page.locator('.quick-stats').count() ? await rect('.quick-stats') : digits
    await page.screenshot({ path: test.info().outputPath('centered.png') })
    expect(digits.top).toBeGreaterThanOrEqual(stage.top)
    expect(averages.bottom).toBeLessThanOrEqual(stage.bottom)
    if (averages !== digits) expect(averages.top).toBeGreaterThanOrEqual(digits.bottom - 1)
    if (await page.locator('.meter-zone').count()) expect(averages.bottom).toBeLessThanOrEqual((await rect('.meter-zone')).top + 1)
    // A short stage has no spare room to center in.
    if (height > 500) expect(Math.abs((digits.top + averages.bottom) / 2 - stage.middle)).toBeLessThan(4)

    // Typed entry keeps its box on the digits.
    await page.getByTestId('settings-button').click()
    const dialog = page.getByRole('dialog', { name: 'Settings' })
    await dialog.getByTestId('settings-category-timer').click()
    await dialog.getByTestId('solve-entry-mode').click()
    await page.getByRole('option', { name: 'Typing' }).click()
    await dialog.getByTestId('settings-done').click()
    await expect(page.getByTestId('time-entry')).toBeVisible()
    expect(Math.abs((await rect('[data-testid="time-entry"]')).middle - digits.middle)).toBeLessThan(1)
    if (averages !== digits && await page.locator('.quick-stats').isVisible()) {
      const typed = await rect('.quick-stats')
      expect(typed.top).toBeGreaterThanOrEqual((await rect('.time-entry-hint')).bottom)
      expect(typed.bottom).toBeLessThanOrEqual(stage.bottom)
    }
  })
}

for (const { name, settings, width, height } of [
  { name: 'list', settings: {}, width: 1440, height: 900 },
  { name: 'averages view', settings: { solvesView: 'averages' }, width: 1440, height: 900 },
  { name: 'pace view in a narrow sidebar', settings: { solvesView: 'pace' }, width: 1000, height: 800 },
  { name: 'csTimer table', settings: { timerLayout: 'cstimer', csTimerSolves: true }, width: 1440, height: 900 },
  { name: 'phone', settings: {}, width: 375, height: 812 },
]) {
  test(`the sidebar headings fit a large history's totals: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.addInitScript(settings => {
      const now = Date.now()
      localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
        version: 4, activeSessionId: 'main', sessions: [{
          id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
          solves: Array.from({ length: 7912 }, (_, i) => ({
            id: 'solve-' + i, rawMs: 19973, event: '333', createdAt: now - i * 1000,
            penalty: i < 52 ? 'dnf' : 'none', comment: '', scramble: 'R U',
          })),
        }],
      }))
      localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 29, settings: { inspectionEnabled: false, ...settings, showSessionTotalTime: true } }))
    }, settings)
    await page.goto('/')
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
    if (name === 'phone') await page.getByRole('button', { name: 'Solves', exact: true }).click()
    const heading = page.locator('.history-heading')
    await expect(heading).toContainText(name === 'csTimer table' ? '7860/7912' : '7,860 / 7,912')
    const statistics = page.locator('.stats-scroll > .panel-heading')
    await expect(heading.getByTestId('session-total-time')).toHaveCount(0)
    await expect(statistics.getByTestId('session-total-time')).toHaveText('Total 43.60 h')
    for (const row of [heading, statistics]) expect(await row.evaluate(element => {
      const box = element.getBoundingClientRect()
      const parts = [...element.querySelectorAll('h2:not(.sr-only), .session-summary-item, .solve-line-mean, .stats-total-time, .solve-table-summary > span')].map(part => part.getBoundingClientRect())
      return parts.every((part, i) => part.left >= box.left && part.right <= box.right + 1 &&
        parts.slice(i + 1).every(other => other.left >= part.right - 1 || other.top >= part.bottom - 1 || other.bottom <= part.top + 1))
    })).toBe(true)
    if (name !== 'csTimer table') {
      const gap = await heading.evaluate(element => {
        const title = element.querySelector('h2')!.getBoundingClientRect()
        const progress = element.querySelector('[data-testid="session-solve-progress"]')!.getBoundingClientRect()
        return progress.left - title.right
      })
      expect(gap).toBeGreaterThanOrEqual(4)
      expect(gap).toBeLessThanOrEqual(14)
      // Neither total may add a line to its heading.
      const heights = () => Promise.all([heading, statistics].map(row => row.evaluate(element => element.getBoundingClientRect().height)))
      const shown = await heights()
      await page.locator(name === 'phone' ? 'body' : '.side-column').screenshot({ path: test.info().outputPath('totals.png') })
      await page.addStyleTag({ content: '.solve-totals, .stats-total-time { display: none !important }' })
      const plain = await heights()
      shown.forEach((height, i) => expect(height).toBeLessThanOrEqual(plain[i] + 1))
    }
  })
}
