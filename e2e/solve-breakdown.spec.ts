import { expect, test, type Page } from '@playwright/test'
import { readLiveSettings } from './liveRepository'

const NOW = Date.now()
const HOUR = 3_600_000
const OLD_SECTIONS = [
  'overview', 'progression', 'averages', 'personalBests', 'distribution',
  'consistency', 'subX', 'sessions', 'activity', 'advanced',
]

/** Newest first. F2L varies the most, and OLL is slower in the latest half. */
const solves = Array.from({ length: 40 }, (_, index) => {
  const splits = [2_000, 8_000 + (index % 4) * 1_000]
  splits.push(splits[1]! + (index < 20 ? 3_000 : 2_000))
  return {
    id: `s${index}`, event: '333', rawMs: splits[2]! + 2_000, penalty: 'none', scramble: 'R U', comment: '',
    createdAt: NOW - index * HOUR, phaseSplitsMs: splits,
  }
})

async function openBreakdown(page: Page) {
  await page.addInitScript(({ solves, sections, now }) => {
    if (sessionStorage.getItem('breakdown-seeded')) return
    sessionStorage.setItem('breakdown-seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 9, activeSessionId: 'steps', sessions: [{
        id: 'steps', name: 'Steps', event: '333', kind: 'phased', phases: ['Cross', 'F2L', 'OLL', 'PLL'],
        createdAt: now, updatedAt: now, solves,
      }, {
        id: 'long', name: 'Long', event: '333', kind: 'phased',
        phases: Array.from({ length: 10 }, (_, step) => `Step number ${step + 1} here`),
        createdAt: now, updatedAt: now, solves: solves.slice(0, 1).map((solve) => ({
          ...solve, id: 'long', createdAt: 1, phaseSplitsMs: Array.from({ length: 9 }, (_, step) => (step + 1) * 1_000),
        })),
      }],
    }))
    // A layout saved before this analysis existed.
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 35, settings: {
        inspectionEnabled: false,
        analytics: { sections: sections.map((id) => ({ id, visible: true, wide: false })), subXTargetsMs: {} },
      },
    }))
  }, { solves, sections: OLD_SECTIONS, now: NOW })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.getByRole('navigation', { name: 'Main views' }).getByRole('button', { name: 'Analytics' }).click()
  const tab = page.getByTestId('analytics-analysis-tab-breakdown')
  const select = page.getByTestId('analytics-analysis-select')
  await expect(tab.or(select).filter({ visible: true })).toBeVisible()
  if (await tab.isVisible()) {
    await tab.click()
  } else {
    await select.click()
    await page.getByTestId('analytics-analysis-select-option-breakdown').click()
  }
  await expect(page.getByTestId('solve-breakdown')).toBeVisible()
}

test('breaks phased solves into steps, after a layout saved without it', async ({ page }) => {
  await openBreakdown(page)
  const tabs = page.getByRole('tab')
  await expect(tabs).toHaveCount(OLD_SECTIONS.length)
  await expect(tabs.last()).toHaveText('Solve breakdown')

  const advice = page.getByTestId('solve-breakdown-practice')
  await expect(advice).toContainText('Practice F2L')
  await expect(advice).toContainText('0.75 s')
  await expect(advice.getByRole('button', { name: 'Open Training' })).toBeVisible()
  await expect(advice).toContainText('OLL got slower: 3.00 on average, up from 2.00.')
  await expect(page.getByRole('row', { name: /^OLL/ })).toContainText('+1.00')

  const chart = page.getByTestId('solve-breakdown-chart').getByRole('group', { name: /^Mean of 12 solves/ })
  await chart.focus()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('solve-phases')).toHaveText('Cross2.00F2L6.00OLL3.00PLL2.00')
  await page.getByRole('button', { name: 'Close solve details' }).click()

  // Hiding it is saved like any other analysis.
  await page.getByTestId('analytics-customize-toggle').click()
  await page.getByRole('checkbox', { name: 'Solve breakdown' }).click()
  await page.getByTestId('analytics-customize-toggle').click()
  await expect(tabs).toHaveCount(OLD_SECTIONS.length - 1)
  await expect.poll(async () => {
    const saved = await readLiveSettings(page) as { settings: { analytics: { sections: unknown[] } } } | null
    return saved?.settings.analytics.sections.at(-1)
  }).toMatchObject({ id: 'breakdown', visible: false })
})

for (const width of [320, 390, 820]) {
  test(`fits a ${width}px wide screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await openBreakdown(page)
    const overflow = () => page.evaluate(() => [document.documentElement, ...document.querySelectorAll(
      '.solve-breakdown, .solve-breakdown .analytics-table-wrap, .solve-breakdown-bars',
    )].map((element) => element.scrollWidth - element.clientWidth))
    expect(await overflow()).toEqual([0, 0, 0, 0])
    const row = page.getByRole('row', { name: /^F2L/ })
    await row.scrollIntoViewIfNeeded()
    await expect(row).toBeInViewport()

    // Ten long names are cut short in the menu and wrap in the table.
    await page.getByTestId('solve-breakdown-steps').click()
    await page.getByRole('option', { name: /^Step number 1 here/ }).click()
    await expect(page.getByRole('row', { name: /^Step number 10 here/ })).toBeAttached()
    expect(await overflow()).toEqual([0, 0, 0, 0])
  })
}
