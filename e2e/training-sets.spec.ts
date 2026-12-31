import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { RESTART_GUARD_MS } from '../src/timer/machine'
import type { TrainingData } from '../src/lib/training/types'
import { chooseTestOption, settleColors } from './interactions'
import { readLiveRepository } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'

async function openHub(page: Page, stored?: string) {
  if (stored) await page.addInitScript(raw => {
    if (sessionStorage.getItem('training-test-seeded')) return
    localStorage.setItem('cubelab:training:v1', raw)
    sessionStorage.setItem('training-test-seeded', 'true')
  }, stored)
  await page.goto('/')
  await page.getByTestId('training-nav').click()
  await expect(page.getByRole('heading', { name: 'Training Hub', exact: true })).toBeVisible()
}
const read = async (page: Page) => JSON.parse((await readLiveRepository(page)).trainingRaw ?? '{"attempts":[]}') as TrainingData
const pick = (page: Page, set: string) => page.getByRole('group', { name: 'Training set' }).getByRole('button', { name: set, exact: true }).click()
const begin = (page: Page) => page.getByRole('button', { name: 'Begin training', exact: true }).click()

async function attempt(page: Page) {
  await expect(page.locator(TIMER)).toBeEnabled()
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

/** Every diagram on the page must point at a drawing the server or offline cache can give. */
async function drawnDiagrams(page: Page) {
  return page.evaluate(async () => {
    const links = [...document.querySelectorAll('svg.training-diagram use')].map(use => use.getAttribute('href')!)
    const files = new Map(await Promise.all([...new Set(links.map(link => link.split('#')[0]!))].map(async url =>
      [url, new DOMParser().parseFromString(await (await fetch(url)).text(), 'image/svg+xml')] as const)))
    return links.filter(link => files.get(link.split('#')[0]!)!.getElementById(link.split('#')[1]!)?.querySelector('path')).length
  })
}

test('a 1LLL session records attempts, shows the case and survives a reload', async ({ page }) => {
  await openHub(page)
  await pick(page, '1LLL')
  await expect(page.getByText('3915 cases selected')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Recognition', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Edit cases', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit 1LLL cases' })
  await expect(dialog.getByRole('img')).toHaveCount(40)
  expect(await drawnDiagrams(page)).toBe(40)
  await dialog.getByRole('button', { name: 'Close', exact: true }).click()
  await begin(page)
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  await expect(page.getByRole('region', { name: 'Last Result', exact: true })).toContainText(/1LLL /)
  expect(await drawnDiagrams(page)).toBeGreaterThan(0)
  await page.reload()
  await page.getByRole('button', { name: 'Resume session', exact: true }).click()
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(2)
  const { attempts } = await read(page)
  expect(attempts.every(item => item.categoryId === '1lll:execution')).toBe(true)
})

test('a VLS session records attempts, shows the case and survives a reload', async ({ page }) => {
  await openHub(page)
  await pick(page, 'VLS')
  await expect(page.getByText('216 cases selected')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Recognition', exact: true })).toBeDisabled()
  await begin(page)
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  await expect(page.getByRole('region', { name: 'Last Result', exact: true })).toContainText(/VLS /)
  expect(await drawnDiagrams(page)).toBeGreaterThan(0)
  await page.reload()
  await page.getByRole('button', { name: 'Resume session', exact: true }).click()
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(2)
  const { attempts } = await read(page)
  expect(attempts.every(item => item.categoryId === 'vls:execution')).toBe(true)
})

test('an F2L session records attempts, shows the case and survives a reload', async ({ page }) => {
  await openHub(page)
  await pick(page, 'F2L')
  await expect(page.getByText('41 cases selected')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Recognition', exact: true })).toBeDisabled()
  await begin(page)
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  await expect(page.getByRole('checkbox', { name: 'Include setup moves' })).toHaveCount(0)
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  await expect(page.getByRole('region', { name: 'Last Result', exact: true })).toContainText(/F2L \d+/)
  expect(await drawnDiagrams(page)).toBeGreaterThan(0)
  await page.reload()
  await page.getByRole('button', { name: 'Resume session', exact: true }).click()
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(2)
  const { attempts } = await read(page)
  expect(attempts.every(item => item.categoryId === 'f2l:execution')).toBe(true)
  expect(attempts[0]!.caseId).not.toBe(attempts[1]!.caseId)
})

test('ZBLL starts with every case, and COLL recognition asks for its own calibration', async ({ page }) => {
  await openHub(page)
  await pick(page, 'ZBLL')
  await expect(page.getByText('472 cases selected')).toBeVisible()
  await page.getByRole('button', { name: 'Edit cases', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit ZBLL cases' })
  await expect(dialog.getByRole('img')).toHaveCount(472)
  expect(await drawnDiagrams(page)).toBe(472)
  await dialog.getByRole('searchbox').fill('T2')
  await expect(dialog.getByRole('img')).toHaveCount(12)
  await dialog.getByRole('button', { name: 'Use filtered cases' }).click()
  await dialog.getByRole('searchbox').fill('T5')
  await dialog.getByRole('button', { name: 'Add filtered cases' }).click()
  await expect(dialog.getByText('24 selected')).toBeVisible()
  await dialog.getByRole('button', { name: 'Apply selection' }).click()
  await expect(page.getByText('24 cases selected')).toBeVisible()

  await pick(page, 'COLL')
  await page.getByRole('button', { name: 'Recognition', exact: true }).click()
  await begin(page)
  for (let sample = 0; sample < 7; sample++) {
    await attempt(page)
    await page.getByRole('button', { name: 'Keep sample', exact: true }).click()
  }
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  const data = await read(page)
  expect(data.attempts[0]).toMatchObject({ categoryId: 'coll:recognition', calibration: { setId: 'coll' } })
  expect(data.recognitionCounts).toEqual({ oll: 0, pll: 0, coll: 1 })
  expect(data.calibrations.map(item => item.setId)).toEqual(['coll'])
})

test('saved F2L, COLL and ZBLL history appears in the Hub, history and Algorithms', async ({ page }) => {
  await openHub(page, readFileSync('tests/fixtures/storage/training-v1-more-sets.json', 'utf8'))
  await expect(page.getByRole('heading', { name: 'ZBLL Execution statistics' })).toBeVisible()
  for (const name of ['Pairs', 'Corners', 'Last layer']) await expect(page.getByText(name, { exact: true }).first()).toBeVisible()
  await page.getByRole('button', { name: 'Algorithms', exact: true }).click()
  const cases = page.getByRole('region', { name: 'Case performance table' }).locator('tbody tr')
  // ZBLL lists only the cases that were practiced.
  await expect(cases).toHaveCount(1)
  await expect(cases).toContainText('ZBLL T1-07')
  await chooseTestOption(page, 'training-set-select', 'f2l')
  await expect(page.getByRole('button', { name: /^Recognition/ })).toBeDisabled()
  await expect(cases).toHaveCount(41)
})

test('the new sets and their diagrams work offline', async ({ page, context }) => {
  await openHub(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 }).toBe(true)
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByTestId('training-nav').click()
  for (const [set, shown] of [['F2L', 41], ['VLS', 216], ['COLL', 40], ['ZBLL', 472]] as const) {
    await pick(page, set)
    await page.getByRole('button', { name: 'Edit cases', exact: true }).click()
    await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(shown)
    expect(await drawnDiagrams(page)).toBe(shown)
    await page.getByRole('button', { name: 'Close', exact: true }).click()
  }
  await begin(page)
  await attempt(page)
  await expect.poll(async () => (await read(page)).attempts.length).toBe(1)
  await context.setOffline(false)
})

for (const width of [320, 390, 1280]) test(`the sets fit at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 })
  await openHub(page)
  await pick(page, 'F2L')
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
  expect(await fits()).toBe(true)
  await page.getByRole('button', { name: 'Edit cases', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveCount(41)
  expect(await fits()).toBe(true)
  await settleColors(page)
  expect((await new AxeBuilder({ page }).include('dialog[open]').analyze()).violations).toEqual([])
})
