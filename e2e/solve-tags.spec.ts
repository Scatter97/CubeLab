import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { createBackup } from '../src/lib/backup'
import { DEFAULT_SETTINGS } from '../src/lib/storage'
import type { SessionsData, Solve } from '../src/types'
import { readLiveSessions } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'
const NOW = Date.UTC(2026, 0, 2)

const solve = (id: string, minutes: number, extra: Partial<Solve> = {}): Solve => ({
  id, event: '333', rawMs: 10_000 + minutes * 100, penalty: 'none', scramble: 'R U', comment: '',
  createdAt: NOW - minutes * 60_000, ...extra,
})
const sessions = (...solves: Solve[]): SessionsData => ({
  activeSessionId: 'main',
  sessions: [{ id: 'main', name: 'Main', event: '333', createdAt: 1, updatedAt: 1, solves }],
})

async function open(page: Page, data: SessionsData, settings: Record<string, unknown> = {}, version = 9) {
  await page.addInitScript(([data, settings, version]) => {
    if (sessionStorage.getItem('tags-seeded')) return
    sessionStorage.setItem('tags-seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({ version, ...data as object }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 34, settings: { inspectionEnabled: false, holdDurationMs: 0, ...settings as object },
    }))
  }, [data, settings, version] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

const stored = async (page: Page) => (await readLiveSessions(page))!.sessions[0]!.solves as Solve[]
const storedTags = async (page: Page) => (await stored(page)).map((item) => item.tags ?? null)

test('tags older solves from the menu, keeps them after a reload and never times from the tag box', async ({ page }) => {
  const older = [solve('b', 1, { comment: 'Kept', penalty: '+2' }), solve('a', 2)]
  await open(page, sessions(...older))
  const rows = page.getByTestId('history-main')
  await rows.nth(0).click()
  await page.getByRole('button', { name: 'New tag' }).click()
  const input = page.getByRole('textbox', { name: 'New tag' })
  await expect(input).toBeFocused()
  await page.getByRole('button', { name: 'Add tag lockup' }).click()
  await expect(page.getByRole('button', { name: /^Remove tag/ })).toHaveCount(1)
  await expect(input).toBeFocused()
  await input.pressSequentially('bad cross')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  // Enter adds the tag and closes the menu.
  await input.press('Enter')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(rows.nth(0)).toContainText('bad cross')
  await expect.poll(() => storedTags(page)).toEqual([['lockup', 'bad cross'], null])

  // Another solve is offered the same tags. Removing one leaves the rest alone.
  await rows.nth(1).click()
  await page.getByRole('button', { name: 'Add tag bad cross' }).click()
  await expect(page.getByRole('button', { name: 'Remove tag bad cross' })).toBeVisible()
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.locator(TIMER)).toBeEnabled({ timeout: 30_000 })
  await expect(rows.nth(1)).toContainText('bad cross')
  await rows.nth(0).click()
  await page.getByRole('button', { name: 'Remove tag bad cross' }).click()
  await expect(page.getByRole('button', { name: 'Remove tag bad cross' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect.poll(() => storedTags(page)).toEqual([['lockup'], ['bad cross']])
  const [first, second] = await stored(page)
  expect(first).toMatchObject(older[0]!)
  expect(second).toMatchObject(older[1]!)

  // Space still belongs to the timer once the menu has closed.
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(100)
  await page.keyboard.press('Space')
  await expect.poll(() => storedTags(page)).toEqual([null, ['lockup'], ['bad cross']])
})

test('keeps the solve card on screen as its tag editor opens', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const wide = 'W'.repeat(30)
  await open(page, sessions(...Array.from({ length: 30 }, (_, i) => solve(`s${i}`, i, { comment: 'F2L', tags: [wide] }))),
    { solvesView: 'averages' }, 10)
  // The lowest row that is fully in view, so the card has the least room below it.
  const rows = page.getByTestId('history-main')
  const lowest = await rows.evaluateAll((all) => {
    const { bottom } = document.querySelector('.history-scroll')!.getBoundingClientRect()
    return all.filter((row) => row.getBoundingClientRect().bottom <= bottom).length - 1
  })
  await rows.nth(lowest).click()
  const editor = page.getByRole('menu').getByRole('group', { name: 'Tags', exact: true })
  await expect(editor.getByRole('button', { name: 'Add tag PLL Skip' })).toBeInViewport({ ratio: 1 })
  await editor.getByRole('button', { name: 'New tag' }).click()
  await expect(editor.getByRole('textbox', { name: 'New tag' })).toBeFocused()
  await expect(editor.getByRole('button', { name: 'Add tag pop' })).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('menu')).toBeInViewport({ ratio: 1 })
  // A long tag is cut short, not its remove button.
  await expect(editor.getByRole('button', { name: `Remove tag ${wide}` })).toBeInViewport({ ratio: 1 })
})

test('shows the whole menu of a phased best solve, also with its tag editor open', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  const data = sessions(...[0, 1].map((i) =>
    solve(`s${i}`, i, { comment: 'F2L', tags: ['pop'], phaseSplitsMs: [2_000, 7_000, 8_500] })))
  Object.assign(data.sessions[0]!, { kind: 'phased', phases: ['Cross', 'F2L', 'OLL', 'PLL'] })
  await open(page, data, {}, 10)
  await page.getByTestId('history-main').first().click()
  const menu = page.getByRole('menu')
  const shown = async (...items: Locator[]) => {
    for (const item of [menu.getByText('Solve #2'), menu.getByRole('menuitem', { name: 'Delete solve' }), ...items]) {
      await expect(item).toBeInViewport({ ratio: 1 })
    }
  }
  await shown(menu.getByRole('menuitem', { name: 'PB card' }))
  await menu.getByRole('button', { name: 'New tag' }).click()
  await expect(menu.getByRole('textbox', { name: 'New tag' })).toBeFocused()
  await shown(menu.getByRole('button', { name: 'Add tag lockup' }))
})

test('filters Analytics by tag, with and without', async ({ page }) => {
  await open(page, sessions(
    solve('d', 1, { tags: ['new cube'] }), solve('c', 2), solve('b', 3, { tags: ['lockup', 'new cube'] }), solve('a', 4),
  ), {}, 10)
  await page.getByRole('button', { name: 'Analytics', exact: true }).click()
  const count = page.getByText(/^\d+ matching solves?$/)
  await expect(count).toHaveText('4 matching solves')
  const trigger = page.getByTestId('analytics-tags-trigger')
  await trigger.click()
  const menu = page.getByRole('group', { name: 'Tag filter' })
  await menu.getByRole('checkbox', { name: /new cube/ }).check()
  await expect(count).toHaveText('2 matching solves')
  await menu.getByTestId('analytics-tags-without').click()
  await expect(count).toHaveText('2 matching solves')
  await expect(trigger).toHaveText('Without new cube')
  await menu.getByRole('checkbox', { name: /new cube/ }).uncheck()
  await menu.getByRole('checkbox', { name: /lockup/ }).check()
  await expect(count).toHaveText('3 matching solves')
  const [box, viewport] = [await menu.boundingBox(), page.viewportSize()!]
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await page.getByTestId('analytics-reset-filters').click()
  await expect(count).toHaveText('4 matching solves')
})

test('tags the latest solve on a phone and from the csTimer dialog', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 891 })
  await open(page, sessions(solve('b', 1), solve('a', 2, { tags: ['pop'] })), { csTimerSolveMenu: true }, 10)
  await page.getByTestId('phone-last-note').click()
  const dialog = page.getByRole('dialog', { name: 'Solve #2' })
  await dialog.getByRole('button', { name: 'Add tag pop' }).click()
  await dialog.getByRole('button', { name: 'New tag' }).click()
  await expect(dialog.getByRole('button', { name: 'Remove tag pop' })).toBeVisible()
  // A tag typed just before OK is kept too.
  await dialog.getByRole('textbox', { name: 'New tag' }).fill('lockup')
  await dialog.getByRole('button', { name: 'OK', exact: true }).last().click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('phone-last-note')).toHaveText('Note •')
  await expect.poll(() => storedTags(page)).toEqual([['pop', 'lockup'], ['pop']])

  await page.setViewportSize({ width: 1280, height: 800 })
  await page.getByTestId('history-main').first().click()
  await dialog.getByRole('button', { name: 'Remove tag lockup' }).click()
  await expect.poll(() => storedTags(page)).toEqual([['pop'], ['pop']])
  await dialog.getByRole('button', { name: 'New tag' }).click()
  await dialog.getByRole('textbox', { name: 'New tag' }).fill('Pop')
  await dialog.getByRole('textbox', { name: 'New tag' }).press('Enter')
  await expect(dialog).toBeHidden()
  await expect.poll(() => storedTags(page)).toEqual([['pop', 'Pop'], ['pop']])
})

test('a backup carries tags, and one made before tags still restores', async ({ page }) => {
  await open(page, sessions(solve('a', 1, { tags: ['lockup'] })), {}, 10)
  const openData = async () => {
    await page.getByTestId('settings-button').click()
    await page.getByTestId('settings-category-data').click()
  }
  const restore = async (contents: string) => {
    await openData()
    await page.getByTestId('backup-file-input').setInputFiles({
      name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(contents),
    })
    const confirm = page.getByRole('dialog', { name: 'Replace local sessions?' })
    await confirm.getByRole('button', { name: 'Import backup' }).click()
    await expect(page.locator('.toast')).toContainText('Backup imported')
  }
  await openData()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /^Export/ }).first().click()
  const saved = await readFile(await (await download).path(), 'utf8')
  expect(saved).toContain('lockup')
  await page.keyboard.press('Escape')

  const old = createBackup(sessions(solve('old', 5, { comment: 'Before tags' })), DEFAULT_SETTINGS, new Date(NOW))
  await restore(JSON.stringify(old))
  await expect.poll(async () => (await stored(page)).map(({ id, comment, tags }) => ({ id, comment, tags })))
    .toEqual([{ id: 'old', comment: 'Before tags' }])
  await restore(saved)
  await expect.poll(() => storedTags(page)).toEqual([['lockup']])
})
