import { expect, test, type Page } from '@playwright/test'
import type { Solve } from '../src/types'
import { readLiveSessions } from './liveRepository'

const NOW = Date.UTC(2026, 0, 2)
const solve = (id: string, minutes: number, tags?: string[]): Solve => ({
  id, event: '333', rawMs: 10_000 + (minutes % 60) * 100, penalty: 'none', scramble: 'R U', comment: '',
  createdAt: NOW - minutes * 60_000, ...(tags ? { tags } : {}),
})

async function open(page: Page, main: Solve[], other: Solve[] = []) {
  await page.addInitScript(([main, other]) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({ version: 10, activeSessionId: 'main', sessions: [
      { id: 'main', name: 'Main', event: '333', createdAt: 1, updatedAt: 1, solves: main },
      { id: 'other', name: 'Other', event: '333', createdAt: 1, updatedAt: 1, solves: other },
    ] }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 34, settings: { inspectionEnabled: false, holdDurationMs: 0 } }))
  }, [main, other] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

const storedTags = async (page: Page) => Object.fromEntries((await readLiveSessions(page))!.sessions
  .flatMap((session) => session.solves as Solve[]).map((item) => [item.id, item.tags ?? null]))
const settings = (page: Page) => page.getByRole('dialog', { name: 'Settings' })
const openSettings = (page: Page) => page.getByTestId('settings-button').click()
async function rename(page: Page, from: string, to: string) {
  await settings(page).getByRole('button', { name: `Rename ${from}`, exact: true }).click()
  const input = settings(page).getByRole('textbox', { name: `New name for ${from}` })
  await input.fill(to)
  await input.press('Enter')
}

test('renames a tag in every session, undoes it and keeps it after a reload', async ({ page }) => {
  await open(page, [solve('a', 1, ['old', 'pop']), solve('b', 2)], [solve('c', 3, ['old'])])
  await openSettings(page)
  await rename(page, 'old', 'Cube drop')
  await expect(settings(page).getByRole('status').filter({ hasText: '“old” is now “Cube drop” on 2 solves.' })).toBeVisible()
  await expect.poll(() => storedTags(page)).toEqual({ a: ['Cube drop', 'pop'], b: null, c: ['Cube drop'] })
  await settings(page).getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => storedTags(page)).toEqual({ a: ['old', 'pop'], b: null, c: ['old'] })

  await rename(page, 'old', 'Cube drop')
  await expect.poll(() => storedTags(page)).toEqual({ a: ['Cube drop', 'pop'], b: null, c: ['Cube drop'] })
  await page.reload()
  await expect(page.getByTestId('history-main').first()).toContainText('Cube drop')
})

test('asks before two tags become one, and Ctrl+Z separates them again', async ({ page }) => {
  await open(page, [solve('a', 1, ['old', 'pop']), solve('b', 2, ['pop']), solve('c', 3, ['old'])])
  await openSettings(page)
  await rename(page, 'old', 'pop')
  const question = page.getByRole('dialog', { name: 'Merge “old” into “pop”?' })
  await expect(question).toContainText('2 solves')
  await question.getByRole('button', { name: 'Cancel' }).click()
  await expect(settings(page)).toBeVisible()
  expect(await storedTags(page)).toEqual({ a: ['old', 'pop'], b: ['pop'], c: ['old'] })

  await rename(page, 'old', 'pop')
  await question.getByRole('button', { name: 'Merge tags' }).click()
  await expect.poll(() => storedTags(page)).toEqual({ a: ['pop'], b: ['pop'], c: ['pop'] })
  await page.getByTestId('settings-done').click()
  await expect(settings(page)).toBeHidden()
  await page.keyboard.press('Control+z')
  await expect.poll(() => storedTags(page)).toEqual({ a: ['old', 'pop'], b: ['pop'], c: ['old'] })
})

test('an Analytics filter and another tab follow the new name', async ({ page, context }) => {
  await open(page, [solve('a', 1, ['old']), solve('b', 2)])
  const second = await context.newPage()
  await second.goto('/')
  await expect(second.getByTestId('history-main').first()).toContainText('old')
  await page.bringToFront()
  await page.getByRole('button', { name: 'Analytics', exact: true }).click()
  await page.getByTestId('analytics-tags-trigger').click()
  await page.getByRole('group', { name: 'Tag filter' }).getByText('old', { exact: true }).click()
  await page.keyboard.press('Escape')
  await openSettings(page)
  await rename(page, 'old', 'new')
  await expect.poll(() => storedTags(page)).toEqual({ a: ['new'], b: null })
  await page.getByTestId('settings-done').click()
  await expect(page.getByTestId('analytics-tags-trigger')).toContainText('new')
  await expect(second.getByTestId('history-main').first()).toContainText('new')
})

test('renames a tag on 8,000 solves quickly', async ({ page }) => {
  await open(page, Array.from({ length: 8_000 }, (_, i) => solve(`s${i}`, i + 1, i % 2 ? ['old'] : ['old', 'pop'])))
  await openSettings(page)
  const start = Date.now()
  await rename(page, 'old', 'new')
  await expect(settings(page).getByText('on 8000 solves.')).toBeVisible({ timeout: 15_000 })
  const took = Date.now() - start
  test.info().annotations.push({ type: 'rename-ms', description: String(took) })
  console.log(`rename of 8,000 solves: ${took} ms`)
  expect(took).toBeLessThan(10_000)
  expect(Object.values(await storedTags(page)).filter((tags) => tags?.[0] === 'new')).toHaveLength(8_000)
})
