import { expect, test, type Page } from '@playwright/test'

async function open(page: Page, event: string, settings: Record<string, unknown>) {
  await page.addInitScript(([event, settings]) => {
    if (sessionStorage.getItem('blind-seeded')) return
    sessionStorage.setItem('blind-seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 8,
      activeSessionId: 'main',
      // The session asks for inspection itself, as every new session does.
      sessions: [{ id: 'main', name: 'Main', event, createdAt: 1, updatedAt: 1, solves: [], inspectionEnabled: true }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 34,
      settings: { inspectionEnabled: true, holdDurationMs: 0, ...settings },
    }))
  }, [event, settings] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

const status = (page: Page) => page.getByTestId('timer-surface')

test('skips inspection for blindfolded events only', async ({ page }) => {
  await open(page, '333bf', { skipBlindInspection: true })
  await page.keyboard.press('Space')
  await expect(status(page)).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(300)
  await page.keyboard.press('Space')
  await page.getByTestId('session-settings').click()
  await expect(page.getByTestId('session-inspection-setting')).toBeDisabled()
  await expect(page.getByText('Off for blindfolded events in Settings → Timer.')).toBeVisible()
})

test('keeps inspection for other events while blindfolded events skip it', async ({ page }) => {
  await open(page, '333', { skipBlindInspection: true })
  await page.keyboard.press('Space')
  await expect(status(page)).toHaveAttribute('data-phase', 'inspection')
  await page.keyboard.press('Escape')
})
