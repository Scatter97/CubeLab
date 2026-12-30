import { expect, test, type Page } from '@playwright/test'
import { showPhonePane } from './interactions'

async function seed(page: Page, count: number, settings: Record<string, unknown> = {}) {
  await page.addInitScript(({ count, settings }) => {
    if (sessionStorage.getItem('seeded-solves')) return
    sessionStorage.setItem('seeded-solves', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'main', sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
        solves: Array.from({ length: count }, (_, i) => ({
          id: 'solve-' + (count - i), rawMs: 11850 + ((i * 2657) % 9000), event: '333',
          createdAt: now - i * 60000, penalty: 'none', comment: '', scramble: "R U R' U'",
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 40, settings: { inspectionEnabled: false, holdDurationMs: 0, ...settings },
    }))
  }, { count, settings })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

const solve = (page: Page, number: number) => page.locator(`[data-history-id="solve-${number}"]`)
const selected = (page: Page) => page.locator('.history-panel [data-selected="true"]')
const bar = (page: Page) => page.getByTestId('solve-select-bar')

for (const [name, settings] of [
  ['list', { solvesView: 'list' }],
  ['averages', { solvesView: 'averages' }],
  ['pace', { solvesView: 'pace' }],
  ['csTimer table', { csTimerSolves: true }],
] as const) {
  test(`Shift-click selects in the ${name} view without moving rows or marking text`, async ({ page }) => {
    await seed(page, 20, settings)
    await expect(page.locator('.history-heading').getByRole('button')).toHaveCount(0)
    const top = (await solve(page, 17).boundingBox())!.y
    await solve(page, 19).click({ modifiers: ['Shift'], position: { x: 30, y: 10 } })
    await expect(selected(page)).toHaveCount(1)
    expect((await solve(page, 17).boundingBox())!.y).toBe(top)
    await solve(page, 16).click({ modifiers: ['Shift'], position: { x: 30, y: 10 } })
    await expect(selected(page)).toHaveCount(4)
    await expect(page.getByRole('menu')).toHaveCount(0)
    expect(await page.evaluate(() => getSelection()?.toString())).toBe('')
    // An ordinary click still opens the solve, and its menu takes the first Escape.
    await solve(page, 18).click({ position: { x: 30, y: 10 } })
    await expect(page.getByRole('menu', { name: 'Solve 18 actions' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(selected(page)).toHaveCount(4)
    await page.keyboard.press('Escape')
    await expect(selected(page)).toHaveCount(0)
    await expect(bar(page)).toHaveCount(0)
  })
}

test('selected solves are deleted after a hold and come back with Undo', async ({ page }) => {
  await seed(page, 20)
  await solve(page, 19).click({ modifiers: ['Shift'], position: { x: 30, y: 10 } })
  await solve(page, 17).click({ modifiers: ['Shift'], position: { x: 30, y: 10 } })
  await solve(page, 14).click({ modifiers: ['ControlOrMeta'], position: { x: 30, y: 10 } })
  await page.keyboard.press('Delete')
  const dialog = page.getByRole('dialog', { name: 'Delete 4 solves?' })
  const confirm = dialog.getByRole('button', { name: 'Delete solves' })
  await confirm.hover()
  await page.mouse.down()
  await expect(dialog).toBeHidden({ timeout: 10000 })
  await page.mouse.up()
  await expect(solve(page, 19)).toHaveCount(0)
  await expect(page.getByTestId('solve-count')).toHaveText('16')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('solve-count')).toHaveText('20')
  await expect(selected(page)).toHaveCount(0)
})

test('keyboard selects a focused solve, and Space still starts the timer and ends the selection', async ({ page }) => {
  await seed(page, 20)
  await solve(page, 19).getByTestId('history-main').focus()
  await page.keyboard.press('Shift+Enter')
  await solve(page, 17).getByTestId('history-main').focus()
  await page.keyboard.press('Shift+Enter')
  await expect(selected(page)).toHaveCount(3)
  await expect(page.getByRole('menu')).toHaveCount(0)
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect(selected(page)).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('21')
})

test('the heading and the selection bar are never cut off in narrow panels', async ({ page }) => {
  await seed(page, 8165, { solvesView: 'averages' })
  const cutOff = (selector: string) => page.locator(selector).evaluate(element => {
    const edge = element.closest('.history-panel')!.getBoundingClientRect()
    return [...element.querySelectorAll('*')].some(child => {
      const box = child.getBoundingClientRect()
      return box.width > 0 && !child.closest('.sr-only') && (box.right > edge.right + 0.5 || box.left < edge.left - 0.5)
    })
  })
  for (const width of [340, 275, 220, 170]) {
    await page.locator('.history-panel').evaluate((element, width) => {
      const { style } = element as HTMLElement
      style.width = style.minWidth = style.maxWidth = `${width}px`
    }, width)
    expect(await cutOff('.history-heading'), `heading at ${width}`).toBe(false)
    await solve(page, 8163).click({ modifiers: ['Shift'], position: { x: 30, y: 10 } })
    await bar(page).getByRole('button', { name: 'Select all' }).click()
    await expect(bar(page)).toContainText('8,165')
    expect(await cutOff('.solve-select-bar'), `bar at ${width}`).toBe(false)
    await bar(page).getByRole('button', { name: 'Clear selection' }).click()
  }
})

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('press and hold selects, taps add and remove, and scrolling selects nothing', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Real touch input needs the Chromium debugging protocol.')
    await seed(page, 40)
    await showPhonePane(page, 'solves')
    const touch = await page.context().newCDPSession(page)
    const point = async (number: number) => {
      const box = (await solve(page, number).boundingBox())!
      return { x: box.x + 60, y: box.y + box.height / 2 }
    }
    const hold = async (number: number) => {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [await point(number)] })
      await page.waitForTimeout(700)
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await hold(39)
    await expect(selected(page)).toHaveCount(1)
    await expect(page.getByRole('menu')).toHaveCount(0)
    const { x, y } = await point(35)
    await page.touchscreen.tap(x, y)
    await expect(selected(page)).toHaveCount(2)
    await hold(37)
    await expect(selected(page)).toHaveCount(4)
    await page.touchscreen.tap(x, y)
    await expect(selected(page)).toHaveCount(3)
    await bar(page).getByRole('button', { name: 'Clear selection' }).tap()
    await expect(selected(page)).toHaveCount(0)

    const start = await point(36)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    for (let step = 1; step <= 6; step++) {
      await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x, y: start.y - step * 15 }] })
    }
    await page.waitForTimeout(700)
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(selected(page)).toHaveCount(0)
    // Right after a scroll, a tap opens the solve wherever it lands on the row.
    const row = (await solve(page, 34).boundingBox())!
    await page.touchscreen.tap(row.x + 60, row.y + 2)
    await expect(page.getByRole('menu', { name: 'Solve 34 actions' })).toBeVisible()
  })

  test('a tap opens a solve from every part of its row', async ({ page }) => {
    await seed(page, 40)
    await showPhonePane(page, 'solves')
    const missed = await solve(page, 35).evaluate(row => {
      const { left, right, top, bottom } = row.getBoundingClientRect()
      const points: string[] = []
      for (let y = Math.ceil(top); y < bottom; y++) for (let x = Math.ceil(left); x < right; x += 8) {
        if (!document.elementFromPoint(x, y)?.closest('.history-main')) points.push(`${x - left},${y - top}`)
      }
      return points
    })
    expect(missed).toEqual([])
  })
})
