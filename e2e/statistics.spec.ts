import { expect, test, type Page } from '@playwright/test'
import { SETTINGS_STORAGE_VERSION } from '../src/lib/storage'
import {
  metricLayout,
  selectSession,
  type MetricLayout,
  showPhonePane,
} from './interactions'
import { readLiveRepository, readLiveSettings, remigrateFromLocalStorage } from './liveRepository'

const NOW = Date.now()

interface SeedSolve {
  id: string
  event: '333' | '222'
  rawMs: number
  penalty: 'none' | '+2' | 'dnf'
  scramble: string
  comment: string
  createdAt: number
}

function solve(
  id: string,
  event: '333' | '222',
  rawMs: number,
  offset: number,
  penalty: SeedSolve['penalty'] = 'none',
): SeedSolve {
  return {
    id,
    event,
    rawMs,
    penalty,
    scramble: "R U R' U' F2 L D B2",
    comment: '',
    createdAt: NOW + offset,
  }
}

const sessions = {
  version: 6,
  activeSessionId: 'stats-a',
  sessions: [
    {
      id: 'stats-a',
      name: 'Three by three',
      event: '333',
      createdAt: NOW - 90_000,
      updatedAt: NOW,
      solves: [
        solve('a1', '333', 12_000, -1_000),
        solve('a2', '333', 13_000, -2_000),
        solve('a3', '333', 14_000, -3_000),
        solve('a4', '333', 20_000, -4_000),
        solve('a5', '333', 15_000, -5_000),
        solve('a6', '333', 16_000, -6_000),
        solve('a7', '333', 17_000, -7_000),
        solve('a8', '333', 18_000, -8_000),
        solve('a9', '333', 19_000, -9_000),
        solve('a10', '333', 21_000, -10_000),
        solve('a11', '333', 22_000, -11_000),
        solve('a12', '333', 23_000, -12_000),
      ],
    },
    {
      id: 'stats-b',
      name: 'Two by two',
      event: '222',
      createdAt: NOW - 80_000,
      updatedAt: NOW,
      solves: [
        solve('b1', '222', 4_000, -1_000),
        solve('b2', '222', 4_100, -2_000),
        solve('b3', '222', 4_200, -3_000),
        solve('b4', '222', 4_300, -4_000),
        solve('b5', '222', 4_400, -5_000),
        solve('b6', '222', 4_500, -6_000),
      ],
    },
  ],
}

async function seed(page: Page, settings?: Record<string, unknown>, saved = sessions) {
  await page.addInitScript(
    ({ payload, storedSettings }) => {
      if (sessionStorage.getItem('cubelab-statistics-seeded')) return
      sessionStorage.setItem('cubelab-statistics-seeded', '1')
      localStorage.setItem('cubelab:sessions:v1', JSON.stringify(payload))
      if (storedSettings) {
        localStorage.setItem(
          'cubelab:settings:v1',
          JSON.stringify({ version: 11, settings: storedSettings }),
        )
      } else {
        // Saved before new users got the table and more statistics, so it shows cards.
        localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 39, settings: { inspectionEnabled: true } }))
      }
    },
    { payload: saved, storedSettings: settings },
  )
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function openSettings(page: Page) {
  await page.getByTestId('settings-button').click()
  return page.getByRole('dialog', { name: 'Settings' })
}

async function enableMetrics(
  page: Page,
  metrics: ReadonlyArray<'current' | 'best' | 'target' | 'bpa' | 'wpa'>,
) {
  const settings = await openSettings(page)
  await page.getByTestId('settings-category-statistics').click()
  for (const key of ['current', 'best', 'target', 'bpa', 'wpa'] as const) {
    const checkbox = settings.getByTestId(`stat-metric-${key}`)
    if (metrics.includes(key)) await checkbox.check()
    else await checkbox.uncheck()
  }
  await settings.getByTestId('settings-done').click()
}

const allMetrics = ['current', 'best', 'target', 'bpa', 'wpa'] as const

type MetricKey = 'current' | 'best' | 'target' | 'bpa' | 'wpa'

function expectMetricGroups(
  layout: MetricLayout,
  expectedLabels: readonly string[],
) {
  expect(layout.hasSecondary).toBe(expectedLabels.length > 0)
  expect(layout.metrics.map((metric) => metric.label)).toEqual(expectedLabels)
  expect(layout.overflow).toBe(false)
  if (expectedLabels.length === 0) return

  expect(layout.lineCount).toBe(1)
  for (const metric of layout.metrics) {
    // The label and value are one inline group with only the CSS gap between
    // them; the parent distributes complete groups, not text fragments.
    expect(metric.gap).toBeGreaterThanOrEqual(3)
    expect(metric.gap).toBeLessThanOrEqual(7)
    expect(metric.sameLine).toBe(true)
    expect(metric.contained).toBe(true)
  }
  expect(layout.metrics[0]!.group.left).toBeLessThan(layout.parent.left + 1.5)
  if (expectedLabels.length > 1) {
    const last = layout.metrics.at(-1)!
    expect(last.group.right).toBeGreaterThan(layout.parent.right - 1.5)
    for (let index = 1; index < layout.metrics.length; index += 1) {
      expect(layout.metrics[index]!.group.left).toBeGreaterThan(
        layout.metrics[index - 1]!.group.right + 8,
      )
    }
  }
}

test.describe('statistics panel', () => {
  test('stays between Sessions and Solves and shows Current and Best without expansion', async ({
    page,
  }) => {
    await seed(page)
    const sessionBox = await page.locator('.session-panel').boundingBox()
    const statsBox = await page.locator('.stats-panel').boundingBox()
    const historyBox = await page.locator('.history-panel').boundingBox()
    expect(sessionBox).not.toBeNull()
    expect(statsBox).not.toBeNull()
    expect(historyBox).not.toBeNull()
    expect(statsBox!.y).toBeGreaterThan(sessionBox!.y)
    expect(historyBox!.y).toBeGreaterThan(statsBox!.y)
    await expect(page.getByTestId('stats-solves-divider')).toBeVisible()

    for (const key of ['single', 'mo3', 'ao5', 'ao12']) {
      await expect(page.getByTestId(`stat-row-${key}`)).toBeVisible()
      await expect(page.getByTestId(`current-${key}`)).toBeVisible()
      await expect(page.getByTestId(`best-${key}`)).toBeVisible()
    }
    await expect(page.getByTestId('current-ao5')).toHaveText('14.00')
    await expect(page.getByTestId('best-ao5')).toHaveText('14.00')

    // The optional metrics are not in these saved settings.
    await expect(page.getByTestId('target-ao5')).toHaveCount(0)
    await expect(page.getByTestId('bpa-ao5')).toHaveCount(0)
    await expect(page.getByTestId('wpa-ao5')).toHaveCount(0)
    await expect(page.locator('.stat-chevron')).toHaveCount(0)
    await expect(page.getByTestId('stat-row-ao5')).not.toHaveAttribute(
      'aria-expanded',
      /.*/,
    )
    await expect(page.getByTestId('stat-target-ao5')).toHaveCount(0)
    await expect(page.locator('.stats-panel [role="menu"]')).toHaveCount(0)
  })

  test('enables all metrics inline, calculates the PB target and persists visibility', async ({
    page,
  }) => {
    await seed(page)
    await enableMetrics(page, allMetrics)

    await expect(page.getByTestId('current-ao5')).toHaveText('14.00')
    await expect(page.getByTestId('best-ao5')).toHaveText('14.00')
    await expect(page.getByTestId('bpa-ao5')).toHaveText('13.00')
    await expect(page.getByTestId('wpa-ao5')).toHaveText('15.67')
    // Strictly faster than the 14.00 ao5 PB; 14.99 would tie it.
    await expect(page.getByTestId('target-ao5')).toHaveText('14.98')
    await expect(page.getByTestId('target-ao5')).toHaveAttribute(
      'aria-label',
      /Maximum next result for a new ao5 best/,
    )
    await expect(page.getByTestId('target-single')).toHaveText('11.99')
    await expect(page.getByTestId('bpa-single')).toHaveCount(0)
    await expect(page.getByTestId('wpa-single')).toHaveCount(0)
    await expect(page.getByTestId('wpa-mo3')).toHaveCount(0)
    await expect(page.getByTestId('bpa-mo3')).toBeVisible()

    await expect
      .poll(async () => {
        const parsed = await readLiveSettings(page)
        return {
          version: parsed?.version ?? null,
          metrics: parsed?.settings.statMetricVisibility ?? null,
        }
      })
      .toEqual({
        version: SETTINGS_STORAGE_VERSION,
        metrics: {
          current: true,
          best: true,
          target: true,
          bpa: true,
          wpa: true,
        },
      })

    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('target-ao5')).toHaveText('14.98')
    await expect(page.getByTestId('bpa-ao5')).toHaveText('13.00')
    await expect(page.getByTestId('wpa-ao5')).toHaveText('15.67')
  })

  test('keeps metric labels with their values across every visibility combination', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 })
    await seed(page)
    const combos: Array<{ metrics: MetricKey[]; labels: string[] }> = [
      { metrics: ['current', 'best', 'target'], labels: ['Target'] },
      { metrics: ['current', 'best', 'bpa'], labels: ['BPA'] },
      { metrics: ['current', 'best', 'wpa'], labels: ['WPA'] },
      {
        metrics: ['current', 'best', 'bpa', 'target'],
        labels: ['BPA', 'Target'],
      },
      {
        metrics: ['current', 'best', 'bpa', 'wpa', 'target'],
        labels: ['BPA', 'WPA', 'Target'],
      },
      { metrics: [], labels: [] },
    ]

    for (const combo of combos) {
      await enableMetrics(page, combo.metrics)
      const layout = await metricLayout(page, 'stat-row-ao5')
      expectMetricGroups(layout, combo.labels)
      expect(layout.rowLabel.fontSize).toBeGreaterThanOrEqual(13.5)
      expect(layout.rowLabel.fontWeight).toBeGreaterThanOrEqual(600)
      if (combo.metrics.includes('current')) {
        const current = await page.getByTestId('current-ao5').boundingBox()
        expect(current).not.toBeNull()
        expect(layout.rowLabel.right).toBeLessThanOrEqual(current!.x + 1)
      }
    }
  })

  test('updates Current, Best and Target after penalties and deletions', async ({
    page,
  }) => {
    await seed(page)
    await enableMetrics(page, ['current', 'best', 'target'])
    await expect(page.getByTestId('current-ao5')).toHaveText('14.00')
    await expect(page.getByTestId('best-ao5')).toHaveText('14.00')
    const initialTarget = await page.getByTestId('target-ao5').textContent()

    const first = page.locator('[data-testid="history-row"]').first()
    await first.getByTestId('solve-plus-two').click()
    await expect(page.getByTestId('current-ao5')).toHaveText('14.33')
    await expect(page.getByTestId('best-ao5')).toHaveText('14.33')
    await expect(page.getByTestId('target-ao5')).not.toHaveText(initialTarget!)

    await first.getByTestId('solve-dnf').click()
    await expect(page.getByTestId('current-ao5')).toHaveText('16.33')

    await first.getByTestId('history-main').click()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    await menu.getByRole('menuitem', { name: 'Delete solve' }).click()
    await expect(page.getByTestId('current-ao5')).toHaveText('15.00')
    await expect(page.getByTestId('best-ao5')).toHaveText('15.00')
    await expect(page.getByTestId('solve-count')).toHaveText('11')
    await expect(page.getByTestId('history-row').first()).toBeVisible()
  })

  test('keeps metric and average-row visibility independent per event', async ({
    page,
  }) => {
    await seed(page)
    await enableMetrics(page, ['best', 'target'])
    await expect(page.getByTestId('current-ao5')).toHaveCount(0)
    await expect(page.getByTestId('best-ao5')).toHaveText('14.00')
    await expect(page.getByTestId('target-ao5')).toHaveText('14.98')

    await selectSession(page, 'stats-b')
    await expect(page.getByTestId('best-ao5')).toHaveText('4.20')
    await expect(page.getByTestId('target-ao5')).toHaveText('4.28')

    const settings = await openSettings(page)
    await settings.getByTestId('stat-visible-ao5').uncheck()
    await settings.getByTestId('settings-done').click()
    await expect(page.getByTestId('stat-row-ao5')).toHaveCount(0)
    await expect(page.getByTestId('best-ao12')).toHaveCount(0)
    await expect(page.getByTestId('target-ao12')).toHaveCount(0)
  })

  test('shows first-average and N/A target states honestly', async ({ page }) => {
    await seed(page, {
      inspectionEnabled: false,
      statMetricVisibility: {
        current: true,
        best: true,
        target: true,
        bpa: false,
        wpa: false,
      },
    })
    await page.evaluate(() => {
      const key = 'cubelab:sessions:v1'
      const data = JSON.parse(localStorage.getItem(key)!)
      const session = data.sessions.find(
        (item: { id: string }) => item.id === data.activeSessionId,
      )
      session.solves = session.solves.slice(0, 4)
      localStorage.setItem(key, JSON.stringify(data))
    })
    await remigrateFromLocalStorage(page)
    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('target-ao5')).toHaveText('∞')

    await page.evaluate(() => {
      const key = 'cubelab:sessions:v1'
      const data = JSON.parse(localStorage.getItem(key)!)
      const session = data.sessions.find(
        (item: { id: string }) => item.id === data.activeSessionId,
      )
      session.solves = Array.from({ length: 5 }, (_, index) => ({
        id: `tie-${index}`,
        event: '333',
        rawMs: 10_000,
        penalty: 'none',
        scramble: "R U R'",
        comment: '',
        createdAt: Date.now() - index * 1000,
      }))
      localStorage.setItem(key, JSON.stringify(data))
    })
    await remigrateFromLocalStorage(page)
    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('target-ao5')).toHaveText('N/A')
  })

  test('ignores legacy editable targets without losing stored data', async ({
    page,
  }) => {
    await seed(page, {
      inspectionEnabled: false,
      statMetricVisibility: {
        current: true,
        best: true,
        target: true,
        bpa: false,
        wpa: false,
      },
      statTargetsMs: { '333': { ao5: 9_000 } },
    })
    await expect(page.getByTestId('target-ao5')).toHaveText('14.98')
    await expect(page.getByTestId('stat-target-ao5')).toHaveCount(0)
    await expect
      .poll(async () => (await readLiveSettings(page))?.settings.statTargetsMs ?? null)
      .toEqual({ '333': { ao5: 9_000 } })
  })

  test('keeps the divider and Solves usable with every metric enabled', async ({
    page,
  }) => {
    await seed(page)
    await enableMetrics(page, allMetrics)
    const divider = page.getByTestId('stats-solves-divider')
    const before = await divider.boundingBox()
    expect(before).not.toBeNull()
    const handle = before!
    await page.mouse.move(
      handle.x + handle.width / 2,
      handle.y + handle.height / 2,
    )
    await page.mouse.down()
    await page.mouse.move(
      handle.x + handle.width / 2,
      handle.y + handle.height / 2 + 60,
      { steps: 6 },
    )
    await page.mouse.up()
    const after = await divider.boundingBox()
    expect(after).not.toBeNull()
    expect(after!.y).toBeGreaterThan(handle.y + 30)
    await expect(page.getByTestId('target-ao5')).toBeVisible()
    await expect(page.getByTestId('bpa-ao5')).toBeVisible()
    await expect(page.getByTestId('wpa-ao5')).toBeVisible()
    await expect(page.getByTestId('history-row').first()).toBeVisible()
    await expect(page.locator('.history-panel')).toBeVisible()
  })
})

test('wraps complete metric groups for long values without separating labels and values', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 900 })
  await seed(page)
  await enableMetrics(page, allMetrics)
  const live = await readLiveRepository(page)
  const sessions = live.sessions
  const settings = live.settings
  if (!sessions || !settings) throw new Error('Live repository was not readable')
  const session = sessions.sessions.find((item) => item.id === sessions.activeSessionId)
  if (!session) throw new Error('Active session was not readable')
  session.solves = Array.from({ length: 9998 }, (_, index) => ({
    id: `long-${index}`,
    event: '333',
    rawMs: 6_000_000 + ((index * 733) % 50_000),
    penalty: 'none',
    scramble: "R U R' U' F2 L D B2",
    comment: '',
    createdAt: Date.now() - index * 1000,
  }))
  settings.settings.customAverages = [
    { id: 'long-custom', size: 9999, visible: true },
  ]
  await page.evaluate(({ sessions, settings }) => {
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify(sessions))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify(settings))
  }, { sessions, settings })
  await remigrateFromLocalStorage(page)
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => document.fonts.ready)

  for (const viewport of [
    { width: 1366, height: 900 },
    { width: 1024, height: 900 },
    { width: 390, height: 844 },
    { width: 320, height: 844 },
  ]) {
    await page.setViewportSize(viewport)
    await showPhonePane(page, 'solves')
    await expect(page.getByTestId('stat-row-ao5')).toBeAttached()
    const layout = await metricLayout(page, 'stat-row-ao5')
    expect(layout.metrics.map((metric) => metric.label)).toEqual([
      'BPA',
      'WPA',
      'Target',
    ])
    expect(layout.overflow).toBe(false)
    for (const metric of layout.metrics) {
      expect(metric.gap).toBeGreaterThanOrEqual(3)
      expect(metric.gap).toBeLessThanOrEqual(7)
      expect(metric.sameLine).toBe(true)
      expect(metric.contained).toBe(true)
    }
    // The long values wrap at the narrow desktop sidebar and stay complete.
    // ao5's short N/A target can still fit one line in Firefox and WebKit.
    if (viewport.width === 1024) {
      const long = await metricLayout(page, 'stat-row-ao12')
      expect(long.lineCount).toBeGreaterThan(1)
      expect(long.overflow).toBe(false)
      for (const metric of long.metrics) expect(metric.sameLine && metric.contained).toBe(true)
    }
    const minimumLabelSize = viewport.width <= 900 ? 12.5 : 13.5
    expect(layout.rowLabel.fontSize).toBeGreaterThanOrEqual(minimumLabelSize)
    expect(layout.rowLabel.fontWeight).toBeGreaterThanOrEqual(600)

    const custom = await metricLayout(page, 'stat-row-custom:long-custom')
    expect(custom.rowLabel.text).toBe('ao9999')
    expect(custom.overflow).toBe(false)
    const customCurrent = await page
      .getByTestId('current-ao9999')
      .boundingBox()
    expect(customCurrent).not.toBeNull()
    expect(custom.rowLabel.right).toBeLessThanOrEqual(customCurrent!.x + 1)
  }
})

test.describe('statistics responsive layout', () => {
  test('remains usable at 390 px and 320 px without horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await seed(page)
    await enableMetrics(page, allMetrics)
    await showPhonePane(page, 'solves')
    const width390 = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      panel: document.querySelector('.stats-panel')!.scrollWidth,
      panelClient: document.querySelector('.stats-panel')!.clientWidth,
    }))
    expect(width390.document).toBeLessThanOrEqual(width390.viewport + 1)
    expect(width390.panel).toBeLessThanOrEqual(width390.panelClient + 1)
    await expect(page.getByTestId('stat-row-ao5')).toBeVisible()
    await expect(page.getByTestId('target-ao5')).toBeVisible()

    await page.setViewportSize({ width: 320, height: 844 })
    await expect(page.getByTestId('stat-row-ao5')).toBeVisible()
    await expect(page.getByTestId('target-ao5')).toBeVisible()
    const width320 = await page.evaluate(() => ({
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      panel: document.querySelector('.stats-panel')!.scrollWidth,
      panelClient: document.querySelector('.stats-panel')!.clientWidth,
    }))
    expect(width320.document).toBeLessThanOrEqual(width320.viewport + 1)
    expect(width320.panel).toBeLessThanOrEqual(width320.panelClient + 1)
  })

  test('uses readable target colors in light and dark themes', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 })
    await seed(page)
    await enableMetrics(page, ['current', 'best', 'target'])
    const target = page.getByTestId('target-ao5')
    const light = await target.evaluate((node) => getComputedStyle(node).color)
    await page.getByTestId('settings-button').click()
    const settings = page.getByRole('dialog', { name: 'Settings' })
    await page.getByTestId('settings-category-appearance').click()
    await settings.getByTestId('theme-setting').click()
    await page.getByRole('option', { name: 'Dark' }).click()
    await settings.getByTestId('settings-done').click()
    const dark = await target.evaluate((node) => getComputedStyle(node).color)
    expect(light).not.toBe(dark)
    await expect(target).toBeVisible()
  })
})

async function toggleTable(page: Page, enabled: boolean) {
  const dialog = await openSettings(page)
  await page.getByTestId('settings-category-statistics').click()
  await dialog.getByLabel('csTimer statistics table').setChecked(enabled)
  await dialog.getByTestId('settings-done').click()
}

test('csTimer table shares metric choices with cards across reloads', async ({ page }) => {
  await seed(page)
  const table = page.getByRole('table', { name: 'Session statistics' })
  await expect(table).toHaveCount(0)
  await enableMetrics(page, allMetrics)
  const wpa = page.getByTestId('wpa-ao5')
  const value = await wpa.innerText()
  await toggleTable(page, true)
  await expect(table).toBeVisible()
  const divider = page.getByTestId('stats-solves-divider')
  await divider.press('Home')
  const compact = (await table.boundingBox())!.height
  await divider.press('End')
  await expect.poll(async () => (await table.boundingBox())!.height).toBeGreaterThan(compact + 50)
  await divider.press('Enter')
  await page.reload()
  await expect(table.getByTestId('wpa-ao5')).toHaveText(value)
  // The table is desktop only. 901 px is the narrowest width that shows it.
  await page.setViewportSize({ width: 901, height: 720 })
  await expect(table).toBeVisible()
  expect(await table.evaluate(node => node.scrollWidth <= node.parentElement!.clientWidth)).toBe(true)
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.getByTestId('phone-nav')).toBeVisible()
  await showPhonePane(page, 'solves')
  await expect(table).toHaveCount(0)
  await expect(wpa).toHaveText(value)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await enableMetrics(page, ['current', 'bpa'])
  await expect(wpa).toHaveCount(0)
  await expect(page.getByTestId('bpa-ao5')).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 720 })
  await expect(table.getByRole('columnheader')).toHaveText(['', 'current', 'BPA'])
  await toggleTable(page, false)
  await expect(table).toHaveCount(0)
  await expect(wpa).toHaveCount(0)
  await expect(page.getByTestId('bpa-ao5')).toBeVisible()
})

test('csTimer table opens the solves behind current and best values', async ({ page }) => {
  await seed(page)
  await enableMetrics(page, allMetrics)
  await toggleTable(page, true)
  const table = page.getByRole('table', { name: 'Session statistics' })
  // Only current and best open; ao12 has both, and the time row is a single.
  await expect(table.getByTestId('stat-row-ao5').getByRole('button')).toHaveCount(2)
  for (const id of ['target-ao5', 'bpa-ao5', 'wpa-ao5']) {
    await expect(table.getByTestId(id).getByRole('button')).toHaveCount(0)
  }

  const average = table.getByRole('button', { name: /^Current ao5 / })
  await average.click()
  const dialog = page.getByRole('dialog', { name: 'ao5 · Solves #8–12' })
  const report = dialog.getByRole('textbox')
  // The window opens calm: nothing selected and no focus outline.
  const title = dialog.getByRole('heading')
  await expect(title).toBeFocused()
  expect(await title.evaluate(node => getComputedStyle(node).outlineStyle)).toBe('none')
  await expect(report).toHaveValue(/^ao5 .*#8 .*\(20\.00\).*#12 +\(12\.00\)/s)
  const selected = () => report.evaluate((node: HTMLTextAreaElement) => node.selectionEnd - node.selectionStart)
  expect(await selected()).toBe(0)
  await report.click()
  expect(await selected()).toBe(0)
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Export CSV' }).click()
  expect((await download).suggestedFilename()).toMatch(/\.csv$/)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(average).toBeFocused()

  await table.getByRole('button', { name: /^Best mo3 / }).click()
  await expect(page.getByRole('dialog', { name: 'mo3 · Solves #10–12' }).getByRole('textbox')).toHaveValue(/^mo3 +13\.00/)
  await page.keyboard.press('Escape')
  await table.getByRole('button', { name: /^Best single / }).click()
  await expect(page.getByRole('dialog', { name: 'Solve #12' }).getByRole('textbox')).toHaveValue(/^Single\n\n#12 +12\.00/)
  await page.getByRole('button', { name: 'OK', exact: true }).click()

  // A clicked value must not keep Space from the timer.
  await page.keyboard.press('Space')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('csTimer columns follow dragged headers, cancel on Escape and persist only on drop', async ({ page }) => {
  await seed(page)
  await enableMetrics(page, allMetrics)
  await toggleTable(page, true)
  const table = page.getByRole('table', { name: 'Session statistics' })
  const headers = table.getByRole('columnheader')
  const initial = ['', 'current', 'best', 'target', 'BPA', 'WPA']
  const reordered = ['', 'WPA', 'current', 'best', 'target', 'BPA']
  await expect(headers).toHaveText(initial)
  await expect(page.getByRole('button', { name: 'Reorder columns' })).toHaveCount(0)
  const panel = page.getByRole('region', { name: 'Statistics', exact: true })
  const before = (await panel.boundingBox())!
  const settings = await openSettings(page)
  await settings.getByTestId('settings-category-statistics').click()
  await settings.getByRole('button', { name: 'Reorder columns' }).click()
  await expect(settings).toBeHidden()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const done = panel.getByRole('button', { name: 'Done reordering columns' })
  await expect(done).toBeFocused()
  expect(await panel.boundingBox()).toMatchObject({ x: before.x, y: before.y, width: before.width })
  await expect(panel.getByRole('table')).toBeVisible()
  await page.keyboard.press('Space')
  await page.mouse.click(15, 15)
  await expect(done).toBeVisible()
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
  await page.getByTestId('settings-button').focus()
  await expect(page.getByTestId('settings-button')).not.toBeFocused()
  const wpa = table.getByRole('columnheader', { name: 'WPA' })
  const current = table.getByRole('columnheader', { name: 'current' })
  await page.keyboard.press('ArrowRight')
  await expect(headers).toHaveText(initial)
  await page.keyboard.press('ArrowLeft')
  await expect(headers).toHaveText(initial)
  const target = (await current.boundingBox())!
  await wpa.hover()
  await page.mouse.down()
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2)
  await expect(headers).toHaveText(reordered)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(done).toBeVisible()
  await expect(headers).toHaveText(initial)
  await wpa.hover()
  await page.mouse.down()
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 })
  await page.mouse.up()
  await expect(headers).toHaveText(reordered)
  await page.getByRole('button', { name: 'Done reordering columns' }).click()
  await expect(done).toBeHidden()
  await expect(page.getByTestId('settings-button')).toBeFocused()
  await current.dragTo(wpa)
  await expect(headers).toHaveText(reordered)
  await page.reload()
  await expect(headers).toHaveText(reordered)
  await expect(table.getByTestId('stat-row-ao5').locator('td').first()).toHaveAttribute('data-testid', 'wpa-ao5')
  await expect(table.getByTestId('stat-row-single').locator('td').first()).toHaveText('—')
})

/** Cells whose text takes more than one line, and how far the table sticks out of its panel. */
function brokenText(page: Page) {
  return page.locator('.stats-scroll .stats-table').evaluate(table => {
    const split: string[] = []
    const texts = document.createTreeWalker(table, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const range = document.createRange()
      range.selectNodeContents(texts.currentNode)
      if (range.getClientRects().length > 1) split.push(range.toString())
    }
    return { split, overflow: Math.max(0, table.scrollWidth - table.parentElement!.clientWidth) }
  })
}

const whole = { split: [], overflow: 0 }

for (const [length, minutes] of [['usual', 1], ['very long', 166]] as const) {
  test(`csTimer table keeps ${length} times on one line at every panel width`, async ({ page }) => {
    await page.setViewportSize({ width: 901, height: 800 })
    const saved = structuredClone(sessions)
    for (const entry of saved.sessions[0]!.solves) entry.rawMs += minutes * 60_000 + 30_530
    await seed(page, undefined, saved)
    await enableMetrics(page, allMetrics)
    await toggleTable(page, true)
    await expect(page.getByTestId('current-single')).toHaveText(new RegExp(`^${minutes}:4`))
    const handle = page.getByRole('separator', { name: 'Resize Sessions, Statistics and Solves' })
    const fontSize = () => page.getByTestId('current-ao5')
      .evaluate(node => Number.parseFloat(getComputedStyle(node).fontSize))

    for (const width of [901, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      for (const key of ['Enter', 'End', 'Home']) {
        await handle.press(key)
        expect(await brokenText(page), `${width} px, ${key}`).toEqual(whole)
      }
    }
    // Text shrinks no further than the narrowest panel needs.
    expect(await fontSize()).toBeGreaterThan(minutes > 99 ? 7 : 9.5)

    // The text is held at its starting size during a drag, except where that would not fit.
    await handle.press('End')
    const box = (await handle.boundingBox())!
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width / 2, y)
    await page.mouse.down()
    for (const x of [400, 300, 200, 420]) {
      await page.mouse.move(x, y)
      expect(await brokenText(page), `dragged to ${x}`).toEqual(whole)
    }
    await page.mouse.move(200, y)
    await page.mouse.up()
    await expect(handle).toHaveAttribute('aria-valuenow', '256')
    expect(await brokenText(page)).toEqual(whole)

    const settings = await openSettings(page)
    await settings.getByTestId('settings-category-statistics').click()
    await settings.getByRole('button', { name: 'Reorder columns' }).click()
    await expect(page.getByRole('button', { name: 'Done reordering columns' })).toBeVisible()
    expect(await brokenText(page), 'column editor').toEqual(whole)
  })
}


test('reordering from Analytics opens the actual Timer panel with no solves, and is not offered on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByTestId('analytics-nav').click()
  const settings = await openSettings(page)
  await settings.getByTestId('settings-category-statistics').click()
  const tableSwitch = settings.getByLabel('csTimer statistics table')
  await tableSwitch.check()
  await expect(tableSwitch).toBeChecked()
  const reorder = settings.getByRole('button', { name: 'Reorder columns' })
  await expect(reorder).toHaveCount(0)
  // 900 px is the widest phone layout, where the table is still replaced by cards.
  await page.setViewportSize({ width: 900, height: 800 })
  await expect(reorder).toHaveCount(0)

  await page.setViewportSize({ width: 901, height: 800 })
  await reorder.click()
  const panel = page.getByRole('region', { name: 'Statistics', exact: true })
  const done = panel.getByRole('button', { name: 'Done reordering columns' })
  await expect(panel.getByRole('columnheader', { name: 'current' })).toBeInViewport()
  await expect(done).toBeInViewport()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(done).toHaveCount(0)
  await expect(page.getByTestId('settings-button')).toBeFocused()
})
