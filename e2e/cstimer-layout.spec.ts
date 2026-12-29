import { test, expect, type Page } from '@playwright/test'
import { dragWithinWindow, selectSessionByName } from './interactions'

async function openTimer(page: Page, priorBest: readonly number[], settings: Record<string, unknown> = {}) {
  await page.addInitScript(([best, settings]) => {
    if (sessionStorage.getItem('seeded-layout')) return
    sessionStorage.setItem('seeded-layout', '1')
    const now = Date.now()
    const session = (id: string, times: readonly number[]) => ({
      id, name: id, event: '333', createdAt: now, updatedAt: now,
      solves: times.map((rawMs, i) => ({
        id: id + i, rawMs, event: '333', createdAt: now - i, penalty: 'none', comment: '', scramble: 'R U',
      })),
    })
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 4, activeSessionId: 'here', sessions: [
        session('here', [15000, 16000, 17000, 18000, 19000]),
        session('elsewhere', best),
      ],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 20, settings: { inspectionEnabled: false, timerLayout: 'cstimer', ...settings },
    }))
  }, [priorBest, settings] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
}

const SHORT_SCRAMBLE = "R U R' U' R' F R2 U' R' U' R U R' F' R U R' U' R2 F2"

/** Random scrambles wrap differently, so size checks use a fixed one. */
async function enterScramble(page: Page, scramble: string) {
  await page.getByRole('button', { name: 'Enter scramble' }).click()
  await page.getByTestId('scramble-entry').fill(scramble)
  await page.getByTestId('scramble-entry').press('Enter')
  await expect(page.locator('.scramble-text')).toHaveText(scramble)
}

for (const [name, priorBest] of [
  ['Personal', Array(5).fill(30000)],
  ['Session', Array(5).fill(10)],
  ['Mixed', [10]],
] as const) {
  test(name + ' best only on a new solve, with the correct comparison history', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await openTimer(page, priorBest)
    const hint = page.locator('.cstimer-logo-message')
    await expect(hint).toHaveCount(0)
    const timer = page.getByTestId('timer-surface')
    await page.keyboard.down('Space')
    await expect(timer).toHaveAttribute('data-phase', 'ready')
    await expect(page.getByTestId('cstimer-dock')).toBeHidden()
    await page.keyboard.up('Space')
    await expect(timer).toHaveAttribute('data-phase', 'running')
    await page.waitForTimeout(100)
    await page.keyboard.press('Space')
    if (name === 'Mixed') {
      await expect(hint).toHaveText('Personal best mo3, ao5!')
      await expect(hint).toHaveText('Session best single!', { timeout: 7000 })
    } else {
      await expect(hint).toHaveText(name + ' best single, mo3, ao5!')
    }
    await expect(page.locator('.cstimer-logo-track')).toHaveCSS('animation-timing-function', 'ease-in-out')
    await expect(hint).toHaveCount(0, { timeout: 7000 })
    await page.reload()
    await expect(page.getByTestId('cstimer-dock')).toBeVisible()
    await expect(hint).toHaveCount(0)
  })
}

test('logo copy animation, controls, keyboard access and persistent settings', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async () => {} }, configurable: true,
  }))
  await openTimer(page, [15000])
  const hint = page.locator('.cstimer-logo-message')
  await page.locator('.scramble-body').click()
  await expect(hint).toHaveText('Scramble copied')
  const track = page.locator('.cstimer-logo-track')
  await expect(track).toHaveCSS('animation-duration', '3s')
  const widths = await track.evaluate(el => {
    const outer = el.parentElement!.getBoundingClientRect().width
    const trail = el.lastElementChild!.getBoundingClientRect()
    const bounds = el.getBoundingClientRect()
    return [Math.abs(trail.width - outer), Math.abs(trail.left - bounds.right)]
  })
  expect(Math.max(...widths)).toBeLessThan(1)
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-appearance').click()
  await page.getByTestId('logoScrambleCopied').uncheck()
  await page.getByTestId('timer-layout').click()
  await page.getByTestId('timer-layout-option-merged').click()
  await expect(page.getByTestId('logoSinglePB')).toBeDisabled()
  await page.getByTestId('timer-layout').click()
  await page.getByTestId('timer-layout-option-cstimer').click()
  await expect(page.getByTestId('logoScrambleCopied')).not.toBeChecked()
  await page.getByTestId('settings-done').click()
  await page.reload()
  await page.locator('.scramble-text').click()
  await expect(page.getByText('Scramble copied to clipboard', { exact: true }).first()).toBeVisible()
  await expect(hint).toHaveCount(0)
})

test('desktop overlays stay independent of timer position, width persists and narrow navigation fits', async ({ page }) => {
  await page.setViewportSize({width: 1440, height: 900})
  await openTimer(page, [15000])
  const resize = page.locator('.times-width-handle')
  const side = page.locator('.side-column')
  const clock = page.getByTestId('timer-display')
  const position = await clock.boundingBox()
  const dock = (await page.getByTestId('cstimer-dock').boundingBox())!
  expect(dock.x).toBe(10)
  expect((await side.boundingBox())!.x).toBe(dock.x)
  expect((await page.locator('.scramble-panel').boundingBox())!.x).toBeCloseTo(dock.x + dock.width + 7, 1)
  await expect(side).toHaveCSS('width', '296px')
  await resize.press('ArrowRight')
  await expect(side).toHaveCSS('width', '304px')
  const box = (await resize.boundingBox())!
  expect(box.x).toBe(dock.x + 304)
  await page.mouse.move(box.x + 8, box.y + 50)
  await page.mouse.down()
  await page.mouse.move(box.x + 58, box.y + 50)
  await page.mouse.up()
  await expect(side).toHaveCSS('width', '354px')
  await expect(resize).toHaveAttribute('aria-valuenow', '354')
  // The width is a non-inherited
  // registered property, so the panels keep its initial value and are not
  // restyled by a drag.
  const inherited = (selector: string) => page.locator(selector).first().evaluate(el => getComputedStyle(el).getPropertyValue('--tray'))
  expect(await inherited('.session-caption')).toBe('354px')
  for (const selector of ['.stats-panel', '[data-testid="history-row"]', '.scramble-panel', '.timer-stage']) {
    expect(await inherited(selector), selector).toBe('296px')
  }
  for (const label of ['Times', 'Scramble']) await page.getByRole('button', { name: 'Close ' + label }).click()
  expect(await clock.boundingBox()).toEqual(position)
  expect((await page.locator('.restore-times').boundingBox())!.x).toBe(dock.x)
  expect((await page.locator('.restore-scramble').boundingBox())!.x).toBeCloseTo(dock.x + dock.width + 7, 1)
  await page.reload()
  for (const label of ['Times', 'Scramble']) await page.getByRole('button', { name: 'Show ' + label }).click()
  await expect(side).toHaveCSS('width', '354px')
  await resize.dblclick()
  await expect(side).toHaveCSS('width', '296px')
  await page.setViewportSize({width: 320, height: 720})
  await expect(page.getByTestId('analytics-nav')).toBeVisible()
  await expect(page.getByTestId('training-nav')).toBeVisible()
  expect(await page.locator('.workspace').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
})

test('interface zoom scales the Times width once and keeps its resize edge attached', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000], { uiZoomPercent: 125 })
  const side = (await page.locator('.side-column').boundingBox())!
  expect(side.width).toBeCloseTo(296 * 1.25, 0)
  expect((await page.locator('.times-width-handle').boundingBox())!.x).toBeCloseTo(side.x + side.width, 0)
})

test('Analytics and Training share the csTimer workspace style and fixed top-left dock', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000])
  const timerDock = (await page.getByTestId('cstimer-dock').boundingBox())!
  expect(timerDock.x).toBe(10)
  expect(timerDock.y).toBe(0)

  const expectSameDock = async (activeNav: 'timer-nav' | 'analytics-nav' | 'training-nav') => {
    await expect(page.locator('.app-header')).toHaveCount(0)
    const dock = (await page.getByTestId('cstimer-dock').boundingBox())!
    expect(dock.x).toBeCloseTo(timerDock.x, 1)
    expect(dock.y).toBeCloseTo(timerDock.y, 1)
    expect(dock.width).toBeCloseTo(timerDock.width, 1)
    expect(dock.height).toBeCloseTo(timerDock.height, 1)
    await expect(page.getByTestId('cstimer-logo')).toBeVisible()
    await expect(page.getByTestId('settings-button')).toBeVisible()
    await expect(page.getByTestId('home-backups-button')).toBeVisible()
    await expect(page.getByTestId('cstimer-tools-toggle')).toBeVisible()
    await expect(page.getByTestId(activeNav)).toHaveAttribute('aria-current', 'page')
  }

  // Analytics -> Solves
  await page.getByTestId('analytics-nav').click()
  await expect(page.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
  await expectSameDock('analytics-nav')
  await expect(page.getByTestId('cstimer-tools-toggle')).toBeDisabled()
  const switcherBox = (await page.locator('.analytics-view-switcher').boundingBox())!
  const analysisNavBox = (await page.locator('.analytics-analysis-nav').boundingBox())!
  expect(switcherBox.x).toBeCloseTo(timerDock.x + timerDock.width + 7, 1)
  expect(switcherBox.y).toBeCloseTo(0, 1)
  expect(analysisNavBox.x).toBeCloseTo(timerDock.x, 1)
  expect(analysisNavBox.y).toBeCloseTo(timerDock.y + timerDock.height + 7, 1)
  expect(analysisNavBox.width).toBeCloseTo(timerDock.width, 1)

  const initialNavY = analysisNavBox.y
  await page.getByRole('tab', { name: 'Practice activity', exact: true }).click()
  expect((await page.locator('.analytics-analysis-nav').boundingBox())!.y).toBeCloseTo(initialNavY, 1)

  // Analytics -> Algorithms
  await page.getByRole('navigation', { name: 'Analytics views' }).getByRole('button', { name: 'Algorithms' }).click()
  await expect(page.getByRole('heading', { name: 'Algorithms', exact: true })).toBeVisible()
  await expectSameDock('analytics-nav')
  const algoSummaryBox = (await page.locator('.training-algorithms-summary').boundingBox())!
  const algoChartsBox = (await page.locator('.training-algorithms-charts').boundingBox())!
  const algoCasesBox = (await page.locator('.training-algorithms-cases').boundingBox())!
  expect(algoSummaryBox.x).toBeCloseTo(timerDock.x, 1)
  expect(algoSummaryBox.y).toBeCloseTo(timerDock.y + timerDock.height + 7, 1)
  expect(algoSummaryBox.width).toBeCloseTo(timerDock.width, 1)
  expect(algoChartsBox.y + algoChartsBox.height).toBeLessThanOrEqual(algoCasesBox.y + 1)

  // Training Hub
  await page.getByTestId('training-nav').click()
  await expect(page.getByRole('heading', { name: 'Training Hub', exact: true })).toBeVisible()
  await expectSameDock('training-nav')
  await expect(page.getByTestId('cstimer-tools-toggle')).toBeDisabled()
  const hubHeaderBox = (await page.locator('.training-hub-header').boundingBox())!
  const hubStatsBox = (await page.locator('.training-hub-stats-panel').boundingBox())!
  const hubActivityBox = (await page.locator('.training-hub-activity-panel').boundingBox())!
  // Firefox's taller lines can make the rail's content about 1 px longer than
  // the rail, which then scrolls. The end of its scroll still lines up.
  const hubRailOverflow = await page.locator('.training-hub-rail').evaluate((rail) => {
    const before = rail.scrollTop
    rail.scrollTop = rail.scrollHeight
    const overflow = rail.scrollTop - before
    rail.scrollTop = before
    return overflow
  })
  expect(hubRailOverflow).toBeLessThan(2)
  const hubRecentBox = (await page.locator('.training-hub-recent').boundingBox())!
  expect(hubHeaderBox.x).toBeCloseTo(timerDock.x + timerDock.width + 7, 1)
  expect(hubHeaderBox.y).toBeCloseTo(0, 1)
  expect(hubStatsBox.x).toBeCloseTo(timerDock.x, 1)
  expect(hubStatsBox.y).toBeCloseTo(timerDock.y + timerDock.height + 7, 1)
  expect(hubStatsBox.width).toBeCloseTo(timerDock.width, 1)
  expect(hubActivityBox.x).toBeCloseTo(timerDock.x, 1)
  expect(hubActivityBox.y).toBeCloseTo(hubStatsBox.y + hubStatsBox.height + 7, 1)
  expect(hubActivityBox.width).toBeCloseTo(timerDock.width, 1)
  expect(Math.abs(hubActivityBox.y + hubActivityBox.height - hubRailOverflow - hubRecentBox.y - hubRecentBox.height)).toBeLessThan(0.5)
  expect(await page.locator('.training-hub-activity-panel').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)

  // Active Training workspace
  await page.getByRole('button', { name: 'Begin training' }).click()
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  await expectSameDock('training-nav')
  const trainingSetupBox = (await page.locator('.training-scramble').boundingBox())!
  const trainingSideBox = (await page.locator('.training-sidebar').boundingBox())!
  expect(trainingSetupBox.x).toBeCloseTo(timerDock.x + timerDock.width + 7, 1)
  expect(trainingSetupBox.y).toBeCloseTo(0, 1)
  expect(trainingSideBox.x).toBeCloseTo(timerDock.x, 1)
  expect(trainingSideBox.y).toBeCloseTo(timerDock.y + timerDock.height + 7, 1)
  // The footer caption keeps the Times width that the panels do not inherit.
  const trainingCaption = (await page.locator('.training-workspace .session-caption').boundingBox())!
  expect(trainingCaption.x).toBeCloseTo(trainingSideBox.x + trainingSideBox.width + 20, 0)
  await expect(page.locator('.training-workspace .timer-display')).toHaveAttribute('data-font', 'cubelab')

  // Narrow mobile checks for Training workspace, Training Hub, and Analytics
  // Phones replace the dock with the shared bottom bar.
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.getByTestId('cstimer-dock')).toHaveCount(0)
  await expect(page.getByTestId('phone-nav')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

  await page.getByRole('button', { name: 'End session' }).click()
  await expect(page.getByRole('heading', { name: 'Training Hub', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)

  await page.getByTestId('analytics-nav').click()
  await expect(page.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('navigation', { name: 'Analytics views' }).getByRole('button', { name: 'Algorithms' }).click()
  await expect(page.getByRole('heading', { name: 'Algorithms', exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('logo is not highlightable, switches to ABOUT on hover, and opens About dialog with Settings About info', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000])

  const logo = page.getByTestId('cstimer-logo')
  await expect(logo).toBeVisible()
  await expect(logo).toHaveText(/CubeLab/)
  await expect(logo).toHaveCSS('user-select', 'none')
  await expect(logo).toHaveCSS('cursor', 'pointer')

  // Dragging across the logo must not highlight/select any text
  const box = (await logo.boundingBox())!
  await page.mouse.move(box.x + 12, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width - 12, box.y + box.height / 2, { steps: 6 })
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')
  await page.mouse.move(box.x + box.width + 60, box.y + box.height / 2)
  await page.mouse.up()
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? '')).toBe('')
  await expect(page.getByTestId('about-dialog')).toBeHidden()

  // Hover shows ABOUT like csTimer; moving off restores CubeLab
  await expect(logo).toHaveText(/CubeLab/)
  await logo.hover()
  await expect(logo).toHaveText('ABOUT')
  await page.mouse.move(box.x + box.width + 60, box.y + box.height / 2)
  await expect(logo).toHaveText(/CubeLab/)

  // Read expected version from Settings -> About so both dialogs are guaranteed identical
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-about').click()
  const settingsAbout = page.locator('section[aria-labelledby="settings-about-title"]')
  const settingsVersion = (await settingsAbout.locator('dd').textContent())?.trim()
  expect(settingsVersion).toMatch(/^\d+\.\d{2}\.\d{6}:\d+$/)
  await page.getByTestId('settings-done').click()

  // Clicking the logo opens the About dialog and restores CubeLab on the dock
  await logo.hover()
  await expect(logo).toHaveText('ABOUT')
  await logo.click()

  const aboutDialog = page.getByTestId('about-dialog')
  await expect(aboutDialog).toBeVisible()
  await expect(logo).toHaveText(/CubeLab/)
  await expect(aboutDialog.getByRole('heading', { name: 'About', exact: true })).toBeVisible()
  await expect(aboutDialog.getByRole('heading', { name: 'Version and legal', exact: true })).toBeVisible()
  await expect(aboutDialog.locator('dd')).toHaveText(settingsVersion!)
  await expect(aboutDialog.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy')
  await expect(aboutDialog.getByRole('link', { name: 'Terms of Service' })).toHaveAttribute('href', '/terms')

  // Space must not start or arm the timer while About is open
  await page.keyboard.down('Space')
  await page.waitForTimeout(350)
  await page.keyboard.up('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')

  // Escape closes About and returns focus to the logo button
  await page.keyboard.press('Escape')
  await expect(aboutDialog).toBeHidden()
  await expect(logo).toBeFocused()

  // Also opens from Analytics and closes via Done
  await page.getByTestId('analytics-nav').click()
  await expect(page.getByRole('heading', { name: 'Analytics', exact: true })).toBeVisible()
  await logo.hover()
  await expect(logo).toHaveText('ABOUT')
  await logo.click()
  await expect(aboutDialog).toBeVisible()
  await page.getByTestId('about-done').click()
  await expect(aboutDialog).toBeHidden()
})

test('csTimer Scramble panel resizes vertically with hover-only handle, scales text proportionally, persists, and keeps its own height', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000])
  await enterScramble(page, SHORT_SCRAMBLE)

  const panel = page.locator('.scramble-panel')
  const scrambleText = page.locator('.scramble-text')
  const handle = page.getByTestId('scramble-height-handle')
  const clock = page.getByTestId('timer-display')

  const gripOpacity = () =>
    handle.evaluate(el => Number(getComputedStyle(el, '::before').opacity))
  const fontSizePx = (locator: ReturnType<Page['locator']>) =>
    locator.evaluate(el => parseFloat(getComputedStyle(el).fontSize))

  await expect(handle).toBeVisible()
  // Hidden until cursor moves near the bottom edge
  await page.mouse.move(720, 450)
  expect(await gripOpacity()).toBe(0)

  const handleBox = (await handle.boundingBox())!
  await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2)
  await expect.poll(gripOpacity).toBeCloseTo(0.85, 2)

  const initialPanelBox = (await panel.boundingBox())!
  const initialFont = await fontSizePx(scrambleText)
  const initialClockBox = await clock.boundingBox()

  // Drag downward by 90 px -> taller panel and proportionally larger scramble text
  const startX = handleBox.x + handleBox.width / 2
  const startY = handleBox.y + handleBox.height / 2
  await page.mouse.move(startX, startY)
  await page.mouse.down()
  await expect.poll(gripOpacity).toBe(1)
  await page.mouse.move(startX, startY + 90, { steps: 6 })
  await page.mouse.up()

  const grownBox = (await panel.boundingBox())!
  const grownFont = await fontSizePx(scrambleText)
  expect(Math.round(grownBox.height)).toBe(Math.round(initialPanelBox.height) + 90)
  expect(grownFont).toBeGreaterThan(initialFont * 1.25)
  expect(await clock.boundingBox()).toEqual(initialClockBox)

  // Moving away hides the handle again
  await page.mouse.move(720, 600)
  await expect.poll(gripOpacity).toBe(0)

  // Persists across closing/reopening Scramble and page reload
  await page.getByRole('button', { name: 'Close Scramble' }).click()
  await expect(panel).toBeHidden()
  await page.getByRole('button', { name: 'Show Scramble' }).click()
  await expect(panel).toBeVisible()
  expect(Math.round((await panel.boundingBox())!.height)).toBe(Math.round(grownBox.height))

  await page.reload()
  await expect(scrambleText).toBeVisible({ timeout: 30000 })
  expect(Math.round((await panel.boundingBox())!.height)).toBe(Math.round(grownBox.height))
  await enterScramble(page, SHORT_SCRAMBLE)
  expect(await fontSizePx(scrambleText)).toBeCloseTo(grownFont, 0)

  // Keyboard resize works and Space on focused handle does not start the timer
  await handle.focus()
  await expect.poll(gripOpacity).toBe(1)
  await page.keyboard.press('ArrowDown')
  expect(Math.round((await panel.boundingBox())!.height)).toBe(Math.round(grownBox.height) + 8)
  await page.keyboard.down('Space')
  await page.waitForTimeout(300)
  await page.keyboard.up('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')

  // Double-click resets back to natural auto height and original font size
  await handle.dblclick()
  await expect.poll(() => panel.getAttribute('data-scramble-resized')).toBeNull()
  expect(Math.round((await panel.boundingBox())!.height)).toBeCloseTo(Math.round(initialPanelBox.height), -1)
  expect(await fontSizePx(scrambleText)).toBeCloseTo(initialFont, 0)

  // Active Training setup panel also supports hover-only vertical resize and proportional text scaling
  await page.getByTestId('training-nav').click()
  await expect(page.getByRole('heading', { name: 'Training Hub', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Begin training' }).click()
  const trainingScramble = page.getByTestId('training-scramble')
  await expect(trainingScramble).toBeVisible()
  const trainingPanel = page.locator('.training-scramble')
  const trainingHandle = page.getByTestId('scramble-height-handle')
  await expect(trainingHandle).toBeVisible()

  await page.mouse.move(720, 500)
  expect(await trainingHandle.evaluate(el => Number(getComputedStyle(el, '::before').opacity))).toBe(0)

  const initialTrainingBox = (await trainingPanel.boundingBox())!
  const initialTrainingFont = await fontSizePx(trainingScramble)
  const tHandleBox = (await trainingHandle.boundingBox())!
  await page.mouse.move(tHandleBox.x + tHandleBox.width / 2, tHandleBox.y + tHandleBox.height / 2)
  await expect.poll(() => trainingHandle.evaluate(el => Number(getComputedStyle(el, '::before').opacity))).toBeCloseTo(0.85, 2)
  await page.mouse.down()
  await page.mouse.move(tHandleBox.x + tHandleBox.width / 2, tHandleBox.y + tHandleBox.height / 2 + 80, { steps: 6 })
  await page.mouse.up()

  const grownTrainingBox = (await trainingPanel.boundingBox())!
  const grownTrainingFont = await fontSizePx(trainingScramble)
  expect(Math.round(grownTrainingBox.height)).toBe(Math.round(initialTrainingBox.height) + 80)
  expect(grownTrainingFont).toBeGreaterThan(initialTrainingFont * 1.2)

  // Persists in Training across reload without affecting Timer's auto state
  await page.reload()
  await page.getByRole('button', { name: 'Resume session' }).click()
  await expect(page.getByTestId('training-scramble')).toBeVisible({ timeout: 30000 })
  expect(Math.round((await trainingPanel.boundingBox())!.height)).toBe(Math.round(grownTrainingBox.height))
  expect(await fontSizePx(page.getByTestId('training-scramble'))).toBeCloseTo(grownTrainingFont, 0)

  // Reset Training handle on double-click
  await trainingHandle.dblclick()
  await expect.poll(() => trainingPanel.getAttribute('data-scramble-resized')).toBeNull()

  // Handle hides on narrow mobile even when a desktop height was saved
  await page.getByTestId('timer-nav').click()
  await page.getByRole('button', { name: 'Confirm to end session' }).click()
  await expect(page.locator('.scramble-text')).toBeVisible()
  await expect(panel).toBeVisible()
  await handle.focus()
  await page.keyboard.press('ArrowDown')
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(handle).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(handle).toBeVisible()

  // The csTimer height never carries into Separate or Merged, which keep their own
  const useLayout = async (layout: 'separate' | 'merged') => {
    await page.getByTestId('settings-button').click()
    await page.getByTestId('settings-category-appearance').click()
    // Leave room for the menu below the trigger when Settings reopens
    // scrolled to the previously selected category.
    await page.getByTestId('timer-layout').evaluate(el => el.scrollIntoView({ block: 'center' }))
    await page.getByTestId('timer-layout').click()
    await page.getByTestId(`timer-layout-option-${layout}`).click()
    await page.getByTestId('settings-done').click()
    await expect(page.getByTestId('timer-workspace')).toHaveAttribute('data-layout', layout)
  }
  await useLayout('separate')
  await expect(handle).toBeVisible()
  await expect(panel).not.toHaveAttribute('data-scramble-resized', 'true')
  await handle.press('ArrowDown')
  const inlineHeight = (await panel.boundingBox())!.height
  await useLayout('merged')
  // Merged has its own height, still automatic.
  await expect(panel).not.toHaveAttribute('data-scramble-resized', 'true')
  await useLayout('separate')
  expect((await panel.boundingBox())!.height).toBe(inlineHeight)

  // Absent in Training when not using csTimer layout
  await page.getByTestId('training-nav').click()
  await page.getByRole('button', { name: 'Begin training' }).click()
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  await expect(page.getByTestId('scramble-height-handle')).toHaveCount(0)
})

for (const timerLayout of ['separate', 'merged'] as const) {
  test(`${timerLayout} Scramble panel resizes, fits its text, persists and resets`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await openTimer(page, [15000], { timerLayout })
    const panel = page.locator('.scramble-panel')
    const body = page.locator('.scramble-body')
    const text = page.locator('.scramble-text')
    const handle = page.getByTestId('scramble-height-handle')
    const stage = page.locator('.timer-stage')
    const height = async () => Math.round((await panel.boundingBox())!.height)
    const font = () => text.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
    const overflow = () => body.evaluate(el => el.scrollHeight - el.clientHeight)
    await enterScramble(page, SHORT_SCRAMBLE)

    const initialPanel = (await panel.boundingBox())!
    const initialHeight = Math.round(initialPanel.height)
    const initialFont = await font()
    const initialStage = (await stage.boundingBox())!
    const grip = (await handle.boundingBox())!
    const x = grip.x + grip.width / 2
    const y = grip.y + grip.height / 2
    await page.mouse.move(x, y)
    await expect.poll(() => handle.evaluate(el => Number(getComputedStyle(el, '::before').opacity))).toBeCloseTo(0.85, 2)
    await page.mouse.down()
    await page.mouse.move(x, y + 100, { steps: 6 })
    await page.mouse.up()
    await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')

    // The automatic height is fractional, so the whole-pixel resized height
    // can round either way. The timer gives up exactly what the panel gained.
    const grownHeight = await height()
    expect(Math.abs(grownHeight - initialHeight - 100)).toBeLessThanOrEqual(1)
    const grownStage = (await stage.boundingBox())!
    expect(initialStage.height - grownStage.height).toBeCloseTo(grownHeight - initialPanel.height, 1)
    expect(Math.round(grownStage.y + grownStage.height)).toBe(Math.round(initialStage.y + initialStage.height))
    const grownFont = await font()
    expect(grownFont).toBeGreaterThan(initialFont * 1.5)
    expect(await overflow()).toBe(0)

    // A long scramble shrinks to fit the same height, then the short one grows back.
    await enterScramble(page, Array(5).fill(SHORT_SCRAMBLE).join(' '))
    expect(await height()).toBe(grownHeight)
    expect(await font()).toBeLessThan(grownFont)
    expect(await overflow()).toBe(0)
    await enterScramble(page, SHORT_SCRAMBLE)
    expect(await font()).toBeCloseTo(grownFont, 1)

    await page.reload()
    await expect(text).toBeVisible({ timeout: 30000 })
    expect(await height()).toBe(grownHeight)

    // Keyboard steps resize, and Space on the focused handle never starts the timer.
    await handle.press('ArrowUp')
    expect(await height()).toBe(grownHeight - 8)
    await page.keyboard.down('Space')
    await page.waitForTimeout(300)
    await page.keyboard.up('Space')
    await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')

    // Phones ignore the saved height and hide the handle.
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(handle).toHaveCount(0)
    await expect(panel).not.toHaveAttribute('data-scramble-resized', 'true')
    await page.setViewportSize({ width: 1440, height: 900 })
    expect(await height()).toBe(grownHeight - 8)

    await handle.dblclick()
    await expect(panel).not.toHaveAttribute('data-scramble-resized', 'true')
    await enterScramble(page, SHORT_SCRAMBLE)
    await expect.poll(height).toBe(initialHeight)
    await expect.poll(font).toBe(initialFont)
  })
}

for (const timerLayout of ['separate', 'merged'] as const) {
  test(`${timerLayout} sidebar width follows its handle, persists and resets`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openTimer(page, [15000], { timerLayout })
    const handle = page.locator('.times-width-handle')
    const side = page.locator('.side-column')
    const main = page.locator('.primary-column')
    const surface = page.getByTestId('timer-surface')
    const gap = timerLayout === 'merged' ? 0 : 8
    // The timer takes exactly the room the column leaves.
    const expectWidth = async (width: number) => {
      await expect(side).toHaveCSS('width', `${width}px`)
      const [left, right] = [(await side.boundingBox())!, (await main.boundingBox())!]
      expect(right.x).toBeCloseTo(left.x + width + gap, 0)
      expect(right.x + right.width).toBeCloseTo(1430, 0)
    }
    await expectWidth(296)

    const grip = (await handle.boundingBox())!
    const x = grip.x + grip.width / 2
    const y = grip.y + grip.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + 100, y, { steps: 6 })
    await page.mouse.up()
    await expect(surface).toHaveAttribute('data-phase', 'idle')
    await expectWidth(396)

    // Space on the focused handle never starts the timer.
    await handle.press('ArrowLeft')
    await page.keyboard.down('Space')
    await page.waitForTimeout(300)
    await page.keyboard.up('Space')
    await expect(surface).toHaveAttribute('data-phase', 'idle')
    await page.reload()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
    await expectWidth(388)

    // Phones stack the panels and have nothing to resize.
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(handle).toHaveCount(0)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expectWidth(388)

    // A small window keeps its narrower default after a reset.
    await handle.dblclick()
    await expectWidth(296)
    await page.setViewportSize({ width: 1100, height: 800 })
    await expect(side).toHaveCSS('width', '270px')
  })
}

test('a long time stays inside the timer beside a widened sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 920, height: 720 })
  await openTimer(page, [754567], { timerLayout: 'separate', useMilliseconds: true, showSolveDelta: false })
  await selectSessionByName(page, 'elsewhere')
  const clock = page.getByTestId('timer-display')
  await expect(clock).toContainText('12:34.567')
  const font = () => clock.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  const initial = await font()
  await page.locator('.times-width-handle').press('End')
  await expect.poll(font).toBeLessThan(initial)
  const spill = await clock.evaluate(el => {
    const digits = document.createRange()
    digits.selectNodeContents(el)
    const [text, stage] = [digits.getBoundingClientRect(), el.closest('.timer-stage')!.getBoundingClientRect()]
    return Math.max(stage.left - text.left, text.right - stage.right)
  })
  expect(spill).toBeLessThanOrEqual(0)
  await page.locator('.times-width-handle').press('Enter')
  await expect.poll(font).toBe(initial)
})

test('Training keeps its own sidebar width beside the timer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000], { timerLayout: 'separate' })
  await page.locator('.times-width-handle').press('Shift+ArrowRight')
  await page.getByTestId('training-nav').click()
  await page.getByRole('button', { name: 'Begin training' }).click()
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  const side = page.locator('.training-sidebar')
  await expect(side).toHaveCSS('width', '296px')
  await page.locator('.times-width-handle').press('ArrowRight')
  await expect(side).toHaveCSS('width', '304px')
  await page.getByRole('button', { name: 'Timer', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm to end session' }).click()
  await expect(page.locator('.side-column')).toHaveCSS('width', '336px')
})

test('Scramble height and Times width are separate for each session and layout', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000])
  const panel = page.locator('.scramble-panel')
  const side = page.locator('.side-column')
  const handle = page.getByTestId('scramble-height-handle')
  const height = async () => Math.round((await panel.boundingBox())!.height)
  const automatic = () => expect(panel).not.toHaveAttribute('data-scramble-resized', 'true')
  const layout = async (value: string) => {
    await page.getByTestId('settings-button').click()
    await page.getByTestId('settings-category-appearance').click()
    await page.getByTestId('timer-layout').click()
    await page.getByTestId(`timer-layout-option-${value}`).click()
    await page.getByTestId('settings-done').click()
  }

  await handle.press('Shift+ArrowDown')
  await page.locator('.times-width-handle').press('Shift+ArrowRight')
  const here = await height()
  await expect(side).toHaveCSS('width', '336px')

  await selectSessionByName(page, 'elsewhere')
  await automatic()
  await expect(side).toHaveCSS('width', '296px')
  await page.locator('.times-width-handle').press('ArrowRight')
  await expect(side).toHaveCSS('width', '304px')

  await selectSessionByName(page, 'here')
  await expect.poll(height).toBe(here)
  await expect(side).toHaveCSS('width', '336px')

  await layout('merged')
  await automatic()
  await expect(side).toHaveCSS('width', '296px')
  await handle.press('Shift+ArrowDown')
  await page.locator('.times-width-handle').press('ArrowRight')
  await expect(panel).toHaveAttribute('data-scramble-resized', 'true')
  await layout('separate')
  await automatic()
  await expect(side).toHaveCSS('width', '296px')
  await layout('cstimer')
  await expect.poll(height).toBe(here)

  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
  await expect.poll(height).toBe(here)
  await expect(side).toHaveCSS('width', '336px')
})

test('csTimer Scramble and Setup panels fit the whole scramble when enlarged', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000])
  const handle = page.getByTestId('scramble-height-handle')
  const text = page.locator('.scramble-text')
  const font = () => text.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  const overflow = () => page.locator('.scramble-body').evaluate(el => el.scrollHeight - el.clientHeight)
  await enterScramble(page, SHORT_SCRAMBLE)
  for (let step = 0; step < 3; step += 1) await handle.press('Shift+ArrowDown')
  const shortFont = await font()
  expect(await overflow()).toBe(0)

  // About as long as a 7×7 scramble.
  await enterScramble(page, Array(6).fill(SHORT_SCRAMBLE).join(' '))
  expect(await font()).toBeLessThan(shortFont)
  expect(await font()).toBeGreaterThan(12)
  expect(await overflow()).toBe(0)
  // The panel now reaches below the button square, where Times covers its left
  // edge. No move may sit behind Times, whatever its width.
  const clearOfTimes = () => page.evaluate(() => {
    const range = document.createRange()
    range.selectNodeContents(document.querySelector('.scramble-text')!)
    const left = Math.min(...Array.from(range.getClientRects(), rect => rect.left))
    return left - document.querySelector('.side-column')!.getBoundingClientRect().right
  })
  expect(await clearOfTimes()).toBeGreaterThanOrEqual(0)
  const times = page.locator('.times-width-handle')
  await times.press('Shift+ArrowRight')
  await times.press('Shift+ArrowRight')
  await expect.poll(overflow).toBe(0)
  expect(await clearOfTimes()).toBeGreaterThanOrEqual(0)
  await times.press('Enter')
  await handle.press('Shift+ArrowUp')
  await expect.poll(overflow).toBe(0)

  await page.getByTestId('training-nav').click()
  await page.getByRole('button', { name: 'Begin training' }).click()
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  for (let step = 0; step < 5; step += 1) {
    await handle.press('Shift+ArrowDown')
    // The text is refitted on the frame after the panel resizes.
    await expect.poll(overflow).toBe(0)
  }
})

test('csTimer automatic height shows a long scramble whole and never splits a Megaminx move', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000])
  const panel = page.locator('.scramble-panel')
  const text = page.locator('.scramble-text')
  const font = () => text.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
  const hidden = () => text.evaluate(el => el.scrollHeight - el.clientHeight
    + el.parentElement!.scrollHeight - el.parentElement!.clientHeight)
  const splitMoves = () => text.evaluate(el => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    const split: string[] = []
    while (walker.nextNode()) {
      const node = walker.currentNode as Text
      for (const match of node.data.matchAll(/\S+/g)) {
        const range = document.createRange()
        range.setStart(node, match.index)
        range.setEnd(node, match.index + match[0].length)
        if (range.getClientRects().length > 1) split.push(match[0])
      }
    }
    return split
  })

  await enterScramble(page, SHORT_SCRAMBLE)
  const shortFont = await font()
  expect(await hidden()).toBe(0)

  const megaminx = Array(7).fill("R-- D++ R-- D-- R++ D-- R-- D-- R++ D++ U'").join(' ')
  for (const scramble of [Array(6).fill(SHORT_SCRAMBLE).join(' '), megaminx]) {
    await enterScramble(page, scramble)
    await expect(panel).not.toHaveAttribute('data-scramble-resized', 'true')
    for (const size of [{ width: 1920, height: 1080 }, { width: 1280, height: 720 }, { width: 1440, height: 900 }]) {
      await page.setViewportSize(size)
      await expect.poll(hidden).toBe(0)
      expect(await font()).toBeGreaterThan(12)
      // The last line stays above the Times column.
      const bottom = await text.evaluate(el => el.getBoundingClientRect().bottom)
      expect(bottom).toBeLessThanOrEqual((await page.locator('.side-column').boundingBox())!.y + 1)
      expect(await splitMoves()).toEqual([])
    }
    expect(await font()).toBeLessThan(shortFont)
  }

  // A short scramble returns to its full size.
  await enterScramble(page, SHORT_SCRAMBLE)
  expect(await font()).toBe(shortFont)
})

test.describe('without a scramble', () => {
  // A service worker would answer the worker request before page.route sees it.
  test.use({ serviceWorkers: 'block' })

  test('csTimer tools panel stays above the side panels while the timer is unavailable', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openTimer(page, [15000])
    await page.getByTestId('cstimer-tools-toggle').click()
    const panel = page.getByTestId('tool-panel')
    await expect(panel).toBeVisible()

    await page.route('**/search-worker-entry*', route => route.abort())
    await page.reload()
    await expect(panel).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('.scramble-error')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByTestId('timer-surface')).toBeDisabled()

    const side = (await page.locator('.side-column').boundingBox())!
    const start = (await panel.boundingBox())!
    const handle = (await page.getByTestId('tool-panel-drag-handle').boundingBox())!
    const grab = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 }
    await page.mouse.move(grab.x, grab.y)
    await page.mouse.down()
    await dragWithinWindow(page, grab.x + side.x + side.width - 120 - start.x, grab.y + side.y + 80 - start.y, 6)
    await page.mouse.up()
    await expect(panel).not.toHaveAttribute('data-interaction')
    expect(await page.evaluate(([x, y]) => Boolean(document.elementFromPoint(x, y)?.closest('[data-testid="tool-panel"]')),
      [side.x + side.width - 60, side.y + 140] as const)).toBe(true)
  })
})

test('csTimer tools panel stays above every workspace panel and can cover the bottom footer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:drawScrambleModeChosen:v1', '1')
  })
  await openTimer(page, [15000])

  await page.getByTestId('cstimer-tools-toggle').click()
  const panel = page.getByTestId('tool-panel')
  const dragHandle = page.getByTestId('tool-panel-drag-handle')
  await expect(panel).toBeVisible()

  const version = page.locator('.session-caption > .app-version')
  await expect(version).toBeVisible()

  // Default anchor starts clear of the bottom footer version text
  const initialPanelBox = (await panel.boundingBox())!
  const versionBox = (await version.boundingBox())!
  expect(initialPanelBox.y + initialPanelBox.height).toBeLessThanOrEqual(versionBox.y + 1)

  const hitInsidePanel = (x: number, y: number) =>
    page.evaluate(([px, py]) => {
      const hit = document.elementFromPoint(px, py)
      return Boolean(hit?.closest('[data-testid="tool-panel"]'))
    }, [x, y] as const)

  const dragPanelTo = async (targetX: number, targetY: number) => {
    const pBox = (await panel.boundingBox())!
    const hBox = (await dragHandle.boundingBox())!
    const startX = hBox.x + hBox.width / 2
    const startY = hBox.y + hBox.height / 2
    const dx = targetX - pBox.x
    const dy = targetY - pBox.y
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await dragWithinWindow(page, startX + dx, startY + dy, 6)
    await page.mouse.up()
    await expect(panel).not.toHaveAttribute('data-interaction')
    return (await panel.boundingBox())!
  }

  // 1. Can move all the way down on top of the bottom-right version footer
  const overVersion = await dragPanelTo(versionBox.x - 40, 900)
  expect(overVersion.y + overVersion.height).toBeGreaterThanOrEqual(899)
  expect(
    await hitInsidePanel(versionBox.x + versionBox.width / 2, versionBox.y + versionBox.height / 2),
  ).toBe(true)

  // 2. Can move over the bottom-left footer space beside the Times panel and persist across reload
  const timesBox = (await page.locator('.side-column').boundingBox())!
  const summaryBox = { x: timesBox.x + timesBox.width + 20, y: 872, width: 90, height: 28 }
  const overSummary = await dragPanelTo(summaryBox.x - 10, 900)
  expect(overSummary.y + overSummary.height).toBeGreaterThanOrEqual(899)
  expect(overSummary.x).toBeLessThanOrEqual(summaryBox.x + 1)
  expect(overSummary.x + overSummary.width).toBeGreaterThanOrEqual(summaryBox.x + Math.min(40, summaryBox.width))
  expect(
    await hitInsidePanel(summaryBox.x + Math.min(24, summaryBox.width / 2), summaryBox.y + summaryBox.height / 2),
  ).toBe(true)

  // Pointer press on the panel over the bottom footer must not arm the timer
  await page.mouse.move(summaryBox.x + 20, summaryBox.y + summaryBox.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(350)
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
  await page.mouse.up()

  await page.reload()
  await expect(panel).toBeVisible({ timeout: 30_000 })
  const restoredOverSummary = (await panel.boundingBox())!
  expect(restoredOverSummary.y + restoredOverSummary.height).toBeGreaterThanOrEqual(899)
  expect(
    await hitInsidePanel(summaryBox.x + Math.min(24, summaryBox.width / 2), summaryBox.y + summaryBox.height / 2),
  ).toBe(true)

  // 3. Stays above the Times sidebar and its width resize handle
  const sideBox = (await page.locator('.side-column').boundingBox())!
  const widthHandleBox = (await page.locator('.times-width-handle').boundingBox())!
  const overSide = await dragPanelTo(sideBox.x + sideBox.width - 120, sideBox.y + 80)
  expect(overSide.x).toBeLessThan(widthHandleBox.x)
  expect(overSide.x + overSide.width).toBeGreaterThan(widthHandleBox.x + widthHandleBox.width)
  expect(
    await hitInsidePanel(sideBox.x + sideBox.width - 60, sideBox.y + 140),
  ).toBe(true)
  expect(
    await hitInsidePanel(widthHandleBox.x + widthHandleBox.width / 2, sideBox.y + 140),
  ).toBe(true)

  // 4. Stays above the top-left csTimer dock (and blocks logo hover underneath)
  const dockBox = (await page.getByTestId('cstimer-dock').boundingBox())!
  const logo = page.getByTestId('cstimer-logo')
  const logoBox = (await logo.boundingBox())!
  await dragPanelTo(dockBox.x, dockBox.y)
  expect(
    await hitInsidePanel(logoBox.x + logoBox.width / 2, logoBox.y + logoBox.height / 2),
  ).toBe(true)
  await page.mouse.move(logoBox.x + logoBox.width / 2, logoBox.y + logoBox.height / 2)
  await expect(logo).toHaveText(/CubeLab/)

  // 5. Stays above the Scramble panel and its bottom height handle
  const scrambleBox = (await page.locator('.scramble-panel').boundingBox())!
  const heightHandleBox = (await page.getByTestId('scramble-height-handle').boundingBox())!
  await dragPanelTo(scrambleBox.x + 80, scrambleBox.y)
  expect(
    await hitInsidePanel(scrambleBox.x + 140, scrambleBox.y + 40),
  ).toBe(true)
  expect(
    await hitInsidePanel(scrambleBox.x + 140, heightHandleBox.y + heightHandleBox.height / 2),
  ).toBe(true)

  // 6. Stays above closed-panel restore buttons (.cl-restore)
  await dragPanelTo(1180, 500)
  await page.getByRole('button', { name: 'Close Scramble' }).click()
  const restoreBox = (await page.locator('.restore-scramble').boundingBox())!
  await dragPanelTo(restoreBox.x, restoreBox.y)
  expect(
    await hitInsidePanel(restoreBox.x + restoreBox.width / 2, restoreBox.y + restoreBox.height / 2),
  ).toBe(true)

  // 7. 3D Draw Scramble floating host layers above the panel and all workspace panels,
  // hides when the Function menu opens, and hides during fullscreen timer
  await dragPanelTo(dockBox.x, dockBox.y)
  await panel.getByRole('button', { name: '3D', exact: true }).click()
  const player = page.getByTestId('draw-scramble-player')
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  await expect.poll(() =>
    page.evaluate(() => {
      const host = document.querySelector<HTMLElement>('.scramble-draw-3d-floating-host')
      const panelEl = document.querySelector<HTMLElement>('[data-testid="tool-panel"]')
      const dockEl = document.querySelector<HTMLElement>('[data-testid="cstimer-dock"]')
      if (!host || !panelEl || !dockEl) return null
      return {
        display: getComputedStyle(host).display,
        hostZ: Number(getComputedStyle(host).zIndex),
        panelZ: Number(getComputedStyle(panelEl).zIndex),
        dockZ: Number(getComputedStyle(dockEl).zIndex),
      }
    }),
  ).toEqual({ display: 'block', hostZ: 13, panelZ: 12, dockZ: 6 })

  await page.getByTestId('tool-select-button').click()
  const toolMenu = page.getByTestId('tool-select-menu')
  await expect(toolMenu).toBeVisible()
  const menuBox = (await toolMenu.boundingBox())!
  expect(
    await page.evaluate(([mx, my]) => {
      const hit = document.elementFromPoint(mx, my)
      return Boolean(hit?.closest('[data-testid="tool-select-menu"]'))
    }, [menuBox.x + menuBox.width / 2, menuBox.y + menuBox.height / 2] as const),
  ).toBe(true)
  expect(
    await page.evaluate(() => getComputedStyle(document.querySelector('.scramble-draw-3d-floating-host')!).display),
  ).toBe('none')
  await page.keyboard.press('Escape')
  await expect(toolMenu).toHaveCount(0)

  // Fullscreen timer hides both the tools panel and its 3D floating host
  await page.keyboard.down('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'ready')
  expect(
    await page.evaluate(() => getComputedStyle(document.querySelector('.scramble-draw-3d-floating-host')!).visibility),
  ).toBe('hidden')
  await page.keyboard.press('Escape')
  await page.keyboard.up('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
  expect(
    await page.evaluate(() => getComputedStyle(document.querySelector('.scramble-draw-3d-floating-host')!).visibility),
  ).toBe('visible')
})

test('csTimer Tools adds panels beside Times and closes them individually', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000])
  const add = page.getByTestId('cstimer-tools-toggle')
  const panels = page.getByTestId('tool-panel')
  await add.click()
  await add.click()
  await expect(panels).toHaveCount(2)
  const right = (await panels.first().boundingBox())!
  const left = (await panels.last().boundingBox())!
  const times = (await page.locator('.side-column').boundingBox())!
  expect(left.x).toBeGreaterThanOrEqual(times.x + times.width)
  expect(left.x + left.width).toBeLessThan(right.x)
  expect(left.y).toBeCloseTo(right.y, 0)
  await page.locator('.times-width-handle').press('ArrowRight')
  expect((await panels.last().boundingBox())!.x).toBeCloseTo(left.x + 8, 0)
  expect(await page.locator('.timer-stage').evaluate(el => getComputedStyle(el).getPropertyValue('--tray'))).toBe('296px')
  await panels.last().getByTestId('tool-panel-close').click()
  await expect(panels).toHaveCount(1)
  await expect(add).toBeFocused()
  expect(await panels.first().boundingBox()).toEqual(right)
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
})

test('Daily Statistics follows the session and Heat Map inspects days without arming', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.clock.setFixedTime(new Date(2026, 11, 21, 12))
  await openTimer(page, [11000, 12000])
  await page.getByTestId('cstimer-tools-toggle').click()
  const panel = page.getByTestId('tool-panel')
  const selectTool = async (name: string) => {
    await panel.getByTestId('tool-select-button').click()
    await page.getByRole('menuitemradio', { name, exact: true }).click()
  }
  await selectTool('Daily Statistics')
  await expect(panel.getByRole('columnheader', { name: 'Solves' })).toContainText('Valid/total')
  await expect(panel.getByRole('cell', { name: '5/5', exact: true })).toBeVisible()
  const meanHeader = panel.getByRole('columnheader', { name: 'Mean' })
  await meanHeader.getByRole('button').click()
  await expect(meanHeader).toHaveAttribute('aria-sort', 'ascending')
  await meanHeader.getByRole('button').press('Enter')
  await expect(meanHeader).toHaveAttribute('aria-sort', 'descending')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
  // A newly drawn calendar picks the day under a resting pointer.
  const awayFromCalendar = () => page.mouse.move(0, 0)
  await selectTool('Heat Map')
  await awayFromCalendar()
  await panel.getByLabel('Heat map scope').selectOption('all')
  await panel.getByRole('button', { name: 'Dec 2026 · 7 solves' }).press('ArrowUp')
  await expect(panel.getByRole('status')).toHaveText('Dec 31, 2026 · 0 solves')
  await panel.getByRole('button', { name: 'Dec 21, 2026 · 7 solves' }).click()
  await expect(panel.getByRole('status')).toHaveText('Dec 21, 2026 · 7 solves')
  await awayFromCalendar()
  await panel.getByLabel('Heat map scope').selectOption('session:elsewhere')
  await expect(panel.getByRole('status')).toHaveText('Dec 2026 · 2 solves')
  await page.getByTestId('session-select').click()
  await page.getByTestId('session-option-elsewhere').click()
  await panel.getByLabel('Heat map scope').selectOption('current')
  await expect(panel.getByRole('status')).toHaveText('Dec 2026 · 2 solves')
  const timer = page.getByTestId('timer-surface')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await panel.getByRole('button', { name: 'Dec 2026 · 2 solves' }).focus()
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(panel.getByRole('status')).toHaveText('Dec 2026 · 3 solves')
  await selectTool('Daily Statistics')
  await expect(panel.getByRole('cell', { name: '3/3', exact: true })).toBeVisible()
})
