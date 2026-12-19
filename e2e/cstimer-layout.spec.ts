import { test, expect, type Page } from '@playwright/test'

async function openTimer(page: Page, priorBest: readonly number[]) {
  await page.addInitScript(best => {
    if (sessionStorage.getItem('seeded-layout')) return
    sessionStorage.setItem('seeded-layout', '1')
    const now = Date.now()
    const session = (id: string, times: readonly number[]) => ({
      id, name: id, event: '333', createdAt: now, updatedAt: now,
      solves: times.map((rawMs, i) => ({
        id: id + i, rawMs, event: '333', createdAt: now - i, penalty: 'none', comment: '', scramble: 'R U',
      })),
    })
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'here', sessions: [
        session('here', [15000, 16000, 17000, 18000, 19000]),
        session('elsewhere', best),
      ],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 20, settings: { inspectionEnabled: false, timerLayout: 'cstimer' },
    }))
  }, priorBest)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

for (const [name, priorBest] of [
  ['Personal', Array(5).fill(30000)],
  ['Session', Array(5).fill(10)],
  ['Mixed', [10]],
] as const) {
  test(name + ' best only on a new solve, with the correct comparison history', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await openTimer(page, priorBest)
    const hint = page.locator('.cstimer-logo-message')
    await expect(hint).toHaveCount(0)
    const timer = page.getByTestId('timer-surface')
    await page.keyboard.down('Space')
    await expect(timer).toHaveAttribute('data-phase', 'ready')
    await expect(page.getByTestId('cstimer-dock')).toBeHidden()
    await page.keyboard.up('Space')
    await expect(timer).toHaveAttribute('data-phase', 'running')
    await page.waitForTimeout(100)
    await page.keyboard.press('Space')
    if (name === 'Mixed') {
      await expect(hint).toHaveText('Personal best mo3, ao5!')
      await expect(hint).toHaveText('Session best single!', { timeout: 7000 })
    } else {
      await expect(hint).toHaveText(name + ' best single, mo3, ao5!')
    }
    await expect(page.locator('.cstimer-logo-track')).toHaveCSS('animation-timing-function', 'ease-in-out')
    await expect(hint).toHaveCount(0, { timeout: 7000 })
    await page.reload()
    await expect(page.getByTestId('cstimer-dock')).toBeVisible()
    await expect(hint).toHaveCount(0)
  })
}

test('logo copy animation, controls, keyboard access and persistent settings', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async () => {} }, configurable: true,
  }))
  await openTimer(page, [15000])
  const hint = page.locator('.cstimer-logo-message')
  await page.locator('.scramble-body').click()
  await expect(hint).toHaveText('Scramble copied')
  const track = page.locator('.cstimer-logo-track')
  await expect(track).toHaveCSS('animation-duration', '3s')
  const widths = await track.evaluate(el => {
    const outer = el.parentElement!.getBoundingClientRect().width
    const trail = el.lastElementChild!.getBoundingClientRect()
    const bounds = el.getBoundingClientRect()
    return [Math.abs(trail.width - outer), Math.abs(trail.left - bounds.right)]
  })
  expect(Math.max(...widths)).toBeLessThan(1)
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-appearance').click()
  await page.getByTestId('logoScrambleCopied').uncheck()
  await page.getByTestId('timer-layout').click()
  await page.getByTestId('timer-layout-option-merged').click()
  await expect(page.getByTestId('logoSinglePB')).toBeDisabled()
  await page.getByTestId('timer-layout').click()
  await page.getByTestId('timer-layout-option-cstimer').click()
  await expect(page.getByTestId('logoScrambleCopied')).not.toBeChecked()
  await page.getByTestId('settings-done').click()
  await page.reload()
  await page.locator('.scramble-text').click()
  await expect(page.getByText('Scramble copied to clipboard', { exact: true }).first()).toBeVisible()
  await expect(hint).toHaveCount(0)
})

test('desktop overlays stay independent of timer position, width persists and narrow navigation fits', async ({ page }) => {
  await page.setViewportSize({width: 1440, height: 900})
  await openTimer(page, [15000])
  const resize = page.locator('.times-width-handle')
  const side = page.locator('.side-column')
  const clock = page.getByTestId('timer-display')
  const position = await clock.boundingBox()
  const dock = (await page.getByTestId('cstimer-dock').boundingBox())!
  expect(dock.x).toBe(10)
  expect((await side.boundingBox())!.x).toBe(dock.x)
  expect((await page.locator('.scramble-panel').boundingBox())!.x).toBeCloseTo(dock.x + dock.width + 7, 1)
  await expect(side).toHaveCSS('width', '296px')
  await resize.press('ArrowRight')
  await expect(side).toHaveCSS('width', '304px')
  const box = (await resize.boundingBox())!
  expect(box.x).toBe(dock.x + 304)
  await page.mouse.move(box.x + 8, box.y + 50)
  await page.mouse.down()
  await page.mouse.move(box.x + 58, box.y + 50)
  await page.mouse.up()
  await expect(side).toHaveCSS('width', '354px')
  for (const label of ['Times', 'Scramble']) await page.getByRole('button', { name: 'Close ' + label }).click()
  expect(await clock.boundingBox()).toEqual(position)
  expect((await page.locator('.restore-times').boundingBox())!.x).toBe(dock.x)
  expect((await page.locator('.restore-scramble').boundingBox())!.x).toBeCloseTo(dock.x + dock.width + 7, 1)
  await page.reload()
  for (const label of ['Times', 'Scramble']) await page.getByRole('button', { name: 'Show ' + label }).click()
  await expect(side).toHaveCSS('width', '354px')
  await resize.dblclick()
  await expect(side).toHaveCSS('width', '296px')
  await page.setViewportSize({width: 320, height: 720})
  await expect(page.getByTestId('analytics-nav')).toBeVisible()
  await expect(page.getByTestId('training-nav')).toBeVisible()
  expect(await page.locator('.workspace').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})
