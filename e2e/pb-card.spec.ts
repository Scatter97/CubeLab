import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const NOW = Date.UTC(2026, 11, 28, 17)

interface Options {
  times?: number[]
  settings?: Record<string, unknown>
}

/** Seeds one session, oldest time first, plus a slower second session. */
async function open(page: Page, { times = [16_000, 15_000, 14_000, 13_000, 12_000], settings = {} }: Options = {}) {
  await page.addInitScript(({ times, settings, now }) => {
    if (localStorage.getItem('cubelab:sessions:v1')) return
    const solves = (name: string, values: number[], end: number) => values.toReversed().map((rawMs, index) => ({
      id: `${name}-${index}`, rawMs, event: '333', createdAt: end - index * 60_000, penalty: 'none', comment: '',
      scramble: "R2 U F2 L' D B2 R U2 F' L2 D' B U R2 F2",
    }))
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 8,
      activeSessionId: 'main',
      sessions: [
        { id: 'main', name: 'Main', event: '333', createdAt: 1, updatedAt: 1, solves: solves('main', times, now) },
        { id: 'old', name: 'Old', event: '333', createdAt: 1, updatedAt: 1, solves: solves('old', [20_000, 18_000], now - 90_000_000) },
      ],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 34, settings: { inspectionEnabled: false, ...settings } }))
  }, { times, settings, now: NOW })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function enter(page: Page, time: string) {
  const count = page.getByTestId('solve-count')
  const before = Number(await count.innerText())
  await page.getByTestId('time-entry').fill(time)
  await page.keyboard.press('Enter')
  await expect(count).toHaveText(String(before + 1))
}

const card = (page: Page) => page.getByTestId('pb-card-dialog')
const offer = (page: Page) => page.locator('.toast').getByRole('button', { name: 'PB card' })

/** The picture is a real square PNG with more than one colour in it. */
async function expectPicture(page: Page) {
  const picture = card(page).getByRole('img')
  await expect(picture).toBeVisible()
  await expect.poll(() => picture.evaluate((image: HTMLImageElement) => [image.complete, image.naturalWidth, image.naturalHeight]))
    .toEqual([true, 1080, 1080])
  const colors = await picture.evaluate((image: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1080
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, 1080, 1080)
    const seen = new Set<string>()
    for (let index = 0; index < data.length; index += 4) seen.add(data.slice(index, index + 3).join())
    return { count: seen.size, red: seen.has('255,0,0'), blue: seen.has('0,0,255') }
  })
  expect(colors.count).toBeGreaterThan(50)
  return colors
}

test('a new best offers its card, which can be saved', async ({ page }) => {
  await open(page, { settings: { solveEntryMode: 'typing' } })
  // Only its ao5 is a best. The next message does not wait for this one to go.
  await enter(page, '12.50')
  await expect(page.locator('.toast')).toContainText('New 3×3 PB: 13.17 ao5')
  await enter(page, '11.25')
  await expect(page.locator('.toast')).toContainText('New 3×3 PB: 11.25 single, 12.50 ao5')
  await offer(page).click()

  await expect(card(page).getByRole('img', { name: /^Personal best 3×3 single: 11\.25, / })).toBeVisible()
  const colors = await expectPicture(page)
  expect(colors).toMatchObject({ red: true, blue: true })
  const saved = page.waitForEvent('download')
  await card(page).getByRole('button', { name: 'Save' }).click()
  const download = await saved
  expect(download.suggestedFilename()).toMatch(/^CubeLab[ _]3x3[ _]single[ _]11\.25[ _]\d{4}-\d\d-\d\d\.png$/)
  const file = await readFile(await download.path())
  expect(file.subarray(1, 4).toString()).toBe('PNG')

  await card(page).getByText('ao5', { exact: true }).click()
  await expect(card(page).getByRole('img', { name: /^Personal best 3×3 ao5: 12\.50, / })).toBeVisible()
  await expectPicture(page)
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
})

test('nothing is offered for a tie, a slower solve or a first average', async ({ page }) => {
  await open(page, { times: [], settings: { solveEntryMode: 'typing' } })
  await page.evaluate(() => {
    const shown: string[] = []
    Object.assign(window, { shownMessages: shown })
    new MutationObserver(() => {
      const message = document.querySelector('.toast-message')?.textContent
      if (message && shown.at(-1) !== message) shown.push(message)
    }).observe(document.body, { childList: true, subtree: true })
  })
  // The other session already has 18.00, and too few solves for an average.
  for (const time of ['18.00', '19.00', '19.50', '19.60', '19.70', '17.99']) await enter(page, time)
  await expect(offer(page)).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { shownMessages: string[] }).shownMessages))
    .toEqual(['New 3×3 PB: 17.99 single'])
})

test('the solve menu has the card for a best only, and copies it', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'Only Chromium lets a test read the clipboard.')
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, { times: [16_000, 12_000, 13_000] })
  await page.getByTestId('history-main').nth(0).click()
  await expect(page.getByRole('menuitem', { name: 'Copy scramble' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'PB card' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.getByTestId('history-main').nth(1).click()
  await page.getByRole('menuitem', { name: 'PB card' }).click()
  await expectPicture(page)
  await card(page).getByRole('button', { name: 'Copy' }).click()
  await expect(card(page).getByRole('status')).toHaveText('Picture copied')
  const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap(item => item.types))
  expect(types).toContain('image/png')

  // Space belongs to the window, not to the timer behind it.
  await card(page).getByRole('button', { name: 'Close' }).focus()
  await page.keyboard.press('Space')
  await expect(card(page)).toHaveCount(0)
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
})

test('csTimer layout opens the card from the solve window and from a statistic', async ({ page }) => {
  await open(page, { settings: { timerLayout: 'cstimer', csTimerSolves: true, csTimerSolveMenu: true, csTimerStats: true } })
  await page.locator('.solve-table-row').first().getByRole('button').first().click()
  const details = page.getByRole('dialog', { name: 'Solve #5' })
  await details.getByRole('button', { name: 'PB card' }).click()
  await expect(card(page).getByRole('img', { name: /^Personal best 3×3 single: 12\.00/ })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(details.getByRole('button', { name: 'PB card' })).toBeFocused()

  // The report of a mean or average that was a best has the card too.
  await details.getByRole('button', { name: 'OK', exact: true }).click()
  await page.getByRole('button', { name: /^Best mo3 / }).first().click()
  await page.getByRole('dialog', { name: /^mo3/ }).getByRole('button', { name: 'PB card' }).click()
  await expect(card(page).getByRole('img', { name: /^Personal best 3×3 mo3: 13\.00/ })).toBeVisible()
})

test('the card and its buttons fit a phone, in dark mode', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, { settings: { solveEntryMode: 'typing', theme: 'dark' } })
  await enter(page, '11.25')
  await offer(page).click()
  await expectPicture(page)
  const box = (await card(page).boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(390)
  expect(box.y + box.height).toBeLessThanOrEqual(844)
  await expect(card(page).getByRole('button', { name: 'Save' })).toBeInViewport({ ratio: 1 })
})

test('a card offered before a solve does not open over it', async ({ page }) => {
  await open(page, { times: [3_600_000, 3_500_000], settings: { holdDurationMs: 0, fullscreenTimer: false } })
  const timer = page.getByTestId('timer-surface')
  const start = async () => {
    await page.keyboard.down('Space')
    await expect(timer).toHaveAttribute('data-phase', 'ready')
    await page.keyboard.up('Space')
    await expect(timer).toHaveAttribute('data-phase', 'running')
  }
  await start()
  await page.waitForTimeout(100)
  await page.keyboard.press('Space')
  await expect(offer(page)).toBeVisible()
  await page.waitForTimeout(300)

  await start()
  await offer(page).click()
  await expect(card(page)).toHaveCount(0)
  await expect(timer).toHaveAttribute('data-phase', 'running')

  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('4')
})
