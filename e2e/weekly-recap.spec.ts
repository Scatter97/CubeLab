import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/** Tuesday, December 29, 2026 at noon in Toronto. Last week is December 21 to 27. */
const NOW = Date.parse('2026-12-29T12:00:00-05:00')
const DAY = 86_400_000

const BUTTON = 'recap-button'
const DIALOG = 'weekly-recap-dialog'
const WEEK = 'weekly-recap-week'

/**
 * 3x3, twelve solves each time: averaging 11.50 on December 8, 12.00 on the 15th,
 * and 11.00 on the 22nd with a single of 9.90. One more today. 2x2: one in November.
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
        session('Main', '333', solves ? [...set('333', 0, [13_000]), ...set('333', 7, week(11_000).with(10, 9_900)),
          ...set('333', 14, week(12_000)), ...set('333', 21, week(11_500))] : []),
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
  test(`points at a new week beside Backup and Settings in the ${timerLayout} layout, and Space still times`, async ({ page }) => {
    await open(page, { timerLayout })
    const button = page.getByTestId(BUTTON)
    await expect(button).toHaveAccessibleName('Weekly recap. A new week is ready.')
    await expect(button).toBeInViewport({ ratio: 1 })
    const [recap, backup] = [(await button.boundingBox())!, (await page.getByTestId('home-backups-button').boundingBox())!]
    expect(recap.y).toBeCloseTo(backup.y, 0)
    expect(recap.height).toBeCloseTo(backup.height, 0)

    await page.keyboard.down('Space')
    await page.clock.runFor(50)
    await page.keyboard.up('Space')
    await page.clock.runFor(2_000)
    await page.keyboard.press('Space')
    await expect(page.getByTestId('solve-count')).toHaveText('38')
    await expect(button).toHaveAttribute('data-new', 'true')
  })
}

test('shows the biggest PB drop and the average change, and Analytics opens it too', async ({ page }) => {
  await open(page)
  const button = page.getByTestId(BUTTON)
  await button.click()
  const dialog = await openedDialog(page)
  await expect(page.getByTestId(WEEK)).toHaveText('Last weekDec 21 – Dec 27')
  await expect(page.getByTestId('weekly-recap-solves')).toHaveText('Solves1212 the week before')
  await expect(page.getByTestId('weekly-recap-bests')).toHaveText('Personal bests4')
  await expect(page.getByTestId('weekly-recap-drop')).toHaveText('Biggest PB drop−1.103×3 single9.90, was 11.00')
  await expect(page.getByTestId('weekly-recap-average')).toHaveText('Average change−1.003×311.00, was 12.00')
  await expect(page.getByTestId('weekly-recap-best-table').getByRole('row').nth(1)).toHaveText('3×3single9.9011.00−1.10')
  await expect(page.getByTestId('weekly-recap-event-table').getByRole('row').nth(1)).toHaveText('3×31211.0012.00−1.00')
  const { violations } = await new AxeBuilder({ page }).include(`[data-testid="${DIALOG}"]`).analyze()
  expect(violations).toEqual([])

  // Space belongs to the window, not to the timer behind it.
  await expect(dialog.getByRole('button', { name: 'Close weekly recap' })).toBeFocused()
  await page.keyboard.press('Space')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('solve-count')).toHaveText('37')
  // The button has the focus again, and Space goes back to the timer.
  await expect(button).toBeFocused()
  await expect(button).toHaveAccessibleName('Weekly recap')
  await page.keyboard.down('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.press('Escape')
  await page.keyboard.up('Space')
  await expect(dialog).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible()
  await expect(button).toHaveAccessibleName('Weekly recap')

  await page.getByTestId('analytics-nav').click()
  await expect(button).toHaveCount(0)
  await page.getByTestId('weekly-recap-open').click()
  await expect(page.getByTestId(WEEK)).toContainText('Last week')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(page.getByTestId('weekly-recap-open')).toBeFocused()
})

test('steps through the weeks that have solves, faster or slower', async ({ page }) => {
  await open(page)
  await page.getByTestId(BUTTON).click()
  const week = page.getByTestId(WEEK)
  const drop = page.getByTestId('weekly-recap-drop')
  const average = page.getByTestId('weekly-recap-average')
  const earlier = page.getByRole('button', { name: 'Earlier week' })
  const later = page.getByRole('button', { name: 'Later week' })
  await earlier.click()
  await expect(week).toHaveText('Dec 14 – Dec 20')
  await expect(drop).toHaveText('Biggest PB drop—')
  await expect(average).toHaveText('Average change+0.503×312.00, was 11.50')
  await expect(page.getByTestId('weekly-recap-event-table').getByRole('row').nth(1)).toHaveText('3×31212.0011.50+0.50')
  await earlier.click()
  await expect(week).toHaveText('Dec 7 – Dec 13')
  // Skips the weeks without solves.
  await earlier.click()
  await expect(week).toHaveText('Nov 16 – Nov 22')
  await expect(earlier).toBeDisabled()
  await expect(page.getByTestId('weekly-recap-solves')).toContainText('10 the week before')
  await expect(average).toHaveText('Average change—Needs 12 solves of an event in two weeks in a row')
  for (let step = 0; step < 4; step += 1) await later.click()
  await expect(week).toHaveText('This week so farDec 28 – Jan 3, 2027')
  await expect(later).toBeDisabled()
})

test('points at the next week again, and the highlight can be turned off', async ({ page }) => {
  await open(page)
  const button = page.getByTestId(BUTTON)
  await button.click()
  await page.getByRole('button', { name: 'Done' }).click()
  await expect(button).toHaveAttribute('data-new', 'false')
  await page.clock.setSystemTime(NOW + 7 * DAY)
  await page.reload()
  await expect(button).toHaveAttribute('data-new', 'true')

  await button.click()
  await page.getByRole('checkbox', { name: 'Highlight the button each new week' }).uncheck()
  await page.getByRole('button', { name: 'Done' }).click()
  expect(await page.evaluate(() => localStorage.getItem('cubelab:weekly-recap:v1')))
    .toBe('{"version":1,"show":false,"seen":"2026-12-28"}')
})

test('has nothing to show without solves', async ({ page }) => {
  await open(page, {}, false)
  await expect(page.getByTestId(BUTTON)).toHaveAttribute('data-new', 'false')
  await page.getByTestId(BUTTON).click()
  await expect(page.getByTestId(DIALOG)).toContainText('No solves this week.')
})

for (const [width, height] of [[320, 568], [390, 844], [844, 390]] as const) {
  test(`fits a ${width} by ${height} phone screen`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await open(page)
    // A phone on its side has no header, so Analytics opens the recap there.
    const upright = height > width
    await expect(page.getByTestId(BUTTON)).toHaveCount(upright ? 1 : 0)
    if (!upright) await page.getByTestId('analytics-nav').click()
    const button = page.getByTestId(upright ? BUTTON : 'weekly-recap-open')
    await expect(button).toBeInViewport({ ratio: 1 })
    expect(await wideness(page)).toBe(0)
    await button.click()
    const dialog = await openedDialog(page)
    await expect(page.getByRole('button', { name: 'Done' })).toBeInViewport({ ratio: 1 })
    await expect(page.getByRole('button', { name: 'Close weekly recap' })).toBeInViewport({ ratio: 1 })
    expect(await dialog.evaluate((node) => {
      const body = node.querySelector('.weekly-recap-body')!
      return [node.scrollHeight - node.clientHeight, body.scrollWidth - body.clientWidth]
    })).toEqual([0, 0])
    if (!upright) return
    await page.getByRole('button', { name: 'Done' }).click()
    await page.getByTestId('phone-nav-solves').click()
    await expect(button).toBeHidden()
    await page.getByTestId('analytics-nav').click()
    await expect(page.getByTestId('weekly-recap-open')).toBeInViewport({ ratio: 1 })
    expect(await wideness(page)).toBe(0)
  })
}
