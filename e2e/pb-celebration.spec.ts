import { expect, test, type Page } from '@playwright/test'

const NOW = Date.UTC(2026, 11, 28, 17)
const ALL = { enabled: true, single: true, ao5: true, ao12: true }

interface Options {
  times?: number[]
  /** The slower second session. */
  old?: number[]
  settings?: Record<string, unknown>
}

/** Seeds two sessions, oldest time first. */
async function open(page: Page, { times = [16_000, 15_000, 14_000, 13_000, 12_000], old = [20_000, 18_000], settings = {} }: Options = {}) {
  await page.addInitScript(({ times, old, settings, now }) => {
    // Every canvas and label that shows, in order, however short.
    const shown: string[] = []
    Object.assign(window, { shownBests: shown })
    new MutationObserver(() => {
      const label = [...document.querySelectorAll('.timer-best-kind')].map(kind => `${kind.getAttribute('data-kind')} ${kind.getAttribute('data-by')}`)
      const seen = [label.join(', '), document.querySelector('canvas.pb-celebration') && 'stickers']
      for (const item of seen) if (item && !shown.includes(item)) shown.push(item)
    }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-by'] })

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
        { id: 'old', name: 'Old', event: '333', createdAt: 1, updatedAt: 1, solves: solves('old', old, now - 90_000_000) },
      ],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 38, settings: { inspectionEnabled: false, ...settings } }))
  }, { times, old, settings, now: NOW })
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

/** Sooner than they would end by themselves. */
const AT_ONCE = { timeout: 700 }
const typed = { solveEntryMode: 'typing' }
const stickers = (page: Page) => page.locator('canvas.pb-celebration')
const label = (page: Page) => page.locator('.timer-best-kind').evaluateAll(kinds =>
  kinds.map(kind => `${kind.getAttribute('data-kind')} ${kind.getAttribute('data-by')}`).join(', '))
const share = (page: Page) => page.getByTestId('share-best')
const card = (page: Page) => page.getByTestId('pb-card-dialog')
const toast = (page: Page) => page.locator('.toast')
/** What a screen reader says. */
const heard = (page: Page) => page.locator('.sr-only[aria-live="polite"]')
const shown = (page: Page) => page.evaluate(() => (window as unknown as { shownBests: string[] }).shownBests)
const expectLabel = (page: Page, text: string) =>
  expect.poll(() => label(page)).toBe(text)

/** Something is drawn, and not only in one place. */
async function expectDrawn(page: Page) {
  await expect.poll(() => stickers(page).evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, width, height)
    const quarters = new Set<number>()
    for (let y = 0; y < height; y += 2) {
      for (let x = 0; x < width; x += 2) {
        if (data[(y * width + x) * 4 + 3]! > 200) quarters.add((x * 2 < width ? 0 : 1) + (y * 2 < height ? 0 : 2))
      }
    }
    return quarters.size
  })).toBe(4)
}

/** What keeps the time and its averages readable on the stickers: the panel's own color around them. */
const backing = (page: Page) => page.getByTestId('timer-surface').evaluate(surface => {
  const panel = getComputedStyle(surface.closest('.timer-stage')!).backgroundColor
  const digits = getComputedStyle(surface.querySelector('.timer-display')!)
  const averages = [...surface.querySelectorAll('.quick-stats > *')].map(row => getComputedStyle(row).backgroundColor)
  return {
    digits: parseFloat(digits.webkitTextStrokeWidth) >= 8 && digits.webkitTextStrokeColor === panel && digits.paintOrder.startsWith('stroke'),
    averages: averages.length === 2 && averages.every(color => color === panel),
  }
})

/** How much of the middle of the time has stickers behind it, from 0 to 1. */
const behindTime = (page: Page) => stickers(page).evaluate((canvas: HTMLCanvasElement) => {
  const panel = canvas.getBoundingClientRect()
  const scale = canvas.width / panel.width
  const box = canvas.parentElement!.querySelector('.timer-display:not(.time-entry), .time-entry-input')!.getBoundingClientRect()
  const { data } = canvas.getContext('2d')!.getImageData(
    (box.left - panel.left) * scale, (box.top - panel.top) * scale, box.width * scale, box.height * scale)
  return data.filter((value, index) => index % 4 === 3 && value > 200).length / (data.length / 4)
})

test('a new best fills the timer with stickers, which take no clicks and end by themselves', async ({ page }) => {
  await open(page, { settings: typed })
  await enter(page, '11.25')
  await expectLabel(page, 'single 0.75, ao5 1.00')
  await expect(share(page)).toBeVisible()
  await expect(stickers(page)).toBeVisible()
  await expectDrawn(page)
  // They fill the timer and nothing else, and a click at any place reaches the timer.
  expect(await stickers(page).evaluate(canvas => {
    const { left, top, width, height } = canvas.getBoundingClientRect()
    const stage = canvas.closest('.timer-stage')!
    return {
      fills: width >= stage.clientWidth - 1 && height >= stage.clientHeight - 1,
      caught: [0.1, 0.5, 0.9].flatMap(x => [0.1, 0.5, 0.9].map(y =>
        document.elementFromPoint(left + width * x, top + height * y))).filter(found => found === canvas || !stage.contains(found)).length,
    }
  })).toEqual({ fills: true, caught: 0 })
  await expect(page.getByTestId('time-entry')).toBeFocused()

  await expect(stickers(page)).toHaveCount(0, { timeout: 10_000 })
  await expectLabel(page, 'single 0.75, ao5 1.00')
  await enter(page, '19.00')
  await expectLabel(page, '')
})

test('holding for the next solve ends it at once, and each solve is saved once', async ({ page }) => {
  await open(page)
  const surface = page.getByTestId('timer-surface')
  const start = async () => {
    await page.keyboard.down('Space')
    await expect(surface).toHaveAttribute('data-phase', 'ready')
    await page.keyboard.up('Space')
    await expect(surface).toHaveAttribute('data-phase', 'running')
  }
  await start()
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('6')
  await expect(stickers(page)).toBeVisible()
  await expectDrawn(page)
  // They run behind the time too, and it stays readable until they are gone.
  await expect.poll(() => behindTime(page)).toBeGreaterThan(0.6)
  expect(await backing(page)).toEqual({ digits: true, averages: true })

  await start()
  await expect(stickers(page)).toHaveCount(0, AT_ONCE)
  expect(await backing(page)).toEqual({ digits: false, averages: false })
  await expectLabel(page, '')
  await page.waitForTimeout(3000)
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('7')
  await expect(surface).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('history-time')).toHaveText([/^[3-9]\.\d\d$/, /^\d\.\d\d$/, '12.00', '13.00', '14.00', '15.00', '16.00'])
  // It is slower, but the average with both is a best, so it starts again.
  await expect.poll(() => label(page)).toMatch(/^ao5 [1-3]\.\d\d$/)
  await expect(stickers(page)).toBeVisible()
})

test('the choice of kinds decides the label, the stickers and what Share shows', async ({ page }) => {
  // The older choice for the message has no effect.
  await open(page, { settings: { ...typed,
    pbCard: { ...ALL, enabled: false }, pbCelebration: { ...ALL, single: false, ao12: false } } })
  await enter(page, '12.50')
  await expectLabel(page, 'ao5 0.83')
  await expect(heard(page).filter({ hasText: /^New 3×3 PB: 13\.17 ao5$/ })).toHaveCount(1)
  await enter(page, '11.25')
  await expectLabel(page, 'ao5 0.67')
  await share(page).click()
  await expect(card(page).getByRole('img', { name: /^Personal best 3×3 ao5: 12\.50, / })).toBeVisible()
  await expect(card(page).getByText('single', { exact: true })).toHaveCount(0)
  await card(page).getByRole('button', { name: 'Close' }).click()

  // Switched off, all of it is gone at once.
  await page.getByTestId('settings-button').click()
  await page.getByTestId('pb-celebration-setting').click()
  for (const kind of ['single', 'ao5', 'ao12']) await expect(page.getByTestId(`pb-celebration-setting-${kind}`)).not.toBeChecked()
  await page.getByTestId('settings-done').click()
  await expectLabel(page, '')
  await page.evaluate(() => { (window as unknown as { shownBests: string[] }).shownBests.length = 0 })
  await enter(page, '10.00')
  await page.waitForTimeout(500)
  expect(await shown(page)).toEqual([])
  await expect(share(page)).toHaveCount(0)
  await expect(toast(page)).toHaveCount(0)
})

test('Share opens the card with the mouse or Enter, and Space still starts a solve', async ({ page }) => {
  await open(page, { settings: { timerInputMode: 'both' } })
  const surface = page.getByTestId('timer-surface')
  const start = async () => {
    await page.keyboard.down('Space')
    await expect(surface).toHaveAttribute('data-phase', 'ready')
    await page.keyboard.up('Space')
    await expect(surface).toHaveAttribute('data-phase', 'running')
  }
  await start()
  await page.keyboard.press('Space')
  await expect(stickers(page)).toBeVisible()
  await expect(toast(page)).toHaveCount(0)
  const box = (await share(page).boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(card(page).getByRole('img', { name: /^Personal best 3×3 single: / })).toBeVisible()
  await expect(stickers(page)).toHaveCount(0)
  await expect(surface).toHaveAttribute('data-phase', 'idle')
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)

  // It stays for later, also from the keyboard.
  const button = page.getByRole('button', { name: 'Share PB card' })
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(card(page)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(card(page)).toHaveCount(0)
  await expect(button).toBeFocused()
  await start()
  await expect(share(page)).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('7')
})

test('nothing celebrates a first average, a tie or a slower solve', async ({ page }) => {
  await open(page, { times: [], settings: typed })
  // The other session already has 18.00, and too few solves for an average.
  for (const time of ['18.00', '19.00', '19.50', '19.60', '19.70', '17.99']) await enter(page, time)
  await expect(stickers(page)).toBeVisible()
  expect(await shown(page)).toEqual(['single 0.01', 'stickers'])
})

test('with less motion a best only gets its label', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, { settings: typed })
  await enter(page, '11.25')
  await expectLabel(page, 'single 0.75, ao5 1.00')
  await expect(share(page)).toBeVisible()
  expect(await shown(page)).toEqual(['single 0.75, ao5 1.00'])
  await page.getByTestId('settings-button').click()
  await expect(page.getByTestId('pb-celebration-setting')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Preview' })).toHaveCount(0)
})

test('a penalty, a deletion or a window ends it', async ({ page }) => {
  await open(page, { settings: typed })
  const newest = page.getByTestId('history-row').first()
  await enter(page, '11.25')
  await expect(stickers(page)).toBeVisible()
  await newest.getByRole('button', { name: /DNF/ }).click()
  await expect(stickers(page)).toHaveCount(0, AT_ONCE)
  await expectLabel(page, '')

  await enter(page, '11.00')
  await expect(stickers(page)).toBeVisible()
  await newest.getByTestId('history-main').click()
  await page.getByRole('menuitem', { name: 'Delete solve' }).click()
  await expect(stickers(page)).toHaveCount(0, AT_ONCE)
  await expectLabel(page, '')

  await enter(page, '10.75')
  await expect(stickers(page)).toBeVisible()
  await page.getByTestId('settings-button').click()
  await expect(stickers(page)).toHaveCount(0, AT_ONCE)
  await page.getByTestId('settings-done').click()
  // The time below is still a best, but the party is over.
  await expect.poll(() => label(page)).toContain('single')
  await expect(stickers(page)).toHaveCount(0)
})

test('Settings keeps the choice and previews the stickers on a small timer', async ({ page }) => {
  await open(page, { settings: typed })
  await page.getByTestId('settings-button').click()
  await page.getByTestId('pb-celebration-setting-ao5').click()
  const preview = page.getByTestId('pb-celebration-preview')
  await expect(preview).toHaveCount(0)
  for (let press = 0; press < 2; press += 1) {
    await page.getByRole('button', { name: 'Preview' }).click()
    await expect(preview.locator('canvas')).toBeVisible()
    await expect(preview).toBeInViewport({ ratio: 1 })
    await expectDrawn(page)
  }
  await page.getByTestId('settings-done').click()
  await expect(stickers(page)).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('settings-button').click()
  await expect(page.getByTestId('pb-celebration-setting')).toBeChecked()
  await expect(page.getByTestId('pb-celebration-setting-single')).toBeChecked()
  await expect(page.getByTestId('pb-celebration-setting-ao5')).not.toBeChecked()
  await expect(page.getByTestId('pb-celebration-setting-ao12')).toBeChecked()
})

for (const [name, viewport] of [['portrait', { width: 360, height: 740 }], ['landscape', { width: 740, height: 360 }]] as const) {
  test(`on a phone in ${name} the label fits above the time`, async ({ page }) => {
    await page.setViewportSize(viewport)
    // A single more than a minute faster has the longest label.
    await open(page, { times: Array.from({ length: 12 }, (_, index) => 95_000 - index * 1000), old: [] })
    const surface = page.getByTestId('timer-surface')
    await page.keyboard.down('Space')
    await expect(surface).toHaveAttribute('data-phase', 'ready')
    await page.keyboard.up('Space')
    await page.keyboard.press('Space')
    await expect.poll(() => label(page)).toMatch(/^single 1:2\d\.\d\d, ao5 1\.00, ao12 1\.00$/)
    await expect(stickers(page)).toBeVisible()
    const space = await page.locator('.timer-display').evaluate(async display => {
      // It grows into place.
      await Promise.all(display.querySelector('.timer-best')!.getAnimations().map(animation => animation.finished))
      const stage = display.closest('.timer-stage')!.getBoundingClientRect()
      const best = display.querySelector('.timer-best')!.getBoundingClientRect()
      const button = display.querySelector('.timer-best-share')!.getBoundingClientRect()
      return {
        above: best.top - stage.top,
        left: best.left - stage.left,
        right: stage.right - best.right,
        shareInside: button.top >= best.top && button.bottom <= best.bottom && button.right <= best.right,
        shareHeight: button.height,
      }
    })
    for (const side of [space.above, space.left, space.right]) expect(side).toBeGreaterThanOrEqual(0)
    expect(space.shareInside).toBe(true)
    expect(space.shareHeight).toBeGreaterThanOrEqual(24)
  })
}
