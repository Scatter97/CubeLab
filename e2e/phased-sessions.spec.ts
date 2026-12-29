import { expect, test, type Page } from '@playwright/test'
import { chooseTestOption } from './interactions'
import { readLiveSessions, readLiveSettings } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'

interface Stored {
  sessions: {
    name: string
    kind?: string
    phases?: string[]
    solves: { rawMs: number; phaseSplitsMs?: number[] }[]
  }[]
}
const stored = async (page: Page) => (await readLiveSessions(page) as unknown as Stored).sessions

async function open(page: Page, settings: Record<string, unknown> = {}) {
  await page.addInitScript((settings) => {
    if (sessionStorage.getItem('phases-seeded')) return
    sessionStorage.setItem('phases-seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 8,
      activeSessionId: 'main',
      sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: 1, updatedAt: 1,
        solves: [{ id: 'old', rawMs: 11_000, event: '333', createdAt: 1_000, penalty: 'none', comment: '', scramble: 'R U' }],
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 34, settings: { inspectionEnabled: false, holdDurationMs: 0, ...settings },
    }))
  }, settings)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function createPhased(page: Page) {
  await page.getByTestId('new-session').click()
  const dialog = page.getByRole('dialog', { name: 'Create new session' })
  await dialog.getByRole('textbox', { name: 'Session name' }).fill('Steps')
  await dialog.getByTestId('session-setup-kind-phased').click()
  await expect(dialog.getByRole('textbox', { name: 'Phase 1 name' })).toHaveValue('Cross')
  await chooseTestOption(page, 'session-setup-phase-count', '3')
  await dialog.getByRole('textbox', { name: 'Phase 3 name' }).fill('Last layer')
  await dialog.getByRole('button', { name: 'Create session', exact: true }).click()
  await expect(dialog).toBeHidden()
}

test('times each phase in a phased session and keeps ordinary sessions as they are', async ({ page }) => {
  // Typing is the chosen entry, but only the timer can record phases.
  await open(page, { solveEntryMode: 'typing', stopWithAnyKey: true })
  await createPhased(page)
  const timer = page.locator(TIMER)
  const items = page.locator('.phase-strip-item')
  await expect(timer).toBeVisible()
  await expect(items).toHaveCount(3)

  await timer.focus()
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await expect(items.nth(0)).toHaveAttribute('data-current', 'true')
  await expect(timer).toHaveAccessibleName(/to finish Cross\.$/)
  await page.waitForTimeout(120)
  await page.keyboard.press('Space')
  await expect(items.nth(1)).toHaveAttribute('data-current', 'true')
  await expect(items.nth(0).locator('strong')).toHaveText(/^\d+\.\d\d$/)
  await page.waitForTimeout(120)
  // Any key ends a phase too.
  await page.keyboard.press('j')
  await expect(items.nth(2)).toHaveAttribute('data-current', 'true')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(120)
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'idle')

  await expect.poll(async () => (await stored(page))[1]?.solves.length).toBe(1)
  const [main, steps] = await stored(page)
  expect(main!.solves).toEqual([expect.not.objectContaining({ phaseSplitsMs: expect.anything() })])
  expect(steps).toMatchObject({ name: 'Steps', kind: 'phased', phases: ['Cross', 'F2L', 'Last layer'] })
  const { rawMs, phaseSplitsMs } = steps!.solves[0]!
  expect(phaseSplitsMs).toHaveLength(2)
  expect(phaseSplitsMs![0]).toBeGreaterThanOrEqual(100)
  expect(phaseSplitsMs![1]).toBeGreaterThan(phaseSplitsMs![0]!)
  expect(rawMs).toBeGreaterThan(phaseSplitsMs![1]!)

  await page.reload()
  await expect(items).toHaveCount(3)
  const format = (ms: number) => (Math.floor(ms / 10) / 100).toFixed(2)
  await expect(items.locator('strong')).toHaveText([
    format(phaseSplitsMs![0]!), format(phaseSplitsMs![1]! - phaseSplitsMs![0]!), format(rawMs - phaseSplitsMs![1]!),
  ])
  await page.getByRole('button', { name: /^Solve 1, .*Open solve actions\.$/ }).click()
  await expect(page.getByTestId('solve-phases')).toContainText('Last layer')
  await page.keyboard.press('Escape')
  await page.getByTestId('session-settings').click()
  await expect(page.getByText('Phased · Cross, F2L, Last layer')).toBeVisible()
})

test('a touch marks each phase and the last one stops the solve', async ({ page }) => {
  await open(page, { timerInputMode: 'both' })
  await createPhased(page)
  const timer = page.locator(TIMER)
  await timer.click()
  await expect(timer).toHaveAttribute('data-phase', 'running')
  for (const current of [1, 2]) {
    await page.waitForTimeout(100)
    await timer.click()
    await expect(page.locator('.phase-strip-item').nth(current)).toHaveAttribute('data-current', 'true')
  }
  await page.waitForTimeout(100)
  await timer.click()
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect.poll(async () => (await stored(page))[1]?.solves[0]?.phaseSplitsMs?.length).toBe(2)
})

test('a phased session, its solve and new settings survive a reload before their saves finish', async ({ page }) => {
  await open(page)
  // Hold the database writer so no save can finish. Leaving the page releases it.
  await page.evaluate(() => new Promise<void>((held) => {
    void navigator.locks.request('cubelab-db-writer', () => {
      held()
      return new Promise(() => {})
    })
  }))
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-appearance').click()
  await page.getByTestId('cube-color-U').fill('#222222')
  await page.getByTestId('settings-category-timer').click()
  await page.getByTestId('inspection-voice').click()
  await page.getByTestId('keyboard-shortcuts').click()
  await page.getByTestId('settings-done').click()
  await createPhased(page)
  const timer = page.locator(TIMER)
  await timer.focus()
  for (let press = 0; press < 4; press += 1) {
    await page.keyboard.press('Space')
    await page.waitForTimeout(120)
  }
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  expect(await stored(page)).toHaveLength(1)
  const times = await page.locator('.phase-strip-item strong').allInnerTexts()

  await page.reload()
  await expect(page.locator('.phase-strip-item strong')).toHaveText(times, { timeout: 30_000 })
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect.poll(async () => (await stored(page))[1]).toMatchObject({
    name: 'Steps', kind: 'phased', phases: ['Cross', 'F2L', 'Last layer'],
    solves: [{ phaseSplitsMs: [expect.any(Number), expect.any(Number)] }],
  })
  const settings = (await readLiveSettings(page))!.settings
  expect(settings).toMatchObject({ inspectionVoice: true, keyboardShortcuts: false, cubeColors: { U: '#222222' } })
})

test('imports csTimer phase times into their own session', async ({ page }) => {
  await open(page)
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-data').click()
  await page.getByTestId('backup-file-input').setInputFiles({
    name: 'cstimer.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from(JSON.stringify({
      session1: [
        [[0, 9_000], 'R', '', 1_700_000_000],
        [[0, 1_650, 1_240, 1_031, 303], 'U', '', 1_700_000_100],
        [[0, 8_000, 9_000], 'F', '', 1_700_000_200],
      ],
      properties: { sessionData: JSON.stringify({ 1: { name: 'Old', opt: {} } }) },
    })),
  })
  const rows = page.getByTestId('cs-preview-session')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(1)).toContainText('Old (4 phases)')
  await expect(page.getByTestId('cs-preview-phases')).toContainText('1 solve has phase times that CubeLab could not read.')
  await page.getByTestId('cs-preview-import').click()
  await page.getByRole('button', { name: 'Import sessions', exact: true }).click()
  await expect.poll(async () => (await stored(page)).map((item) => [item.name, item.kind, item.solves.map((solve) => solve.phaseSplitsMs)]))
    .toEqual([
      ['Main', undefined, [undefined]],
      ['Old', undefined, [undefined, undefined]],
      ['Old (4 phases)', 'phased', [[303, 1_031, 1_240]]],
    ])
})
