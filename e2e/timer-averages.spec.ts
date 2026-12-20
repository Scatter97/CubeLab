import { expect, test, type Page } from '@playwright/test'

// Synthetic history only; each test runs in a fresh browser context.
async function seed(page: Page, solves: number, settings: Record<string, unknown>) {
  await page.addInitScript(([solves, settings]) => {
    if (sessionStorage.getItem('seeded-averages')) return
    sessionStorage.setItem('seeded-averages', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'main', sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
        solves: Array.from({ length: solves as number }, (_, i) => ({
          id: 'solve-' + i, rawMs: 12000 + i * 100, event: '333', createdAt: now - i * 1000,
          penalty: 'none', comment: '', scramble: 'R U',
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 21, settings: { inspectionEnabled: false, ...(settings as object) },
    }))
  }, [solves, settings] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

async function setTimerAverage(page: Page, label: 'ao5' | 'ao12', checked: boolean) {
  await page.getByTestId('settings-button').click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByTestId('settings-category-timer').click()
  await dialog.getByRole('checkbox', { name: `${label} below the timer` }).setChecked(checked)
  await dialog.getByTestId('settings-done').click()
  await expect(dialog).toBeHidden()
}

const center = async (page: Page, selector: string) => {
  const box = await page.locator(selector).boundingBox()
  if (!box) throw new Error(selector + ' has no box')
  return box.y + box.height / 2
}

for (const timerLayout of ['separate', 'merged', 'cstimer']) {
  test(`ao5 and ao12 placeholders show before any solve in the ${timerLayout} layout`, async ({ page }) => {
    await seed(page, 0, { timerLayout })
    await expect(page.locator('.quick-stats')).toHaveText(/ao5\s*—\s*ao12\s*—/)
  })
}

test('turning the csTimer averages off recenters the time and raises the bar, and persists', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await seed(page, 12, { timerLayout: 'cstimer' })
  const averages = page.locator('.quick-stats')
  await expect(averages).toHaveText(/ao5\s*12\.\d\d\s*ao12\s*12\.\d\d/)
  const workspace = page.getByTestId('timer-workspace')
  await expect(workspace).toHaveAttribute('data-averages', '2')
  const both = { time: await center(page, '.timer-display'), bar: await center(page, '.meter-zone') }
  const firstRow = await averages.locator('> span').first().boundingBox()
  const timeBox = await page.getByTestId('timer-display').boundingBox()
  const gapBelowTime = firstRow!.y - (timeBox!.y + timeBox!.height)

  await setTimerAverage(page, 'ao12', false)
  await expect(workspace).toHaveAttribute('data-averages', '1')
  await expect(averages).toHaveText(/^ao5\s*12\.\d\d$/)
  const one = { time: await center(page, '.timer-display'), bar: await center(page, '.meter-zone') }
  expect(one.time).toBeGreaterThan(both.time + 10)
  expect(one.bar).toBeLessThan(both.bar - 10)
  // The remaining row keeps its distance from the time.
  const row = await averages.boundingBox()
  const movedTime = await page.getByTestId('timer-display').boundingBox()
  expect(Math.abs(row!.y - (movedTime!.y + movedTime!.height) - gapBelowTime)).toBeLessThan(2)

  await setTimerAverage(page, 'ao5', false)
  await expect(workspace).toHaveAttribute('data-averages', '0')
  await expect(averages).toHaveCount(0)
  const none = { time: await center(page, '.timer-display'), bar: await center(page, '.meter-zone') }
  expect(none.time).toBeGreaterThan(one.time + 10)
  expect(Math.abs(none.time - 450)).toBeLessThan(20)
  expect(none.bar).toBeLessThan(one.bar - 10)
  // The bar takes the rows' place below the time instead of leaving a gap.
  const barBox = await page.locator('.meter-zone').boundingBox()
  const finalTime = await page.getByTestId('timer-display').boundingBox()
  expect(Math.abs(barBox!.y - (finalTime!.y + finalTime!.height) - gapBelowTime)).toBeLessThan(2)

  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
  await expect(workspace).toHaveAttribute('data-averages', '0')
  await expect(averages).toHaveCount(0)
  await setTimerAverage(page, 'ao5', true)
  await expect(averages).toHaveText(/^ao5\s*12\.\d\d$/)
})

test('a hidden Statistics row does not hide its average below the timer', async ({ page }) => {
  await seed(page, 4, { statVisibility: { single: true, mo3: true, ao5: false, ao12: false }, showTimerAo5: true, showTimerAo12: true })
  await expect(page.getByTestId('best-ao5')).toHaveCount(0)
  await expect(page.locator('.quick-stats')).toHaveText(/ao5\s*—\s*ao12\s*—/)
})

test('both averages off on a phone drops their footer row', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await seed(page, 12, { timerLayout: 'separate' })
  const caption = page.locator('.session-caption')
  const before = (await caption.boundingBox())!.height
  await setTimerAverage(page, 'ao5', false)
  await setTimerAverage(page, 'ao12', false)
  await expect(page.locator('.quick-stats')).toHaveCount(0)
  expect((await caption.boundingBox())!.height).toBeLessThan(before - 8)
})
