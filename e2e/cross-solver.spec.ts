import { expect, test, type Locator, type Page } from '@playwright/test'
import { cubeNetForScramble, type CubeFace, type CubeFacelets } from '../src/lib/cubeNet'

const SCRAMBLE = "R U2 F' L2 D B2 R' U F2 L D2 B U' R2 F L' D' B2 U"
const OTHER = "F2 D' L B U2 R' F L2 U' B2 D R F' U2 L' B D2 R2 F"

async function openSolver(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('cubelab:currentTool:v1', 'crossSolver')
    localStorage.setItem('cubelab:toolPanelOpen:v1', 'true')
  })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  return page.getByTestId('cross-solver-tool')
}

async function enterScramble(page: Page, scramble: string) {
  await page.getByRole('button', { name: 'Enter scramble' }).click()
  await page.getByTestId('scramble-entry').fill(scramble)
  await page.keyboard.press('Enter')
  await expect(page.locator('.scramble-text')).toHaveText(scramble)
}

/** The bottom edges, with the bottom sticker first. */
const CROSS = [['F', 0, 1], ['R', 1, 2], ['B', 2, 1], ['L', 1, 0]] as const

function crossColor(scramble: string, solution: string): CubeFace | null {
  const { faces }: { faces: CubeFacelets } = cubeNetForScramble(`${scramble} ${solution}`, 3)!
  const color = faces.D[1]![1]!
  const solved = CROSS.every(([side, row, col]) =>
    faces.D[row]![col] === color && faces[side][2]![1] === faces[side][1]![1])
  return solved ? color : null
}

/** Waits for a solution that solves the wanted cross of the wanted scramble. */
const expectCross = (solution: Locator, scramble: string, color: CubeFace) =>
  expect.poll(async () => crossColor(scramble, await solution.innerText())).toBe(color)

test('solves the cross of the current scramble in the chosen color', async ({ page }) => {
  const solver = await openSolver(page)
  const solution = solver.locator('code')
  await expectCross(solution, await page.locator('.scramble-text').innerText(), 'U')

  await enterScramble(page, SCRAMBLE)
  await expectCross(solution, SCRAMBLE, 'U')
  await solver.getByRole('button', { name: 'Red' }).click()
  await expectCross(solution, SCRAMBLE, 'R')
  await enterScramble(page, OTHER)
  await expectCross(solution, OTHER, 'R')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute('data-phase', 'idle')
})

test('lists an x-cross for each pair and remembers the choice', async ({ page }) => {
  const solver = await openSolver(page)
  await enterScramble(page, SCRAMBLE)
  await solver.getByRole('button', { name: 'X-cross' }).click()
  await solver.getByRole('button', { name: 'Yellow' }).click()
  const solutions = solver.getByRole('listitem').locator('code')
  await expect(solutions).toHaveCount(4)
  for (const solution of await solutions.all()) await expectCross(solution, SCRAMBLE, 'D')

  await page.reload()
  await expect(solutions).toHaveCount(4, { timeout: 30_000 })
  await expect(solver.getByRole('button', { name: 'X-cross' })).toHaveAttribute('aria-pressed', 'true')
  await expect(solver.getByRole('button', { name: 'Yellow' })).toHaveAttribute('aria-pressed', 'true')
})

test('times a solve from Space after a choice and then solves the next scramble', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('cubelab:settings:v1', JSON.stringify({
    version: 34, settings: { inspectionEnabled: false, holdDurationMs: 0 },
  })))
  const solver = await openSolver(page)
  await enterScramble(page, SCRAMBLE)
  await solver.getByRole('button', { name: 'Green' }).click()
  await expectCross(solver.locator('code'), SCRAMBLE, 'F')
  const timer = page.getByTestId('timer-surface')
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(300)
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  const scramble = page.locator('.scramble-text')
  await expect(scramble).not.toHaveText(SCRAMBLE)
  await expectCross(solver.locator('code'), await scramble.innerText(), 'F')
})
