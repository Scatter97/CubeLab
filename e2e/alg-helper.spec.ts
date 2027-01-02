import { expect, test, type Locator, type Page } from '@playwright/test'
import { DEFAULT_SETTINGS, SESSIONS_VERSION, SETTINGS_STORAGE_VERSION } from '../src/lib/storage'

const AT = Date.UTC(2026, 11, 30, 12)
const TEXT = "T: R U R' U' R' F R2 U' R' U' R U R' F'\nSune: R U R' U R U2 R'"
const session = (id: string) => ({
  id, name: id, event: '333', createdAt: AT, updatedAt: AT, inspectionEnabled: false,
  solves: [{ id: `${id}-solve`, event: '333', rawMs: 12_340, penalty: 'none', scramble: "R U R' U' F2 D L2 B' R2 U2", comment: '', createdAt: AT }],
})

async function start(page: Page, changes: object = {}) {
  const settings = { ...DEFAULT_SETTINGS, inspectionEnabled: false, ...changes }
  await page.addInitScript((data) => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({ version: data.versions[0], activeSessionId: 'First', sessions: data.sessions }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: data.versions[1], settings: data.settings }))
    localStorage.setItem('cubelab:currentTool:v1', 'algHelper')
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
    // Where another tool was left. Alg Helper must not start there.
    localStorage.setItem('cubelab:toolPanelLayout:v1', JSON.stringify({ x: 0, y: 300, width: 220, height: 250 }))
  }, { sessions: [session('First'), session('Second')], settings, versions: [SESSIONS_VERSION, SETTINGS_STORAGE_VERSION] })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

const box = (page: Page) => page.getByRole('textbox', { name: 'Algorithms for this session' })
const phase = (page: Page) => page.getByTestId('timer-surface')

async function choose(page: Page, name: string) {
  await page.getByTestId('session-select').click()
  await page.getByTestId(`session-option-${name}`).click()
  await expect(page.getByTestId('session-select')).toContainText(name)
}

for (const timerLayout of ['separate', 'merged', 'cstimer'] as const) {
  test(`the algs are above the time and stay there during a full-screen solve (${timerLayout})`, async ({ page }) => {
    await start(page, { timerLayout })
    const time = page.getByTestId('timer-display')
    const above = async (part: Locator) => {
      const a = (await part.boundingBox())!, b = (await time.boundingBox())!
      expect(a.y).toBeGreaterThanOrEqual(0)
      expect(a.y + a.height).toBeLessThanOrEqual(b.y + b.height * 0.25)
      expect(Math.abs(a.x + a.width / 2 - b.x - b.width / 2)).toBeLessThanOrEqual(3)
    }
    await above(page.getByTestId('tool-panel'))
    await box(page).fill(TEXT)
    // Space types a space in the box, and Escape gives it back to the timer.
    await box(page).press('End')
    await page.keyboard.press('Space')
    await expect(phase(page)).toHaveAttribute('data-phase', 'idle')
    await page.keyboard.press('Escape')
    await expect(box(page)).not.toBeFocused()

    await page.keyboard.down('Space')
    await expect(phase(page)).toHaveAttribute('data-phase', 'ready')
    await page.keyboard.up('Space')
    await expect(phase(page)).toHaveAttribute('data-phase', 'running')
    await expect(page.locator('.is-timer-fullscreen')).toBeVisible()
    const sheet = page.getByTestId('alg-helper-sheet')
    await expect(sheet).toBeVisible()
    await expect(box(page)).toBeHidden()
    await expect(page.getByTestId('tool-select-button')).toBeHidden()
    await above(sheet)
    await page.keyboard.press('Space')
    await expect(phase(page)).toHaveAttribute('data-phase', 'idle')
    await expect(box(page)).toHaveValue(/^T: .+\nSune: /)
  })
}

test('each session has its own algs, which survive a reload right after typing', async ({ page }) => {
  await start(page)
  await box(page).fill('only for First')
  await choose(page, 'Second')
  await expect(box(page)).toHaveValue('')
  await box(page).fill('only for Second')
  await page.reload()
  await expect(box(page)).toHaveValue('only for Second')
  await choose(page, 'First')
  await expect(box(page)).toHaveValue('only for First')
})

test('a long list still fits above the time, and an empty one shows nothing', async ({ page }) => {
  await start(page)
  const solve = async () => {
    await page.keyboard.down('Space')
    await expect(phase(page)).toHaveAttribute('data-phase', 'ready')
    await page.keyboard.up('Space')
    await expect(page.locator('.is-timer-fullscreen')).toBeVisible()
  }
  await solve()
  await expect(page.getByTestId('tool-panel')).toBeHidden()
  await page.keyboard.press('Space')
  await box(page).fill(Array.from({ length: 12 }, (_, i) => `${i + 1}: R U R' U' R' F R2 U' R' U' R U R' F'`).join('\n'))
  await page.keyboard.press('Escape')
  await solve()
  const panel = page.getByTestId('tool-panel')
  expect(await panel.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1)
})

test.describe('on a phone', () => {
  test.use({
    viewport: { width: 412, height: 891 }, screen: { width: 412, height: 891 }, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
  })

  test('a tap on the algs during a solve stops the timer', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Uses Chromium touch events')
    await start(page)
    await box(page).fill(TEXT)
    await box(page).press('Escape')
    const touch = await page.context().newCDPSession(page)
    const at = async (type: 'touchStart' | 'touchEnd', x: number, y: number) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    const time = (await page.getByTestId('timer-display').boundingBox())!
    await at('touchStart', time.x + time.width / 2, time.y + time.height / 2)
    await expect(phase(page)).toHaveAttribute('data-phase', 'ready')
    await at('touchEnd', 0, 0)
    const sheet = page.getByTestId('alg-helper-sheet')
    await expect(sheet).toBeVisible()
    const algs = (await sheet.boundingBox())!
    expect(algs.x).toBeGreaterThanOrEqual(0)
    expect(algs.x + algs.width).toBeLessThanOrEqual(412)
    await at('touchStart', algs.x + algs.width / 2, algs.y + algs.height / 2)
    await at('touchEnd', 0, 0)
    await expect(phase(page)).toHaveAttribute('data-phase', 'idle')
  })
})
