import { expect, test } from '@playwright/test'
import { CUBELAB_EVENTS, hasScrambleNet } from '../src/lib/events'
import { chooseTestOption, dragWithinWindow } from './interactions'

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('cubelab:settings:v1')) return
    localStorage.setItem(
      'cubelab:settings:v1',
      JSON.stringify({ version: 12, settings: { inspectionEnabled: false } }),
    )
  })
})

async function waitForReady(page: import('@playwright/test').Page) {
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function openToolPanel(page: import('@playwright/test').Page) {
  await waitForReady(page)
  const panel = page.getByTestId('tool-panel')
  if (await panel.count() === 0) {
    await page.getByTestId('current-tool-button').click()
  }
  await expect(page.getByTestId('tool-panel')).toBeVisible()
}

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return a.x < b.x + b.width && a.x + a.width > b.x &&
    a.y < b.y + b.height && a.y + a.height > b.y
}

async function useMode(
  page: import('@playwright/test').Page,
  mode: 'net' | '3d',
) {
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings).toBeVisible()
  await chooseTestOption(page, 'scramble-draw-mode', mode)
  await settings.getByRole('button', { name: 'Close settings' }).click()
  await expect(settings).toHaveCount(0)
}

async function useEvent(
  page: import('@playwright/test').Page,
  event: (typeof CUBELAB_EVENTS)[number],
) {
  await page.getByTestId('session-settings').click()
  const dialog = page.getByRole('dialog', { name: 'Session settings' })
  await expect(dialog).toBeVisible()
  await chooseTestOption(page, 'session-event-select', event.id)
  await dialog.getByTestId('session-settings-done').click()
  await expect(dialog).toHaveCount(0)
  await expect(page.locator('.scramble-badge')).toContainText(
    `${event.label}`,
  )
}

interface PaletteSignature {
  colored: number
  buckets: Record<string, number>
}

async function readPalette(
  page: import('@playwright/test').Page,
  player: import('@playwright/test').Locator,
): Promise<PaletteSignature> {
  const buffer = await player.screenshot()
  return page.evaluate(async (dataUrl) => {
    const image = new Image()
    image.src = dataUrl
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data
    const buckets = new Map<string, number>()
    let colored = 0
    for (let index = 0; index < pixels.length; index += 4) {
      const r = pixels[index]!
      const g = pixels[index + 1]!
      const b = pixels[index + 2]!
      const a = pixels[index + 3]!
      if (a < 128) continue
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      if (max < 60 || max - min < 50) continue
      colored += 1
      let key: string
      if (r > 150 && g < 100 && b < 100) key = 'red'
      else if (b > 150 && r < 100 && g < 100) key = 'blue'
      else if (r > 150 && g > 150 && b < 100) key = 'yellow'
      else if (g > 150 && b > 150 && r < 100) key = 'cyan'
      else if (g > 130 && r < 120 && b < 120) key = 'green'
      else if (r > 150 && g > 50 && g < 160 && b < 80) key = 'orange'
      else if (r > 150 && g > 150 && b > 150) key = 'white'
      else if (b > 150 && g > 100 && r < 120) key = 'lightblue'
      else key = 'other'
      buckets.set(key, (buckets.get(key) ?? 0) + 1)
    }
    return {
      colored,
      buckets: Object.fromEntries(buckets),
    }
  }, `data:image/png;base64,${buffer.toString('base64')}`)
}

async function readStablePalette(
  page: import('@playwright/test').Page,
  player: import('@playwright/test').Locator,
): Promise<PaletteSignature> {
  let previous = ''
  let palette = await readPalette(page, player)
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await page.waitForTimeout(100)
    const next = await readPalette(page, player)
    const signature = JSON.stringify(next)
    if (signature === previous) return next
    previous = signature
    palette = next
  }
  return palette
}

function expectSamePalette(
  initial: PaletteSignature,
  current: PaletteSignature,
) {
  for (const key of ['red', 'blue', 'yellow', 'green', 'orange', 'white']) {
    const before = initial.buckets[key] ?? 0
    const after = current.buckets[key] ?? 0
    expect(before, `initial ${key} pixels`).toBeGreaterThan(20)
    expect(after, `${key} pixels after navigation`).toBeGreaterThan(
      before * 0.75,
    )
    expect(after, `${key} pixels after navigation`).toBeLessThan(
      before * 1.25,
    )
  }
  expect(current.buckets.cyan ?? 0, 'cyan should not replace yellow').toBeLessThan(
    (initial.buckets.yellow ?? 0) * 0.25,
  )
  expect(
    current.buckets.lightblue ?? 0,
    'light blue should not replace orange',
  ).toBeLessThan((initial.buckets.orange ?? 0) * 0.25)
}



test('first open asks for the 2D net or 3D cube and remembers the choice', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('draw-mode-test-started')) return
    sessionStorage.setItem('draw-mode-test-started', '1')
    localStorage.removeItem('cubelab:drawScrambleModeChosen:v1')
  })
  await waitForReady(page)
  await page.getByTestId('current-tool-button').click()
  const prompt = page.getByTestId('draw-scramble-mode-prompt')
  await expect(prompt).toBeVisible()
  const switchGroup = prompt.getByRole('group', { name: 'Scramble drawing style' })
  expect(
    await switchGroup.evaluate(
      (element) => getComputedStyle(element, '::before').transitionDuration,
    ),
  ).not.toBe('0s')
  await switchGroup.getByRole('button', { name: '3D cube' }).click()
  await expect(switchGroup).toHaveAttribute('data-selected-index', '1')
  await expect(
    switchGroup.getByRole('button', { name: '3D cube' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('tool-panel')).toHaveAttribute('data-mode', 'net')
  await prompt.getByRole('button', { name: 'Confirm' }).click()
  await expect(prompt).toHaveCount(0)
  await expect(page.getByTestId('tool-panel')).toHaveAttribute('data-mode', '3d')
  await page.reload()
  await waitForReady(page)
  if (await page.getByTestId('tool-panel').count() === 0) {
    await page.getByTestId('current-tool-button').click()
  }
  await expect(page.getByTestId('draw-scramble-mode-prompt')).toHaveCount(0)
  await expect(page.getByTestId('tool-panel')).toHaveAttribute('data-mode', '3d')
})

test('3D Draw Scramble fills its canvas', async ({ page, browserName }) => {
  test.skip(
    browserName !== 'chromium',
    'CDP shadow-DOM inspection is Chromium-only',
  )

  await openToolPanel(page)
  await useMode(page, '3d')
  const player = page.getByTestId('draw-scramble-player')
  await expect(player).toHaveCount(1, { timeout: 30_000 })

  // cubing.js renders into a closed shadow root, so use CDP to confirm the
  // canvas gets the panel's full height (a `display: block` override on the
  // host used to collapse it to 0px).
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  const { root } = await cdp.send('DOM.getDocument', {
    depth: -1,
    pierce: true,
  })
  let canvasId: number | null = null
  const findCanvas = (node: {
    nodeName: string
    nodeId: number
    children?: unknown[]
    shadowRoots?: unknown[]
  }) => {
    if (node.nodeName === 'CANVAS') canvasId = node.nodeId
    for (const child of (node.children ?? []) as typeof node[]) {
      findCanvas(child)
    }
    for (const shadow of (node.shadowRoots ?? []) as typeof node[]) {
      findCanvas(shadow)
    }
  }
  findCanvas(root as Parameters<typeof findCanvas>[0])

  expect(canvasId).not.toBeNull()
  const { model } = await cdp.send('DOM.getBoxModel', { nodeId: canvasId! })
  expect(model.height).toBeGreaterThan(0)
  expect(model.width).toBeGreaterThan(0)
})

test('Add tool panel opens the panel, its footer selects the tool and its header closes it', async ({
  page,
}) => {
  await waitForReady(page)

  const toolButton = page.getByTestId('current-tool-button')
  const panel = page.getByTestId('tool-panel')
  await expect(toolButton).toHaveAccessibleName(
    'Add tool panel',
  )
  await expect(panel).toHaveCount(0)

  // Adding a panel does not open a menu.
  await toolButton.click()
  await expect(toolButton).toHaveAccessibleName(
    'Add tool panel',
  )
  await expect(panel).toBeVisible()
  await expect(panel).toHaveAttribute('data-tool', 'drawScramble')
  await expect(panel).toHaveAttribute('data-mode', 'net')
  await expect(page.getByTestId('tool-select-menu')).toHaveCount(0)

  const net = page.getByTestId('scramble-net')
  await expect(net).toBeVisible()
  await expect(net.locator('[data-sticker]')).toHaveCount(54)

  // The panel is anchored inside the bottom-right corner of the timer stage.
  const stageBox = await page.locator('.timer-stage').boundingBox()
  const panelBox = await panel.boundingBox()
  expect(stageBox).not.toBeNull()
  expect(panelBox).not.toBeNull()
  if (stageBox && panelBox) {
    expect(panelBox.x).toBeGreaterThan(stageBox.x + stageBox.width / 2)
    expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(
      stageBox.x + stageBox.width,
    )
    expect(panelBox.y + panelBox.height).toBeLessThanOrEqual(
      stageBox.y + stageBox.height,
    )
  }

  // The Function dropdown lives in the panel footer and opens upward.
  const functionButton = page.getByTestId('tool-select-button')
  await expect(functionButton).toHaveAccessibleName(
    'Function: Draw Scramble',
  )
  await functionButton.click()
  const menu = page.getByTestId('tool-select-menu')
  await expect(menu).toBeVisible()
  await expect(menu).toHaveClass(/is-up/)
  await expect(menu.getByRole('menuitemradio')).toHaveCount(15)
  await expect(
    menu.getByRole('menuitemradio', { name: 'Draw Scramble' }),
  ).toHaveAttribute('aria-checked', 'true')
  await expect(menu.getByRole('menuitemradio', { name: 'None' })).toHaveCount(0)

  const menuBox = await menu.boundingBox()
  const functionBox = await functionButton.boundingBox()
  expect(menuBox).not.toBeNull()
  expect(functionBox).not.toBeNull()
  if (menuBox && functionBox) {
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(functionBox.y)
  }

  // Selecting the active tool keeps the panel open.
  await menu.getByRole('menuitemradio', { name: 'Draw Scramble' }).click()
  await expect(page.getByTestId('tool-select-menu')).toHaveCount(0)
  await expect(panel).toBeVisible()

  const stickerState = () =>
    net
      .locator('[data-sticker]')
      .evaluateAll((stickers) =>
        stickers.map((sticker) => sticker.getAttribute('data-sticker')).join(''),
      )
  const before = await stickerState()
  const scrambleBefore = await page.locator('.scramble-text').innerText()

  await page.getByRole('button', { name: 'Next scramble' }).click()
  await expect
    .poll(() => page.locator('.scramble-text').innerText(), { timeout: 10_000 })
    .not.toBe(scrambleBefore)
  await expect.poll(stickerState, { timeout: 10_000 }).not.toBe(before)

  // 2D/3D remains controlled only by the existing Settings option.
  await useMode(page, '3d')
  await expect(panel).toHaveAttribute('data-mode', '3d')
  await expect(page.getByTestId('draw-scramble-player')).toHaveCount(1, {
    timeout: 30_000,
  })

  // Close just this panel, then reopen the same tool.
  await panel.getByTestId('tool-panel-close').click()
  await expect(panel).toHaveCount(0)
  await expect(toolButton).toHaveAccessibleName(
    'Add tool panel',
  )

  await toolButton.click()
  await expect(panel).toBeVisible()
  await expect(panel).toHaveAttribute('data-tool', 'drawScramble')
  await expect(panel).toHaveAttribute('data-mode', '3d')
})

test('Draw Scramble follows the session event', async ({ page }) => {
  await openToolPanel(page)

  const panel = page.getByTestId('tool-panel')
  const net = page.getByTestId('scramble-net')
  await expect(net).toHaveAttribute('data-size', '3')
  await expect(net.locator('[data-sticker]')).toHaveCount(54)

  await page.getByTestId('session-settings').click()
  const sessionDialog = page.getByRole('dialog', { name: 'Session settings' })
  await expect(sessionDialog).toBeVisible()
  await chooseTestOption(page, 'session-event-select', '222')
  await sessionDialog.getByTestId('session-settings-done').click()
  await expect(sessionDialog).toHaveCount(0)

  // The old scramble is cleared while the 2×2 queue fills, then the panel
  // redraws with a 2×2 grid and the new scramble text.
  await expect(net).toHaveAttribute('data-size', '2', { timeout: 30_000 })
  await expect(net.locator('[data-sticker]')).toHaveCount(24)
  const scramble = await page.locator('.scramble-text').innerText()
  await expect(panel).toHaveAttribute('data-scramble', scramble)
})

test('the panel swallows pointer input instead of arming the timer', async ({
  page,
  browserName,
}) => {
  await openToolPanel(page)
  await page.getByTestId('settings-button').click()
  await chooseTestOption(page, 'timer-input-mode', 'both')
  await page.getByTestId('settings-done').click()
  const timer = page.locator('[data-testid="timer-surface"]')
  const net = page.getByTestId('scramble-net')
  const netBox = await net.boundingBox()
  expect(netBox).not.toBeNull()
  if (!netBox) return

  const centre = {
    x: netBox.x + netBox.width / 2,
    y: netBox.y + netBox.height / 2,
  }

  // Hold on the diagram well past the 300 ms arm delay; the timer must not arm.
  await page.mouse.move(centre.x, centre.y)
  await page.mouse.down()
  await page.waitForTimeout(700)
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await page.mouse.up()
  await expect(timer).toHaveAttribute('data-phase', 'idle')

  // Touch input takes the same pointer path.
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: centre.x, y: centre.y }],
    })
    await page.waitForTimeout(500)
    await expect(timer).toHaveAttribute('data-phase', 'idle')
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    })
    await expect(timer).toHaveAttribute('data-phase', 'idle')
  }

  // A press on the timer stage outside the panel still arms and starts it.
  const stageBox = await page.locator('.timer-stage').boundingBox()
  expect(stageBox).not.toBeNull()
  if (!stageBox) return
  const outside = { x: stageBox.x + 24, y: stageBox.y + 24 }

  await page.mouse.move(outside.x, outside.y)
  await page.mouse.down()
  await expect(timer).toHaveAttribute('data-phase', 'ready', {
    timeout: 3_000,
  })
  await page.mouse.up()
  await expect(timer).toHaveAttribute('data-phase', 'running')

  await page.mouse.click(outside.x, outside.y)
  await expect(timer).toHaveAttribute('data-phase', 'idle')
})

test('the panel stays where it is dropped over the timer and across reloads', async ({
  page,
}) => {
  await openToolPanel(page)
  const panel = page.getByTestId('tool-panel')
  const handle = page.getByTestId('tool-panel-drag-handle')
  const timer = page.locator('[data-testid="timer-surface"]')

  const before = await panel.boundingBox()
  const grip = await handle.boundingBox()
  expect(before).not.toBeNull()
  expect(grip).not.toBeNull()
  const display = await page.getByTestId('timer-display').boundingBox()
  expect(display).not.toBeNull()
  if (!before || !grip || !display) return

  const start = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await expect(panel).toHaveAttribute('data-interaction', 'drag')
  await page.mouse.move(
    start.x + display.x + display.width / 2 - before.x - before.width / 2,
    start.y + display.y + display.height / 2 - before.y - before.height / 2,
    { steps: 8 },
  )
  const held = (await panel.boundingBox())!
  // Dragging a panel never arms the timer.
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await page.mouse.up()
  await expect(panel).not.toHaveAttribute('data-interaction')

  const moved = await panel.boundingBox()
  expect(moved).not.toBeNull()
  if (!moved) return
  expect(overlaps(moved, display)).toBe(true)
  expect(Math.abs(moved.x - held.x)).toBeLessThanOrEqual(1)
  expect(Math.abs(moved.y - held.y)).toBeLessThanOrEqual(1)
  expect(Math.abs(moved.width - before.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(moved.height - before.height)).toBeLessThanOrEqual(1)

  await page.reload()
  await openToolPanel(page)
  const restored = await page.getByTestId('tool-panel').boundingBox()
  expect(restored).not.toBeNull()
  if (!restored) return
  expect(Math.abs(restored.x - moved.x)).toBeLessThanOrEqual(2)
  expect(Math.abs(restored.y - moved.y)).toBeLessThanOrEqual(2)
})

test('renderer dimensions stay frozen during 3D resize', async ({ page }) => {
  await waitForReady(page)
  await page.getByTestId('current-tool-button').click()
  await expect(page.getByTestId('tool-panel')).toBeVisible()

  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await chooseTestOption(page, 'scramble-draw-mode', '3d')
  await settings.getByRole('button', { name: 'Close settings' }).click()
  await expect(settings).toHaveCount(0)

  const readDims = () =>
    page.evaluate(() => {
      const player = document.querySelector('twisty-player') as HTMLElement | null
      return { player: player ? { w: player.clientWidth, h: player.clientHeight } : null }
    })

  await page.waitForTimeout(1500)
  const before = await readDims()
  expect(before.player).not.toBeNull()

  const resize = page.getByTestId('tool-panel-resize-handle')
  const rb = (await resize.boundingBox())!
  await page.mouse.move(rb.x + rb.width / 2, rb.y + rb.height / 2)
  await page.mouse.down()

  const observed: { pw: number; ph: number }[] = []
  let scaleSeen = false
  for (let i = 0; i < 6; i++) {
    await page.mouse.move(rb.x + rb.width / 2 - (i + 1) * 12, rb.y + rb.height / 2 - (i + 1) * 8, { steps: 1 })
    await page.waitForTimeout(60)
    const d = await readDims()
    if (d.player) observed.push({ pw: d.player.w, ph: d.player.h })
    // Ghost outline follows the proposed size.
    const ghostW = await page.getByTestId('tool-panel-ghost').evaluate((el) => el.getBoundingClientRect().width).catch(() => 0)
    if (ghostW && ghostW !== (before.player?.w ?? 0)) scaleSeen = true
  }
  await page.mouse.up()
  await page.waitForTimeout(500)

  for (const o of observed) {
    expect(o.pw).toBe(before.player!.w)
    expect(o.ph).toBe(before.player!.h)
  }
  expect(scaleSeen).toBe(true)
  const viz = await page.getByTestId('draw-scramble-player').getAttribute('visualization')
  expect(viz).toBe('PG3D')
})

test('the panel resizes from its corner handle and keeps the size', async ({
  page,
}) => {
  await openToolPanel(page)
  const panel = page.getByTestId('tool-panel')
  const handle = page.getByTestId('tool-panel-drag-handle')
  const resize = page.getByTestId('tool-panel-resize-handle')

  // Move the panel away from the stage edge so it has room to grow.
  const grip = await handle.boundingBox()
  expect(grip).not.toBeNull()
  if (!grip) return
  const gripCentre = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 }
  await page.mouse.move(gripCentre.x, gripCentre.y)
  await page.mouse.down()
  await page.mouse.move(gripCentre.x - 150, gripCentre.y - 100, { steps: 8 })
  await page.mouse.up()

  const before = await panel.boundingBox()
  const corner = await resize.boundingBox()
  expect(before).not.toBeNull()
  expect(corner).not.toBeNull()
  if (!before || !corner) return
  // The resize handle lives in the top-left corner of the panel.
  expect(corner.x).toBeLessThanOrEqual(before.x + 4)
  expect(corner.y).toBeLessThanOrEqual(before.y + 4)

  const cornerCentre = {
    x: corner.x + corner.width / 2,
    y: corner.y + corner.height / 2,
  }
  await page.mouse.move(cornerCentre.x, cornerCentre.y)
  await page.mouse.down()
  await expect(panel).toHaveAttribute('data-interaction', 'resize')
  await page.mouse.move(cornerCentre.x - 70, cornerCentre.y - 50, { steps: 8 })
  await page.mouse.up()
  await expect(panel).not.toHaveAttribute('data-interaction')

  const resized = await panel.boundingBox()
  expect(resized).not.toBeNull()
  if (!resized) return
  expect(resized.width).toBeGreaterThan(before.width + 40)
  expect(resized.height).toBeGreaterThan(before.height + 30)
  // Resizing keeps the bottom-right fixed, even when the panel covers the readout.
  expect(
    Math.abs(resized.x + resized.width - (before.x + before.width)),
  ).toBeLessThanOrEqual(1)
  expect(
    Math.abs(resized.y + resized.height - (before.y + before.height)),
  ).toBeLessThanOrEqual(1)

  await page.reload()
  await openToolPanel(page)
  const restored = await page.getByTestId('tool-panel').boundingBox()
  expect(restored).not.toBeNull()
  if (!restored) return
  expect(Math.abs(restored.width - resized.width)).toBeLessThanOrEqual(2)
  expect(Math.abs(restored.height - resized.height)).toBeLessThanOrEqual(2)
})

test('the 2D/3D switch stays inside the panel at its minimum width', async ({
  page,
}) => {
  await openToolPanel(page)
  const panel = page.getByTestId('tool-panel')
  const resize = page.getByTestId('tool-panel-resize-handle')
  const modeSwitch = panel.locator('.tool-mode-buttons')
  const prompt = page.getByTestId('draw-scramble-mode-prompt')
  if (await prompt.count() > 0) {
    await prompt.getByRole('button', { name: 'Confirm' }).click()
  }
  await expect(modeSwitch).toBeVisible()

  // The handle is the top-left corner; dragging it right/down shrinks the
  // panel until the layout clamps it to the minimum size.
  const corner = await resize.boundingBox()
  expect(corner).not.toBeNull()
  if (!corner) return
  const cornerCentre = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 }
  await page.mouse.move(cornerCentre.x, cornerCentre.y)
  await page.mouse.down()
  await dragWithinWindow(page, cornerCentre.x + 400, cornerCentre.y + 400, 8)
  await page.mouse.up()
  await expect(panel).not.toHaveAttribute('data-interaction')

  const panelBox = await panel.boundingBox()
  expect(panelBox).not.toBeNull()
  if (!panelBox) return
  expect(panelBox.width).toBeLessThanOrEqual(160)
  for (const name of ['2D', '3D']) {
    const box = await modeSwitch.getByRole('button', { name }).boundingBox()
    expect(box).not.toBeNull()
    if (!box) return
    expect(box.x).toBeGreaterThanOrEqual(panelBox.x)
    expect(box.x + box.width).toBeLessThanOrEqual(panelBox.x + panelBox.width)
  }
})

test('the 2D net uses the standard six-face colours in both themes', async ({
  page,
}) => {
  await openToolPanel(page)
  const net = page.getByTestId('scramble-net')

  const stickerFills = () =>
    net.locator('[data-sticker]').evaluateAll((stickers) => {
      const fills: Record<string, string> = {}
      const counts: Record<string, number> = {}
      for (const sticker of stickers) {
        const face = sticker.getAttribute('data-sticker') ?? ''
        counts[face] = (counts[face] ?? 0) + 1
        fills[face] ??= getComputedStyle(sticker).fill
      }
      return { fills, counts }
    })

  const expected = {
    U: 'rgb(255, 255, 255)',
    D: 'rgb(255, 255, 0)',
    F: 'rgb(0, 255, 0)',
    B: 'rgb(0, 0, 255)',
    R: 'rgb(255, 0, 0)',
    L: 'rgb(255, 128, 0)',
  } as const

  const light = await stickerFills()
  for (const [face, fill] of Object.entries(expected)) {
    expect(light.fills[face]).toBe(fill)
    expect(light.counts[face]).toBe(9)
  }

  // The palette is identical in the dark theme.
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await chooseTestOption(page, 'theme-setting', 'dark')
  await settings.getByRole('button', { name: 'Close settings' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  const dark = await stickerFills()
  for (const [face, fill] of Object.entries(expected)) {
    expect(dark.fills[face]).toBe(fill)
  }
})

test('the 3D view uses the colour-corrected PG3D renderer', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'CDP shadow-DOM inspection is Chromium-only',
  )

  await openToolPanel(page)
  await useMode(page, '3d')
  const player = page.getByTestId('draw-scramble-player')
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  // PG3D reads the palette we rewrite before the player builds; Cube3D (the
  // 3×3×3 default) hardcodes its own colours inside cubing.js.
  await expect(player).toHaveAttribute('visualization', 'PG3D')

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  const { root } = await cdp.send('DOM.getDocument', {
    depth: -1,
    pierce: true,
  })
  let canvasId: number | null = null
  const findCanvas = (node: {
    nodeName: string
    nodeId: number
    children?: unknown[]
    shadowRoots?: unknown[]
  }) => {
    if (node.nodeName === 'CANVAS') canvasId = node.nodeId
    for (const child of (node.children ?? []) as typeof node[]) {
      findCanvas(child)
    }
    for (const shadow of (node.shadowRoots ?? []) as typeof node[]) {
      findCanvas(shadow)
    }
  }
  findCanvas(root as Parameters<typeof findCanvas>[0])
  expect(canvasId).not.toBeNull()
  const { model } = await cdp.send('DOM.getBoxModel', { nodeId: canvasId! })
  expect(model.width).toBeGreaterThan(0)
  expect(model.height).toBeGreaterThan(0)
})

test('3D sticker colours survive repeated Timer/Analytics navigation', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await openToolPanel(page)
  await useMode(page, '3d')
  const panel = page.getByTestId('tool-panel')
  const player = page.getByTestId('draw-scramble-player')
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  const scramble = await page.locator('.scramble-text').innerText()
  const initial = await readStablePalette(page, player)
  expect(initial.colored).toBeGreaterThan(1_000)
  await page.evaluate(() => {
    const element = document.querySelector('twisty-player')
    ;(window as unknown as { __cubelabPlayer: Element | null }).__cubelabPlayer =
      element
  })

  for (let roundTrip = 0; roundTrip < 5; roundTrip += 1) {
    await page.getByTestId('analytics-nav').click()
    await expect(
      page.getByRole('heading', { name: 'Analytics', exact: true }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Timer' }).click()
    await expect(player).toHaveCount(1, { timeout: 30_000 })
    await expect
      .poll(() =>
        page.evaluate(() => {
          const stored = (
            window as unknown as { __cubelabPlayer?: Element | null }
          ).__cubelabPlayer
          return stored === document.querySelector('twisty-player')
        }),
      )
      .toBe(true)
    await expect(page.locator('.scramble-text')).toHaveText(scramble)
    const current = await readStablePalette(page, player)
    expectSamePalette(initial, current)
  }

  // Tool and 2D/3D switches reuse the same viewer instead of allocating more.
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Time Trend' }).click()
  await expect(player).toBeHidden()
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Draw Scramble' }).click()
  await expect(player).toBeVisible({ timeout: 30_000 })
  expect(
    await page.evaluate(() => {
      const stored = (
        window as unknown as { __cubelabPlayer?: Element | null }
      ).__cubelabPlayer
      return stored === document.querySelector('twisty-player')
    }),
  ).toBe(true)
  expectSamePalette(initial, await readStablePalette(page, player))

  await useMode(page, 'net')
  await expect(panel).toHaveAttribute('data-mode', 'net')
  await expect(page.getByTestId('scramble-net')).toBeVisible()
  await useMode(page, '3d')
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  expect(
    await page.evaluate(() => {
      const stored = (
        window as unknown as { __cubelabPlayer?: Element | null }
      ).__cubelabPlayer
      return stored === document.querySelector('twisty-player')
    }),
  ).toBe(true)
  expectSamePalette(initial, await readStablePalette(page, player))

  const twoByTwo = CUBELAB_EVENTS.find((event) => event.id === '222')!
  await useEvent(page, twoByTwo)
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  await expect(player).toHaveAttribute('puzzle', twoByTwo.puzzleId)
  expect(
    await page.evaluate(() => {
      const stored = (
        window as unknown as { __cubelabPlayer?: Element | null }
      ).__cubelabPlayer
      return stored === document.querySelector('twisty-player')
    }),
  ).toBe(true)
  const resized = await readStablePalette(page, player)
  expect(resized.colored).toBeGreaterThan(300)
  for (const key of ['red', 'blue', 'yellow', 'green', 'orange']) {
    expect(resized.buckets[key] ?? 0, `${key} after event change`).toBeGreaterThan(
      20,
    )
  }
})

test('2D Draw Scramble shows an honest unavailable state for puzzles without a net', async ({
  page,
}) => {
  await openToolPanel(page)
  const panel = page.getByTestId('tool-panel')

  test.setTimeout(120_000)
  for (const event of CUBELAB_EVENTS.filter((item) => !hasScrambleNet(item) && !item.relay)) {
    await useEvent(page, event)
    await expect(panel).toHaveAttribute('data-mode', 'net')
    await expect(
      page.getByTestId('draw-scramble-unavailable'),
    ).toContainText(`2D net is not available for ${event.label}`)
    await expect(page.getByTestId('scramble-net')).toHaveCount(0)
    await expect(panel).toBeVisible()
  }
})

test('2D Draw Scramble draws the FTO in two halves without overflowing', async ({
  page,
}) => {
  await openToolPanel(page)
  await useEvent(page, CUBELAB_EVENTS.find((item) => item.id === 'fto')!)
  const net = page.getByTestId('scramble-net')
  await expect(net).toHaveAttribute('data-puzzle', 'fto', { timeout: 30_000 })
  await expect(net.locator('[data-sticker]')).toHaveCount(72)
  for (const face of ['U', 'F', 'R', 'L', 'B', 'BR', 'BL', 'D']) {
    await expect(net.locator(`[data-sticker="${face}"]`)).toHaveCount(9)
  }
  const stage = (await page.locator('.scramble-draw-stage').boundingBox())!
  const box = (await net.boundingBox())!
  expect(box.width).toBeGreaterThan(100)
  expect(box.x).toBeGreaterThanOrEqual(stage.x - 1)
  expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width + 1)
  expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height + 1)
})

test('MBLD shows five numbered lines and draws one cube at a time in 2D and 3D', async ({
  page,
}) => {
  await openToolPanel(page)
  await useEvent(page, CUBELAB_EVENTS.find((item) => item.id === '333mbf')!)
  const text = page.locator('.scramble-text')
  await expect(text).toContainText('5) ', { timeout: 30_000 })
  const lines = (await text.innerText()).split('\n')
  expect(lines.map((line) => line.slice(0, 3))).toEqual(['1) ', '2) ', '3) ', '4) ', '5) '])

  const picker = page.getByRole('group', { name: 'Cube to draw' })
  const net = page.getByTestId('scramble-net')
  await expect(picker).toContainText('Cube 1 of 5')
  await expect(net.locator('[data-sticker]')).toHaveCount(54)
  const first = await net.innerHTML()
  await picker.getByRole('button', { name: 'Next cube' }).click()
  await expect(picker).toContainText('Cube 2 of 5')
  expect(await net.innerHTML()).not.toBe(first)

  await useMode(page, '3d')
  const player = page.getByTestId('draw-scramble-player')
  await expect(player).toHaveAttribute('alg', lines[1]!.slice(3), { timeout: 30_000 })
  await picker.getByRole('button', { name: 'Next cube' }).click()
  await expect(player).toHaveAttribute('alg', lines[2]!.slice(3))
})

test('3D Draw Scramble renders every supported non-cube puzzle', async ({
  page,
}) => {
  await openToolPanel(page)
  await useMode(page, '3d')
  const panel = page.getByTestId('tool-panel')

  test.setTimeout(90_000)
  for (const event of CUBELAB_EVENTS.filter((item) => item.cubeSize === null && item.puzzleId)) {
    await useEvent(page, event)
    // The shared player retains its old attributes until generation completes.
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 25_000 })
    const player = page.getByTestId('draw-scramble-player')
    await expect(player).toHaveCount(1, { timeout: 30_000 })
    await expect(player).toHaveAttribute('puzzle', event.puzzleId)
    await expect(panel.locator('.scramble-draw-status')).toHaveCount(0)
  }
})

test('panel visibility persists across reload', async ({ page }) => {
  await waitForReady(page)
  const toolButton = page.getByTestId('current-tool-button')
  const panel = page.getByTestId('tool-panel')

  // First visit defaults to closed.
  await expect(panel).toHaveCount(0)

  // Open, then reload -> still open.
  await toolButton.click()
  await expect(panel).toBeVisible()

  await page.reload()
  await waitForReady(page)
  await expect(page.getByTestId('tool-panel')).toBeVisible()

  // Close, then reload -> stays closed.
  await panel.getByTestId('tool-panel-close').click()
  await expect(page.getByTestId('tool-panel')).toHaveCount(0)
  await page.reload()
  await waitForReady(page)
  await expect(page.getByTestId('tool-panel')).toHaveCount(0)
})

test('invalid stored visibility defaults to closed', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'garbage')
  })
  await waitForReady(page)
  await expect(page.getByTestId('tool-panel')).toHaveCount(0)
})

test('open panel with moved layout persists visibility and position', async ({ page }) => {
  await waitForReady(page)
  await page.getByTestId('current-tool-button').click()
  await expect(page.getByTestId('tool-panel')).toBeVisible()

  // move panel
  const handle = page.getByTestId('tool-panel-drag-handle')
  const hb = (await handle.boundingBox())!
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2)
  await page.mouse.down()
  await page.mouse.move(hb.x + hb.width / 2 - 80, hb.y + hb.height / 2 - 50, { steps: 4 })
  await page.mouse.up()

  const moved = await page.getByTestId('tool-panel').boundingBox()
  expect(moved).not.toBeNull()

  await page.reload()
  await waitForReady(page)
  const restored = page.getByTestId('tool-panel')
  await expect(restored).toBeVisible()
  const rb = await restored.boundingBox()
  expect(rb).not.toBeNull()
  if (moved && rb) {
    expect(Math.abs(rb.x - moved.x)).toBeLessThanOrEqual(2)
    expect(Math.abs(rb.y - moved.y)).toBeLessThanOrEqual(2)
  }
})

test('variable cubes resize the net and relays draw each leg with its own puzzle', async ({ page }) => {
  test.setTimeout(60_000)
  await openToolPanel(page)
  const net = page.getByTestId('scramble-net')
  await useEvent(page, CUBELAB_EVENTS.find(item => item.id === 'cubennn')!)
  await expect(net).toHaveAttribute('data-size', '12')
  await page.getByLabel('Cube size', { exact: true }).selectOption('14')
  await expect(net).toHaveAttribute('data-size', '14')
  await expect(page.locator('.scramble-text')).toHaveText(/^14×14 /)
  await expect(net.locator('[data-sticker]')).toHaveCount(6 * 14 * 14)
  await useEvent(page, CUBELAB_EVENTS.find(item => item.id === 'rmngf')!)
  await expect(net).toHaveAttribute('data-size', '2', { timeout: 25_000 })
  const pick = page.getByRole('group', { name: 'Cube to draw' })
  await expect(pick).toContainText('2×2 1 of 10')
  for (const size of [3, 4, 5, 3]) {
    await pick.getByRole('button', { name: 'Next cube' }).click()
    await expect(net).toHaveAttribute('data-size', String(size))
  }
  await pick.getByRole('button', { name: 'Next cube' }).click()
  await expect(page.getByTestId('draw-scramble-unavailable')).toContainText('Pyraminx')
  await useMode(page, '3d')
  await expect(page.getByTestId('draw-scramble-player')).toHaveAttribute('puzzle', 'pyraminx')
})

async function setDrawScrambleRotate(
  page: import('@playwright/test').Page,
  enabled: boolean,
) {
  await page.getByTestId('settings-button').click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await expect(settings).toBeVisible()
  const toggle = settings.getByTestId('scramble-draw-rotate')
  if (await toggle.isChecked() !== enabled) await toggle.click()
  await expect(toggle).toBeChecked({ checked: enabled })
  await settings.getByRole('button', { name: 'Close settings' }).click()
  await expect(settings).toHaveCount(0)
}

async function readOrbit(page: import('@playwright/test').Page) {
  return page.evaluate(async () => {
    const player = document.querySelector('twisty-player') as HTMLElement & {
      experimentalModel: {
        twistySceneModel: {
          orbitCoordinates: {
            get: () => Promise<{ latitude: number; longitude: number; distance: number }>
          }
        }
      }
    }
    return player.experimentalModel.twistySceneModel.orbitCoordinates.get()
  })
}

async function dragPlayer(
  page: import('@playwright/test').Page,
  dx: number,
  dy: number,
) {
  const player = page.getByTestId('draw-scramble-player')
  const box = await player.boundingBox()
  expect(box).not.toBeNull()
  if (!box) return
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(600)
}

test('3D Draw Scramble stays still until drag-to-rotate is turned on', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'CDP shadow-DOM inspection is Chromium-only',
  )

  await openToolPanel(page)
  await useMode(page, '3d')
  const panel = page.getByTestId('tool-panel')
  const player = page.getByTestId('draw-scramble-player')
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  await expect(panel).not.toHaveAttribute('data-rotate')
  await expect(player).toHaveAttribute('experimental-drag-input', 'none')

  const beforePanel = await panel.boundingBox()
  const scramble = await page.locator('.scramble-text').innerText()
  const beforeOrbit = await readOrbit(page)
  await dragPlayer(page, 70, 40)
  const afterOff = await readOrbit(page)
  expect(afterOff.latitude).toBeCloseTo(beforeOrbit.latitude, 1)
  expect(afterOff.longitude).toBeCloseTo(beforeOrbit.longitude, 1)
  expect(await panel.boundingBox()).toEqual(beforePanel)

  await setDrawScrambleRotate(page, true)
  await expect(panel).toHaveAttribute('data-rotate', 'true')
  await expect(player).toHaveAttribute('experimental-drag-input', 'auto')
  await expect
    .poll(async () => (await readOrbit(page)).longitude, { timeout: 5_000 })
    .toBeCloseTo(beforeOrbit.longitude, 1)

  await dragPlayer(page, 80, -30)
  const afterOn = await readOrbit(page)
  expect(
    Math.abs(afterOn.longitude - beforeOrbit.longitude) +
      Math.abs(afterOn.latitude - beforeOrbit.latitude),
  ).toBeGreaterThan(5)
  expect(await panel.boundingBox()).toEqual(beforePanel)
  await expect(page.locator('.scramble-text')).toHaveText(scramble)
  await expect(player).toHaveAttribute('alg', scramble)

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('DOM.enable')
  const { root } = await cdp.send('DOM.getDocument', {
    depth: -1,
    pierce: true,
  })
  let canvasId: number | null = null
  const findCanvas = (node: {
    nodeName: string
    nodeId: number
    children?: unknown[]
    shadowRoots?: unknown[]
  }) => {
    if (node.nodeName === 'CANVAS') canvasId = node.nodeId
    for (const child of (node.children ?? []) as typeof node[]) {
      findCanvas(child)
    }
    for (const shadow of (node.shadowRoots ?? []) as typeof node[]) {
      findCanvas(shadow)
    }
  }
  findCanvas(root as Parameters<typeof findCanvas>[0])
  expect(canvasId).not.toBeNull()
  const { model } = await cdp.send('DOM.getBoxModel', { nodeId: canvasId! })
  expect(model.width).toBeGreaterThan(0)
  expect(model.height).toBeGreaterThan(0)

  await page.reload()
  await openToolPanel(page)
  await expect(page.getByTestId('tool-panel')).toHaveAttribute('data-mode', '3d')
  await expect(page.getByTestId('tool-panel')).toHaveAttribute('data-rotate', 'true')

  await setDrawScrambleRotate(page, false)
  await expect(page.getByTestId('tool-panel')).not.toHaveAttribute('data-rotate')
  await expect
    .poll(async () => (await readOrbit(page)).longitude, { timeout: 5_000 })
    .toBeCloseTo(beforeOrbit.longitude, 1)
})

test('dragging a rotatable 3D Draw Scramble does not arm the timer', async ({
  page,
}) => {
  await openToolPanel(page)
  await useMode(page, '3d')
  await setDrawScrambleRotate(page, true)
  await page.getByTestId('settings-button').click()
  await chooseTestOption(page, 'timer-input-mode', 'both')
  await page.getByTestId('settings-done').click()

  const player = page.getByTestId('draw-scramble-player')
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  const timer = page.locator('[data-testid="timer-surface"]')
  const box = await player.boundingBox()
  expect(box).not.toBeNull()
  if (!box) return

  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(700)
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2 + 20, { steps: 4 })
  await page.mouse.up()
  await expect(timer).toHaveAttribute('data-phase', 'idle')
})
