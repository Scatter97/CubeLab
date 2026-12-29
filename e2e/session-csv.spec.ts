import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 8,
      activeSessionId: 'main',
      sessions: [{
        id: 'main', name: 'Morning', event: '333', createdAt: 1, updatedAt: 1,
        solves: [
          { id: 'b', rawMs: 11_500, event: '333', createdAt: 2_000, penalty: '+2', comment: 'Locked up, twice', scramble: 'R U' },
          { id: 'a', rawMs: 10_000, event: '333', createdAt: 1_000, penalty: 'none', comment: '', scramble: 'F B' },
        ],
      }, {
        id: 'two', name: 'Evening', event: '222', createdAt: 1, updatedAt: 1,
        solves: [{ id: 'c', rawMs: 3_000, event: '222', createdAt: 3_000, penalty: 'none', comment: '', scramble: 'R' }],
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 34, settings: { inspectionEnabled: false } }))
  })
  await page.goto('/')
})

async function exportCsv(page: Page) {
  const saved = page.waitForEvent('download')
  await page.getByTestId('export-csv').click()
  const download = await saved
  return { name: download.suggestedFilename(), lines: (await readFile(await download.path(), 'utf8')).split('\r\n') }
}

test('saves the open session, then every session, from Backup & restore', async ({ page }) => {
  await page.getByTestId('session-settings').click()
  await expect(page.getByTestId('session-split')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export CSV' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await page.getByTestId('home-backups-button').click()
  const one = await exportCsv(page)
  // Playwright's WebKit for Linux reports the spaces as underscores.
  expect(one.name).toMatch(/^CubeLab[ _]Morning[ _]\d{4}-\d\d-\d\d\.csv$/)
  expect(one.lines[1]).toMatch(/^1,10\.00,,10\.000,F B,/)
  expect(one.lines[2]).toMatch(/^2,13\.50,\+2,11\.500,R U,.*,"Locked up, twice"$/)
  await expect(page.getByText('Exported 2 solves as a CSV file.')).toBeVisible()

  await page.getByTestId('csv-session').click()
  await page.getByRole('option', { name: /^Every session/ }).click()
  const all = await exportCsv(page)
  expect(all.name).toMatch(/^CubeLab[ _]all[ _]sessions[ _]\d{4}-\d\d-\d\d\.csv$/)
  expect(all.lines.map((line) => line.split(',').slice(0, 4).join())).toEqual([
    '\uFEFFSession,Event,No.,Time (s)', 'Morning,3×3,1,10.00', 'Morning,3×3,2,13.50', 'Evening,2×2,1,3.00', '',
  ])
  await expect(page.getByText('Exported 3 solves as a CSV file.')).toBeVisible()
})

test('offers the same export in Settings', async ({ page }) => {
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-data').click()
  await page.getByTestId('csv-session').click()
  await page.getByRole('option', { name: /^Evening/ }).click()
  expect((await exportCsv(page)).name).toMatch(/^CubeLab[ _]Evening[ _]/)
})
