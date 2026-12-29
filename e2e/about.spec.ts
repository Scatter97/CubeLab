import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// Synthetic history only; each test runs in a fresh browser context.
async function openTimer(page: Page, timerLayout: string, settings: object = {}) {
  await page.addInitScript(settings => {
    if (sessionStorage.getItem('seeded-about')) return
    sessionStorage.setItem('seeded-about', '1')
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 21, settings }))
  }, { inspectionEnabled: false, timerLayout, ...settings })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

for (const { name, layout, width, height, opener } of [
  { name: 'separate', layout: 'separate', width: 1440, height: 900, opener: 'brand-about' },
  { name: 'merged', layout: 'merged', width: 1440, height: 900, opener: 'brand-about' },
  { name: 'csTimer version label', layout: 'cstimer', width: 1440, height: 900, opener: 'app-version' },
  { name: 'phone', layout: 'separate', width: 390, height: 844, opener: 'app-version' },
  { name: 'phone landscape', layout: 'separate', width: 844, height: 390, opener: 'app-version' },
]) {
  test(`About opens with every version: ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openTimer(page, layout)
    const surface = page.getByTestId('timer-surface')
    const open = page.getByTestId(opener)
    const current = await page.getByTestId('app-version').textContent()

    await open.click()
    const about = page.getByRole('dialog', { name: 'About' })
    await expect(about).toBeVisible()
    await expect(surface).toHaveAttribute('data-phase', 'idle')

    // Main versions first, each with its own patches inside.
    await about.getByText('Versions', { exact: true }).click()
    const versions = about.locator('.version-main')
    await expect(versions.first()).toContainText(current!)
    const numbers = await versions.locator('summary .version-number').allTextContents()
    expect(numbers.slice(-3)).toEqual(['0.03', '0.02', '0.01'])
    const main = versions.filter({ has: page.locator('summary', { hasText: '0.09' }) })
    const patch = main.getByText('0.09.261225:1', { exact: true })
    await expect(patch).toBeHidden()
    await main.locator('summary').click()
    await patch.scrollIntoViewIfNeeded()
    await expect(patch).toBeInViewport()
    await expect(about.getByTestId('about-done')).toBeInViewport({ ratio: 1 })
    expect(await about.evaluate(dialog => dialog.scrollWidth - dialog.clientWidth)).toBe(0)
    const { violations } = await new AxeBuilder({ page }).include('[data-testid="about-dialog"]').analyze()
    expect(violations.map(({ id }) => id)).toEqual([])

    // Closing Versions also closes what was opened inside it.
    const list = about.getByText('Versions', { exact: true })
    await list.click()
    await expect(main).toBeHidden()
    await list.click()
    await expect(main).toBeVisible()
    await expect(patch).toBeHidden()

    // Closing gives the focus back, and Space times the next solve from there.
    await page.keyboard.press('Escape')
    await expect(about).toBeHidden()
    await expect(open).toBeFocused()
    await page.keyboard.down('Space')
    await expect(surface).toHaveAttribute('data-phase', 'ready')
    await page.keyboard.up('Space')
    await expect(surface).toHaveAttribute('data-phase', 'running')
    await page.keyboard.press('Space')
    await expect(surface).toHaveAttribute('data-phase', 'idle')
    await expect(about).toBeHidden()
  })
}

test('the header logo reads ABOUT under the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, 'separate', { fullscreenTimer: false })
  const logo = page.getByTestId('brand-about')
  const name = logo.locator('.brand-name')
  const about = logo.getByText('ABOUT', { exact: true })
  const nav = page.getByRole('navigation', { name: 'Main views' })
  const before = await nav.boundingBox()
  await expect(name).toBeVisible()
  await expect(about).toBeHidden()

  await logo.hover()
  await expect(about).toBeVisible()
  await expect(name).toBeHidden()
  expect(await nav.boundingBox()).toEqual(before)
  await page.mouse.move(700, 500)
  await expect(name).toBeVisible()
  await expect(about).toBeHidden()

  // A running timer locks the logo, so it keeps its name.
  await logo.hover()
  await page.keyboard.down('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(logo).toBeDisabled()
  await expect(name).toBeVisible()
  await expect(about).toBeHidden()
})

test('Settings lists the versions too, and its search opens them', async ({ page }) => {
  await openTimer(page, 'separate')
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByPlaceholder('Search').fill('changelog')
  await settings.getByRole('button', { name: /Versions/ }).click()
  await expect(settings.locator('.version-main').first()).toBeVisible()
})

test('a csTimer layout Training session opens About from the version label only', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, 'cstimer')
  await page.getByTestId('training-nav').click()
  await page.getByRole('button', { name: 'Begin training' }).click()
  const workspace = page.locator('.training-workspace:not(.training-skeleton)')
  const label = workspace.getByTestId('app-version')
  await expect(label).toBeVisible()
  // The rest of the footer row belongs to the timer behind it.
  const row = (await workspace.locator('.session-caption').boundingBox())!
  expect(await page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('.app-version')),
    { x: row.x + row.width / 2, y: row.y + row.height / 2 })).toBe(false)
  await label.click()
  await expect(page.getByRole('dialog', { name: 'About' })).toBeVisible()
})

for (const layout of ['separate', 'merged']) {
  test(`the version label adds no scrolling to a Training session: ${layout}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openTimer(page, layout)
    await page.getByTestId('training-nav').click()
    await page.getByRole('button', { name: 'Begin training' }).click()
    const column = page.locator('.training-workspace:not(.training-skeleton) .primary-column')
    await expect(column.getByRole('button', { name: /^CubeLab version/ })).toBeVisible()
    expect(await column.evaluate(element => [
      element.scrollWidth - element.clientWidth, element.scrollHeight - element.clientHeight,
    ])).toEqual([0, 0])
  })
}
