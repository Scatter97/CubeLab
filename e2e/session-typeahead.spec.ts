import { expect, test, type Page } from '@playwright/test'
import { SESSIONS_VERSION, SETTINGS_STORAGE_VERSION } from '../src/lib/storage'

const AT = Date.UTC(2027, 0, 2, 12, 0)
const SESSION_DEFS = [
  { id: 'm', name: 'Morning', event: '333' },
  { id: 'e', name: 'Evening', event: '333' },
  { id: 'p1', name: 'Pyraminx', event: 'pyram' },
  { id: 'p2', name: 'Practice', event: '333' },
  { id: 'p3', name: 'PLL', event: '333' },
  { id: 'b1', name: 'Warmup A', event: '333' },
  { id: 'b2', name: 'Warmup B', event: '333' },
  { id: 'b3', name: 'Warmup C', event: '333' },
  { id: 'b4', name: 'Warmup D', event: '333' },
  { id: 'b5', name: 'Warmup E', event: '333' },
  { id: 'b6', name: 'Warmup F', event: '333' },
  { id: 'b7', name: 'Warmup G', event: '333' },
  { id: 'b8', name: 'Warmup H', event: '333' },
  { id: '3m', name: '3×3 Main', event: '333' },
  { id: '3oh', name: '3×3 OH', event: '333oh' },
]

async function seed(page: Page, settings: Record<string, unknown> = {}) {
  const sessions = {
    version: SESSIONS_VERSION,
    activeSessionId: 'm',
    sessions: SESSION_DEFS.map((item, index) => ({
      ...item,
      createdAt: AT + index,
      updatedAt: AT + index,
      solves: [
        {
          id: `solve-${item.id}`,
          event: item.event,
          rawMs: 12_340 + index * 100,
          penalty: 'none',
          scramble: "R U R' U'",
          comment: '',
          createdAt: AT + index,
        },
      ],
    })),
  }
  await page.addInitScript(
    ({ sessionsData, settingsData, settingsVersion }) => {
      if (sessionStorage.getItem('typeahead-seeded')) return
      sessionStorage.setItem('typeahead-seeded', '1')
      localStorage.setItem('cubelab:sessions:v1', JSON.stringify(sessionsData))
      localStorage.setItem(
        'cubelab:settings:v1',
        JSON.stringify({
          version: settingsVersion,
          settings: {
            inspectionEnabled: false,
            holdDurationMs: 0,
            timerTypeToComment: true,
            ...settingsData,
          },
        }),
      )
    },
    {
      sessionsData: sessions,
      settingsData: settings,
      settingsVersion: SETTINGS_STORAGE_VERSION,
    },
  )
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

test('main Sessions dropdown supports multi-character typeahead with x for × without stealing keys to comments', async ({
  page,
}) => {
  await seed(page)
  if (!(await page.getByTestId('tool-panel').isVisible())) {
    await page
      .getByTestId('current-tool-button')
      .or(page.getByTestId('cstimer-tools-toggle'))
      .click()
  }
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Add Comment', exact: true }).click()

  const trigger = page.getByTestId('session-select')
  await trigger.click()
  const oh = page.getByTestId('session-option-3oh')

  await page.keyboard.type('3x3 o', { delay: 30 })
  await expect(oh).toBeFocused()
  await expect(oh).toBeInViewport()
  await expect(trigger).toContainText('Morning')
  await expect(
    page.getByRole('textbox', { name: 'Comment on the latest solve' }),
  ).toHaveValue('')

  // Repeating a single letter after pause cycles matches.
  await page.waitForTimeout(900)
  await page.keyboard.press('p')
  await expect(page.getByTestId('session-option-p1')).toBeFocused()
  await page.keyboard.press('p')
  await expect(page.getByTestId('session-option-p2')).toBeFocused()
  await page.keyboard.press('p')
  await expect(page.getByTestId('session-option-p3')).toBeFocused()

  // Navigate back to 3×3 OH and press Enter to switch.
  await page.waitForTimeout(900)
  await page.keyboard.type('3x3 oh', { delay: 30 })
  await expect(oh).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(trigger).toContainText('3×3 OH')

  // Space starts the timer again once the dropdown is closed.
  const timer = page.getByTestId('timer-surface')
  await expect(timer).toHaveAttribute('aria-label', /^Timer ready/, { timeout: 30_000 })
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
})

test('Analytics Sessions dropdown supports typeahead focus and scroll without toggling checkboxes', async ({
  page,
}) => {
  await seed(page)
  await page.getByRole('button', { name: 'Analytics', exact: true }).click()
  await page.getByTestId('analytics-event').click()
  await page.getByTestId('analytics-event-option-all').click()
  const trigger = page.getByTestId('analytics-sessions-trigger')
  await expect(trigger).toBeVisible()
  await trigger.click()

  const oh = page.getByTestId('analytics-session-option-3oh')
  await expect(oh).toBeChecked()
  await page.keyboard.type('3x3 o', { delay: 30 })
  await expect(oh).toBeFocused()
  await expect(oh).toBeInViewport()
  await expect(oh).toBeChecked()
})

test('Heat map scope Select supports typeahead with x matching × without instant selection', async ({
  page,
}) => {
  await seed(page)
  if (!(await page.getByTestId('tool-panel').isVisible())) {
    await page
      .getByTestId('current-tool-button')
      .or(page.getByTestId('cstimer-tools-toggle'))
      .click()
  }
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Heat Map', exact: true }).click()

  const scope = page.getByRole('combobox', { name: 'Heat map scope' })
  await scope.click()
  await page.keyboard.type('3x3 o', { delay: 30 })
  const option = page
    .getByRole('group', { name: 'Sessions' })
    .getByRole('option', { name: '3×3 OH' })
  await expect(option).toHaveAttribute('data-highlighted', '')
  await page.keyboard.press('Escape')
  await expect(scope).toContainText('Current session')
})
