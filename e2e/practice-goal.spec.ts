import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { mixCaseSet } from '../src/lib/dailyMix'
import { DEFAULT_SETTINGS, SESSIONS_VERSION, SETTINGS_STORAGE_VERSION } from '../src/lib/storage'
import type { TrainingData } from '../src/lib/training/types'
import { RESTART_GUARD_MS } from '../src/timer/machine'
import type { Settings } from '../src/types'
import { settleColors } from './interactions'
import { readLiveRepository } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'
const DAY = 86_400_000

/** Two 3×3 sessions with 130 solves from yesterday and before: the ao100 is 15.62 and was 16.02 a month ago. */
async function openWithSolves(page: Page, settings: Partial<Settings> = {}) {
  const now = Date.now()
  const solve = (id: string, rawMs: number, createdAt: number) => ({ id, event: '333', rawMs, penalty: 'none', scramble: 'R U', comment: '', createdAt })
  const recent = Array.from({ length: 100 }, (_, i) => solve(`n${i}`, 15_620, now - DAY - i * 45_000))
  const old = Array.from({ length: 100 }, (_, i) => solve(`o${i}`, 16_020, now - 40 * DAY - i * 45_000))
  const session = (id: string, event: string, solves: unknown[]) => ({ id, name: id, event, createdAt: now - 60 * DAY, updatedAt: now, solves })
  await page.addInitScript(([sessions, saved]) => {
    if (localStorage.getItem('cubelab:sessions:v1')) return
    localStorage.setItem('cubelab:sessions:v1', sessions)
    localStorage.setItem('cubelab:settings:v1', saved)
  }, [
    JSON.stringify({ version: SESSIONS_VERSION, activeSessionId: '2x2', sessions: [session('2x2', '222', []), session('Recent', '333', recent), session('Old', '333', old)] }),
    JSON.stringify({ version: SETTINGS_STORAGE_VERSION, settings: { ...DEFAULT_SETTINGS, inspectionEnabled: false, ...settings } }),
  ] as const)
  await page.goto('/')
}
const openHub = (page: Page) => page.getByTestId('training-nav').click()
const card = (page: Page) => page.getByRole('region', { name: 'Today', exact: true })
const row = (page: Page, block: string) => card(page).locator(`[data-block="${block}"]`)
const training = async (page: Page) => JSON.parse((await readLiveRepository(page)).trainingRaw!) as TrainingData

async function setGoal(page: Page, target: string) {
  await page.getByRole('button', { name: 'Set a goal' }).click()
  const dialog = page.getByRole('dialog', { name: 'Set a goal' })
  await dialog.getByTestId('goal-event').click()
  await page.getByRole('option', { name: '3×3', exact: true }).click()
  await dialog.getByRole('textbox', { name: 'Target time' }).fill(target)
  await dialog.getByRole('button', { name: 'Save goal' }).click()
}

async function attempt(page: Page) {
  await expect(page.locator(TIMER)).toBeEnabled({ timeout: 20_000 })
  await page.evaluate(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur() })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(80)
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  // The timer ignores a press this soon after a stop, so a double tap starts nothing.
  await page.waitForTimeout(RESTART_GUARD_MS)
}

async function endSession(page: Page) {
  await page.getByRole('region', { name: 'Current session' }).getByRole('button', { name: 'End session', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
}

test('a goal shows its progress in the Hub and starts each part of the mix', async ({ page }) => {
  await openWithSolves(page)
  await openHub(page)
  await expect(card(page)).toBeVisible()
  await expect(card(page).getByRole('button', { name: 'Set a goal' })).toBeVisible()
  await setGoal(page, '16')
  const dialog = page.getByRole('dialog', { name: 'Set a goal' })
  await expect(dialog.getByRole('alert')).toHaveText('Your ao100 is already 15.62. Choose a faster time.')
  await dialog.getByRole('textbox', { name: 'Target time' }).fill('15')
  await dialog.getByRole('button', { name: 'Save goal' }).click()

  await expect(card(page)).toContainText('3×3 ao100 under 15.00')
  await expect(page.getByTestId('today-current')).toHaveText('15.62')
  await expect(card(page)).toContainText('0.62 to go · 0.40 faster in 30 days')
  await expect(row(page, 'cross')).toContainText('0 of 10')
  await expect(row(page, 'cases')).toContainText('0 of 30')
  await expect(row(page, 'solves')).toContainText('0 of 20')

  // A cross session, which the mix then continues.
  await row(page, 'cross').getByRole('button').click()
  await attempt(page)
  await expect(page.getByTestId('shortest-cross')).toContainText('Shortest cross')
  await endSession(page)
  await expect(row(page, 'cross')).toContainText('1 of 10')
  await row(page, 'cross').getByRole('button', { name: 'Continue Cross' }).click()
  await attempt(page)
  await endSession(page)
  await expect(row(page, 'cross')).toContainText('2 of 10')

  // With no practice yet, today's set brings every selected case. The Hub keeps its own choices.
  const before = (await training(page)).preferences
  await row(page, 'cases').getByRole('button').click()
  await expect.poll(async () => (await training(page)).activeVisitId).not.toBeNull()
  const data = await training(page)
  expect(data.visits).toHaveLength(2)
  const visit = data.visits.at(-1)!
  const now = new Date()
  const set = mixCaseSet(new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime())
  expect(visit.startedCategoryId).toBe(`${set}:execution`)
  expect(visit.session!.name).toBe(`Daily ${set.toUpperCase()}`)
  expect(visit.session!.cases).toHaveLength(set === 'pll' ? 21 : 57)
  expect(data.preferences).toEqual(before)
  await attempt(page)
  await endSession(page)
  await expect(row(page, 'cases')).toContainText('1 of 30')

  // Solves open the latest 3×3 session on the Timer.
  await row(page, 'solves').getByRole('button').click()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect.poll(async () => (await readLiveRepository(page)).sessions!.activeSessionId).toBe('Recent')

  await page.reload()
  await openHub(page)
  await expect(card(page)).toContainText('3×3 ao100 under 15.00')
  await card(page).getByRole('button', { name: 'Edit goal' }).click()
  await page.getByRole('dialog', { name: 'Edit goal' }).getByRole('button', { name: 'Remove goal' }).click()
  await expect(card(page).getByRole('button', { name: 'Set a goal' })).toBeVisible()
  await expect(card(page)).not.toContainText('3×3 ao100 under 15.00')
})

const GOAL = { event: '333', average: 'ao5', targetMs: 15_000, minutes: 15, setAt: Date.now() - DAY, pinned: true } as const
const SECOND = { ...GOAL, event: '222', average: 'ao12', targetMs: 4_000, pinned: false } as const

/** A new panel shows all of it. */
const expectNoScrolling = async (page: Page) =>
  expect(await page.locator('.tool-today').evaluate((tool) => tool.scrollHeight - tool.clientHeight)).toBe(0)

test('the Timer tool counts solves as they are saved', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:currentTool:v1', 'today')
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
  })
  await openWithSolves(page, { practiceGoals: [GOAL], inspectionEnabled: false })
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  // The open session is for the 2×2.
  await row(page, 'solves').getByRole('button', { name: 'Start Solves' }).click()
  await expect(row(page, 'solves').getByRole('button')).toHaveCount(0)
  await expect(row(page, 'solves')).toContainText('0 of 10')
  await expectNoScrolling(page)
  await attempt(page)
  await expect(row(page, 'solves')).toContainText('1 of 10')
  await page.keyboard.press('Control+Shift+Backspace')
  await expect(row(page, 'solves')).toContainText('0 of 10')
  await page.keyboard.press('Control+z')
  await expect(row(page, 'solves')).toContainText('1 of 10')
  await row(page, 'cross').getByRole('button').click()
  await expect(page.getByTestId('training-scramble')).toBeVisible({ timeout: 20_000 })
})

for (const width of [320, 390, 1280]) for (const timerLayout of ['separate', 'cstimer'] as const) {
  test(`fits at ${width}px in the ${timerLayout} layout`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 })
    await openWithSolves(page, { practiceGoals: [GOAL, SECOND, { ...SECOND, event: '333oh' }], timerLayout })
    await openHub(page)
    await expect(card(page)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
    for (const box of await card(page).locator('li, p, header, button').all()) {
      const fits = await box.evaluate((element) => element.scrollWidth <= element.clientWidth + 4)
      expect(fits, await box.innerText()).toBe(true)
    }
    await settleColors(page)
    expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
    await card(page).getByRole('button', { name: 'Edit goal' }).click()
    await expect(page.getByRole('dialog', { name: 'Edit goal' })).toBeVisible()
    await settleColors(page)
    expect((await new AxeBuilder({ page }).include('dialog').analyze()).violations).toEqual([])
  })
}

for (const { width, timerLayout } of [
  { width: 390, timerLayout: 'separate' }, { width: 1000, timerLayout: 'separate' }, { width: 1440, timerLayout: 'separate' },
  { width: 910, timerLayout: 'cstimer' }, { width: 1440, timerLayout: 'cstimer' },
] as const) {
  test(`shows the goals beside Weekly recap at ${width}px in the ${timerLayout} layout, only where they count`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await openWithSolves(page, { practiceGoals: [GOAL], timerLayout, inspectionEnabled: false, blindTraining: true })
    const button = page.getByTestId('goals-button')
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await expect(button).toBeInViewport({ ratio: 1 })
    await expect(button.locator('.goals-shortcut-bar')).toHaveCount(3)
    await expect(button).toHaveAccessibleName(/Solves 0 of 10$/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    for (const part of await button.locator('.goals-shortcut-part').all()) {
      expect(await part.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    }
    const [goals, recap] = [(await button.boundingBox())!, (await page.getByTestId('recap-button').boundingBox())!]
    if (timerLayout === 'separate') {
      expect(goals.y).toBeCloseTo(recap.y, 0)
      expect(goals.height).toBeCloseTo(recap.height, 0)
    } else expect(goals.y).toBeGreaterThanOrEqual(recap.y + recap.height)
    await settleColors(page)
    expect((await new AxeBuilder({ page }).include('[data-testid="goals-button"]').analyze()).violations).toEqual([])

    await button.click()
    const dialog = page.getByRole('dialog', { name: 'Goals' })
    await expect(dialog).toContainText('3×3 ao5 under 15.00')
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await expect(button).toBeFocused()

    await page.getByTestId('analytics-nav').click()
    await expect(button).toHaveCount(0)
    await page.getByTestId('blind-nav').click()
    await expect(button).toHaveCount(0)
    await page.getByTestId('training-nav').click()
    await expect(button).toBeInViewport({ ratio: 1 })
    await button.click()
    await dialog.getByRole('button', { name: 'Edit goal' }).click()
    await expect(dialog).toBeHidden()
    await page.getByRole('dialog', { name: 'Edit goal' }).getByRole('button', { name: 'Remove goal' }).click()
    await expect(button).toHaveCount(0)
  })
}

test('the goals button counts solves and starts practice, and a 3×3 blindfolded goal shows on Blindfolded', async ({ page }) => {
  await openWithSolves(page, { practiceGoals: [{ ...GOAL, event: '333bf' }], blindTraining: true, inspectionEnabled: false })
  const button = page.getByTestId('goals-button')
  await expect(button).toHaveAccessibleName(/^Today's goals\. 3×3 BLD ao5 under 15\.00\. Solves 0 of \d+$/)
  await page.getByTestId('blind-nav').click()
  await expect(button).toBeVisible()
  await page.getByTestId('training-nav').click()
  await expect(button).toHaveCount(0)
  await page.getByTestId('timer-nav').or(page.getByRole('button', { name: 'Timer', exact: true })).first().click()
  await button.click()
  await page.getByRole('dialog', { name: 'Goals' }).getByRole('button', { name: 'Edit goal' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit goal' })
  await edit.getByTestId('goal-event').click()
  await page.getByRole('option', { name: '3×3', exact: true }).click()
  await edit.getByRole('button', { name: 'Save goal' }).click()
  await button.click()
  await page.getByRole('dialog', { name: 'Goals' }).getByRole('button', { name: 'Start Solves' }).click()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await attempt(page)
  await expect(button).toHaveAccessibleName(/Solves 1 of 10$/)
  await button.click()
  await page.getByRole('dialog', { name: 'Goals' }).getByRole('button', { name: 'Start Cross' }).click()
  await expect(page.getByTestId('training-scramble')).toBeVisible({ timeout: 20_000 })
  await expect(button).toBeVisible()
})

/** The goals as saved, with a mark on the pinned one. */
const savedGoals = async (page: Page) =>
  ((await readLiveRepository(page)).settings!.settings as unknown as Settings).practiceGoals
  .map(({ event, average, pinned }) => `${event} ${average}${pinned ? ' pinned' : ''}`)

test('several goals stay side by side, and the pinned one is in the top bar', async ({ page }) => {
  await openWithSolves(page)
  const button = page.getByTestId('goals-button')
  const goals = card(page).getByRole('group', { name: 'Goals' })
  const pin = card(page).getByRole('button', { name: 'Pin to the top bar' })
  await openHub(page)
  await setGoal(page, '15')
  await expect(button).toHaveAccessibleName(/3×3 ao100 under 15\.00/)
  await expect(goals).toHaveCount(0)

  // A second goal needs another event or average, and does not take the pin.
  await card(page).getByRole('button', { name: 'Add goal' }).click()
  const dialog = page.getByRole('dialog', { name: 'Set a goal' })
  await dialog.getByTestId('goal-event').click()
  await page.getByRole('option', { name: '3×3', exact: true }).click()
  await dialog.getByRole('textbox', { name: 'Target time' }).fill('14')
  await dialog.getByRole('button', { name: 'Save goal' }).click()
  await expect(dialog.getByRole('alert')).toHaveText('You already have a goal for 3×3 ao100. Edit that one instead.')
  await dialog.getByTestId('goal-event').click()
  await page.getByRole('option', { name: '2×2', exact: true }).click()
  await dialog.getByRole('button', { name: 'Save goal' }).click()
  await expect(card(page)).toContainText('2×2 ao100 under 14.00')
  await expect(card(page).getByRole('listitem')).toHaveCount(1)
  await expect(button).toHaveAccessibleName(/3×3 ao100/)
  await expect.poll(() => savedGoals(page)).toEqual(['333 ao100 pinned', '222 ao100'])

  // A 2×2 goal has no practice in Training, so its button shows on the Timer only.
  await expect(goals.getByRole('button')).toHaveText(['3×3 ao100', '2×2 ao100'])
  await pin.click()
  await expect(pin).toHaveAttribute('aria-pressed', 'true')
  await expect(goals.getByRole('button')).toHaveText(['2×2 ao100', '3×3 ao100'])
  await expect(button).toHaveCount(0)
  await expect.poll(() => savedGoals(page)).toEqual(['333 ao100', '222 ao100 pinned'])
  await page.reload()
  await page.getByTestId('timer-nav').or(page.getByRole('button', { name: 'Timer', exact: true })).first().click()
  await expect(button).toHaveAccessibleName(/2×2 ao100 under 14\.00\. Solves 0 of \d+$/)
  await button.click()
  const window = page.getByRole('dialog', { name: 'Goals' })
  await expect(goals.getByRole('button', { name: '2×2 ao100, pinned' })).toHaveAttribute('aria-pressed', 'true')
  await goals.getByRole('button', { name: '3×3 ao100' }).click()
  await expect(window.getByTestId('today-current')).toHaveText('15.62')

  // Solves open a session of the goal on screen.
  await window.getByRole('button', { name: 'Start Solves' }).click()
  await expect.poll(async () => (await readLiveRepository(page)).sessions!.activeSessionId).toBe('Recent')
  await button.click()
  await goals.getByRole('button', { name: '2×2 ao100, pinned' }).click()
  await window.getByRole('button', { name: 'Edit goal' }).click()
  await page.getByRole('dialog', { name: 'Edit goal' }).getByRole('button', { name: 'Remove goal' }).click()

  // The only goal left is pinned by itself, and can still be taken out of the top bar for good.
  await expect(button).toHaveAccessibleName(/3×3 ao100/)
  await expect.poll(() => savedGoals(page)).toEqual(['333 ao100 pinned'])
  await button.click()
  await pin.click()
  await expect(button).toHaveCount(0)
  await expect.poll(() => savedGoals(page)).toEqual(['333 ao100'])
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(button).toHaveCount(0)
  expect(await savedGoals(page)).toEqual(['333 ao100'])
})

test('the goal of an older CubeLab stays in the top bar', async ({ page }) => {
  const { pinned: _pinned, ...practiceGoal } = GOAL
  const { practiceGoals: _goals, ...older } = DEFAULT_SETTINGS
  await page.addInitScript((saved) => localStorage.setItem('cubelab:settings:v1', saved),
    JSON.stringify({ version: 41, settings: { ...older, practiceGoal } }))
  await page.goto('/')
  await expect(page.getByTestId('goals-button')).toHaveAccessibleName(/3×3 ao5 under 15\.00/)
  await expect.poll(() => savedGoals(page)).toEqual(['333 ao5 pinned'])
})

test('the Timer tool switches goals in a menu without scrolling', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:currentTool:v1', 'today')
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
  })
  await openWithSolves(page, { practiceGoals: [SECOND, GOAL] })
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  const menu = card(page).getByRole('combobox', { name: 'Goal' })
  await expect(menu).toHaveText('3×3 ao5 < 15.00')
  await expectNoScrolling(page)
  for (const control of await card(page).locator('.today-title > *, .text-button, .training-action-trigger').all()) {
    const box = (await control.boundingBox())!
    for (const other of await card(page).locator('.today-title > *, .text-button, .training-action-trigger').all()) {
      const next = (await other.boundingBox())!
      const apart = box.x + box.width <= next.x || next.x + next.width <= box.x || box.y + box.height <= next.y || next.y + next.height <= box.y
      expect(apart || JSON.stringify(box) === JSON.stringify(next)).toBe(true)
    }
  }
  await menu.click()
  await expect(page.getByRole('option')).toHaveText(['3×3 ao5 < 15.00', '2×2 ao12 < 4.00'])
  await page.getByRole('option', { name: '2×2 ao12 < 4.00' }).click()
  await expect(card(page).getByRole('listitem')).toHaveCount(1)
  await expect(card(page)).toContainText('12 solves until your first ao12')
  await expect(page.getByTestId('goals-button')).toHaveAccessibleName(/3×3 ao5/)
})
