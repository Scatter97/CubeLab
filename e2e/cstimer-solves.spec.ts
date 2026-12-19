import { expect, test, type Page } from '@playwright/test'

async function seed(page: Page, count = 13) {
  await page.addInitScript(count => {
    if (sessionStorage.getItem('seeded-solves')) return
    sessionStorage.setItem('seeded-solves', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'main', sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
        solves: Array.from({ length: count }, (_, i) => ({
          id: 'solve-' + (count - i), rawMs: (count - i) * 1000, event: '333',
          createdAt: now - i, penalty: 'none', comment: '', scramble: i ? 'F R U' : 'R U',
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 21, settings: { inspectionEnabled: false, holdDurationMs: 0 },
    }))
  }, count)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

async function settings(page: Page) {
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-statistics').click()
  return page.getByRole('dialog', { name: 'Settings' })
}

test('Solves table columns persist independently and open the historical average', async ({ page }) => {
  await seed(page)
  const dialog = await settings(page)
  await dialog.locator('#cstimer-solves').check()
  await dialog.getByTestId('solvesAo5').uncheck()
  await dialog.getByTestId('settings-done').click()
  await page.reload()
  await expect(page.locator('.solve-table-head')).toHaveText('#Timeao12')
  const cell = page.getByRole('button', { name: 'Solve 12, ao12 6.50' })
  await cell.click()
  const report = page.getByRole('dialog', { name: 'ao12 · Solves #1–12' })
  await expect(report.getByRole('textbox')).toHaveValue(/#1 +\(1\.00\).*#12 +\(12\.00\)/s)
  await page.keyboard.press('Escape')
  await expect(cell).toBeFocused()
  await settings(page)
  await dialog.getByRole('checkbox', { name: 'csTimer solve menu (experimental)' }).check()
  await dialog.getByTestId('solvesAo5').check()
  await dialog.getByTestId('solvesAo12').uncheck()
  await dialog.getByTestId('settings-done').click()
  await expect(page.locator('.solve-table-head')).toHaveText('#Timeao5')
  await page.getByTestId('history-main').first().click()
  const editor = page.getByRole('dialog', { name: 'Solve #13' })
  await editor.getByRole('button', { name: 'DNF', exact: true }).click()
  await expect(editor.getByRole('button', { name: 'DNF', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await editor.getByRole('button', { name: 'Delete solve' }).click()
  await editor.getByRole('button', { name: 'Delete solve' }).click()
  await expect(page.getByTestId('solve-count')).toHaveText('12')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('history-time').first()).toHaveText('DNF')
  await expect(page.getByTestId('solve-count')).toHaveText('13')
})

test('classic rows can use the dialog, durably edit and retry without starting the timer', async ({ page }) => {
  await seed(page)
  const dialog = await settings(page)
  await expect(dialog.locator('#cstimer-solves')).not.toBeChecked()
  await dialog.locator('#cstimer-solve-menu').check()
  await dialog.getByTestId('settings-done').click()
  const first = page.getByTestId('history-main').first()
  await first.focus()
  await page.keyboard.press('Enter')
  const editor = page.getByRole('dialog', { name: 'Solve #13' })
  await editor.getByRole('button', { name: '+2', exact: true }).click()
  await expect(editor.getByRole('button', { name: 'Copy solve time' })).toHaveText('15.00+')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
  await editor.getByRole('textbox', { name: 'Comment' }).fill('Good cross')
  await editor.getByRole('button', { name: 'Save comment' }).click()
  await expect(first).toBeFocused()
  await page.reload()
  await expect(first).toContainText('Good cross')
  await expect(first).toContainText('+2')
  await first.click()
  await editor.getByRole('button', { name: 'Retry' }).click()
  await expect(page.locator('.scramble-text')).toHaveText('R U')
  await expect(page.getByTestId('solve-count')).toHaveText('13')
  await settings(page)
  await dialog.locator('#cstimer-solve-menu').uncheck()
  await dialog.getByTestId('settings-done').click()
  await first.click()
  await expect(page.getByRole('menu', { name: 'Solve 13 actions' })).toBeVisible()
})

test('compact rows stay windowed and editable at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await seed(page, 7000)
  const dialog = await settings(page)
  await dialog.locator('#cstimer-solves').check()
  await dialog.getByTestId('settings-done').click()
  await expect(page.getByTestId('history-list')).toHaveAttribute('data-virtualized', 'true')
  await expect(page.locator('.solve-table-head')).toHaveText('#Timeao5ao12')
  const scroller = page.locator('.history-scroll')
  await expect.poll(() => scroller.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
  await scroller.evaluate(el => { el.scrollTop = el.scrollHeight })
  const oldest = page.getByTestId('history-main').last()
  await expect(oldest).toHaveAttribute('aria-label', /^Solve 1,/)
  await oldest.click()
  const menu = page.getByRole('menu', { name: 'Solve 1 actions' })
  await expect(menu).toBeInViewport({ ratio: 1 })
  await expect(page.locator('.solve-details[open]')).toHaveCount(0)
  await menu.getByRole('menuitem', { name: 'Add +2 penalty' }).click()
  await expect(oldest).toContainText('3.00+')
  await expect(oldest).toBeFocused()
})

test('copy notifications appear above the open solve dialog without shifting its contents', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { writeText: async () => {} },
  }))
  await seed(page)
  const settingsDialog = await settings(page)
  await settingsDialog.locator('#cstimer-solve-menu').check()
  await settingsDialog.locator('#cstimer-solves').check()
  await settingsDialog.getByTestId('settings-done').click()
  await page.getByTestId('history-main').first().click()
  const dialog = page.locator('.solve-details[open]')
  const toast = page.locator('.toast')
  const comment = dialog.getByRole('textbox', { name: 'Comment' })
  await comment.fill('Still editing')
  // The content animates into place inside the fixed dialog frame.
  const before = await dialog.boundingBox()
  await dialog.getByRole('button', { name: 'Copy solve time' }).click()
  await expect(toast).toContainText('Solve time copied')
  await expect(dialog.locator('.dialog-content [role="status"]')).toHaveCount(0)
  expect(await dialog.boundingBox()).toEqual(before)
  await toast.getByRole('button', { name: 'Dismiss notification' }).click()
  await expect(toast).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Copy scramble' }).click()
  await expect(toast).toContainText('Scramble copied to clipboard')
  await expect(comment).toHaveValue('Still editing')
  await expect(toast).toHaveCount(0, { timeout: 6000 })
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Solve 13, ao5 11.00' }).click()
  await dialog.getByRole('button', { name: 'Copy', exact: true }).click()
  await expect(toast).toContainText('ao5 copied to clipboard')
  await expect(dialog).toBeVisible()
})
