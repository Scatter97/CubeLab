import { expect, test, type Locator, type Page } from '@playwright/test'

const TIMER = '[data-testid="timer-surface"]'
const AT = Date.UTC(2026, 10, 21, 13, 18)
const SESSIONS = {
  version: 4,
  activeSessionId: 'one',
  sessions: ['one', 'two'].map((id, index) => ({
    id, name: `Session ${id}`, event: '333', createdAt: AT + index, updatedAt: AT + index,
    solves: [{
      id: `solve-${id}`, event: '333', rawMs: 12_340, penalty: 'none',
      scramble: "R U R' U' F2 D L2 B' R2 U2", comment: '', createdAt: AT,
    }],
  })),
}

async function open(page: Page, settings: Record<string, unknown> = {}) {
  await page.addInitScript(({ sessions, settings }) => {
    if (sessionStorage.getItem('focus-seeded')) return
    sessionStorage.setItem('focus-seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify(sessions))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 26, settings: { inspectionEnabled: false, ...settings },
    }))
  }, { sessions: SESSIONS, settings })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function openTool(page: Page, name: string) {
  if (!await page.getByTestId('tool-panel').isVisible()) {
    await page.getByTestId('current-tool-button').or(page.getByTestId('cstimer-tools-toggle')).click()
  }
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name, exact: true }).click()
}

/** One whole solve with Space, without moving the focus first. */
async function solveWithSpace(page: Page) {
  const timer = page.locator(TIMER)
  await expect(timer).toHaveAttribute('aria-label', /^Timer ready/, { timeout: 30_000 })
  // The timer ignores a new press for a quarter second after a stop.
  await page.waitForTimeout(300)
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
}

async function tabTo(page: Page, target: Locator) {
  for (let step = 0; step < 150; step++) {
    await page.keyboard.press('Tab')
    if (await target.evaluate(element => element === document.activeElement)) return
  }
  throw new Error('Tab never reached the control')
}

for (const settings of [{}, { timerLayout: 'cstimer' }, { experimentalUiComponents: true }]) {
  test(`Space times a solve after a control is clicked ${JSON.stringify(settings)}`, async ({ page }) => {
    await open(page, settings)
    const count = page.getByTestId('solve-count')

    await openTool(page, 'Confirm Time')
    await page.getByTestId('confirm-time-plus-two').click()
    await expect(page.getByTestId('history-row').first()).toContainText('14.34')
    await solveWithSpace(page)
    await expect(count).toHaveText('2')
    // The new solve did not get a penalty from the key.
    await expect(page.getByTestId('confirm-time-ok')).toHaveAttribute('aria-pressed', 'true')

    await openTool(page, 'Metronome')
    await page.getByRole('button', { name: /^Lengthen interval/ }).click()
    const interval = await page.getByLabel('Interval (ms)').inputValue()
    await solveWithSpace(page)
    await expect(count).toHaveText('3')
    await expect(page.getByLabel('Interval (ms)')).toHaveValue(interval)

    // Choosing from a list puts the focus back on the list's button.
    await page.getByTestId('session-select').click()
    await page.getByTestId('session-option-two').click()
    await expect(count).toHaveText('1')
    await solveWithSpace(page)
    await expect(count).toHaveText('2')
    await expect(page.getByTestId('session-select')).not.toHaveAttribute('aria-expanded', 'true')

    // So does closing the window for a new session.
    await page.getByRole('button', { name: 'New session', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'Session name' })).toBeFocused()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('session-select')).toBeFocused()
    await solveWithSpace(page)
    await expect(count).toHaveText('3')
  })
}

test('a control reached with Tab keeps Space and Enter', async ({ page }) => {
  await open(page)
  await openTool(page, 'Confirm Time')
  const timer = page.locator(TIMER)
  const plusTwo = page.getByTestId('confirm-time-plus-two')
  const dnf = page.getByTestId('confirm-time-dnf')
  await page.getByTestId('confirm-time-ok').click()
  await page.keyboard.press('Tab')
  await expect(plusTwo).toBeFocused()
  await page.keyboard.press('Space')
  await expect(plusTwo).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(dnf).toHaveAttribute('aria-pressed', 'true')
  await expect(timer).toHaveAttribute('data-phase', 'idle')

  const sessions = page.getByTestId('session-select')
  await tabTo(page, sessions)
  await page.keyboard.press('Space')
  await expect(sessions).toHaveAttribute('aria-expanded', 'true')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
})

test('any key stops the timer while a clicked tool button has the focus', async ({ page }) => {
  await open(page, { stopWithAnyKey: true, fullscreenTimer: false })
  await openTool(page, 'Metronome')
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await page.getByRole('button', { name: /^Lengthen interval/ }).click()
  await page.keyboard.press('k')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('2')
})

test('typing a comment after choosing a session does not reach the list', async ({ page }) => {
  await open(page)
  await openTool(page, 'Confirm Time')
  await page.getByTestId('session-select').click()
  await page.getByTestId('session-option-two').click()
  await page.keyboard.type('nice')
  await expect(page.getByRole('textbox', { name: 'Comment on the latest solve' })).toHaveValue('nice')
})

test('typed times go to the time box after a control is clicked', async ({ page }) => {
  await open(page, { solveEntryMode: 'typing' })
  await openTool(page, 'Confirm Time')
  const box = page.getByTestId('time-entry')
  const count = page.getByTestId('solve-count')
  await page.getByTestId('confirm-time-dnf').click()
  await page.keyboard.type('987')
  await expect(box).toHaveValue('987')
  await page.keyboard.press('Enter')
  await expect(count).toHaveText('2')

  for (const key of ['Enter', 'Space']) {
    await page.getByTestId('session-select').click()
    await page.getByTestId('session-option-one').click()
    await page.keyboard.press(key)
    await expect(box).toBeFocused()
    await expect(box).toHaveValue('')
    await expect(page.getByTestId('session-select')).toHaveAttribute('aria-expanded', 'false')
  }
  await expect(count).toHaveText('2')
})
