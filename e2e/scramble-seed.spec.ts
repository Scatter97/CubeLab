import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import golden from '../tests/fixtures/seed-scrambles.json' with { type: 'json' }
import { CUBELAB_EVENTS } from '../src/lib/events'
import { SEED_STORAGE_KEY, SEED_VERSION } from '../src/lib/scrambleSeed'
import { chooseTestOption, chooseOption } from './interactions'

const FILE = 'tests/fixtures/seed-scrambles.json'
const saving = Boolean(process.env.SAVE_SEED_SCRAMBLES)
const code = `${golden.seed}.${SEED_VERSION}`

async function open(page: Page) {
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function useEvent(page: Page, id: string) {
  await page.getByTestId('session-settings').click()
  await chooseTestOption(page, 'session-event-select', id)
  await page.getByTestId('session-settings-done').click()
}

async function openTool(page: Page) {
  const form = page.getByTestId('seeded-scrambles-tool')
  if (await form.count()) return form
  if (!await page.getByTestId('tool-panel').count()) await page.getByTestId('current-tool-button').click()
  await selectTool(page, 'Seeded Scrambles')
  return form
}

async function selectTool(page: Page, name: string) {
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name, exact: true }).click()
}

async function startSeed(page: Page, seed: string, number = 1) {
  const form = await openTool(page)
  await form.getByLabel('Seed', { exact: true }).fill(seed)
  await form.getByLabel(/^Start at/).fill(String(number))
  await form.getByRole('button', { name: /^(Start|Restart)$/ }).click()
  return form
}

const marker = (page: Page) => page.getByTestId('seed-marker')

async function scrambleAt(page: Page, number: number) {
  await expect(marker(page)).toContainText(`#${number}`)
  const cube = page.getByTestId('virtual-cube')
  if (await cube.count()) {
    await expect(cube).toBeVisible({ timeout: 45_000 })
    await expect.poll(async () => (await cube.getAttribute('data-scramble'))?.trim() ?? '').not.toBe('')
    return ((await cube.getAttribute('data-scramble')) ?? '').trim().replace(/[^\S\n]+/g, ' ').replace(/\n+/g, '\n')
  }
  const text = page.locator('.scramble-text')
  await expect(text).toBeVisible({ timeout: 45_000 })
  return (await text.innerText()).trim().replace(/[^\S\n]+/g, ' ').replace(/\n+/g, '\n')
}

// The practice generators that do not use cubing.js are checked in
// src/lib/scrambleSeed.test.ts. Two relays cover the shared relay path.
const events = CUBELAB_EVENTS.filter((event) =>
  event.scrambleEventId || event.id === 'r3' || event.id === 'rmngf')

for (const event of events) {
  test(`the saved seed still gives the same ${event.label} scrambles`, async ({ page }) => {
    test.setTimeout(120_000)
    await open(page)
    if (event.id !== '333') await useEvent(page, event.id)
    await expect(page.locator('.scramble-badge')).toContainText(event.label)
    await startSeed(page, code)
    const first = await scrambleAt(page, 1)
    await page.getByRole('button', { name: 'Next scramble' }).click({ timeout: 60_000 })
    const second = await scrambleAt(page, 2)
    expect(second).not.toBe(first)
    if (saving) {
      // Run with --workers=1 so each event sees the previous ones.
      const file = JSON.parse(readFileSync(FILE, 'utf8'))
      file.version = SEED_VERSION
      file.scrambles[event.id] = [first, second]
      writeFileSync(FILE, `${JSON.stringify(file, null, 2)}\n`)
      return
    }
    expect([first, second]).toEqual((golden.scrambles as Record<string, string[]>)[event.id])
    // Kilominx spends over ten seconds building its tables, so load it once.
    if (event.id === 'klmso') return
    // Someone who joins late starts there with a new worker.
    await page.reload()
    expect(await scrambleAt(page, 2)).toBe(second)
  })
}

test('skipping, changing event and reloading keep people in step', async ({ page }) => {
  test.setTimeout(90_000)
  const saved = golden.scrambles as Record<string, string[]>
  await open(page)
  await startSeed(page, golden.seed, 2)
  expect(await scrambleAt(page, 2)).toBe(saved['333']![1])
  await useEvent(page, 'skewb')
  expect(await scrambleAt(page, 1)).toBe(saved.skewb![0])
  await useEvent(page, '333')
  expect(await scrambleAt(page, 2)).toBe(saved['333']![1])
  await page.getByRole('button', { name: 'Next scramble' }).click()
  const third = await scrambleAt(page, 3)
  await page.reload()
  expect(await scrambleAt(page, 3)).toBe(third)
  await page.getByRole('button', { name: 'Next scramble' }).click()
  await scrambleAt(page, 4)
  await page.getByRole('button', { name: 'Last scramble' }).click()
  expect(await scrambleAt(page, 3)).toBe(third)
})

test('a seed works offline', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Service-worker offline coverage is Chromium-only.')
  await open(page)
  await expect.poll(() => page.evaluate(async () => {
    await navigator.serviceWorker.ready
    return Boolean(navigator.serviceWorker.controller)
  }), { timeout: 15_000 }).toBe(true)
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await startSeed(page, golden.seed)
  expect(await scrambleAt(page, 1)).toBe((golden.scrambles as Record<string, string[]>)['333']![0])
  await context.setOffline(false)
})

test('stopping returns to random scrambles', async ({ page }) => {
  await open(page)
  await startSeed(page, golden.seed)
  const seeded = await scrambleAt(page, 1)
  const form = await openTool(page)
  await form.getByRole('button', { name: 'Stop' }).click()
  await expect(marker(page)).toHaveCount(0)
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  expect(await page.locator('.scramble-text').innerText()).not.toBe(seeded)
  await expect(form.getByRole('button', { name: 'Start' })).toBeVisible()
  await expect(form.getByRole('button', { name: 'Stop' })).toHaveCount(0)
})

test('a code from another version is refused with a reason', async ({ page }) => {
  await open(page)
  const form = await startSeed(page, `friday.${SEED_VERSION + 1}`)
  await expect(form.getByRole('alert')).toContainText('newer CubeLab')
  await expect(marker(page)).toHaveCount(0)
})

test('a seed ended by an update says so instead of going random silently', async ({ page }) => {
  await page.addInitScript(([key, version]) => {
    localStorage.setItem(key as string, JSON.stringify({
      version: Number(version) - 1, seed: 'friday', positions: {},
    }))
  }, [SEED_STORAGE_KEY, SEED_VERSION])
  await open(page)
  await expect(page.locator('.scramble-badge')).toContainText('Seed stopped')
  await openTool(page)
  await expect(page.getByRole('status').filter({ hasText: `friday.${SEED_VERSION - 1} stopped` })).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.locator('.scramble-badge')).not.toContainText('Seed stopped')
})

test('the seed keeps running after its tool is switched or closed', async ({ page }) => {
  await open(page)
  await startSeed(page, golden.seed, 2)
  const second = await scrambleAt(page, 2)
  await selectTool(page, 'Statistics')
  await expect(page.getByTestId('seeded-scrambles-tool')).toHaveCount(0)
  expect(await scrambleAt(page, 2)).toBe(second)
  await page.getByTestId('tool-panel-close').click()
  await page.getByRole('button', { name: 'Next scramble' }).click()
  await scrambleAt(page, 3)
  const form = await openTool(page)
  await expect(form.getByLabel('Seed', { exact: true })).toHaveValue(code)
  await expect(form.getByLabel(/^Start at/)).toHaveValue('3')
  await expect(form.getByRole('button', { name: 'Restart' })).toBeVisible()
})

test('the start number follows the scramble, event and cube size', async ({ page }) => {
  test.setTimeout(90_000)
  await open(page)
  const form = await startSeed(page, golden.seed, 4)
  const start = form.getByLabel(/^Start at/)
  await scrambleAt(page, 4)
  await page.getByRole('button', { name: 'Next scramble' }).click()
  await expect(start).toHaveValue('5')
  await start.fill('40')
  await page.getByRole('button', { name: 'Next scramble' }).click()
  await scrambleAt(page, 6)
  await expect(start).toHaveValue('40')
  await useEvent(page, 'cubennn')
  await expect(start).toHaveValue('1')
  await page.getByRole('button', { name: 'Next scramble' }).click()
  await expect(start).toHaveValue('2')
  await chooseOption(page.getByLabel('Cube size', { exact: true }), '13×13')
  await expect(start).toHaveValue('1')
})

test('typing in the tool never times, and Space times again after Start', async ({ page }) => {
  await open(page)
  const timer = page.getByTestId('timer-surface')
  const form = await openTool(page)
  await form.getByLabel('Seed', { exact: true }).click()
  await page.keyboard.type('my seed 1')
  await expect(form.getByLabel('Seed', { exact: true })).toHaveValue('my seed 1')
  await form.getByLabel(/^Start at/).press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await form.getByLabel('Seed', { exact: true }).press('Enter')
  await expect(marker(page)).toContainText(`my-seed-1.${SEED_VERSION} #1`)
  await scrambleAt(page, 1)
  await page.keyboard.down('Space')
  await page.waitForTimeout(700)
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(marker(page)).toContainText('#2')
  await expect(form.getByLabel(/^Start at/)).toHaveValue('2')
})
