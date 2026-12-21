import { expect, test, type Page } from '@playwright/test'
import { readLiveSessions } from './liveRepository'

async function start(page: Page) {
  await page.bringToFront()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
  await page.keyboard.down('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'running')
}

test('two simultaneous timers retain both solves and share penalty edits after reload', async ({ page, context }) => {
  test.setTimeout(90000)
  const other = await context.newPage()
  await Promise.all([page.goto('/'), other.goto('/')])
  await start(page)
  await start(other)
  expect(await other.evaluate(() => navigator.locks.request('cubelab-activity',
    { mode: 'exclusive', ifAvailable: true }, lock => Boolean(lock)))).toBe(false)
  await other.keyboard.press('Space')
  await expect(other.getByTestId('solve-count')).toHaveText('1')
  await page.bringToFront()
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  for (const tab of [page, other]) await expect(tab.getByTestId('solve-count')).toHaveText('2')
  const newest = (tab: Page) => tab.getByTestId('history-row').first()
  await page.getByTestId('history-main').first().click()
  await page.getByRole('menuitem', { name: 'Add comment' }).click()
  await page.getByRole('textbox', { name: 'Solve comment' }).fill('Two tabs')
  // No save button: the comment saves after a pause, with the editor open.
  await expect(newest(other).locator('.history-comment')).toHaveText('Two tabs')
  await newest(page).getByTestId('solve-plus-two').click()
  await expect(newest(other).locator('.history-time')).toContainText('+2')
  await other.bringToFront()
  await newest(other).getByTestId('solve-dnf').click()
  await expect(newest(page).locator('.history-time')).toContainText('DNF')
  await page.reload()
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  await expect(newest(page).locator('.history-time')).toContainText('DNF')
  await expect(newest(page).locator('.history-comment')).toHaveText('Two tabs')
  const solves = (await readLiveSessions(page))!.sessions[0]!.solves
  expect(new Set(solves.map(s => (s as { id: string }).id)).size).toBe(2)
})

test('five open tabs commit distinct solves without waiting for a peer to close', async ({ page, context }) => {
  test.setTimeout(120000)
  const tabs = [page, ...await Promise.all(Array.from({ length: 4 }, () => context.newPage()))]
  await Promise.all(tabs.map(tab => tab.goto('/')))
  for (const tab of tabs) await start(tab)
  await Promise.all(tabs.map(tab => tab.keyboard.press('Space')))
  for (const tab of tabs) await expect(tab.getByTestId('solve-count')).toHaveText('5', { timeout: 15000 })
  await page.reload()
  await expect(page.getByTestId('solve-count')).toHaveText('5')
})

test('an exclusive legacy client still blocks startup until it closes', async ({ page, context }) => {
  await page.route('**/legacy-lock', route => route.fulfill({ contentType: 'text/html', body: '<title>Legacy</title>' }))
  await page.goto('/legacy-lock')
  await page.evaluate(() => new Promise<void>(resolve => {
    void navigator.locks.request('cubelab-active-tab', () => {
      resolve()
      return new Promise<void>(() => {})
    })
  }))
  const other = await context.newPage()
  await other.goto('/')
  await expect(other.getByTestId('single-tab-waiting')).toBeVisible()
  await page.close()
  await expect(other.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
})

test('unavailable ownership coordination keeps the editable app closed', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined }))
  await page.goto('/')
  await expect(page.getByTestId('single-tab-unavailable')).toBeVisible()
  await expect(page.getByTestId('timer-surface')).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem('cubelab:sessions:v1'))).toBeNull()
})

test('a rejected ownership request can be retried without starting recovery early', async ({ page }) => {
  await page.addInitScript(() => {
    // WebKit can hand back a different LockManager wrapper for repeated
    // `navigator.locks` reads, so replace the whole object with a stable one.
    const locks = navigator.locks
    const request = locks.request.bind(locks)
    let rejected = false
    const fake = {
      request(...args: unknown[]) {
        if (args[0] === 'cubelab-active-tab' && !rejected) {
          rejected = true
          return Promise.reject(new Error('Synthetic coordination failure'))
        }
        return Reflect.apply(request, locks, args)
      },
      query(...args: unknown[]) {
        return Reflect.apply(locks.query.bind(locks), locks, args)
      },
    } as unknown as LockManager
    Object.defineProperty(navigator, 'locks', { configurable: true, value: fake })
  })
  await page.goto('/')
  await expect(page.getByTestId('single-tab-unavailable')).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('cubelab:sessions:v1'))).toBeNull()
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
})
