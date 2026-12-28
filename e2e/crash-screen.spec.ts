import { expect, test, type Page } from '@playwright/test'
import { readLiveRepository } from './liveRepository'

// A cached copy from the service worker would hide the failed view request.
test.use({ serviceWorkers: 'block' })

const ANALYTICS_CHUNK = '**/assets/AnalyticsPage-*.js'

const localBytes = (page: Page) => page.evaluate(() =>
  Object.fromEntries(Object.entries(localStorage).sort(([a], [b]) => a.localeCompare(b))))

test('a display error shows the crash screen and reloading keeps saved solves', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('crash-seeded')) return
    sessionStorage.setItem('crash-seeded', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4,
      activeSessionId: 'crash',
      sessions: [{
        id: 'crash', name: 'Kept', event: '333', createdAt: now, updatedAt: now,
        solves: [12_000, 11_000].map((rawMs, index) => ({
          id: `solve-${index}`, event: '333', rawMs, penalty: 'none',
          scramble: 'R U', comment: '', createdAt: now - index * 1_000,
        })),
      }],
    }))
  })
  // The view fails to load, so React throws while rendering it.
  await page.route(ANALYTICS_CHUNK, (route) => route.abort())
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  const repository = await readLiveRepository(page)
  const local = await localBytes(page)

  await page.getByTestId('analytics-nav').click()
  await expect(page.getByTestId('crash-screen')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'CubeLab stopped working' })).toBeFocused()
  await expect(page.getByText(/Your saved solves are kept in this browser/)).toBeVisible()
  await expect(page.getByTestId('timer-surface')).toHaveCount(0)
  expect(await readLiveRepository(page)).toEqual(repository)
  expect(await localBytes(page)).toEqual(local)

  await page.unroute(ANALYTICS_CHUNK)
  await page.getByRole('button', { name: 'Reload CubeLab' }).click()
  await expect(page.getByTestId('crash-screen')).toHaveCount(0)
  await expect(page.getByTestId('solve-count')).toHaveText('2', { timeout: 30_000 })
  await page.getByTestId('analytics-nav').click()
  await expect(page.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
})
