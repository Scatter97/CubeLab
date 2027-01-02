import { expect, test, type Page } from '@playwright/test'
import { RESTART_GUARD_MS } from '../src/timer/machine'
import { SETTINGS_STORAGE_VERSION } from '../src/lib/storage'

const TIMER = '[data-testid="timer-surface"]'

async function open(page: Page) {
  await page.addInitScript(
    ({ settingsVersion }) => {
      if (sessionStorage.getItem('insp-lock-seeded')) return
      sessionStorage.setItem('insp-lock-seeded', '1')
      localStorage.setItem(
        'cubelab:settings:v1',
        JSON.stringify({
          version: settingsVersion,
          settings: {
            inspectionEnabled: true,
            holdDurationMs: 0,
            keyboardShortcuts: true,
          },
        }),
      )
    },
    { settingsVersion: SETTINGS_STORAGE_VERSION },
  )
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(page.locator(TIMER)).toHaveAttribute('aria-label', /^Timer ready/, {
    timeout: 30_000,
  })
  await page.clock.install()
}

async function timedSolve(page: Page, inspectionMs: number) {
  const timer = page.locator(TIMER)
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'inspection')
  if (inspectionMs > 0) await page.clock.fastForward(inspectionMs)
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.clock.fastForward(1_200)
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await page.clock.fastForward(RESTART_GUARD_MS)
}

test('locks +2 and DNF penalties applied from inspecting too long, persists across reload, and leaves normal solves editable', async ({
  page,
}) => {
  await open(page)

  // Open Confirm Time so we verify its buttons lock as well.
  if (!(await page.getByTestId('tool-panel').isVisible())) {
    await page
      .getByTestId('current-tool-button')
      .or(page.getByTestId('cstimer-tools-toggle'))
      .click()
  }
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Confirm Time', exact: true }).click()

  // 1. Over 15s inspection -> locked +2
  await timedSolve(page, 15_500)
  await expect(page.getByTestId('history-time').first()).toContainText('+2')
  await expect(page.getByTestId('confirm-time-ok')).toBeDisabled()
  await expect(page.getByTestId('confirm-time-plus-two')).toBeDisabled()
  await expect(page.getByTestId('confirm-time-dnf')).toBeDisabled()
  await expect(page.getByTestId('solve-plus-two').first()).toBeDisabled()
  await expect(page.getByTestId('solve-dnf').first()).toBeDisabled()

  // Shortcuts cannot remove or change it.
  await page.keyboard.press('Control+Shift+Digit1')
  await expect(page.getByText('Applied from inspection and cannot be changed').first()).toBeVisible()
  await expect(page.getByTestId('history-time').first()).toContainText('+2')

  // History menu disables penalty items while leaving Delete enabled.
  await page.getByTestId('history-main').first().click()
  await expect(page.getByRole('menuitem', { name: 'Remove +2 penalty' })).toBeDisabled()
  await expect(page.getByRole('menuitem', { name: 'Mark as DNF' })).toBeDisabled()
  await expect(page.getByRole('menuitem', { name: 'Delete solve' })).toBeEnabled()
  await page.keyboard.press('Escape')

  // 2. Over 17s inspection -> locked DNF
  await timedSolve(page, 17_500)
  await expect(page.getByTestId('history-time').first()).toHaveText('DNF')
  await expect(page.getByTestId('solve-plus-two').first()).toBeDisabled()
  await expect(page.getByTestId('solve-dnf').first()).toBeDisabled()
  await page.keyboard.press('Control+Shift+Digit2')
  await expect(page.getByTestId('history-time').first()).toHaveText('DNF')

  // Persists locked after reload.
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('history-time').nth(0)).toHaveText('DNF')
  await expect(page.getByTestId('solve-plus-two').nth(0)).toBeDisabled()
  await expect(page.getByTestId('solve-dnf').nth(0)).toBeDisabled()
  await expect(page.getByTestId('history-time').nth(1)).toContainText('+2')
  await expect(page.getByTestId('solve-plus-two').nth(1)).toBeDisabled()
  await expect(page.getByTestId('solve-dnf').nth(1)).toBeDisabled()

  // Delete still works on a locked solve.
  await page.getByTestId('history-main').nth(0).click()
  await page.getByRole('menuitem', { name: 'Delete solve' }).click()
  await expect(page.getByTestId('history-row')).toHaveCount(1)

  // 3. Normal <= 15s inspection solve can still be freely changed.
  await page.clock.install()
  await timedSolve(page, 2_000)
  const latestPlusTwo = page.getByTestId('solve-plus-two').first()
  await expect(latestPlusTwo).toBeEnabled()
  await latestPlusTwo.click()
  await expect(page.getByTestId('history-time').first()).toContainText('+2')
  await latestPlusTwo.click()
  await expect(page.getByTestId('history-time').first()).not.toContainText('+2')
})
