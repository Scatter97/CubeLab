import { RESTART_GUARD_MS } from '../src/timer/machine'
import { expect, test, type Page } from '@playwright/test'
import { selectSession } from './interactions'
import { readLiveSessions } from './liveRepository'
import { formatTime } from '../src/lib/format'
import { effectiveTimeMs } from '../src/lib/stats'
import type { Solve } from '../src/types'

const TIMER = '[data-testid="timer-surface"]'
async function stored(page: Page) {
  const sessions = await readLiveSessions(page)
  if (!sessions) throw new Error('Live sessions were not available')
  return sessions
}
// The idle readout also carries the default difference from the previous solve.
function withDelta(latest: Solve, previous: Solve) {
  const delta = effectiveTimeMs(latest)! - effectiveTimeMs(previous)!
  return formatTime(latest.rawMs) + (delta < 0 ? '−' : '+') + (Math.abs(delta) / 1000).toFixed(2)
}
async function start(page: Page) {
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
}

test('large-session stops persist once, display the exact result, and refresh insights without mixing sessions', async ({ page }) => {
  // This scenario seeds 7,000 solves and exercises three browsers in parallel;
  // keep the default generous enough for a loaded CI worker without weakening
  // any assertion.
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    if (localStorage.getItem('cubelab:sessions:v1')) return
    const now = Date.now()
    const stamp = { updatedAt: now, editorId: 'large-session-test' }
    const solves = Array.from({ length: 7000 }, (_, i) => ({ id: `original-${i}`, event: '333',
      rawMs: 15000 + i % 5000, penalty: 'none', scramble: "R U R' U' F2 D L2 B' R2 U2", comment: '',
      createdAt: now - i * 60000, updatedAt: now, fieldUpdates: { rawMs: stamp, penalty: stamp, scramble: stamp, comment: stamp } }))
    localStorage.setItem('cubelab:sessions:v1', JSON.stringify({ version: 4, activeSessionId: 'dense', sessions: [
      { id: 'dense', name: 'Dense practice', event: '333', createdAt: now, updatedAt: now, solves },
      { id: 'other', name: 'Other session', event: '333', createdAt: now, updatedAt: now,
        solves: [{ ...solves[0], id: 'other-result', rawMs: 98765 }] },
    ] }))
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 16, settings: { timerInputMode: 'both',
      inspectionEnabled: false, holdDurationMs: 0, theme: 'dark', statVisibility: { ao1000: true },
    } }))
  })
  await page.goto('/')
  await page.getByTestId('current-tool-button').click()
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Time Trend' }).click()
  await expect(page.getByTestId('time-trend-svg')).toBeVisible()
  const original = (await stored(page)).sessions[0].solves

  await start(page)
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect.poll(async () => (await stored(page)).sessions[0].solves.length, { timeout: 15000 }).toBe(7001)
  const first = (await stored(page)).sessions[0].solves[0]
  await expect(page.getByTestId('timer-display')).toHaveText(withDelta(first, original[0]))
  // Repeated keydown and release must not create another solve or start a run.
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('7,001')
  await expect(page.getByTestId('time-trend-svg')).toBeVisible()
  await expect(page.getByTestId('time-trend-zoom-in')).toBeEnabled()
  await expect(page.getByTestId('history-time').first()).toHaveText(formatTime(first.rawMs))

  await page.waitForTimeout(RESTART_GUARD_MS)
  await start(page)
  const surface = await page.locator(TIMER).boundingBox()
  if (!surface) throw new Error('Timer surface is missing')
  await page.mouse.move(surface.x + surface.width * .25, surface.y + surface.height * .5)
  await page.mouse.down()
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect.poll(async () => (await stored(page)).sessions[0].solves.length, { timeout: 15000 }).toBe(7002)
  const second = (await stored(page)).sessions[0].solves[0]
  await expect(page.getByTestId('timer-display')).toHaveText(withDelta(second, first))
  await page.mouse.up()
  await selectSession(page, 'other')
  await expect(page.getByTestId('timer-display')).toHaveText(formatTime(98765))
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect(page.getByTestId('history-row')).toHaveCount(1)
  await selectSession(page, 'dense')
  await expect(page.getByTestId('solve-count')).toHaveText('7,002')
  const completed = (await stored(page)).sessions[0].solves
  expect(completed.slice(2)).toEqual(original)
  expect(new Set(completed.map((solve: { id: string }) => solve.id)).size).toBe(7002)
  await page.reload()
  await expect(page.getByTestId('timer-display')).toHaveText(withDelta(second, first))
  await expect(page.getByTestId('solve-count')).toHaveText('7,002')
  expect((await stored(page)).sessions[0].solves).toEqual(completed)
  expect(errors).toEqual([])
})

for (const ending of ['reload', 'closed tab'] as const) {
  test(`a solve survives a ${ending} before its database save finishes`, async ({ page, context }) => {
    await page.goto('/')
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await start(page)
    // Hold the database writer so the save cannot finish. Leaving the page releases it.
    await page.evaluate(() => new Promise<void>((held) => {
      void navigator.locks.request('cubelab-db-writer', () => {
        held()
        return new Promise(() => {})
      })
    }))
    await page.keyboard.press('Space')
    await expect(page.getByTestId('solve-count')).toHaveText('1')
    const shown = (await page.getByTestId('timer-display').textContent())!

    let next = page
    if (ending === 'reload') await page.reload()
    else {
      await page.close()
      next = await context.newPage()
      await next.goto('/')
    }
    await expect(next.getByTestId('timer-display')).toHaveText(shown)
    await expect(next.getByTestId('solve-count')).toHaveText('1')
    const saved = (await stored(next)).sessions.flatMap((session) => session.solves)
    expect(saved).toHaveLength(1)

    // The recovered copy is used once.
    await next.reload()
    await expect(next.getByTestId('solve-count')).toHaveText('1')
    expect((await stored(next)).sessions.flatMap((session) => session.solves)).toEqual(saved)
    expect(await next.evaluate(() => Object.keys(localStorage)
      .filter((key) => key.startsWith('cubelab:replacement-completion')))).toEqual([])
  })
}
