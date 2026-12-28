import { expect, test, type Page } from '@playwright/test'
import { chooseTestOption } from './interactions'
import { readLiveSessions } from './liveRepository'

async function open(page: Page, settings: Record<string, unknown> = {}) {
  await page.addInitScript((settings) => {
    if (sessionStorage.getItem('shortcuts-seeded')) return
    sessionStorage.setItem('shortcuts-seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 8,
      activeSessionId: 'main',
      sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: 1, updatedAt: 1,
        solves: [3, 2, 1].map((n) => ({
          id: `solve-${n}`, rawMs: (10 + n) * 1000, event: '333', createdAt: n * 1000,
          penalty: 'none', comment: '', scramble: "R U R' U'",
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 33,
      settings: { inspectionEnabled: false, holdDurationMs: 0, ...settings },
    }))
  }, settings)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function saved(page: Page) {
  const data = await readLiveSessions(page) as {
    sessions: { solves: { id: string; penalty: string }[] }[]
  }
  return data.sessions[0]!.solves.map(({ id, penalty }) => `${id} ${penalty}`)
}

test('changes, deletes and undoes the last solve, then moves between scrambles', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Control+Shift+Digit3')
  await expect(page.getByText('Last solve: DNF')).toBeVisible()
  await expect.poll(() => saved(page)).toEqual(['solve-3 dnf', 'solve-2 none', 'solve-1 none'])
  await page.keyboard.press('Control+Shift+Digit2')
  await expect.poll(() => saved(page)).toEqual(['solve-3 +2', 'solve-2 none', 'solve-1 none'])
  await page.keyboard.press('Control+Shift+Backspace')
  await expect.poll(() => saved(page)).toEqual(['solve-2 none', 'solve-1 none'])

  // Each undo takes back one change, newest first.
  await page.keyboard.press('Control+z')
  await expect.poll(() => saved(page)).toEqual(['solve-3 +2', 'solve-2 none', 'solve-1 none'])
  await page.keyboard.press('Control+z')
  await expect.poll(() => saved(page)).toEqual(['solve-3 dnf', 'solve-2 none', 'solve-1 none'])
  await page.keyboard.press('Control+z')
  await expect.poll(() => saved(page)).toEqual(['solve-3 none', 'solve-2 none', 'solve-1 none'])
  await page.keyboard.press('Control+z')
  await expect(page.getByText('Nothing to undo')).toBeVisible()

  const scramble = page.locator('.scramble-text')
  const first = await scramble.innerText()
  await page.keyboard.press('Control+Shift+ArrowRight')
  await expect(scramble).not.toHaveText(first)
  await page.keyboard.press('Control+Shift+ArrowLeft')
  await expect(scramble).toHaveText(first)
})

test('stays out of the way of a running solve, text boxes and dialogs', async ({ page }) => {
  await open(page, { solveEntryMode: 'timer' })
  const timer = page.getByTestId('timer-surface')
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Control+Shift+Digit3')
  await page.keyboard.press('Control+Shift+Backspace')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('4')
  await expect.poll(async () => (await saved(page)).filter((solve) => !solve.endsWith(' none'))).toEqual([])

  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings.getByTestId('shortcut-list')).toBeAttached()
  await page.keyboard.press('Control+Shift+Digit3')

  // Typed entry keeps focus in its box. Its keys work while the box is empty.
  await chooseTestOption(page, 'solve-entry-mode', 'typing')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()
  const box = page.getByTestId('time-entry')
  await box.fill('9.99')
  await box.press('Control+Shift+Digit3')
  await expect(box).toHaveValue('9.99')
  await box.press('Enter')
  await expect(page.getByTestId('solve-count')).toHaveText('5')
  await expect(box).toBeFocused()
  await box.press('Control+Shift+Digit2')
  await expect.poll(async () => (await saved(page)).map((solve) => solve.split(' ')[1]))
    .toEqual(['+2', 'none', 'none', 'none', 'none'])
})

test('can be turned off', async ({ page }) => {
  await open(page)
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.getByTestId('keyboard-shortcuts').uncheck()
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()
  await page.keyboard.press('Control+Shift+Backspace')
  await page.keyboard.press('Control+Shift+Digit3')
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  expect(await saved(page)).toEqual(['solve-3 none', 'solve-2 none', 'solve-1 none'])
})
