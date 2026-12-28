import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

test('saves the session as a CSV file from its settings', async ({ page }) => {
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
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 34, settings: { inspectionEnabled: false } }))
  })
  await page.goto('/')
  await page.getByTestId('session-settings').click()
  const saved = page.waitForEvent('download')
  await page.getByTestId('session-export-csv').click()
  const download = await saved
  // Playwright's WebKit for Linux reports the spaces as underscores.
  expect(download.suggestedFilename()).toMatch(/^CubeLab[ _]Morning[ _]\d{4}-\d\d-\d\d\.csv$/)
  const lines = (await readFile(await download.path(), 'utf8')).split('\r\n')
  expect(lines[1]).toMatch(/^1,10\.00,,10\.000,F B,/)
  expect(lines[2]).toMatch(/^2,13\.50,\+2,11\.500,R U,.*,"Locked up, twice"$/)
  await expect(page.getByText('Exported 2 solves as a CSV file')).toBeVisible()
})
