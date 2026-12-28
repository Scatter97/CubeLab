import { expect, test, type Page } from '@playwright/test'

async function seed(
  page: Page,
  settings: Record<string, unknown> = {},
) {
  await page.addInitScript((settings) => {
    if (sessionStorage.getItem('experimental-ui-seeded')) return
    sessionStorage.setItem('experimental-ui-seeded', '1')
    const now = Date.now()
    localStorage.setItem(
      'cubelab:sessions:v1',
      JSON.stringify({
        version: 8,
        activeSessionId: 'main',
        sessions: [
          {
            id: 'main',
            name: 'Morning',
            event: '333',
            createdAt: now - 10_000,
            updatedAt: now,
            solves: [
              {
                id: 's1',
                rawMs: 11_200,
                event: '333',
                createdAt: now - 3_000,
                penalty: 'none',
                comment: '',
                scramble: "R U R' U'",
              },
              {
                id: 's2',
                rawMs: 13_400,
                event: '333',
                createdAt: now - 2_000,
                penalty: '+2',
                comment: '',
                scramble: "F R U' R'",
              },
              {
                id: 's3',
                rawMs: 14_900,
                event: '333',
                createdAt: now - 1_000,
                penalty: 'dnf',
                comment: '',
                scramble: "L' U2 R",
              },
            ],
          },
          {
            id: 'alt',
            name: 'Evening',
            event: '333',
            createdAt: now - 10_000,
            updatedAt: now,
            solves: [
              {
                id: 's4',
                rawMs: 12_500,
                event: '333',
                createdAt: now - 500,
                penalty: 'none',
                comment: '',
                scramble: "U R F'",
              },
            ],
          },
        ],
      }),
    )
    localStorage.setItem(
      'cubelab:settings:v1',
      JSON.stringify({
        version: 32,
        settings: {
          inspectionEnabled: false,
          holdDurationMs: 0,
          ...settings,
        },
      }),
    )
  }, settings)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

const SCREENSHOT_DIR = 'test-results/experimental-ui'

test('Experimental UI components is off by default, toggles live in Settings, and swaps all dropdowns and popovers', async ({ page }) => {
  await seed(page)

  // Default off: legacy controls render without shadcn data-slot markers.
  await expect(page.getByTestId('session-select')).not.toHaveAttribute('data-slot')

  // Enable in Settings → Appearance → Experimental.
  await page.getByTestId('settings-button').click()
  const settingsDialog = page.getByRole('dialog', { name: 'Settings' })
  await settingsDialog.getByTestId('settings-category-appearance').click()
  const toggle = settingsDialog.getByTestId('experimental-ui-components')
  await expect(toggle).not.toBeChecked()
  await toggle.check()

  // Settings selects immediately swap to shadcn Select and portal inside the dialog.
  const zoomTrigger = settingsDialog.getByTestId('ui-zoom')
  await expect(zoomTrigger).toHaveAttribute('data-slot', 'select-trigger')
  await zoomTrigger.click()
  const zoomListbox = settingsDialog.locator('[data-slot="select-content"]')
  await expect(zoomListbox).toBeVisible()
  await page.screenshot({ path: `${SCREENSHOT_DIR}/experimental-settings-select.png` })
  // Pressing Escape closes only the dropdown, not the Settings dialog.
  await page.keyboard.press('Escape')
  await expect(zoomListbox).toBeHidden()
  await expect(settingsDialog).toBeVisible()

  // Reload to confirm persistence.
  await settingsDialog.getByTestId('settings-done').click()
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })

  // Session picker uses shadcn Popover and switches sessions cleanly.
  const sessionTrigger = page.getByTestId('session-select')
  await expect(sessionTrigger).toHaveAttribute('data-slot', 'popover-trigger')
  await sessionTrigger.click()
  const sessionPopover = page.getByRole('group', { name: 'Session list' })
  await expect(sessionPopover).toHaveAttribute('data-slot', 'popover-content')
  await expect(sessionPopover.getByTestId('session-drag-handle-main')).toBeVisible()
  await page.screenshot({ path: `${SCREENSHOT_DIR}/experimental-session-popover.png` })
  await sessionPopover.getByTestId('session-option-alt').click()
  await expect(sessionTrigger).toContainText('Evening')

  // Tool panel Function menu uses shadcn DropdownMenu.
  await page.getByTestId('current-tool-button').click()
  const toolButton = page.getByTestId('tool-select-button')
  await expect(toolButton).toHaveAttribute('data-slot', 'dropdown-menu-trigger')
  await toolButton.click()
  const toolMenu = page.getByTestId('tool-select-menu')
  await expect(toolMenu).toHaveAttribute('data-slot', 'dropdown-menu-content')
  await page.screenshot({ path: `${SCREENSHOT_DIR}/experimental-tool-menu.png` })
  await toolMenu.getByRole('menuitemradio', { name: 'Heat Map' }).click()
  await expect(toolButton).toContainText('Heat Map')
  // HeatMapTool native select swaps to shadcn Select with option groups.
  const heatScope = page.getByRole('combobox', { name: 'Heat map scope' })
  await expect(heatScope).toHaveAttribute('data-slot', 'select-trigger')
  await heatScope.click()
  await expect(page.locator('[data-slot="select-label"]', { hasText: 'Sessions' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-slot="select-content"]')).toBeHidden()

  // Analytics: Penalty select, Sessions popover, and searchable Event combobox.
  await page.getByRole('button', { name: 'Analytics' }).click()
  await expect(page.getByTestId('analytics-penalty')).toHaveAttribute('data-slot', 'select-trigger')

  // Filter row heights stay aligned across Event, Session type, Sessions, Date range, Last solves, and Penalty.
  const metrics = await page.evaluate(() =>
    [
      'analytics-event',
      'analytics-session-kind',
      'analytics-sessions-trigger',
      'analytics-date-range',
      'analytics-solve-limit',
      'analytics-penalty',
    ].map((id) => {
      const rect = document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect()
      return { id, height: Math.round(rect.height), top: Math.round(rect.top), bottom: Math.round(rect.bottom) }
    }),
  )
  expect(new Set(metrics.map((m) => m.height)).size, JSON.stringify(metrics)).toBe(1)
  expect(new Set(metrics.map((m) => m.top)).size, JSON.stringify(metrics)).toBe(1)

  // Penalty shadcn Select filters to DNF.
  await page.getByTestId('analytics-penalty').click()
  await expect(page.locator('[data-slot="select-content"]')).toBeVisible()
  await page.screenshot({ path: `${SCREENSHOT_DIR}/experimental-analytics-penalty.png` })
  await page.getByTestId('analytics-penalty-option-dnf').click()
  await expect(page.getByTestId('analytics-penalty')).toContainText('DNF')
  await expect(page.getByText('1 matching solve')).toBeVisible()

  // Sessions popover keeps indeterminate All sessions row and individual checkboxes.
  await page.getByTestId('analytics-sessions-trigger').click()
  const sessionsPopover = page.getByRole('group', { name: 'Session filters' })
  await expect(sessionsPopover).toHaveAttribute('data-slot', 'popover-content')
  await sessionsPopover.getByTestId('analytics-session-option-alt').click()
  await expect(page.getByTestId('analytics-sessions-all')).toHaveAttribute('aria-checked', 'mixed')
  await page.screenshot({ path: `${SCREENSHOT_DIR}/experimental-analytics-sessions.png` })
  await page.keyboard.press('Escape')

  // Event picker uses searchable Popover + Command combobox.
  await page.getByTestId('analytics-event').click()
  const search = page.getByPlaceholder('Search events…')
  await expect(search).toBeVisible()
  // Only the selected item (3×3) starts highlighted — no separate hovered row on All events.
  await expect(page.getByTestId('analytics-event-option-333')).toHaveAttribute('data-selected', 'true')
  await expect(page.getByTestId('analytics-event-option-all')).toHaveAttribute('data-selected', 'false')
  // Group subtitles are enlarged for readability.
  const headingSize = await page.locator('[cmdk-group-heading]').first().evaluate((el) =>
    Number.parseFloat(getComputedStyle(el).fontSize),
  )
  expect(headingSize).toBeGreaterThanOrEqual(12)
  await page.screenshot({ path: `${SCREENSHOT_DIR}/experimental-analytics-event-combobox.png` })
  // Moving the cursor over another row and then outside the dropdown dehovers all rows.
  await page.getByTestId('analytics-event-option-222').hover()
  await expect(page.getByTestId('analytics-event-option-222')).toHaveAttribute('data-selected', 'true')
  await page.mouse.move(700, 300)
  await expect(page.getByTestId('analytics-event-option-222')).toHaveAttribute('data-selected', 'false')
  await expect(page.getByTestId('analytics-event-option-333')).toHaveAttribute('data-selected', 'false')
  await search.fill('fto')
  await expect(page.getByTestId('analytics-event-option-333')).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('analytics-event')).toContainText('FTO')
})

test('Experimental UI components render cleanly in dark theme and Training controls', async ({ page }) => {
  await seed(page, { theme: 'dark', experimentalUiComponents: true })

  // Analytics in dark mode with Event combobox open (matching user screenshot).
  await page.getByTestId('analytics-nav').click()
  await page.getByTestId('analytics-event').click()
  await expect(page.getByPlaceholder('Search events…')).toBeVisible()
  await page.screenshot({ path: `${SCREENSHOT_DIR}/experimental-analytics-event-dark.png` })
  await page.keyboard.press('Escape')

  await page.getByTestId('analytics-penalty').click()
  await expect(page.locator('[data-slot="select-content"]')).toBeVisible()
  await page.screenshot({ path: `${SCREENSHOT_DIR}/experimental-analytics-dark.png` })
  await page.keyboard.press('Escape')

  // Analytics → Algorithms set and date range selects use shadcn Select.
  await page.getByRole('button', { name: 'Algorithms' }).click()
  const trainingSet = page.getByTestId('training-set-select')
  await expect(trainingSet).toHaveAttribute('data-slot', 'select-trigger')
  await trainingSet.click()
  await page.getByTestId('training-set-select-option-pll').click()
  await expect(trainingSet).toContainText('PLL')
  const algorithmsRange = page.getByRole('combobox', { name: 'Date range' })
  await expect(algorithmsRange).toHaveAttribute('data-slot', 'select-trigger')
  await algorithmsRange.click()
  await page.getByRole('option', { name: 'Last 90 days' }).click()
  await expect(algorithmsRange).toContainText('Last 90 days')

  // Training Hub → Edit cases native select swaps to shadcn Select.
  await page.getByTestId('training-nav').click()
  await page.getByRole('button', { name: 'Edit cases' }).click()
  const caseFamily = page.getByRole('combobox', { name: 'Case family' })
  await expect(caseFamily).toHaveAttribute('data-slot', 'select-trigger')
  await caseFamily.click()
  await expect(page.locator('[data-slot="select-content"]')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
})

test('experimental form controls remain editable, searchable and reversible', async ({ page }) => {
  await seed(page, { experimentalUiComponents: true, alertChannel: 'sound' })
  await page.getByTestId('settings-button').click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await dialog.getByTestId('settings-category-timer').click()
  await expect(dialog.getByTestId('inspection-setting')).toHaveAttribute('data-slot', 'switch')
  await dialog.locator('label[for="inspection-setting"]').click()
  await expect(dialog.getByTestId('inspection-setting')).toBeChecked()
  const hold = dialog.getByTestId('hold-duration')
  await expect(hold).toHaveAttribute('data-slot', 'input')
  await dialog.getByRole('radio', { name: /Quick/ }).click()
  await expect(hold).toHaveValue('150')
  const volume = dialog.getByRole('slider', { name: 'Alert volume' })
  await volume.press('End')
  await expect(volume).toHaveAttribute('aria-valuenow', '150')
  const search = dialog.getByLabel('Search settings')
  await search.fill('Use milliseconds')
  await search.press('Enter')
  const ms = dialog.locator('#use-milliseconds')
  await expect(ms).toBeFocused()
  await page.keyboard.press('Space')
  await expect(ms).toBeChecked()
  await search.fill('')
  await dialog.getByTestId('settings-category-appearance').click()
  await dialog.getByTestId('experimental-ui-components').uncheck()
  await dialog.getByTestId('settings-category-timer').click()
  await expect(hold).not.toHaveAttribute('data-slot')
  await expect(hold).toHaveValue('150')
  await expect(ms).toBeChecked()
  await expect(dialog.getByTestId('alert-volume')).toHaveValue('150')
})
