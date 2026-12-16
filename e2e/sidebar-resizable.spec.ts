import { test, expect, type Page } from '@playwright/test'
import { chooseTestOption, metricLayout } from './interactions'
import { readLiveSessions, readLiveSettings, remigrateFromLocalStorage } from './liveRepository'

// Also run against Vite to exercise development Strict Mode, not just production.
if (process.env.CUBELAB_TEST_URL) test.use({ baseURL: process.env.CUBELAB_TEST_URL })

async function openWithHistory(page: Page, count = 12) {
  await page.addInitScript(length => {
    if (sessionStorage.getItem('sidebar-seeded')) return
    sessionStorage.setItem('sidebar-seeded', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'sidebar', sessions: [{
        id: 'sidebar', name: 'Practice', event: '333', createdAt: now - length * 1000, updatedAt: now,
        solves: Array.from({ length }, (_, index) => ({
          id: 'sidebar-' + index, event: '333', rawMs: 10000 + index, penalty: 'none',
          scramble: 'R U F2', comment: '', createdAt: now - index * 1000,
        })),
      }],
    }))
  }, count)
  await page.goto('/')
}

async function openSettings(page: Page) {
  await page.getByTestId('settings-button').click()
  return page.getByRole('dialog', { name: 'Settings' })
}

async function enableAllStats(page: Page) {
  const settings = await openSettings(page)
  await page.getByTestId('settings-category-statistics').click()
  await page.getByRole('button', { name: 'Customize statistics panel' }).click()
  const boxes = settings.locator('[data-testid^="stat-visible-"]')
  for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).check()
  await settings.getByTestId('settings-done').click()
  await page.evaluate(() => document.fonts.ready)
}

async function setMetrics(
  page: Page,
  metrics: ReadonlyArray<'current' | 'best' | 'target' | 'bpa' | 'wpa'>,
) {
  const settings = await openSettings(page)
  await page.getByTestId('settings-category-statistics').click()
  await page.getByRole('button', { name: 'Customize statistics panel' }).click()
  for (const key of ['current', 'best', 'target', 'bpa', 'wpa'] as const) {
    const checkbox = settings.getByTestId(`stat-metric-${key}`)
    if (metrics.includes(key)) await checkbox.check()
    else await checkbox.uncheck()
  }
  await settings.getByTestId('settings-done').click()
}

async function statsGeometry(page: Page) {
  return page.locator('.stats-panel').evaluate((panel) => {
    const scroll = panel.querySelector<HTMLElement>('.stats-scroll')!
    const measure = panel.querySelector<HTMLElement>('.stats-panel-measure')!
    const rows = [
      ...scroll.querySelectorAll<HTMLElement>('[data-testid^="stat-row-"]'),
    ]
    const panelRect = panel.getBoundingClientRect()
    const scrollRect = scroll.getBoundingClientRect()
    const measureHeight = measure.getBoundingClientRect().height
      + scroll.querySelector('.panel-heading')!.getBoundingClientRect().height
      + scroll.querySelector('.stats-footer')!.getBoundingClientRect().height
    const failures: string[] = []
    const epsilon = 1.5
    if (panelRect.height < measureHeight - epsilon) {
      failures.push('statistics below compact height')
    }
    if (scrollRect.bottom > panelRect.bottom + epsilon) failures.push('statistics clipped')
    if (scroll.scrollWidth > scroll.clientWidth + epsilon) {
      failures.push('statistics overflow horizontally')
    }
    const canFit = panelRect.height + epsilon >= measureHeight
    if (canFit) {
      if (scroll.scrollHeight > scroll.clientHeight + epsilon) {
        failures.push('statistics scroll despite enough panel height')
      }
      for (const [index, row] of rows.entries()) {
        const rect = row.getBoundingClientRect()
        if (rect.top < scrollRect.top - epsilon) {
          failures.push(`row ${index} above visible area`)
        }
        if (rect.bottom > scrollRect.bottom + epsilon) {
          failures.push(`row ${index} below visible area`)
        }
      }
    }
    return {
      failures,
      count: rows.length,
      panelHeight: panelRect.height,
      measureHeight,
      scrollHeight: scroll.scrollHeight,
      clientHeight: scroll.clientHeight,
      scrollWidth: scroll.scrollWidth,
      clientWidth: scroll.clientWidth,
      canFit,
    }
  })
}

async function dragPanelToHeight(page: Page, height: number) {
  const divider = page.getByTestId('stats-solves-divider')
  const handle = (await divider.boundingBox())!
  const panel = (await page.locator('.stats-panel').boundingBox())!
  const x = handle.x + handle.width / 2
  const y = handle.y + handle.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x, y + height - panel.height, { steps: 8 })
  await page.mouse.up()
}

async function expectEveryRowMounted(page: Page, count: number) {
  await expect(page.locator('.stats-scroll [data-testid^="stat-row-"]')).toHaveCount(
    count,
  )
}

async function expectMinimumFit(page: Page) {
  await expect
    .poll(async () => {
      const geometry = await statsGeometry(page)
      return {
        failures: geometry.failures,
        atOrAboveMinimum:
          geometry.panelHeight + 2 >= geometry.measureHeight,
      }
    })
    .toEqual({ failures: [], atOrAboveMinimum: true })
}

test.describe('resizable statistics panel', () => {
  test('clamps at the content-aware minimum and maximum without hiding rows', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 })
    await openWithHistory(page)
    await expectEveryRowMounted(page, 4)
    const initial = await statsGeometry(page)

    // Dragging upward stops when all four rows reach their compact content
    // height, not at a fixed pixel value.
    await dragPanelToHeight(page, 20)
    await expectMinimumFit(page)
    const atMinimum = await statsGeometry(page)
    expect(atMinimum.panelHeight).toBeGreaterThanOrEqual(
      atMinimum.measureHeight - 2,
    )
    expect(atMinimum.panelHeight).toBeLessThanOrEqual(
      atMinimum.measureHeight + 2,
    )
    expect(atMinimum.count).toBe(4)
    expect(atMinimum.canFit).toBe(true)
    await expectEveryRowMounted(page, 4)

    // Dragging downward enlarges Statistics until Solves reaches its floor.
    const container = (await page.locator('.sidebar-split').boundingBox())!
    await dragPanelToHeight(page, container.height + 200)
    await expectMinimumFit(page)
    const atMaximum = await statsGeometry(page)
    expect(atMaximum.panelHeight).toBeGreaterThan(initial.panelHeight)
    expect(atMaximum.panelHeight).toBeLessThanOrEqual(container.height - 119)
    expect(atMaximum.failures).toEqual([])
    const history = page.locator('.history-panel')
    await expect(history).toBeVisible()
    expect((await history.boundingBox())!.height).toBeGreaterThanOrEqual(120)
    await expectEveryRowMounted(page, 4)
  })

  test('adapts to metric and average-row changes without removing averages', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 })
    await openWithHistory(page, 9999)
    await expectEveryRowMounted(page, 4)
    await dragPanelToHeight(page, 20)
    const base = await statsGeometry(page)

    await setMetrics(page, ['current', 'best', 'target', 'bpa', 'wpa'])
    await expect
      .poll(async () => (await statsGeometry(page)).measureHeight)
      .toBeGreaterThan(base.measureHeight)
    await expectEveryRowMounted(page, 4)
    const withMetrics = await statsGeometry(page)
    expect(withMetrics.panelHeight + 2).toBeGreaterThanOrEqual(
      withMetrics.measureHeight,
    )
    expect(withMetrics.failures).toEqual([])
    await expect(page.getByTestId('target-ao5')).toBeVisible()
    await expect(page.getByTestId('bpa-ao5')).toBeVisible()
    await expect(page.getByTestId('wpa-ao5')).toBeVisible()

    await setMetrics(page, ['current', 'best'])
    await expect
      .poll(async () => (await statsGeometry(page)).measureHeight)
      .toBeLessThan(withMetrics.measureHeight)
    await expectEveryRowMounted(page, 4)

    await enableAllStats(page)
    await expectEveryRowMounted(page, 11)
    const allRows = await statsGeometry(page)
    expect(allRows.failures).toEqual([])
    await expect(page.getByTestId('best-ao10000')).toBeAttached()

    const settings = await openSettings(page)
    if (!(await settings.getByTestId('stat-visible-ao1000').isVisible())) {
      await page.getByTestId('settings-category-statistics').click()
      await page.getByRole('button', { name: 'Customize statistics panel' }).click()
    }
    await settings.getByTestId('stat-visible-ao1000').uncheck()
    if (!(await settings.getByTestId('stat-visible-ao5000').isVisible())) {
      await page.getByTestId('settings-category-statistics').click()
      await page.getByRole('button', { name: 'Customize statistics panel' }).click()
    }
    await settings.getByTestId('stat-visible-ao5000').uncheck()
    if (!(await settings.getByTestId('stat-visible-ao10000').isVisible())) {
      await page.getByTestId('settings-category-statistics').click()
      await page.getByRole('button', { name: 'Customize statistics panel' }).click()
    }
    await settings.getByTestId('stat-visible-ao10000').uncheck()
    await settings.getByTestId('settings-done').click()
    await expectEveryRowMounted(page, 8)
    await expectMinimumFit(page)
  })

  test('keeps wrapped metric groups intact at the measured minimum', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 900 })
    await page.goto('/')
    await setMetrics(page, ['current', 'best', 'target', 'bpa', 'wpa'])
    const data = await readLiveSessions(page)
    const settings = await readLiveSettings(page)
    const session = data?.sessions.find((item) => item.id === data.activeSessionId)
    if (!data || !session || !settings) throw new Error('Live sessions were not readable')
    session.solves = Array.from({ length: 30 }, (_, index) => ({
      id: `wrapped-${index}`,
      event: '333',
      rawMs: 6_000_000 + ((index * 733) % 50_000),
      penalty: 'none',
      scramble: "R U R' U' F2 L D B2",
      comment: '',
      createdAt: Date.now() - index * 1000,
    }))
    await page.evaluate(({ sessions, settings }) => {
      localStorage.setItem('cubelab:sessions:v1', JSON.stringify(sessions))
      localStorage.setItem('cubelab:settings:v1', JSON.stringify(settings))
    }, { sessions: data, settings })
    await remigrateFromLocalStorage(page)
    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => document.fonts.ready)
    await expectEveryRowMounted(page, 4)

    const wrapped = await metricLayout(page, 'stat-row-ao5')
    expect(wrapped.metrics.map((metric) => metric.label)).toEqual([
      'BPA',
      'WPA',
      'Target',
    ])
    expect(wrapped.lineCount).toBeGreaterThan(1)
    expect(wrapped.overflow).toBe(false)
    for (const metric of wrapped.metrics) {
      expect(metric.gap).toBeGreaterThanOrEqual(3)
      expect(metric.gap).toBeLessThanOrEqual(7)
      expect(metric.sameLine).toBe(true)
      expect(metric.contained).toBe(true)
    }

    await dragPanelToHeight(page, 20)
    await expectMinimumFit(page)
    const atMinimum = await statsGeometry(page)
    expect(atMinimum.panelHeight + 2).toBeGreaterThanOrEqual(
      atMinimum.measureHeight,
    )
    expect(atMinimum.failures).toEqual([])
    const after = await metricLayout(page, 'stat-row-ao5')
    expect(after.lineCount).toBeGreaterThan(1)
    expect(after.overflow).toBe(false)
    for (const metric of after.metrics) {
      expect(metric.gap).toBeGreaterThanOrEqual(3)
      expect(metric.gap).toBeLessThanOrEqual(7)
      expect(metric.sameLine).toBe(true)
      expect(metric.contained).toBe(true)
    }
    await expectEveryRowMounted(page, 4)
    await expect(page.locator('.history-panel')).toBeVisible()
  })

  test('keyboard resizing, reset, shift acceleration and ARIA bounds', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 })
    await openWithHistory(page)
    const divider = page.getByTestId('stats-solves-divider')
    await divider.focus()
    const bounds = await statsGeometry(page)
    const minPercent = Number(await divider.getAttribute('aria-valuemin'))
    const maxPercent = Number(await divider.getAttribute('aria-valuemax'))
    expect(minPercent).toBeLessThan(maxPercent)

    await divider.press('Home')
    await expectMinimumFit(page)
    const home = await statsGeometry(page)
    expect(home.panelHeight).toBeLessThanOrEqual(home.measureHeight + 2)
    await expect(divider).toBeFocused()
    expect(Number(await divider.getAttribute('aria-valuenow'))).toBeGreaterThanOrEqual(
      minPercent,
    )

    await divider.press('Enter')
    await expect
      .poll(async () => (await statsGeometry(page)).panelHeight)
      .toBeGreaterThan(home.panelHeight)
    const reset = await statsGeometry(page)

    await divider.press('End')
    await expect
      .poll(async () => (await statsGeometry(page)).panelHeight)
      .toBeGreaterThan(reset.panelHeight)
    expect(Number(await divider.getAttribute('aria-valuenow'))).toBeLessThanOrEqual(
      maxPercent,
    )
    await expect(divider).toBeFocused()

    await divider.press('ArrowUp')
    const normalStep = await statsGeometry(page)
    await divider.press('Shift+ArrowUp')
    const acceleratedStep = await statsGeometry(page)
    expect(normalStep.panelHeight - acceleratedStep.panelHeight).toBeGreaterThan(
      30,
    )

    await divider.dblclick()
    await expect
      .poll(async () => (await statsGeometry(page)).panelHeight)
      .toBeLessThan(acceleratedStep.panelHeight)
    await expectMinimumFit(page)
    await expect(divider).toBeFocused()
    expect(bounds.failures).toEqual([])
  })

  test('clamps a saved percentage below the content minimum without rewriting it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 1200 })
    await openWithHistory(page, 9999)
    await enableAllStats(page)
    await setMetrics(page, ['current', 'best', 'target', 'bpa', 'wpa'])
    const settings = await readLiveSettings(page)
    if (!settings) throw new Error('Live settings were not readable')
    settings.settings.statsPanelHeightPercent = 5
    await page.evaluate((stored) => {
      localStorage.setItem('cubelab:settings:v1', JSON.stringify(stored))
    }, settings)
    await remigrateFromLocalStorage(page)
    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await expectEveryRowMounted(page, 11)
    await expect
      .poll(async () => {
        const geometry = await statsGeometry(page)
        return {
          canFit: geometry.canFit,
          atMinimum: geometry.panelHeight + 2 >= geometry.measureHeight,
        }
      })
      .toEqual({ canFit: true, atMinimum: true })
    expect((await readLiveSettings(page))?.settings.statsPanelHeightPercent).toBe(5)
    expect((await statsGeometry(page)).failures).toEqual([])
  })

  test('keeps persistence, window resizing and narrow widths stable', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 900 })
    await openWithHistory(page)
    await dragPanelToHeight(page, 280)
    const beforeReload = (await page
      .getByTestId('stats-solves-divider')
      .boundingBox())!.y
    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await expectMinimumFit(page)
    expect(
      Math.abs(
        (await page.getByTestId('stats-solves-divider').boundingBox())!.y -
          beforeReload,
      ),
    ).toBeLessThan(12)

    for (const viewport of [
      { width: 1366, height: 650 },
      { width: 1024, height: 900 },
      { width: 1366, height: 900 },
    ]) {
      await page.setViewportSize(viewport)
      await expectMinimumFit(page)
      await expectEveryRowMounted(page, 4)
      const geometry = await statsGeometry(page)
      expect(geometry.failures).toEqual([])
    }

    await page.getByTestId('settings-button').click()
    const settings = page.getByRole('dialog', { name: 'Settings' })
    await chooseTestOption(page, 'ui-zoom', '150')
    await settings.getByTestId('settings-done').click()
    await expectMinimumFit(page)
    await dragPanelToHeight(page, 100)
    await expectMinimumFit(page)
    await dragPanelToHeight(page, 450)
    await expectMinimumFit(page)
    const zoomed = await statsGeometry(page)
    expect(zoomed.failures).toEqual([])
    expect(zoomed.scrollWidth).toBeLessThanOrEqual(zoomed.clientWidth + 1)
  })

  test('keeps all statistics together and lets the sidebar scroll on short screens', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1366, height: 500 })
    await openWithHistory(page, 9999)
    await enableAllStats(page)
    await setMetrics(page, ['current', 'best', 'target', 'bpa', 'wpa'])
    await expectEveryRowMounted(page, 11)
    await expectMinimumFit(page)
    const content = page.locator('.stats-scroll')
    await content.evaluate(node => { node.scrollTop = node.scrollHeight })
    expect(await content.evaluate(node => node.scrollTop)).toBe(0)
    const history = page.locator('.history-panel')
    await history.scrollIntoViewIfNeeded()
    await expect(history).toBeInViewport()
    expect(await page.locator('.side-column').evaluate(node => node.scrollTop)).toBeGreaterThan(0)
    await expect(page.locator('.history-panel')).toBeVisible()
    const statsBox = (await page.locator('.stats-panel').boundingBox())!
    const dividerBox = (await page
      .getByTestId('stats-solves-divider')
      .boundingBox())!
    const historyBox = (await page.locator('.history-panel').boundingBox())!
    expect(statsBox.y + statsBox.height).toBeLessThanOrEqual(dividerBox.y + 1)
    expect(historyBox.y).toBeGreaterThanOrEqual(
      dividerBox.y + dividerBox.height,
    )
    expect(historyBox.height).toBeGreaterThan(100)

    await page.setViewportSize({ width: 1366, height: 360 })
    await expectEveryRowMounted(page, 11)
    await expect(page.locator('.history-panel')).toBeVisible()
    expect((await statsGeometry(page)).failures).toEqual([])
  })

  test('initializes through mobile-to-desktop transitions with every row', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await openWithHistory(page, 9999)
    await enableAllStats(page)
    await setMetrics(page, ['current', 'best', 'target', 'bpa', 'wpa'])
    const divider = page.getByTestId('stats-solves-divider')
    await expect(divider).toHaveCount(0)
    await expectEveryRowMounted(page, 11)

    await page.setViewportSize({ width: 1366, height: 1200 })
    await expect(divider).toBeVisible()
    await expectEveryRowMounted(page, 11)
    await dragPanelToHeight(page, 20)
    await expectMinimumFit(page)
    const desktop = await statsGeometry(page)
    expect(desktop.canFit).toBe(true)
    expect(desktop.failures).toEqual([])

    await page.setViewportSize({ width: 390, height: 844 })
    await expect(divider).toHaveCount(0)
    await expectEveryRowMounted(page, 11)
    const mobile = await statsGeometry(page)
    expect(mobile.failures).toEqual([])
  })

  test('empty selection restores one custom average and refits', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 900 })
    await openWithHistory(page)
    const settings = await openSettings(page)
    await page.getByTestId('settings-category-statistics').click()
    await page.getByRole('button', { name: 'Customize statistics panel' }).click()
    const boxes = settings.locator('[data-testid^="stat-visible-"]')
    for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).uncheck()
    await settings.getByTestId('settings-done').click()
    await expect(page.locator('.stats-empty')).toBeVisible()
    await expectEveryRowMounted(page, 0)
    await expectMinimumFit(page)

    await page.getByTestId('settings-button').click()
    if (!(await settings.getByTestId('add-custom-average').isVisible())) {
      await page.getByTestId('settings-category-statistics').click()
      await page.getByRole('button', { name: 'Customize statistics panel' }).click()
    }
    await settings.getByTestId('add-custom-average').click()
    await chooseTestOption(page, 'stat-precision', 'tenths')
    await settings.getByTestId('settings-done').click()
    await expectEveryRowMounted(page, 1)
    await expectMinimumFit(page)
    await dragPanelToHeight(page, 400)
    await dragPanelToHeight(page, 20)
    await expectMinimumFit(page)
    expect((await statsGeometry(page)).count).toBe(1)
  })
})
