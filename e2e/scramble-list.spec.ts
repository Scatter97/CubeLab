import { expect, test } from '@playwright/test'
import { readLiveSessions } from './liveRepository'

const LIST = [
  "R U2 F' L2 D B2 R' U F2 L D2 B U' R2 F L' D' B2 U",
  "F2 D' L B U2 R' F L2 U' B2 D R F' U2 L' B D2 R2 F",
  "L D2 R B' U F2 L' D R2 U' B2 F L2 D' B U2 R' F' L",
]

test('solves a pasted list of scrambles in order', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cubelab:settings:v1', JSON.stringify({
    version: 34, settings: { inspectionEnabled: false, holdDurationMs: 0 },
  })))
  await page.goto('/')
  const scramble = page.locator('.scramble-text')
  await expect(scramble).toBeVisible({ timeout: 30_000 })
  const generated = await scramble.innerText()

  await page.getByRole('button', { name: 'Enter scramble' }).click()
  await page.getByTestId('scramble-entry').fill(LIST.map((text, index) => `${index + 1}. ${text}`).join('\n'))
  await expect(page.getByText('3 scrambles, used in order')).toBeVisible()
  await page.keyboard.press('Enter')

  const place = page.getByTestId('scramble-list')
  const timer = page.getByTestId('timer-surface')
  for (const [index, text] of LIST.slice(0, 2).entries()) {
    await expect(scramble).toHaveText(text)
    await expect(place).toContainText(`${index + 1} of 3`)
    await page.keyboard.press('Space')
    await expect(timer).toHaveAttribute('data-phase', 'running')
    // Past the pause that keeps a double tap from starting a new solve.
    await page.waitForTimeout(300)
    await page.keyboard.press('Space')
    await expect(page.getByTestId('solve-count')).toHaveText(String(index + 1))
    await page.waitForTimeout(300)
  }
  await expect.poll(async () => (await readLiveSessions(page)).sessions[0]!.solves.map((solve) => (solve as { scramble?: string }).scramble))
    .toEqual([LIST[1], LIST[0]])

  await expect(place).toContainText('3 of 3')
  await place.getByRole('button', { name: 'Skip the rest of the list' }).click()
  await expect(scramble).toHaveText(generated)
  await expect(place).toBeHidden()
  await page.getByRole('button', { name: 'Last scramble' }).click()
  await expect(scramble).toHaveText(LIST[2]!)
})

test('makes a sheet of scrambles that prints alone and can be pasted back', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Reads the clipboard')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:currentTool:v1', 'scrambleSheet')
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
    window.print = () => { document.body.dataset.printed = document.documentElement.dataset.printing }
  })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  const tool = page.getByTestId('scramble-sheet-tool')
  await tool.getByRole('textbox', { name: 'Number of scrambles' }).fill('3')
  await tool.getByRole('button', { name: 'Make' }).click()
  await expect(tool.getByRole('status')).toHaveText('3 3×3 scrambles', { timeout: 30_000 })
  const scrambles = await tool.getByRole('listitem').allInnerTexts()
  expect(new Set(scrambles).size).toBe(3)

  await tool.getByRole('button', { name: 'Print' }).click()
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'scramble-sheet')
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.scramble-sheet-print')).toBeVisible()
  await expect(page.locator('.app-shell')).toBeHidden()
  await page.emulateMedia({ media: null })
  await page.evaluate(() => window.dispatchEvent(new Event('afterprint')))
  await expect(page.locator('.scramble-sheet-print')).toBeHidden()

  await tool.getByRole('button', { name: 'Copy' }).click()
  await expect(page.getByText('3 scrambles copied')).toBeVisible()
  await page.getByRole('button', { name: 'Enter scramble' }).click()
  await page.getByTestId('scramble-entry').press('ControlOrMeta+v')
  await expect(page.getByText('3 scrambles, used in order')).toBeVisible()
  await page.keyboard.press('Enter')
  await expect(page.locator('.scramble-text')).toHaveText(scrambles[0]!)
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
})
