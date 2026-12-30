import { expect, test, type Page } from '@playwright/test'
import { chooseTestOption } from './interactions'
import { readLiveSessions, readLiveSettings } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'

interface StoredSolve {
  rawMs: number
  penalty: string
  scramble: string
}

async function waitForApp(page: Page) {
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function storedSolves(page: Page): Promise<StoredSolve[]> {
  const data = (await readLiveSessions(page)) as {
    activeSessionId: string
    sessions: Array<{ id: string; solves: StoredSolve[] }>
  } | null
  return data?.sessions.find((session) => session.id === data.activeSessionId)?.solves ?? []
}

async function setEntryMode(page: Page, mode: 'timer' | 'typing') {
  await page.getByTestId('settings-button').click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(dialog).toBeVisible()
  await chooseTestOption(page, 'solve-entry-mode', mode)
  await dialog.getByTestId('settings-done').click()
  await expect(dialog).toBeHidden()
}

test('typing mode records one solve per Enter with csTimer time formats and persists', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  const count = page.getByTestId('solve-count')
  const box = page.getByTestId('time-entry')
  const hint = page.getByTestId('time-entry-hint')
  const scramble = page.locator('.scramble-text')

  // The timer is the default and the box is absent.
  await expect(page.locator(TIMER)).toBeVisible()
  await expect(box).toHaveCount(0)

  await setEntryMode(page, 'typing')
  await expect(page.locator(TIMER)).toHaveCount(0)
  await expect(box).toBeVisible()
  await expect.poll(async () => (await readLiveSettings(page))?.settings).toMatchObject({ solveEntryMode: 'typing' })

  // A digit typed away from any field lands in the box.
  await expect(box).not.toBeFocused()
  const first = await scramble.innerText()
  await page.keyboard.type('1234')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('1234')
  await page.keyboard.press('Enter')
  await expect(count).toHaveText('1')
  await expect(box).toHaveValue('')
  await expect(box).toBeFocused()
  await expect(scramble).not.toHaveText(first)

  // Space is ordinary text here and never arms a timer; invalid text records nothing.
  await page.keyboard.type('12 34')
  await page.keyboard.press('Enter')
  await expect(hint).toContainText('Not a time')
  await expect(box).toHaveAttribute('aria-invalid', 'true')
  await expect(box).toHaveValue('12 34')
  await expect(count).toHaveText('1')
  await page.keyboard.press('Escape')
  await expect(box).toHaveValue('')
  await expect(box).not.toHaveAttribute('aria-invalid', 'true')

  await box.fill('12.34+')
  await box.press('Enter')
  await expect(count).toHaveText('2')
  await box.fill('DNF(1:02.50)')
  await box.press('Enter')
  await expect(count).toHaveText('3')
  await box.fill('9.876')
  await box.press('Enter')
  await expect(count).toHaveText('4')

  await expect.poll(async () => (await storedSolves(page)).map(({ rawMs, penalty }) => ({ rawMs, penalty }))).toEqual([
    { rawMs: 9_876, penalty: 'none' },
    { rawMs: 62_500, penalty: 'dnf' },
    { rawMs: 10_340, penalty: '+2' },
    { rawMs: 12_340, penalty: 'none' },
  ])
  const saved = await storedSolves(page)
  expect(saved[3]?.scramble).toBe(first)
  expect(new Set(saved.map((solve) => solve.scramble)).size).toBe(4)

  // Enter on an empty box moves to the next scramble without recording. Like
  // Next scramble, it does nothing while the queue is still refilling.
  await expect(page.getByRole('button', { name: 'Next scramble' })).toBeEnabled({ timeout: 30_000 })
  const before = await scramble.innerText()
  await box.press('Enter')
  await expect(scramble).not.toHaveText(before)
  await expect(count).toHaveText('4')

  // Holding Space on the page does not start a solve.
  // Tab first: a button that was only clicked gives its keys back to the box.
  await page.keyboard.press('Tab')
  await page.getByTestId('settings-button').focus()
  await page.keyboard.down('Space')
  await page.waitForTimeout(450)
  await page.keyboard.up('Space')
  // Space keeps its native meaning and activates the focused button.
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden()
  await expect(page.locator(TIMER)).toHaveCount(0)
  await expect(count).toHaveText('4')

  // The mode and the solves survive a reload, and the box takes focus.
  await page.reload()
  await waitForApp(page)
  await expect(box).toBeVisible()
  await expect(box).toBeFocused()
  await expect(count).toHaveText('4')

  // Switching back restores the timer and Space timing.
  await setEntryMode(page, 'timer')
  await expect(box).toHaveCount(0)
  const timer = page.locator(TIMER)
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(count).toHaveText('5')
})

test('typed entry fits the csTimer layout and a phone', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'cubelab:settings:v1',
      JSON.stringify({
        version: 26,
        settings: { inspectionEnabled: false, solveEntryMode: 'typing', timerLayout: 'cstimer' },
      }),
    )
  })
  const sizes = [{ width: 1350, height: 800 }, { width: 375, height: 740 }]
  for (const [index, size] of sizes.entries()) {
    await page.setViewportSize(size)
    await page.goto('/')
    await waitForApp(page)
    const box = page.getByTestId('time-entry')
    await expect(box).toBeVisible()
    await box.fill('DNF(1:23.45)')
    const fit = await box.evaluate((element: HTMLInputElement) => {
      const rect = element.getBoundingClientRect()
      const stage = element.closest('.timer-stage')!.getBoundingClientRect()
      return {
        inside: rect.left >= stage.left - 1 && rect.right <= stage.right + 1 &&
          rect.top >= stage.top - 1 && rect.bottom <= stage.bottom + 1,
        textFits: element.scrollWidth <= element.clientWidth + 1,
        fontSize: parseFloat(getComputedStyle(element).fontSize),
        pageScrolls: document.documentElement.scrollWidth > window.innerWidth + 1,
      }
    })
    expect(fit, `${size.width}px`).toMatchObject({ inside: true, textFits: true, pageScrolls: false })
    expect(fit.fontSize).toBeGreaterThanOrEqual(16)
    await box.press('Enter')
    await expect.poll(async () => (await storedSolves(page)).length).toBe(index + 1)
    expect((await storedSolves(page))[0]).toMatchObject({ rawMs: 83_450, penalty: 'dnf' })
  }
})

for (const { name, width, height, settings } of [
  { name: 'csTimer', width: 1654, height: 974, settings: { timerLayout: 'cstimer' } },
  { name: 'csTimer without averages', width: 1440, height: 900, settings: { timerLayout: 'cstimer', showTimerAo5: false, showTimerAo12: false } },
  { name: 'csTimer at 125% zoom', width: 1654, height: 974, settings: { timerLayout: 'cstimer', uiZoomPercent: 125 } },
  { name: 'separate', width: 1440, height: 900, settings: { timerLayout: 'separate' } },
  { name: 'merged without a progress bar', width: 1440, height: 900, settings: { timerLayout: 'merged', showHoldProgressBar: false } },
  { name: 'phone', width: 375, height: 812, settings: {} },
]) {
  test(`the text box sits where the timer's digits do: ${name}`, async ({ page }) => {
    await page.addInitScript((settings) => {
      localStorage.setItem(
        'cubelab:settings:v1',
        JSON.stringify({ version: 26, settings: { inspectionEnabled: false, ...settings } }),
      )
    }, settings)
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await waitForApp(page)
    const center = (selector: string) => page.evaluate((selector) => {
      const rect = document.querySelector(selector)?.getBoundingClientRect()
      return rect ? { x: (rect.left + rect.right) / 2, y: (rect.top + rect.bottom) / 2 } : null
    }, selector)
    const digits = (await center('[data-testid="timer-display"]'))!
    const averages = await center('.quick-stats')

    await setEntryMode(page, 'typing')
    const box = (await center('[data-testid="time-entry"]'))!
    expect(Math.abs(box.x - digits.x)).toBeLessThan(1)
    expect(Math.abs(box.y - digits.y)).toBeLessThan(1)
    // Only the csTimer layout places the averages apart from the digits; the
    // others move them below the box's help.
    const typedAverages = await center('.quick-stats')
    if (name.startsWith('csTimer')) expect(typedAverages).toEqual(averages)
    else expect(Math.abs(typedAverages!.x - averages!.x)).toBeLessThan(1)
  })
}

test('times typed faster than scrambles arrive are all recorded once, in order, each with its own scramble', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'cubelab:settings:v1',
      JSON.stringify({ version: 26, settings: { inspectionEnabled: false, solveEntryMode: 'typing' } }),
    )
  })
  await page.goto('/')
  await waitForApp(page)
  const box = page.getByTestId('time-entry')
  const typed = ['1001', '1002', '1003', '1004', '1005', '1006', '1007', '1008']
  for (const text of typed) {
    await box.fill(text)
    await box.press('Enter')
  }
  await expect(page.getByTestId('solve-count')).toHaveText(String(typed.length), { timeout: 30_000 })
  await expect(page.getByTestId('time-entry-hint')).not.toContainText('waiting')
  const saved = await storedSolves(page)
  expect(saved.map((solve) => solve.rawMs)).toEqual([10_080, 10_070, 10_060, 10_050, 10_040, 10_030, 10_020, 10_010])
  expect(new Set(saved.map((solve) => solve.scramble)).size).toBe(typed.length)
  await page.reload()
  await waitForApp(page)
  await expect(page.getByTestId('solve-count')).toHaveText(String(typed.length))
})
