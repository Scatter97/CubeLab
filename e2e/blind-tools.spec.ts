import { expect, test, type Page } from '@playwright/test'
import { bestMemo } from '../src/lib/blind/scrambleMemo'
import { BLIND_METHODS, blindSetupFor } from '../src/lib/blind/setup'
import { pairsOf } from '../src/lib/blind/words'
import { sessionNames } from './interactions'

const SCRAMBLE = "R U2 F' L2 D B2 R' U F2 L D2 B U' R2 F L' D' B2 U Rw Uw'"
const M2 = blindSetupFor(BLIND_METHODS[1]!)

async function open(page: Page, event: string, tool: string | null, blind: unknown = M2, settings: Record<string, unknown> = {}) {
  await page.addInitScript(([event, tool, blind, settings]) => {
    if (sessionStorage.getItem('blind-seeded')) return
    sessionStorage.setItem('blind-seeded', '1')
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({
      version: 8, activeSessionId: 'main',
      sessions: [{ id: 'main', name: 'Main', event, createdAt: 1, updatedAt: 1, solves: [] }],
    }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 36, settings: { inspectionEnabled: false, holdDurationMs: 0, blind, blindTraining: true, ...settings as object },
    }))
    if (!tool) return
    localStorage.setItem('cubelab:currentTool:v1', tool as string)
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
  }, [event, tool, blind, settings] as const)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function enterScramble(page: Page, scramble: string) {
  await page.getByRole('button', { name: 'Enter scramble' }).click()
  await page.getByTestId('scramble-entry').fill(scramble)
  await page.keyboard.press('Enter')
  await expect(page.locator('.scramble-text')).toHaveText(scramble)
}

const phase = (page: Page) => page.getByTestId('timer-surface')

test('checks a typed memo before and after the solve', async ({ page }) => {
  await open(page, '333bf', 'memoCheck', null)
  const tool = page.getByTestId('memo-check-tool')
  await tool.getByRole('button', { name: /^M2/ }).click()
  await enterScramble(page, SCRAMBLE)
  const [corners, edges] = bestMemo(SCRAMBLE, 3, M2)!.pieces.map(({ letters }) => letters) as [string, string]

  // Spaces, letters and Enter belong to the field, not to the timer.
  await tool.getByRole('textbox', { name: 'Corners' }).pressSequentially(pairsOf(corners).join(' ').toLowerCase())
  await tool.getByRole('textbox', { name: 'Edges' }).fill(edges.slice(0, -1))
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('memo-check-corners')).toHaveText(/^Right/)
  await expect(page.getByTestId('memo-check-edges')).toContainText('1 letter is missing')
  await expect(phase(page)).toHaveAttribute('data-phase', 'idle')

  await tool.getByRole('textbox', { name: 'Edges' }).fill(edges)
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('memo-check-edges')).toHaveText(/^Right/)
  // Enter gave the keys back to the timer.
  await page.keyboard.press('Space')
  await expect(phase(page)).toHaveAttribute('data-phase', 'running')
  await expect(tool).toBeHidden()
  await page.waitForTimeout(300)
  await page.keyboard.press('Space')
  await expect(page.locator('.scramble-text')).not.toHaveText(SCRAMBLE)
  await expect(tool.getByRole('textbox', { name: 'Edges' })).toHaveValue('')
  await tool.getByRole('button', { name: 'Last solve' }).click()
  await expect(tool.getByRole('textbox', { name: 'Edges' })).toHaveValue(edges)
  await tool.getByRole('button', { name: 'Check' }).click()
  await expect(page.getByTestId('memo-check-edges')).toHaveText(/^Right/)

  // The method is remembered.
  await page.reload()
  await expect(tool.getByRole('textbox', { name: 'Corners' })).toBeVisible({ timeout: 30_000 })
})

test('offers Memo Check only in blindfolded sessions', async ({ page }) => {
  await open(page, '333', 'memoCheck')
  await expect(page.getByTestId('tool-panel')).toHaveCount(0)
  await page.getByTestId('current-tool-button').click()
  await page.getByTestId('tool-select-button').click()
  await expect(page.getByRole('menuitemradio', { name: 'Letter Pairs' })).toBeVisible()
  await expect(page.getByRole('menuitemradio', { name: 'Memo Check' })).toHaveCount(0)
})

test('hides the shortest memo until it is asked for, and own letters change it', async ({ page }) => {
  await open(page, '333bf', 'letterPairs')
  const tool = page.getByTestId('letter-pairs-tool')
  await enterScramble(page, SCRAMBLE)
  await expect(tool.getByRole('listitem')).toHaveCount(0)
  await tool.getByRole('button', { name: 'Show the shortest memo' }).click()
  const pairs = (setup: typeof M2) => bestMemo(SCRAMBLE, 3, setup)!.pieces.flatMap(({ letters }) => pairsOf(letters))
  await expect(tool.getByRole('listitem').locator('b')).toHaveText(pairs(M2))

  await tool.getByRole('button', { name: 'Lettering and buffers' }).click()
  const dialog = page.getByTestId('blind-setup-dialog')
  await dialog.getByTestId('blind-method').click()
  await dialog.getByTestId('blind-method-option-threeStyle').click()
  const threeStyle = { ...M2, buffers: BLIND_METHODS[2]!.buffers }
  const [first] = pairs(threeStyle) as [string]
  await dialog.getByTestId('blind-word-letter').click()
  await dialog.getByTestId(`blind-word-letter-option-${first[0]}`).click()
  // Space belongs to the word, and Escape closes the window without losing it.
  await dialog.getByRole('textbox', { name: `Word for ${first}` }).pressSequentially('My own word')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(phase(page)).toHaveAttribute('data-phase', 'idle')
  await expect(tool.getByRole('button', { name: 'Lettering and buffers' })).toBeFocused()
  const own = { ...threeStyle, words: { [first]: 'My own word' } }
  await expect(tool.getByRole('listitem').locator('b')).toHaveText(pairs(own))
  await expect(tool.getByRole('listitem').filter({ hasText: first })).toContainText('My own word')
})

test('asks before closing the lettering window with letters that cannot be saved', async ({ page }) => {
  await open(page, '333bf', 'letterPairs')
  await page.getByTestId('letter-pairs-tool').getByRole('button', { name: 'Lettering and buffers' }).click()
  const dialog = page.getByTestId('blind-setup-dialog')
  await dialog.getByRole('textbox', { name: 'UBR', exact: true }).fill('Q')
  await page.keyboard.press('Escape')
  await expect(dialog.getByText('Q is used twice. Not saved yet. Close again to keep your old letters.')).toBeVisible()
  await expect(dialog.getByRole('textbox', { name: 'UBR', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('practices pairs and a memo, then opens a session that times both parts', async ({ page }) => {
  // The new session has no inspection, although the active one does.
  await open(page, '333', null, M2, { inspectionEnabled: true })
  await page.getByTestId('blind-nav').click()
  const trainer = page.getByTestId('blind-trainer')

  await trainer.getByRole('button', { name: 'Practice pairs' }).click()
  for (let index = 0; index < 20; index += 1) {
    await expect(trainer.getByText(`${index + 1} of 20`)).toBeVisible()
    await page.keyboard.press('Space')
    await expect(trainer.getByTestId('blind-drill-word')).toBeVisible()
    await page.keyboard.press(index ? 'Space' : 'm')
  }
  await expect(trainer.getByRole('heading', { name: '19 of 20 known' })).toBeVisible()
  await trainer.getByRole('button', { name: 'Done' }).click()

  await trainer.getByRole('button', { name: 'Practice memo' }).click()
  const letters = (name: string) => trainer.getByRole('region', { name }).locator('b').allInnerTexts()
  const memo = { Corners: await letters('Corners'), Edges: await letters('Edges') }
  await page.keyboard.press('Space')
  for (const [name, pairs] of Object.entries(memo)) {
    await expect(trainer.getByRole('textbox', { name })).toBeVisible()
    await trainer.getByRole('textbox', { name }).fill(pairs.join(' '))
  }
  await page.keyboard.press('Enter')
  const total = memo.Corners.length + memo.Edges.length
  await expect(trainer.getByRole('status')).toHaveText(`${total} of ${total} pairs right`)
  await trainer.getByRole('button', { name: 'Done' }).click()
  await expect(trainer.getByRole('cell', { name: `${total}/${total}` })).toHaveCount(1)

  await trainer.getByRole('button', { name: 'Open in Timer' }).click()
  await expect(phase(page)).toBeVisible()
  await expect(page.getByTestId('session-select')).toContainText('3×3 BLD')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(phase(page)).toBeEnabled()
  await page.keyboard.press('Space')
  await expect(phase(page)).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(400)
  await page.keyboard.press('Space')
  await expect(phase(page)).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(400)
  await page.keyboard.press('Space')
  await expect(page.getByTestId('history-row')).toHaveCount(1)

  // The trainer stays where it was, and a second visit uses the same session.
  await page.getByTestId('blind-nav').click()
  await expect(trainer.getByText('1 of 1', { exact: true })).toBeVisible()
  await trainer.getByRole('button', { name: 'Open in Timer' }).click()
  expect(await sessionNames(page)).toEqual(['Main', '3×3 BLD'])
})

test('the csTimer buttons leave the trainer free', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 })
  await open(page, '333', null, M2, { timerLayout: 'cstimer' })
  await page.getByTestId('blind-nav').click()
  const trainer = page.getByTestId('blind-trainer')
  await expect(trainer).toHaveClass(/is-cstimer/)
  await trainer.getByRole('button', { name: 'Practice pairs' }).click()
  await trainer.getByRole('button', { name: 'End round' }).click()
  await page.getByTestId('training-nav').click()
  await expect(trainer).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Training Hub' })).toBeVisible()
})

test('keeps the Blindfolded tab off until Settings turns it on', async ({ page }) => {
  await open(page, '333', null, M2, { blindTraining: false })
  await expect(page.getByTestId('blind-nav')).toHaveCount(0)
  await page.getByTestId('settings-button').click()
  await page.getByTestId('blind-training').click()
  await page.keyboard.press('Escape')
  await page.getByTestId('blind-nav').click()
  await expect(page.getByTestId('blind-trainer')).toBeVisible()
})

test('shows the practices as three rows that fill the window and stack on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, '333', null)
  await page.getByTestId('blind-nav').click()
  const rows = page.locator('.blind-trainer-row')
  await expect(rows).toHaveCount(3)
  const boxes = () => rows.evaluateAll((all) => all.map((row) => {
    const { top, bottom, width } = row.getBoundingClientRect()
    return { top, bottom, width, side: getComputedStyle(row).flexDirection }
  }))
  const desktop = await boxes()
  expect(desktop.map(({ side }) => side)).toEqual(['row', 'row', 'row'])
  expect(desktop[2]!.bottom).toBeGreaterThan(860)
  expect(desktop[2]!.bottom).toBeLessThanOrEqual(900)

  await page.setViewportSize({ width: 360, height: 740 })
  await expect.poll(async () => (await boxes()).map(({ side }) => side)).toEqual(['column', 'column', 'column'])
  expect(await page.getByTestId('blind-trainer').evaluate((main) => main.scrollWidth <= main.clientWidth)).toBe(true)
  const start = await page.getByRole('button', { name: 'Practice pairs' }).boundingBox()
  expect(start!.height).toBeGreaterThanOrEqual(44)
})
