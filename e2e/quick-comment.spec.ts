import { expect, test, type Page } from '@playwright/test'

async function seed(
  page: Page,
  options: {
    solves?: number
    settings?: Record<string, unknown>
  } = {},
) {
  const { solves = 1, settings = {} } = options
  await page.addInitScript(({ solves, settings }) => {
    if (sessionStorage.getItem('quick-comment-seeded')) return
    sessionStorage.setItem('quick-comment-seeded', '1')
    const now = Date.now()
    localStorage.setItem(
      'cubelab:sessions:v1',
      JSON.stringify({
        version: 8,
        activeSessionId: 'main',
        sessions: [
          {
            id: 'main',
            name: 'Main',
            event: '333',
            createdAt: now,
            updatedAt: now,
            solves: Array.from({ length: solves }, (_, i) => ({
              id: `solve-${solves - i}`,
              rawMs: (10 + solves - i) * 1000,
              event: '333',
              createdAt: now - i * 1000,
              penalty: 'none',
              comment: '',
              scramble: "R U R' U'",
            })),
          },
        ],
      }),
    )
    localStorage.setItem(
      'cubelab:settings:v1',
      JSON.stringify({
        version: 31,
        settings: {
          inspectionEnabled: false,
          holdDurationMs: 0,
          ...settings,
        },
      }),
    )
  }, { solves, settings })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

test('Type to comment is off by default, persists in Settings, opens on typing, saves on Enter and dismisses on outside click', async ({ page }) => {
  await seed(page)
  const timer = page.getByTestId('timer-surface')
  const modal = page.getByTestId('quick-comment-dialog')
  const rowComment = page.getByTestId('history-row').first().locator('.history-comment')

  // Off by default: typing on the Timer page does not open the floating modal.
  await page.keyboard.type('a')
  await expect(modal).toBeHidden()

  // Enable the option in Settings → Timer → Timer controls and reload.
  await page.getByTestId('settings-button').click()
  const settingsDialog = page.getByRole('dialog', { name: 'Settings' })
  const toggle = settingsDialog.getByTestId('timer-type-to-comment')
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await settingsDialog.getByTestId('settings-done').click()
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })

  // Typing on the Timer page opens the floating modal and keeps the first letter.
  await page.keyboard.type('good cross')
  await expect(modal).toBeVisible()
  const input = modal.getByRole('textbox', { name: 'Solve comment' })
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('good cross')
  await expect(timer).toHaveAttribute('data-phase', 'idle')

  // Enter saves the comment and exits the modal without leaving a focused trigger.
  await page.keyboard.press('Enter')
  await expect(modal).toBeHidden()
  await expect(rowComment).toHaveText('good cross')

  // Reload confirms persistence.
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
  await expect(rowComment).toHaveText('good cross')

  // Typing again continues at the end; Shift+Enter inserts a newline; outside click dismisses.
  await page.keyboard.type('!')
  await expect(modal).toBeVisible()
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('good cross!')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('smooth pll')
  await expect(modal).toBeVisible()
  await expect(input).toHaveValue('good cross!\nsmooth pll')

  // Click outside the modal (on the top-left backdrop) to dismiss it.
  await page.mouse.click(8, 8)
  await expect(modal).toBeHidden()
  await expect(rowComment).toHaveText('good cross!\nsmooth pll')

  // Space still starts and stops the timer cleanly, and palm-stop keys right after stopping are ignored.
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(100)
  await page.keyboard.press('Space')
  await page.keyboard.press('x')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  await expect(modal).toBeHidden()

  // After the palm-stop delay, typing opens the modal for the new latest solve (#2).
  await page.waitForTimeout(600)
  await page.keyboard.type('new solve')
  await expect(modal).toBeVisible()
  await expect(modal.getByRole('heading', { name: 'Comment · Solve #2' })).toBeVisible()
  await expect(input).toHaveValue('new solve')
  await page.keyboard.press('Enter')
  await expect(modal).toBeHidden()
  await expect(page.getByTestId('history-row').first().locator('.history-comment')).toHaveText('new solve')
})

test('respects empty sessions, open solve menus, and typed time entry mode', async ({ page }) => {
  await seed(page, { solves: 0, settings: { timerTypeToComment: true } })
  const modal = page.getByTestId('quick-comment-dialog')

  // Empty session: nothing to comment on.
  await page.keyboard.type('hello')
  await expect(modal).toBeHidden()

  // Record one solve, then verify an open solve menu keeps its own typing.
  const timer = page.getByTestId('timer-surface')
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(80)
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await page.waitForTimeout(600)

  await page.getByTestId('history-main').first().click()
  const menu = page.getByRole('menu', { name: 'Solve 1 actions' })
  await expect(menu).toBeVisible()
  await page.keyboard.type('menu note')
  await expect(modal).toBeHidden()
  await expect(menu.getByRole('textbox', { name: 'Solve comment' })).toHaveValue('menu note')
  await page.keyboard.press('Enter')
  await expect(menu).toBeHidden()

  // Switching Add solves by to Typing disables Type to comment and prevents opening the modal.
  await page.getByTestId('settings-button').click()
  const settingsDialog = page.getByRole('dialog', { name: 'Settings' })
  await settingsDialog.getByTestId('solve-entry-mode').click()
  await page.getByTestId('solve-entry-mode-option-typing').click()
  await expect(settingsDialog.getByTestId('timer-type-to-comment')).toBeDisabled()
  await settingsDialog.getByTestId('settings-done').click()

  await page.locator('.session-caption').click()
  await page.keyboard.type('a')
  await expect(modal).toBeHidden()
})

test('works in the csTimer layout, ignores drags started inside, and dismisses with Escape', async ({ page }) => {
  await seed(page, { solves: 1, settings: { timerTypeToComment: true, timerLayout: 'cstimer' } })
  const modal = page.getByTestId('quick-comment-dialog')
  const input = modal.getByRole('textbox', { name: 'Solve comment' })

  await page.keyboard.type('cstimer note')
  await expect(modal).toBeVisible()
  await expect(input).toHaveValue('cstimer note')

  // Dragging text selection from inside the textarea out onto the backdrop keeps the modal open.
  const box = (await input.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(8, 8)
  await page.mouse.up()
  await expect(modal).toBeVisible()

  // Escape saves and dismisses.
  await page.keyboard.press('Escape')
  await expect(modal).toBeHidden()

  // Reopen by typing to verify the comment persisted.
  await page.keyboard.type('!')
  await expect(modal).toBeVisible()
  await expect(input).toHaveValue('cstimer note!')
  await page.mouse.click(8, 8)
  await expect(modal).toBeHidden()
})

for (const solvesView of ['list', 'pace']) {
  test(`no comment box opens or stays open during a solve in the ${solvesView} view`, async ({ page }) => {
    await seed(page, { solves: 2, settings: { timerTypeToComment: true, stopWithAnyKey: false, fullscreenTimer: false, solvesView } })
    const timer = page.getByTestId('timer-surface')
    const row = page.getByTestId('history-main').first()
    const menu = page.getByRole('menu')

    // A menu left open closes as the solve starts.
    await row.click()
    await expect(menu).toBeVisible()
    await page.keyboard.down('Space')
    await expect(timer).toHaveAttribute('data-phase', 'ready')
    await expect(menu).toBeHidden()
    await page.keyboard.up('Space')
    await expect(timer).toHaveAttribute('data-phase', 'running')

    // Neither a click nor typing opens one while the timer runs.
    await row.click()
    await page.keyboard.type('note')
    await expect(menu).toBeHidden()
    await expect(page.getByRole('dialog')).toBeHidden()
    await expect(timer).toHaveAttribute('data-phase', 'running')

    await page.keyboard.press('Space')
    await expect(timer).toHaveAttribute('data-phase', 'idle')
    await expect(page.getByTestId('solve-count')).toHaveText('3')
    await row.click()
    await expect(menu).toBeVisible()
  })
}

test('a key struck together with Space does not open the comment over the solve', async ({ page }) => {
  await seed(page, { settings: { timerTypeToComment: true } })
  const timer = page.getByTestId('timer-surface')
  // Both keys arrive before the timer has the tab lock it waits for.
  await page.evaluate(() => {
    for (const [key, code] of [[' ', 'Space'], ['a', 'KeyA']]) {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true, cancelable: true }))
    }
  })
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await expect(page.getByTestId('quick-comment-dialog')).toBeHidden()
  await page.evaluate(() => {
    document.body.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true, cancelable: true }))
  })
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(100)
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('2')
})
