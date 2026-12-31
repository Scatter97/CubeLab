import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { RESTART_GUARD_MS } from '../src/timer/machine'
import type { TrainingData } from '../src/lib/training/types'
import { settleColors } from './interactions'
import { readLiveRepository } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'

async function openCross(page: Page, load: () => Promise<unknown> = () => page.goto('/')) {
  await load()
  await page.getByTestId('training-nav').click()
  await page.getByRole('group', { name: 'Training set' }).getByRole('button', { name: 'Cross', exact: true }).click()
}
const read = async (page: Page) => JSON.parse((await readLiveRepository(page)).trainingRaw ?? '{"attempts":[]}') as TrainingData
const color = (page: Page, name: string) => page.getByRole('group', { name: 'Cross color' }).getByRole('button', { name, exact: true })
const begin = (page: Page) => page.getByRole('button', { name: 'Begin training', exact: true }).click()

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
  await page.waitForTimeout(RESTART_GUARD_MS)
}

test('times crosses from full scrambles and shows the shortest one', async ({ page }) => {
  await openCross(page)
  await expect(page.getByRole('group', { name: 'Practice type' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Edit cases' })).toHaveCount(0)
  await expect(page.getByText('White cross', { exact: true })).toBeVisible()
  const label = page.locator('.training-hub-colors > span')
  const white = color(page, 'White')
  const labelBox = await label.boundingBox()
  const whiteBox = await white.boundingBox()
  expect(labelBox && whiteBox && labelBox.x + labelBox.width <= whiteBox.x).toBe(true)
  // One color always stays on.
  await color(page, 'White').click()
  await expect(color(page, 'White')).toHaveAttribute('aria-pressed', 'true')
  await color(page, 'Yellow').click()
  await expect(page.getByText('White or yellow cross', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'All', exact: true }).click()
  await expect(page.getByText('Any color cross', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true')
  for (const name of ['Orange', 'Green', 'Red', 'Blue']) await color(page, name).click()
  await expect(page.getByText('White or yellow cross', { exact: true })).toBeVisible()
  await begin(page)

  const scramble = page.getByTestId('training-scramble')
  await expect(scramble).toHaveText(/^[UDLRFB][2']?( [UDLRFB][2']?){14,}$/, { timeout: 20_000 })
  const first = await scramble.textContent()
  await expect(page.getByLabel('Practice setup')).toContainText('White or yellow cross')
  await expect(page.getByLabel('Practice setup').getByTestId('scramble-hold')).toHaveText('Hold white on top, green in front')
  await attempt(page)
  const result = page.getByRole('region', { name: 'Last Result', exact: true })
  await expect(result.getByTestId('shortest-cross')).toContainText(/Shortest cross: \d moves?, (white|yellow)/)
  await expect(result.getByRole('button', { name: 'Retry case' })).toHaveCount(0)
  await expect(result.getByRole('button', { name: 'Mark difficult' })).toHaveCount(0)
  await result.getByRole('button', { name: 'Attempt details' }).click()
  const details = page.getByRole('dialog', { name: 'Attempt details' })
  await expect(details).toContainText(first!)
  await expect(details.getByTestId('scramble-hold')).toBeVisible()
  await expect(details.getByTestId('shortest-cross')).toContainText('Shortest cross')
  await page.keyboard.press('Escape')

  await page.reload()
  await page.getByRole('button', { name: 'Resume session', exact: true }).click()
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(2)
  const data = await read(page)
  expect(data.attempts.map(item => item.caseId)).toEqual(['cross:ud', 'cross:ud'])
  expect(data.attempts[0]!.setup.generated.scramble).toBe(first)
  expect(data.attempts[1]!.setup.generated.scramble).not.toBe(first)

  await page.getByRole('button', { name: 'End session', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Practice report' })).toContainText('White or yellow cross')
})

test('holds a single cross color on the bottom', async ({ page }) => {
  await openCross(page)
  await color(page, 'Red').click()
  await color(page, 'White').click()
  await begin(page)
  await expect(page.getByTestId('scramble-hold')).toHaveText('Hold red on the bottom', { timeout: 20_000 })
  await attempt(page)
  const shortest = page.getByRole('region', { name: 'Last Result', exact: true }).getByTestId('shortest-cross')
  await expect(shortest).toContainText('Shortest cross')
  // Red is there already, so no turn of the whole cube comes first.
  await expect(shortest).not.toContainText(/[xyz]/)
})

test('works offline', async ({ page, context }) => {
  await openCross(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 }).toBe(true)
  await context.setOffline(true)
  await openCross(page, () => page.reload({ waitUntil: 'domcontentloaded' }))
  await begin(page)
  await attempt(page)
  await expect(page.getByTestId('shortest-cross')).toContainText('Shortest cross')
  await context.setOffline(false)
})

for (const width of [320, 390, 1280]) test(`fits at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 })
  await openCross(page)
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(await fits()).toBe(true)
  await settleColors(page)
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
  await begin(page)
  await attempt(page)
  await expect(page.getByTestId('shortest-cross').first()).toContainText('Shortest cross')
  expect(await fits()).toBe(true)
  await settleColors(page)
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations).toEqual([])
})
