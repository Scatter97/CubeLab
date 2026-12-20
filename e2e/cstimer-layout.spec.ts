import { test, expect, type Page } from '@playwright/test'

async function openTimer(page: Page, priorBest: readonly number[]) {
  await page.addInitScript(best => {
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
      version: 20, settings: { inspectionEnabled: false, timerLayout: 'cstimer' },
    }))
  }, priorBest)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30000 })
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
  expect(hubHeaderBox.x).toBeCloseTo(timerDock.x + timerDock.width + 7, 1)
  expect(hubHeaderBox.y).toBeCloseTo(0, 1)
  expect(hubStatsBox.x).toBeCloseTo(timerDock.x, 1)
  expect(hubStatsBox.y).toBeCloseTo(timerDock.y + timerDock.height + 7, 1)
  expect(hubStatsBox.width).toBeCloseTo(timerDock.width, 1)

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
  await expect(page.locator('.training-workspace .segment-clock')).toBeVisible()

  // Narrow mobile checks for Training workspace, Training Hub, and Analytics
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.getByTestId('cstimer-dock')).toBeVisible()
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

test('csTimer Scramble panel resizes vertically with hover-only handle, scales text proportionally, persists, and stays exclusive to csTimer layout', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await openTimer(page, [15000])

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
  await expect(panel).toBeVisible()
  await handle.focus()
  await page.keyboard.press('ArrowDown')
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(handle).toBeHidden()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(handle).toBeVisible()

  // Exclusive to csTimer layout: Separate and Merged layouts must not render the handle
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-appearance').click()
  await page.getByTestId('timer-layout').click()
  await page.getByTestId('timer-layout-option-separate').click()
  await page.getByTestId('settings-done').click()
  await expect(page.getByTestId('scramble-height-handle')).toHaveCount(0)
  await expect(panel).not.toHaveAttribute('data-scramble-resized', 'true')

  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-appearance').click()
  await page.getByTestId('timer-layout').click()
  await page.getByTestId('timer-layout-option-merged').click()
  await page.getByTestId('settings-done').click()
  await expect(page.getByTestId('scramble-height-handle')).toHaveCount(0)
  await expect(panel).not.toHaveAttribute('data-scramble-resized', 'true')

  // Also absent in Training when not using csTimer layout
  await page.getByTestId('training-nav').click()
  await expect(page.getByTestId('training-scramble')).toBeVisible()
  await expect(page.getByTestId('scramble-height-handle')).toHaveCount(0)
})
