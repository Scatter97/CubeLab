import { expect, test, type Page } from '@playwright/test'

// Synthetic history only; each test runs in a fresh browser context.
const PORTRAIT = { width: 412, height: 891 } // Galaxy S25 Ultra
const LANDSCAPE = { width: 891, height: 412 }
const TIMER = '[data-testid="timer-surface"]'

async function seed(page: Page, solves: number, settings: Record<string, unknown> = {}) {
  await page.addInitScript(([solves, settings]) => {
    if (sessionStorage.getItem('seeded-phone')) return
    sessionStorage.setItem('seeded-phone', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'main', sessions: [{
        id: 'main', name: 'Main', event: '333', createdAt: now, updatedAt: now,
        solves: Array.from({ length: solves as number }, (_, i) => ({
          id: 'solve-' + i, rawMs: 12000 + i * 100, event: '333', createdAt: now - i * 1000,
          penalty: 'none', comment: '', scramble: 'R U',
        })),
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 21, settings: { inspectionEnabled: false, ...(settings as object) },
    }))
  }, [solves, settings] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

const box = async (page: Page, selector: string) => {
  const rect = await page.locator(selector).first().boundingBox()
  if (!rect) throw new Error(selector + ' has no box')
  return rect
}

async function recordSolve(page: Page) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(120)
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
}

for (const timerLayout of ['separate', 'merged', 'cstimer']) {
  test(`portrait Timer tab fits the screen without scrolling in the ${timerLayout} layout`, async ({ page }) => {
    await page.setViewportSize(PORTRAIT)
    await seed(page, 12, { timerLayout })

    const nav = page.getByTestId('phone-nav')
    await expect(nav).toBeVisible()
    await expect(nav.getByRole('button', { name: 'Timer' })).toHaveAttribute('aria-current', 'page')
    await expect(page.locator('.cstimer-dock')).toHaveCount(0)
    await expect(page.locator('.app-nav')).toHaveCount(0)
    await expect(page.locator('.side-column')).toBeHidden()
    await expect(page.getByTestId('session-select')).toBeVisible()
    await expect(page.getByTestId('settings-button')).toBeVisible()

    const stage = await box(page, '.timer-stage')
    const strip = await box(page, '[data-testid="phone-solve-strip"]')
    const bar = await box(page, '[data-testid="phone-nav"]')
    expect(stage.height).toBeGreaterThan(380)
    expect(stage.y + stage.height).toBeLessThanOrEqual(strip.y + 1)
    expect(strip.y + strip.height).toBeLessThanOrEqual(bar.y + 1)
    expect(bar.y + bar.height).toBeLessThanOrEqual(PORTRAIT.height + 1)
    const overflow = await page.evaluate(() => {
      const workspace = document.querySelector('[data-testid="timer-workspace"]')!
      return {
        page: document.documentElement.scrollWidth - window.innerWidth,
        workspace: workspace.scrollHeight - workspace.clientHeight,
      }
    })
    expect(overflow.page).toBeLessThanOrEqual(0)
    expect(overflow.workspace).toBeLessThanOrEqual(1)
  })
}

test('the bottom bar switches Timer, Solves, Analytics and Training', async ({ page }) => {
  await page.setViewportSize(PORTRAIT)
  await seed(page, 12)
  const nav = page.getByTestId('phone-nav')

  await nav.getByRole('button', { name: 'Solves' }).click()
  await expect(nav.getByRole('button', { name: 'Solves' })).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.primary-column')).toBeHidden()
  await expect(page.locator('.stats-panel')).toBeVisible()
  await expect(page.locator('.history-panel')).toBeVisible()
  await expect(page.getByTestId('phone-time-trend')).toBeVisible()
  // Session management replaces the Backup shortcut beside the picker.
  await expect(page.getByTestId('home-backups-button')).toBeHidden()
  await expect(page.getByTestId('settings-button')).toBeVisible()
  await expect(page.getByTestId('session-select')).toBeVisible()
  await expect(page.locator('.header-session .session-action').first()).toBeVisible()

  await nav.getByRole('button', { name: 'Analytics' }).click()
  await expect(page.getByRole('heading', { name: 'Analytics' })).toBeVisible({ timeout: 30000 })
  await expect(nav.getByRole('button', { name: 'Analytics' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByTestId('settings-button')).toBeVisible()

  await nav.getByRole('button', { name: 'Training' }).click()
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible({ timeout: 30000 })

  // Solves from another view returns to the Timer view on the Solves pane.
  await nav.getByRole('button', { name: 'Solves' }).click()
  await expect(page.locator('.history-panel')).toBeVisible()
  await nav.getByRole('button', { name: 'Timer' }).click()
  await expect(page.locator('.timer-stage')).toBeVisible()
  await expect(page.locator('.side-column')).toBeHidden()
})

test('timing hides the bars, records one solve and returns from the Solves tab', async ({ page }) => {
  await page.setViewportSize(PORTRAIT)
  await seed(page, 3)
  const nav = page.getByTestId('phone-nav')
  await nav.getByRole('button', { name: 'Solves' }).click()
  await expect(page.locator('.history-panel')).toBeVisible()

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await expect(nav).toBeHidden()
  await expect(page.getByTestId('phone-solve-strip')).toBeHidden()
  const stage = await box(page, '.timer-stage')
  expect(stage.width).toBe(PORTRAIT.width)
  expect(stage.height).toBe(PORTRAIT.height)
  await page.waitForTimeout(120)
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')

  await expect(nav).toBeVisible()
  await expect(nav.getByRole('button', { name: 'Timer' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('list', { name: 'Recent solves' }).getByRole('button')).toHaveCount(4)
  await nav.getByRole('button', { name: 'Solves' }).click()
  await expect(page.locator('.history-panel')).toContainText('#4')
  await expect(page.locator('.history-panel')).not.toContainText('#5')
})

test('last-solve actions correct and annotate; delete goes through solve details with Undo', async ({ page }) => {
  await page.setViewportSize(PORTRAIT)
  await seed(page, 6)
  const strip = page.getByTestId('phone-solve-strip')
  const recent = page.getByRole('list', { name: 'Recent solves' }).getByRole('button')
  await expect(recent).toHaveCount(5)
  await expect(recent.first()).toHaveText('12.00')

  await strip.getByTestId('phone-last-plus2').click()
  await expect(recent.first()).toHaveText('12.00+')
  await expect(strip.getByTestId('phone-last-plus2')).toHaveAttribute('aria-pressed', 'true')
  await strip.getByTestId('phone-last-dnf').click()
  await expect(recent.first()).toHaveText('DNF')
  await strip.getByTestId('phone-last-dnf').click()
  await expect(recent.first()).toHaveText('12.00')

  await strip.getByRole('button', { name: 'Note' }).click()
  const details = page.getByRole('dialog')
  await expect(details).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()

  await expect(strip.getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await recent.first().click()
  await details.getByRole('button', { name: 'Delete solve' }).click()
  await details.getByRole('button', { name: 'Delete solve' }).click()
  await expect(details).toBeHidden()
  await expect(recent.first()).toHaveText('12.10')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(recent.first()).toHaveText('12.00')
  await page.reload()
  await expect(page.getByRole('list', { name: 'Recent solves' }).getByRole('button').first()).toHaveText('12.00')
})

test('landscape uses a side rail with the session column beside the clock', async ({ page }) => {
  await page.setViewportSize(LANDSCAPE)
  await seed(page, 12, { timerLayout: 'cstimer' })

  const nav = page.getByTestId('phone-nav')
  const rail = await box(page, '[data-testid="phone-nav"]')
  expect(rail.x).toBe(0)
  expect(rail.height).toBe(LANDSCAPE.height)
  expect(rail.width).toBeLessThan(100)
  await expect(page.locator('.app-header')).toHaveCount(0)
  await expect(nav.getByRole('button', { name: 'Settings' })).toBeVisible()

  const stage = await box(page, '.timer-stage')
  const side = await box(page, '.side-column')
  expect(stage.x).toBeGreaterThanOrEqual(rail.x + rail.width)
  expect(side.x).toBeGreaterThanOrEqual(stage.x + stage.width)
  expect(side.x + side.width).toBeLessThanOrEqual(LANDSCAPE.width + 1)
  expect(stage.height).toBeGreaterThan(180)
  await expect(page.getByTestId('session-select')).toBeVisible()
  await expect(page.getByTestId('phone-solve-strip').getByRole('button', { name: 'Note' })).toBeVisible()
  await expect(page.getByTestId('phone-solve-strip').getByRole('button', { name: 'Delete' })).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Recent solves' })).toBeHidden()
  const panel = page.getByTestId('phone-landscape-panel')
  await expect(panel).toBeVisible()
  await expect(panel.locator('[data-testid^="phone-card-"]')).toHaveCount(4)
  await expect(panel.getByRole('list', { name: 'Recent results' }).getByRole('listitem').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)

  await nav.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible()
  await page.getByTestId('settings-done').click()

  await nav.getByRole('button', { name: 'Solves' }).click()
  await expect(page.locator('.primary-column')).toBeHidden()
  await expect(page.locator('.history-panel')).toBeVisible()

  // Rotating back restores the bottom bar and the header picker.
  await page.setViewportSize(PORTRAIT)
  await expect(page.locator('.app-header')).toBeVisible()
  const bar = await box(page, '[data-testid="phone-nav"]')
  expect(bar.width).toBe(PORTRAIT.width)
  expect(bar.y + bar.height).toBeLessThanOrEqual(PORTRAIT.height + 1)
})

test('csTimer panel settings never change the phone layout', async ({ page }) => {
  await page.setViewportSize(LANDSCAPE)
  await seed(page, 12, { timerLayout: 'cstimer', csTimerStats: true, csTimerSolves: true, csTimerSolveMenu: true })
  await expect(page.getByTestId('phone-nav')).toBeVisible()
  await expect(page.locator('.side-column table')).toHaveCount(0)
  await expect(page.getByTestId('phone-landscape-panel')).toBeVisible()
  await expect(page.getByTestId('timer-workspace')).toHaveAttribute('data-layout', 'separate')

  // Widening to desktop applies the saved csTimer settings again.
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(page.getByTestId('timer-workspace')).toHaveAttribute('data-layout', 'cstimer')
})

// Hold the named lazy chunks so the Training fallback stays on screen.
async function holdChunks(page: Page, names: readonly string[]) {
  let release = () => {}
  const gate = new Promise<void>(resolve => { release = resolve })
  for (const name of names) {
    await page.route(`**/assets/${name}-*.js`, async route => {
      await gate
      await route.continue()
    })
  }
  return release
}

const boxes = (page: Page, selectors: readonly string[]) => page.evaluate(selectors => selectors.map(selector => {
  const rect = document.querySelector('main ' + selector)?.getBoundingClientRect()
  return rect ? [rect.x, rect.y, rect.width, rect.height].map(Math.round) : null
}), selectors)

function expectSameBoxes(skeleton: (number[] | null)[], real: (number[] | null)[], selectors: readonly string[]) {
  selectors.forEach((selector, i) => {
    expect(skeleton[i], selector).not.toBeNull()
    skeleton[i]!.forEach((value, k) => expect(Math.abs(value - real[i]![k]!), selector).toBeLessThanOrEqual(2))
  })
}

const HUB_PANELS = ['.training-hub-header', '.training-hub-setup', '.training-hub-stats-panel',
  '.training-hub-activity-panel', '.training-hub-recent'] as const
const WORKSPACE_PANELS = ['.training-scramble', '.timer-stage', '.session-caption', '.training-controls',
  '.stats-panel', '.history-panel'] as const

test.describe('the Training loading skeleton', () => {
  // A service worker would answer the chunk requests before page.route sees them.
  test.use({ serviceWorkers: 'block' })

  const layouts = [
    { name: 'phone', viewport: PORTRAIT, settings: {} },
    { name: 'desktop', viewport: { width: 1280, height: 800 }, settings: {} },
    { name: 'desktop csTimer', viewport: { width: 1280, height: 800 }, settings: { timerLayout: 'cstimer' } },
  ] as const

  for (const layout of layouts) {
    test(`mirrors the ${layout.name} Training Hub and workspace while they load`, async ({ page }) => {
      await page.setViewportSize(layout.viewport)
      await seed(page, 12, layout.settings)
      let release = await holdChunks(page, ['TrainingHub', 'TrainingPage'])
      await page.getByTestId('training-nav').click()
      const loading = page.getByRole('status', { name: 'Loading training' })
      await expect(loading).toHaveClass(/training-hub/)
      if (layout.name === 'phone') {
        // The bottom bar stays at the bottom instead of riding up under a short skeleton.
        const nav = await box(page, '[data-testid="phone-nav"]')
        expect(Math.abs(nav.y + nav.height - layout.viewport.height)).toBeLessThanOrEqual(1)
      }
      const skeletonHub = await boxes(page, HUB_PANELS)
      release()
      await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible({ timeout: 30000 })
      expectSameBoxes(skeletonHub, await boxes(page, HUB_PANELS), HUB_PANELS)

      // Beginning a session before the workspace chunk arrives shows the workspace skeleton.
      await page.unrouteAll()
      release = await holdChunks(page, ['TrainingPage'])
      await page.getByRole('button', { name: 'Begin training' }).click()
      await expect(loading).toHaveClass(/training-workspace/)
      const skeletonWorkspace = await boxes(page, WORKSPACE_PANELS)
      release()
      await expect(page.getByTestId('training-scramble')).toBeVisible({ timeout: 30000 })
      await expect(loading).toHaveCount(0)
      expectSameBoxes(skeletonWorkspace, await boxes(page, WORKSPACE_PANELS), WORKSPACE_PANELS)
    })
  }
})

test('the desktop layout keeps its header tabs and no phone controls', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await seed(page, 6)
  await expect(page.locator('.app-nav')).toBeVisible()
  await expect(page.getByTestId('phone-nav')).toHaveCount(0)
  await expect(page.getByTestId('phone-solve-strip')).toHaveCount(0)
  await recordSolve(page)
  await expect(page.locator('.side-column')).toBeVisible()
})
