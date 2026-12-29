import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/** Tuesday, December 29, 2026 at noon in Toronto. Last week is December 21 to 27. */
const NOW = Date.parse('2026-12-29T12:00:00-05:00')
const DAY = 86_400_000

const NOTICE = 'weekly-recap-notice'
const DIALOG = 'weekly-recap-dialog'
const WEEK = 'weekly-recap-week'

/**
 * 3x3: 12 solves averaging 12.00 on Tuesday the 15th, then 12 averaging 11.00
 * on Tuesday the 22nd with the best single, and one today. 2x2: one in November.
 */
async function open(page: Page, settings: Record<string, unknown> = {}, solves = true) {
  await page.clock.install({ time: NOW })
  await page.addInitScript(({ now, day, settings, solves }) => {
    if (sessionStorage.getItem('seeded-recap')) return
    sessionStorage.setItem('seeded-recap', '1')
    localStorage.removeItem('cubelab:weekly-recap:v1')
    let id = 0
    const set = (event: string, daysAgo: number, times: number[]) => times.map((rawMs, index) => ({
      id: `solve-${id++}`, rawMs, event, createdAt: now - daysAgo * day - index * 60_000,
      penalty: 'none', comment: '', scramble: 'R U',
    }))
    const week = (center: number) => Array.from({ length: 12 }, (_, index) => center + (index % 2 ? 500 : -500))
    const session = (name: string, event: string, list: unknown[]) => ({
      id: name, name, event, createdAt: now - 60 * day, updatedAt: now, solves: list,
    })
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'Main', sessions: [
        session('Main', '333', solves ? [...set('333', 0, [13_000]), ...set('333', 7, week(11_000)), ...set('333', 14, week(12_000))] : []),
        session('Small', '222', solves ? set('222', 40, [4_000]) : []),
      ],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 21, settings: { inspectionEnabled: false, holdDurationMs: 0, ...settings },
    }))
  }, { now: NOW, day: DAY, settings, solves })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

/** The window fades and slides in. Colors and sizes are right only after that. */
async function openedDialog(page: Page) {
  const dialog = page.getByTestId(DIALOG)
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('weekly-recap-event-table')).toBeAttached()
  await dialog.evaluate(async (node) => {
    await Promise.all(node.getAnimations({ subtree: true }).map(({ finished }) => finished))
  })
  return dialog
}

const wideness = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

for (const timerLayout of ['separate', 'merged', 'cstimer']) {
  test(`shows last week above the timer in the ${timerLayout} layout, and Space still times`, async ({ page }) => {
    await open(page, { timerLayout })
    const notice = page.getByTestId(NOTICE)
    await expect(notice).toContainText('Last week: 12 solves · 4 personal bests · 3×3 average 1.00 s faster')

    await page.keyboard.down('Space')
    await page.clock.runFor(50)
    await page.keyboard.up('Space')
    await page.clock.runFor(2_000)
    await page.keyboard.press('Space')
    await expect(page.locator('[data-solve-id]').first()).toBeVisible()
    await expect.poll(() => page.locator('[data-solve-id]').count()).toBe(26)
    await expect(notice).toBeVisible()
  })
}

test('opens the recap once, and Analytics opens it again', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'See recap' }).click()
  const dialog = await openedDialog(page)
  await expect(page.getByTestId(WEEK)).toHaveText('Last weekDec 21 – Dec 27')
  await expect(page.getByTestId('weekly-recap-solves')).toContainText('1212 the week before')
  await expect(page.getByTestId('weekly-recap-improvement')).toContainText('1.00 s faster3×3 average 11.00, was 12.00')
  await expect(page.getByTestId('weekly-recap-best-table').getByRole('row').nth(1)).toHaveText('3×3single10.5011.50')
  await expect(page.getByTestId('weekly-recap-event-table').getByRole('row').nth(1)).toHaveText('3×31211.0012.00')
  const { violations } = await new AxeBuilder({ page }).include(`[data-testid="${DIALOG}"]`).analyze()
  expect(violations).toEqual([])

  // Space belongs to the window, not to the timer behind it.
  await expect(dialog.getByRole('button', { name: 'Close weekly recap' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId(NOTICE)).toHaveCount(0)
  await expect(page.locator('[data-solve-id]')).toHaveCount(25)
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible()
  await page.clock.runFor(1_000)
  await expect(page.getByTestId(NOTICE)).toHaveCount(0)

  await page.getByTestId('analytics-nav').click()
  await page.getByTestId('weekly-recap-open').click()
  await expect(page.getByTestId(WEEK)).toContainText('Last week')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('weekly-recap-open')).toBeFocused()
})

test('steps through the weeks that have solves', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'See recap' }).click()
  const week = page.getByTestId(WEEK)
  const earlier = page.getByRole('button', { name: 'Earlier week' })
  const later = page.getByRole('button', { name: 'Later week' })
  await earlier.click()
  await expect(week).toHaveText('Dec 14 – Dec 20')
  // Skips the weeks without solves.
  await earlier.click()
  await expect(week).toHaveText('Nov 16 – Nov 22')
  await expect(earlier).toBeDisabled()
  await expect(page.getByTestId('weekly-recap-solves')).toContainText('10 the week before')
  await expect(page.getByTestId('weekly-recap-improvement')).toContainText('Needs 12 solves of an event in two weeks in a row')
  for (let step = 0; step < 3; step += 1) await later.click()
  await expect(week).toHaveText('This week so farDec 28 – Jan 3, 2027')
  await expect(later).toBeDisabled()
})

test('stays dismissed until the next week, and can be turned off', async ({ page }) => {
  await open(page)
  await page.getByTestId(NOTICE).getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByTestId(NOTICE)).toHaveCount(0)
  await page.clock.setSystemTime(NOW + 7 * DAY)
  await page.reload()
  await expect(page.getByTestId(NOTICE)).toContainText('Last week: 1 solve')

  await page.getByRole('button', { name: 'See recap' }).click()
  await page.getByRole('checkbox', { name: 'Show on the timer each new week' }).uncheck()
  await page.getByRole('button', { name: 'Done' }).click()
  expect(await page.evaluate(() => localStorage.getItem('cubelab:weekly-recap:v1')))
    .toBe('{"version":1,"show":false,"seen":"2026-12-28"}')
})

test('has nothing to show without solves', async ({ page }) => {
  await open(page, {}, false)
  await page.clock.runFor(1_000)
  await expect(page.getByTestId(NOTICE)).toHaveCount(0)
  await page.getByTestId('analytics-nav').click()
  await page.getByTestId('weekly-recap-open').click()
  await expect(page.getByTestId(DIALOG)).toContainText('No solves this week.')
})

for (const [width, height] of [[320, 568], [390, 844], [844, 390]] as const) {
  test(`fits a ${width} by ${height} phone screen`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page)
    await expect(page.getByTestId(NOTICE)).toBeVisible()
    expect(await wideness(page)).toBe(0)
    await page.getByRole('button', { name: 'See recap' }).click()
    const dialog = await openedDialog(page)
    await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Close weekly recap' })).toBeInViewport({ ratio: 1 })
    expect(await dialog.evaluate((node) => {
      const body = node.querySelector('.weekly-recap-body')!
      return [node.scrollHeight - node.clientHeight, body.scrollWidth - body.clientWidth]
    })).toEqual([0, 0])
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByTestId('analytics-nav').click()
    await expect(page.getByTestId('weekly-recap-open')).toBeInViewport({ ratio: 1 })
    expect(await wideness(page)).toBe(0)
  })
}
