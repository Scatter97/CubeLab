import { expect, test, type Page } from '@playwright/test'
import { CUBE_FACES, cubeNetForScramble } from '../src/lib/cubeNet'

const SOLVE_SCRAMBLE = "D F U2 B L' D' R2 F L' F R2 F R2 L2 U2 F' D2 F' R2 B' L2"
const OTHER_SCRAMBLE = "R2 U2 F2 D2 L2 B2 R U R' U'"

async function seed(page: Page, settings: Record<string, unknown> = {}, drawMode?: 'net' | '3d', drawRotate?: boolean) {
  await page.addInitScript(({ solveScramble, otherScramble, settings, drawMode, drawRotate }) => {
    if (sessionStorage.getItem('seeded-solve-diagram')) return
    sessionStorage.setItem('seeded-solve-diagram', '1')
    const now = Date.now()
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 11,
      activeSessionId: 'main',
      sessions: [{
        id: 'main',
        name: 'Main',
        event: '333',
        createdAt: now,
        updatedAt: now,
        solves: [
          {
            id: 'solve-2',
            rawMs: 14_420,
            event: '333',
            createdAt: now - 1_000,
            penalty: 'none',
            comment: 'two move cross',
            scramble: solveScramble,
          },
          {
            id: 'solve-1',
            rawMs: 16_080,
            event: '333',
            createdAt: now - 60_000,
            penalty: 'none',
            comment: '',
            scramble: otherScramble,
          },
        ],
      }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 44,
      settings: { inspectionEnabled: false, holdDurationMs: 0, ...settings },
    }))
    if (drawMode) {
      localStorage.setItem('cubelab:drawScrambleMode:v1', drawMode)
      localStorage.setItem('cubelab:drawScrambleModeChosen:v1', '1')
    }
    if (drawRotate !== undefined) {
      localStorage.setItem('cubelab:drawScrambleRotate:v1', drawRotate ? '1' : '0')
    }
  }, { solveScramble: SOLVE_SCRAMBLE, otherScramble: OTHER_SCRAMBLE, settings, drawMode, drawRotate })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

function expectedNetStickers(scramble: string): string {
  const net = cubeNetForScramble(scramble, 3)
  if (!net) throw new Error('Expected valid cube net')
  return CUBE_FACES.flatMap((face) => net.faces[face].flat()).join('')
}

async function countColoredPixels(page: Page, locator: import('@playwright/test').Locator): Promise<number> {
  const buffer = await locator.screenshot()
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
    let colored = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3]! < 128) continue
      const max = Math.max(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!)
      const min = Math.min(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!)
      if (max >= 60 && max - min >= 50) colored += 1
    }
    return colored
  }, `data:image/png;base64,${buffer.toString('base64')}`)
}

async function waitForColoredPlayer(page: Page, player: import('@playwright/test').Locator) {
  await expect(player).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() => countColoredPixels(page, player), { timeout: 20_000 })
    .toBeGreaterThan(300)
}

test('shows the solve 2D net in the averages solve card and detailed list menu', async ({ page }) => {
  await seed(page, { solvesView: 'averages' }, 'net')

  // Averages solve card
  await page.getByTestId('latest-main').click()
  const card = page.getByRole('menu', { name: 'Solve 2 actions' })
  await expect(card).toBeVisible()
  await card.getByRole('menuitem', { name: 'Show 2D net' }).click()
  const cardDiagram = card.getByTestId('solve-scramble-diagram')
  await expect(cardDiagram).toHaveAttribute('data-mode', 'net')
  const cardStickers = await cardDiagram.getByTestId('scramble-net').locator('[data-sticker]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-sticker')).join(''),
  )
  expect(cardStickers).toBe(expectedNetStickers(SOLVE_SCRAMBLE))
  const cardBox = await card.boundingBox()
  const viewport = page.viewportSize()!
  expect(cardBox).not.toBeNull()
  expect(cardBox!.x).toBeGreaterThanOrEqual(0)
  expect(cardBox!.y).toBeGreaterThanOrEqual(0)
  expect(cardBox!.x + cardBox!.width).toBeLessThanOrEqual(viewport.width)
  expect(cardBox!.y + cardBox!.height).toBeLessThanOrEqual(viewport.height)

  await card.getByRole('menuitem', { name: 'Hide 2D net' }).click()
  await expect(cardDiagram).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Switch to detailed list and open older solve
  await page.getByTestId('settings-button').click()
  await page.getByTestId('settings-category-statistics').click()
  await page.getByTestId('solves-view').click()
  await page.getByTestId('solves-view-option-list').click()
  await page.getByTestId('settings-done').click()

  await page.getByTestId('history-main').nth(1).click()
  const listMenu = page.getByRole('menu', { name: 'Solve 1 actions' })
  await listMenu.getByRole('menuitem', { name: 'Show 2D net' }).click()
  const listStickers = await listMenu.getByTestId('scramble-net').locator('[data-sticker]').evaluateAll((els) =>
    els.map((el) => el.getAttribute('data-sticker')).join(''),
  )
  expect(listStickers).toBe(expectedNetStickers(OTHER_SCRAMBLE))
  expect(listStickers).not.toBe(cardStickers)
})

test('shows the solve 3D cube alongside an open 3D Draw Scramble panel and preserves menu on rotate drag', async ({ page }) => {
  test.setTimeout(90_000)
  await seed(page, { solvesView: 'averages' }, '3d', true)

  // Open live Draw Scramble tool panel in 3D mode
  await page.getByTestId('current-tool-button').click()
  const toolPlayer = page.getByTestId('draw-scramble-player')
  await waitForColoredPlayer(page, toolPlayer)
  const liveScramble = (await page.locator('.scramble-text').innerText()).trim()
  await expect(toolPlayer).toHaveAttribute('alg', liveScramble)

  // Open solve card and show 3D diagram for that solve
  await page.getByTestId('latest-main').click()
  const card = page.getByRole('menu', { name: 'Solve 2 actions' })
  await card.getByRole('menuitem', { name: 'Show 3D' }).click()
  const solvePlayer = page.getByTestId('solve-scramble-player')
  await expect(solvePlayer).toHaveAttribute('alg', SOLVE_SCRAMBLE)
  await waitForColoredPlayer(page, solvePlayer)

  // Verify solve player sits inside the solve menu's diagram box
  const diagramBox = await card.getByTestId('solve-scramble-diagram').boundingBox()
  const playerBox = await solvePlayer.boundingBox()
  expect(diagramBox).not.toBeNull()
  expect(playerBox).not.toBeNull()
  expect(playerBox!.x).toBeGreaterThanOrEqual(diagramBox!.x - 2)
  expect(playerBox!.y).toBeGreaterThanOrEqual(diagramBox!.y - 2)
  expect(playerBox!.x + playerBox!.width).toBeLessThanOrEqual(diagramBox!.x + diagramBox!.width + 2)
  expect(playerBox!.y + playerBox!.height).toBeLessThanOrEqual(diagramBox!.y + diagramBox!.height + 2)

  // Both 3D players stay rendered and distinct
  await expect(toolPlayer).toHaveAttribute('alg', liveScramble)
  await expect.poll(() => countColoredPixels(page, toolPlayer)).toBeGreaterThan(300)

  // Dragging to rotate the 3D solve cube does not close the solve menu
  const cx = playerBox!.x + playerBox!.width / 2
  const cy = playerBox!.y + playerBox!.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  await page.mouse.move(cx + 36, cy - 20, { steps: 5 })
  await page.mouse.up()
  await expect(card).toBeVisible()
  await expect(solvePlayer).toBeVisible()

  // Hiding the diagram or closing the menu hides the solve player while keeping the tool player
  await card.getByRole('menuitem', { name: 'Hide 3D' }).click()
  await expect(solvePlayer).toBeHidden()
  await expect(toolPlayer).toBeVisible()
})

test('supports 2D net and top-layer 3D cube in the csTimer solve menu dialog', async ({ page }) => {
  test.setTimeout(90_000)
  await seed(page, { csTimerSolveMenu: true }, 'net', false)

  await page.getByTestId('history-main').first().click()
  const dialog = page.getByRole('dialog', { name: 'Solve #2' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Show 2D net' }).click()
  await expect(dialog.getByTestId('scramble-net')).toBeVisible()
  await dialog.getByRole('button', { name: 'Hide 2D net' }).click()
  await expect(dialog.getByTestId('scramble-net')).toHaveCount(0)
  await page.keyboard.press('Escape')

  // Switch Draw Scramble visualization to 3D via Settings
  await page.getByTestId('settings-button').click()
  await page.getByTestId('scramble-draw-mode').click()
  await page.getByRole('option', { name: '3D puzzle' }).click()
  await page.getByTestId('settings-done').click()

  await page.getByTestId('history-main').first().click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Show 3D' }).click()
  const solvePlayer = page.getByTestId('solve-scramble-player')
  await expect(solvePlayer).toHaveAttribute('alg', SOLVE_SCRAMBLE)
  await waitForColoredPlayer(page, solvePlayer)

  // Verify the floating host is rendered in the top layer via popover="manual"
  const inTopLayer = await page.evaluate(() => {
    const host = document.querySelector('.solve-scramble-3d-floating-host')
    return Boolean(host && host.getAttribute('popover') === 'manual' && host.matches(':popover-open'))
  })
  expect(inTopLayer).toBe(true)

  // Closing the dialog with Escape hides the floating 3D player
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(solvePlayer).toBeHidden()
})

test('fits the 2D net inside the solve menu on narrow mobile viewports', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await seed(page, { solvesView: 'list' }, 'net')

  await page.getByRole('button', { name: 'Solves' }).click()
  await page.getByTestId('history-main').first().click()
  const menu = page.getByRole('menu', { name: 'Solve 2 actions' })
  await menu.getByRole('menuitem', { name: 'Show 2D net' }).click()
  await expect(menu.getByTestId('scramble-net')).toBeVisible()

  const menuBox = await menu.boundingBox()
  expect(menuBox).not.toBeNull()
  expect(menuBox!.x).toBeGreaterThanOrEqual(0)
  expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(390)
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(844)
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
  expect(overflow).toBe(false)
})
