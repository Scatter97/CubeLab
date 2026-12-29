import { expect, test, type Page } from '@playwright/test'

// Synthetic history only; each test runs in a fresh browser context.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

const TIMER = '[data-testid="timer-surface"]'

async function open(page: Page, { solves = 3, inspectionEnabled = false } = {}) {
  await page.addInitScript(([solves, inspectionEnabled]) => {
    if (localStorage.getItem('cubelab:sessions:v1') || sessionStorage.getItem('seeded-swipes')) return
    sessionStorage.setItem('seeded-swipes', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'main', sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
        solves: Array.from({ length: solves as number }, (_, i) => ({
          id: `solve-${i}`, rawMs: 12_000 + i * 1_000, event: '333', createdAt: now - i * 1_000,
          penalty: 'none', comment: '', scramble: 'R U',
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 21, settings: { inspectionEnabled } }))
  }, [solves, inspectionEnabled] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator(TIMER)).toBeEnabled({ timeout: 30_000 })
}

/**
 * Drags one finger from the middle of the timer. Chromium gets real touches. The
 * other engines have no such input, so the page sends itself the same events.
 */
async function swipe(page: Page, browserName: string, dx: number, dy: number, { lift = true, from = TIMER } = {}) {
  const box = await page.locator(from).boundingBox()
  if (!box) throw new Error('There is nothing to swipe from')
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const points = [0.25, 0.5, 0.75, 1].map((part) => ({ x: x + dx * part, y: y + dy * part }))
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page)
    // Sent together: a busy computer must not turn the swipe into a hold.
    await Promise.all([
      cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }),
      ...points.map((point) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })),
      ...(lift ? [cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })] : []),
    ])
    return
  }
  await page.locator(TIMER).evaluate(async (surface, { x, y, points, lift }) => {
    const send = (type: string, point: { x: number; y: number }) => surface.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true,
      button: type === 'pointermove' ? -1 : 0, clientX: point.x, clientY: point.y,
    }))
    send('pointerdown', { x, y })
    for (const point of points) {
      await new Promise((resolve) => setTimeout(resolve, 10))
      send('pointermove', point)
    }
    if (lift) send('pointerup', points.at(-1)!)
  }, { x, y, points, lift })
}

const recent = (page: Page) => page.getByRole('list', { name: 'Recent solves' }).getByRole('button')
const toast = (page: Page) => page.locator('.toast')

test('swiping left deletes the last solve and Undo brings it back', async ({ page, browserName }) => {
  await open(page)
  await expect(recent(page)).toHaveCount(3)
  await swipe(page, browserName, -150, 10)
  await expect(toast(page)).toContainText('Solve deleted')
  await expect(recent(page)).toHaveCount(2)
  await expect(page.locator('[data-testid="timer-display"]')).toContainText('13.00')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')

  const undo = toast(page).getByRole('button', { name: 'Undo' })
  // The way back from a slip has to be easy to hit with a thumb.
  expect((await undo.boundingBox())!.height).toBeGreaterThanOrEqual(40)
  await undo.click()
  await expect(recent(page)).toHaveCount(3)

  await swipe(page, browserName, -150, 10)
  await expect(recent(page)).toHaveCount(2)
  await expect(toast(page)).toBeVisible()
  await page.reload()
  await expect(recent(page)).toHaveCount(2, { timeout: 30_000 })
})

test('swiping up adds +2 and swiping up again removes it', async ({ page, browserName }) => {
  await open(page)
  const plus2 = page.getByTestId('phone-last-plus2')
  await swipe(page, browserName, 10, -150)
  await expect(toast(page)).toContainText('Last solve: +2')
  await expect(plus2).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-testid="timer-display"]')).toHaveText('12.00+2')
  await swipe(page, browserName, 10, -150)
  await expect(toast(page)).toContainText('Last solve: OK')
  await expect(plus2).toHaveAttribute('aria-pressed', 'false')

  // Undo returns to DNF, which a second swipe would not.
  await page.getByTestId('phone-last-dnf').click()
  await swipe(page, browserName, 10, -150)
  await expect(plus2).toHaveAttribute('aria-pressed', 'true')
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('phone-last-dnf')).toHaveAttribute('aria-pressed', 'true')
  await expect(recent(page)).toHaveCount(3)
})

test('swiping down gets a new scramble, and other swipes keep it', async ({ page, browserName }) => {
  await open(page, { inspectionEnabled: true })
  const scramble = page.locator('.scramble-text')
  const first = await scramble.innerText()
  await swipe(page, browserName, 150, 0)
  await swipe(page, browserName, 10, -150)
  await expect(toast(page)).toContainText('Last solve: +2')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(scramble).toHaveText(first)

  await swipe(page, browserName, 10, 150)
  await expect(scramble).not.toHaveText(first)
  await expect(recent(page)).toHaveCount(3)
  await page.getByRole('button', { name: 'Last scramble' }).click()
  await expect(scramble).toHaveText(first)
})

test('the label shows what letting go will do', async ({ page, browserName }) => {
  await open(page)
  await swipe(page, browserName, -150, 0, { lift: false })
  const pill = page.getByTestId('timer-swipe')
  await expect(pill).toHaveText('Delete solve')
  await expect(pill).toHaveClass(/is-ready/)
  const stage = (await page.locator('.timer-stage').boundingBox())!
  const box = (await pill.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(stage.x)
  expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(recent(page)).toHaveCount(3)
})

test('a swipe may begin on an average, and a tap there still opens its solves', async ({ page, browserName }) => {
  await open(page, { solves: 5 })
  const ao5 = '[data-average="ao5"]'
  await swipe(page, browserName, 10, -150, { from: ao5 })
  await expect(toast(page)).toContainText('Last solve: +2')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const box = (await page.locator(ao5).boundingBox())!
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByRole('dialog', { name: 'ao5 · Solves #1–5' })).toBeVisible()
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
})

test('taps and holds still time a solve', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Real touches are only available in Chromium.')
  await open(page, { inspectionEnabled: true })
  const timer = page.locator(TIMER)
  const box = (await timer.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const cdp = await page.context().newCDPSession(page)
  await page.touchscreen.tap(x, y)
  await expect(timer).toHaveAttribute('data-phase', 'inspection')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  // A hand that slides off an armed timer starts it.
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 120, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(200)
  await swipe(page, browserName, -150, 0)
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(recent(page)).toHaveCount(4)
  // The swipe that stopped the solve changed nothing. A new best offers its card.
  await expect(toast(page)).toContainText('PB card')

  // Half a second after the stop a swipe counts again, and its Undo replaces that offer.
  await page.waitForTimeout(600)
  await swipe(page, browserName, -150, 0)
  await expect(toast(page)).toContainText('Solve deleted')
  await expect(recent(page)).toHaveCount(3)
  await toast(page).getByRole('button', { name: 'Undo' }).click()
  await expect(recent(page)).toHaveCount(4)
})

test('a new best that was swiped away offers no card', async ({ page, browserName }) => {
  await open(page)
  const timer = page.locator(TIMER)
  await swipe(page, browserName, -150, 0)
  await expect(toast(page)).toContainText('Solve deleted')
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(100)
  await page.keyboard.press('Space')
  await expect(recent(page)).toHaveCount(3)
  // The offer waits behind Undo. Swipes count again half a second after a stop.
  await page.waitForTimeout(600)
  await swipe(page, browserName, -150, 0)
  await expect(recent(page)).toHaveCount(2)
  await expect(toast(page)).toContainText('Solve deleted')
  await toast(page).getByRole('button', { name: 'Dismiss notification' }).click()
  await page.waitForTimeout(300)
  await expect(toast(page)).toHaveCount(0)
})

test('Settings lists the swipes and turns them off on this device', async ({ page, browserName }) => {
  await open(page)
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings.getByTestId('swipe-list')).toContainText('Swipe leftDelete the last solve')
  await expect(settings.getByTestId('keyboard-shortcuts')).toHaveCount(0)
  await settings.getByTestId('timer-swipes').click()
  await settings.getByTestId('settings-done').click()

  await swipe(page, browserName, -150, 0)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(toast(page)).toHaveCount(0)
  await expect(recent(page)).toHaveCount(3)
  await page.reload()
  await expect(recent(page)).toHaveCount(3, { timeout: 30_000 })
  await page.getByTestId('settings-button').click()
  await expect(settings.getByTestId('timer-swipes')).not.toBeChecked()

  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(settings.getByTestId('keyboard-shortcuts')).toBeVisible()
  await expect(settings.getByTestId('timer-swipes')).toHaveCount(0)
})
