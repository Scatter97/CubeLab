import { expect, test, type Page } from '@playwright/test'
import { createBackup } from '../src/lib/backup'
import { DEFAULT_SETTINGS } from '../src/lib/storage'
import type { SessionsData } from '../src/types'
import { readLiveSessions } from './liveRepository'

const NOW = Date.UTC(2026, 0, 2)
const imported: SessionsData = {
  activeSessionId: 'imported',
  sessions: [{
    id: 'imported', name: 'Imported', event: '333', createdAt: NOW, updatedAt: NOW,
    solves: [{ id: 'imported-solve', event: '333', rawMs: 9_000, penalty: 'none', scramble: 'R U', comment: '', createdAt: NOW }],
  }],
}
const nativeFile = JSON.stringify(createBackup(imported, DEFAULT_SETTINGS, new Date(NOW)))
const csTimerFile = JSON.stringify({
  session1: [[[0, 9_000], 'R U', '', Math.floor(NOW / 1000)]],
  properties: { sessionData: JSON.stringify({ 1: { name: 'From csTimer', opt: {}, rank: 1 } }) },
})

async function solve(page: Page) {
  await page.bringToFront()
  await page.keyboard.down('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
}

async function openTabs(page: Page) {
  const other = await page.context().newPage()
  await Promise.all([page.goto('/'), other.goto('/')])
  for (const tab of [page, other]) await expect(tab.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  return other
}

async function reviewImport(page: Page, contents: string) {
  await page.bringToFront()
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-data').click()
  await page.getByTestId('backup-file-input').setInputFiles({
    name: 'import.json', mimeType: 'application/json', buffer: Buffer.from(contents),
  })
}

const stored = async (page: Page) => (await readLiveSessions(page))!.sessions
  .map(session => `${session.name}: ${session.solves.length}`)

test('a backup import asks again after a solve in another tab instead of replacing it', async ({ page }) => {
  const other = await openTabs(page)
  const [before] = await stored(page)
  await reviewImport(page, nativeFile)
  const confirm = page.getByRole('dialog', { name: 'Replace local sessions?' })
  await expect(confirm).toContainText('Replace 0 solves')
  await solve(other)
  await page.bringToFront()
  await expect(confirm).toContainText('Replace 1 solve ')
  await confirm.getByRole('button', { name: 'Import backup' }).click()
  await expect(confirm.getByRole('alert')).toContainText('Your data changed after you opened this import, so nothing was imported.')
  expect(await stored(page)).toEqual([before!.replace(': 0', ': 1')])

  await confirm.getByRole('button', { name: 'Import backup' }).click()
  await expect(page.locator('.toast')).toContainText('Backup imported')
  expect(await stored(page)).toEqual(['Imported: 1'])
})

test('a csTimer import keeps a solve made in another tab while it was reviewed', async ({ page }) => {
  const other = await openTabs(page)
  const [before] = await stored(page)
  await reviewImport(page, csTimerFile)
  await page.getByTestId('cs-preview-import').click()
  const confirm = page.getByRole('dialog', { name: 'Add imported sessions?' })
  await expect(confirm).toBeVisible()
  await solve(other)
  await page.bringToFront()
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await confirm.getByRole('button', { name: 'Import sessions' }).click()
  await expect(page.locator('.toast')).toContainText('Backup imported')
  expect(await stored(page)).toEqual([before!.replace(': 0', ': 1'), 'From csTimer: 1'])
})
