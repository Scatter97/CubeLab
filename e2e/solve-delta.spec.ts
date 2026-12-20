import { expect, test, type Page } from '@playwright/test'

// Synthetic newest-first history: 13.00 then 12.00, so the delta is +1.00 (slower).
async function seed(page: Page, settings: Record<string, unknown>) {
  await page.addInitScript((settings) => {
    if (sessionStorage.getItem('seeded-delta')) return
    sessionStorage.setItem('seeded-delta', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'main', sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
        solves: [13000, 12000, 15000].map((rawMs, i) => ({
          id: 'solve-' + (3 - i), rawMs, event: '333', createdAt: now - i,
          penalty: 'none', comment: '', scramble: 'R U',
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 21, settings: { inspectionEnabled: false, holdDurationMs: 0, ...settings },
    }))
  }, settings)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

for (const timerLayout of ['separate', 'merged', 'cstimer']) {
  test(`previous-solve difference shows by default in the ${timerLayout} layout`, async ({ page }) => {
    await seed(page, { timerLayout })
    const delta = page.locator('.cl-diff')
    await expect(delta).toHaveText('+1.00')
    await expect(delta).toHaveAttribute('data-slower', 'true')
  })
}

test('previous-solve difference can be turned off and stays off after reload', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await seed(page, { useMilliseconds: true })
  const delta = page.locator('.cl-diff')
  await expect(delta).toHaveText('+1.000')
  const surface = await page.getByTestId('timer-surface').boundingBox()
  const box = await delta.boundingBox()
  expect(box && surface && box.x + box.width <= surface.x + surface.width).toBe(true)

  await page.getByTestId('settings-button').click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByTestId('settings-category-timer').click()
  const toggle = dialog.getByRole('checkbox', { name: 'Difference from previous solve' })
  await expect(toggle).toBeChecked()
  await toggle.uncheck()
  await dialog.getByTestId('settings-done').click()
  await expect(delta).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
  await expect(page.getByTestId('timer-display')).toHaveText('13.000')
  await expect(delta).toHaveCount(0)
})
