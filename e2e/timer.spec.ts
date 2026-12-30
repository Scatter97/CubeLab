import { RESTART_GUARD_MS } from '../src/timer/machine'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { CUBELAB_EVENTS, type CubeLabEvent } from '../src/lib/events'
import { isPlausibleScramble } from '../src/lib/scramble'
import {
  chooseTestOption,
  releaseHoldEarly,
  selectSessionByName,
  sessionNames,
  showPhonePane,
} from './interactions'
import { readLiveRepository, readLiveSessions, readLiveSettings, remigrateFromLocalStorage } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'

// Most timer-flow cases exercise the no-inspection path explicitly. Product
// defaults now enable WCA inspection; seed the prior local preference unless a
// case provides its own settings record.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('cubelab:settings:v1')) return
    localStorage.setItem(
      'cubelab:settings:v1',
      JSON.stringify({ version: 12, settings: { inspectionEnabled: false } }),
    )
  })
})

interface StoredSolve {
  id: string
  event: string
  scramble: string
  penalty: string
  comment: string
}

interface StoredSession {
  id: string
  name: string
  event?: string
  solves: StoredSolve[]
  inspectionEnabled?: boolean
}

interface StoredSessions {
  activeSessionId: string
  sessions: StoredSession[]
}

async function currentScramble(page: Page) {
  const text = page.locator('.scramble-text')
  if (await text.count() && await text.isVisible()) return (await text.innerText()).trim()
  const cube = page.getByTestId('virtual-cube')
  if (await cube.count()) return (await cube.getAttribute('data-scramble'))?.trim() ?? ''
  return ''
}

async function waitForApp(page: Page) {
  await expect.poll(async () => currentScramble(page), { timeout: 30_000 }).not.toBe('')
}

interface ScrambleWorkerStats {
  created: number
  terminated: number
  live: number
  maxLive: number
}

async function trackScrambleWorkers(page: Page) {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker
    if (typeof NativeWorker !== 'function') return
    const stats = { created: 0, terminated: 0, live: 0, maxLive: 0 }
    ;(window as typeof window & { __scrambleWorkerStats?: typeof stats })
      .__scrambleWorkerStats = stats
    window.Worker = new Proxy(NativeWorker, {
      construct(target, argumentsList) {
        const worker = Reflect.construct(target, argumentsList) as Worker
        if (String(argumentsList[0]).includes('search-worker-entry')) {
          stats.created += 1
          stats.live += 1
          stats.maxLive = Math.max(stats.maxLive, stats.live)
          const terminate = worker.terminate.bind(worker)
          let terminated = false
          worker.terminate = () => {
            if (!terminated) {
              terminated = true
              stats.terminated += 1
              stats.live -= 1
            }
            return terminate()
          }
        }
        return worker
      },
    }) as typeof Worker
  })
}

async function scrambleWorkerStats(page: Page): Promise<ScrambleWorkerStats> {
  return page.evaluate(
    () =>
      (
        window as typeof window & {
          __scrambleWorkerStats?: ScrambleWorkerStats
        }
      ).__scrambleWorkerStats ?? {
        created: 0,
        terminated: 0,
        live: 0,
        maxLive: 0,
      },
  )
}

async function advanceScramble(page: Page) {
  const text = page.locator('.scramble-text')
  const previous = (await text.innerText()).trim()
  await page
    .getByRole('button', { name: 'Next scramble' })
    .click()
  await expect
    .poll(
      async () => {
        const current = (await text.allInnerTexts())[0]?.trim()
        return Boolean(current && current !== previous)
      },
      { timeout: 30_000 },
    )
    .toBe(true)
  await expect(
    page.getByRole('button', { name: 'Next scramble' }),
  ).toBeEnabled({ timeout: 30_000 })
  const current = (await text.innerText()).trim()
  expect(isPlausibleScramble(current)).toBe(true)
}

/** The next scramble shows before the queue behind it is full again. Waits for that refill. */
async function refilledWorkerStats(page: Page, previousCreated: number) {
  await expect.poll(async () => {
    const stats = await scrambleWorkerStats(page)
    return stats.created > previousCreated && stats.live === 0
  }, { timeout: 30_000 }).toBe(true)
  return scrambleWorkerStats(page)
}

async function holdSpace(page: Page) {
  // Custom dropdowns keep Space for opening their own menu, so timing helpers
  // explicitly return focus to the page before using the global timer key.
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready', {
    timeout: 3_000,
  })
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
}

async function stopWithSpace(page: Page) {
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
}

async function recordSolve(page: Page, solveDurationMs = 120) {
  await holdSpace(page)
  await page.waitForTimeout(solveDurationMs)
  await stopWithSpace(page)
}

test('holding both Ctrl keys starts and stops the timer', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  await page.keyboard.down('ControlLeft')
  await page.keyboard.down('ControlRight')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready', { timeout: 3_000 })
  await page.keyboard.up('ControlRight')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.keyboard.up('ControlLeft')
  await page.keyboard.down('ControlLeft')
  await page.keyboard.down('ControlRight')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await page.keyboard.up('ControlLeft')
  await page.keyboard.up('ControlRight')
})

/**
 * Waits for nonempty scramble text that differs from the text captured before
 * an event/session switch or solve. The badge can update before the scramble,
 * and generation can temporarily remove the text node altogether.
 */
async function waitForFreshEventScramble(page: Page, previous: string) {
  await expect
    .poll(
      async () => {
        const current = await currentScramble(page)
        // Loading removes the text node. An empty placeholder is not a fresh
        // scramble; keep the existing generation wait until real text arrives.
        return Boolean(current && current !== previous)
      },
      { timeout: 30_000 },
    )
    .toBe(true)

  await expect.poll(async () => currentScramble(page)).not.toBe('')
}

async function storedSessions(page: Page): Promise<StoredSessions | null> {
  return (await readLiveSessions(page)) as StoredSessions | null
}

async function storedSolves(page: Page): Promise<StoredSolve[]> {
  const data = await storedSessions(page)
  return (
    data?.sessions.find((session) => session.id === data.activeSessionId)
      ?.solves ?? []
  )
}

async function selectedSessionName(page: Page): Promise<string> {
  return page
    .getByTestId('session-select')
    .evaluate((element) => element.textContent?.trim() ?? '')
}

async function openSettings(page: Page) {
  await page.getByTestId('settings-button').click()
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function openBackup(page: Page) {
  const settings = await openSettings(page)
  await page.getByTestId('settings-category-data').click()
  await expect(settings.getByTestId('export-backup')).toBeVisible()
  return settings
}

async function openSessionSettings(page: Page) {
  await page.getByTestId('session-settings').click()
  const dialog = page.getByRole('dialog', { name: 'Session settings' })
  await expect(dialog).toBeVisible()
  return dialog
}

async function openFirstSolveMenu(page: Page) {
  await page.locator('[data-testid="history-main"]').first().click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  return menu
}

/**
 * Exercises one puzzle event end to end: switch (if needed), generate
 * scrambles, record three solves, apply +2 then DNF to the newest solve, check
 * WCA statistics, and verify the session, event, scrambles, and penalty
 * survive a reload.
 */
async function runEventScenario(page: Page, event: CubeLabEvent) {
  // Relays and Kilominx initialize solvers twice, before and after reload.
  // Each scramble still has the production 20-second generation deadline.
  if (event.relay || event.id === 'klmso') test.setTimeout(90_000)
  await page.goto('/')
  await waitForApp(page)

  if (event.id !== '333') {
    const previousScramble = await currentScramble(page)
    await showPhonePane(page, 'solves')
    const sessionDialog = await openSessionSettings(page)
    await chooseTestOption(page, 'session-event-select', event.id)
    await sessionDialog.getByTestId('session-settings-done').click()
    await expect(sessionDialog).toBeHidden()
    await showPhonePane(page, 'timer')
    await waitForFreshEventScramble(page, previousScramble)
  }

  await expect(page.locator('.scramble-badge')).toContainText(
    `${event.label}`,
  )
  await expect(page.locator('.header-context')).toHaveCount(0)

  const scrambles: string[] = []
  for (let index = 0; index < 3; index += 1) {
    const scramble = await currentScramble(page)
    expect(
      isPlausibleScramble(scramble, event.id),
      `${event.id}: ${scramble}`,
    ).toBe(true)
    scrambles.push(scramble)
    await recordSolve(page, 90)
    if (index < 2) {
      await Promise.all([waitForFreshEventScramble(page, scramble), page.waitForTimeout(RESTART_GUARD_MS)])
    }
  }

  expect(new Set(scrambles).size).toBe(3)
  await showPhonePane(page, 'solves')
  await expect(page.getByTestId('solve-count')).toHaveText('3')

  // The count updates before the list, so wait for the newest solve's own row.
  const newestId = async () => (await storedSessions(page))?.sessions
    .find((session) => session.event === event.id && session.solves.length === 3)?.solves[0]?.id
  await expect.poll(newestId).toBeTruthy()
  const newestRow = page.locator('[data-testid="history-row"]').first()
  await expect(newestRow).toHaveAttribute('data-solve-id', (await newestId())!)
  if (await newestRow.getByTestId('solve-plus-two').isVisible()) {
    await newestRow.getByTestId('solve-plus-two').click()
    await expect(newestRow.locator('.history-time')).toContainText('+2')
    await newestRow.getByTestId('solve-dnf').click()
    await expect(newestRow.locator('.history-time')).toContainText('DNF')
  } else {
    let menu = await openFirstSolveMenu(page)
    await menu.getByRole('menuitem', { name: 'Add +2 penalty' }).click()
    await expect(newestRow.locator('.history-time')).toContainText('+2')
    menu = await openFirstSolveMenu(page)
    await menu.getByRole('menuitem', { name: 'Mark as DNF' }).click()
    await expect(newestRow.locator('.history-time')).toContainText('DNF')
  }

  // A DNF makes mo3 a DNF, while the best single still comes from the valid
  // solves. This is the same WCA rule for every event.
  await expect(page.getByTestId('best-single')).not.toHaveText('—')
  await expect(page.getByTestId('current-mo3')).toContainText('DNF')

  const stored = await storedSessions(page)
  const active = stored?.sessions.find(
    (session) => session.id === stored.activeSessionId,
  )
  expect(active?.event ?? '333').toBe(event.id)
  expect(active?.solves.map((solve) => solve.event)).toEqual([
    event.id,
    event.id,
    event.id,
  ])
  expect(active?.solves.map((solve) => solve.scramble)).toEqual(
    [...scrambles].reverse(),
  )
  expect(active?.solves[0]?.penalty).toBe('dnf')

  await page.reload()
  await waitForApp(page)
  await showPhonePane(page, 'solves')
  await expect(page.getByTestId('solve-count')).toHaveText('3')
  await expect(page.locator('.scramble-badge')).toContainText(
    `${event.label}`,
  )
  await expect(
    page.locator('[data-testid="history-row"]').first().locator('.history-time'),
  ).toContainText('DNF')

  const reloaded = await storedSessions(page)
  expect(
    reloaded?.sessions.find(
      (session) => session.id === reloaded.activeSessionId,
    )?.event ?? '333',
  ).toBe(event.id)

  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(noHorizontalOverflow).toBe(true)
}

test('tenths and hidden timer bars persist without reducing result precision', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  const settings = await openSettings(page)
  await settings.getByRole('checkbox', { name: 'Hold progress bar' }).uncheck()
  await settings.getByRole('checkbox', { name: 'Inspection progress bar' }).uncheck()
  await chooseTestOption(page, 'timer-update-mode', 'tenths')
  await settings.getByTestId('inspection-setting').click()
  await settings.getByTestId('settings-done').click()
  await page.reload()
  await waitForApp(page)
  await expect(page.locator('.arm-track')).toHaveCount(0)
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'inspection')
  await expect(page.locator('.inspection-meter')).toHaveCount(0)
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(page.getByTestId('timer-display')).toHaveText(/^\d+\.\d$/)
  await page.keyboard.press('Space')
  await expect(page.getByTestId('timer-display')).toHaveText(/^\d+\.\d{2}$/)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
})

test('whole seconds hides decimals only during the run', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  const settings = await openSettings(page)
  await chooseTestOption(page, 'timer-update-mode', 'seconds')
  await settings.getByTestId('settings-done').click()
  await holdSpace(page)
  const display = page.getByTestId('timer-display')
  await expect(display).toHaveText(/^\d+$/)
  await stopWithSpace(page)
  await expect(display).toHaveText(/^\d+\.\d{2}$/)
})

test('Timer update is None shows only Solve during the run and records the time', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  const settings = await openSettings(page)
  await expect(settings.getByText('Timer update is:', { exact: true })).toBeVisible()
  await chooseTestOption(page, 'timer-update-mode', 'none')
  await settings.getByTestId('settings-done').click()
  await page.reload()
  await waitForApp(page)
  await holdSpace(page)
  const display = page.getByTestId('timer-display')
  await expect(display).toHaveText('Solve')
  await page.waitForTimeout(300)
  await expect(display).toHaveText('Solve')
  const fits = await display.evaluate((element) => element.getBoundingClientRect().right <= window.innerWidth
    && element.scrollWidth <= element.clientWidth + 1)
  expect(fits).toBe(true)
  await stopWithSpace(page)
  await expect(display).toHaveText(/^\d+\.\d{2}$/)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
})

test('timer input defaults to keyboard and mouse-only mode suspends any-key stop', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  const timer = page.locator(TIMER)
  await timer.click({ delay: 450 })
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await holdSpace(page)
  await timer.click()
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await stopWithSpace(page)

  const settings = await openSettings(page)
  const anyKey = settings.getByTestId('stop-with-any-key')
  await anyKey.check()
  await chooseTestOption(page, 'timer-input-mode', 'mouse')
  await expect(anyKey).toBeDisabled()
  await settings.getByTestId('settings-done').click()
  await page.reload()
  await waitForApp(page)
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await page.keyboard.up('Space')
  await timer.click({ delay: 450 })
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('a')
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await timer.click()
  await expect(page.getByTestId('solve-count')).toHaveText('2')
  await openSettings(page)
  await chooseTestOption(page, 'timer-input-mode', 'both')
  await expect(anyKey).toBeEnabled()
  await expect(anyKey).toBeChecked()
  await settings.getByTestId('settings-done').click()
  await holdSpace(page)
  await page.keyboard.press('a')
  await expect(page.getByTestId('solve-count')).toHaveText('3')
})

test('a typed scramble replaces the displayed one, is saved with the solve and keeps Space for the timer', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  const scramble = page.locator('.scramble-text')
  const generated = await scramble.innerText()
  const entered = "R U R' U' F2 D L2 B' R2 U2"
  const timer = page.locator(TIMER)
  const enter = page.getByRole('button', { name: 'Enter scramble' })

  await enter.click()
  const box = page.getByRole('textbox', { name: 'Scramble to use' })
  await expect(box).toBeFocused()
  // Space types into the box; it must not arm the timer.
  await page.keyboard.type("R U  R' U' F2 D L2 B' R2 U2 ")
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await page.keyboard.press('Escape')
  await expect(box).toBeHidden()
  await expect(scramble).toHaveText(generated)

  await enter.click()
  await expect(box).toHaveValue('')
  await page.keyboard.type("R U  R' U' F2 D L2 B' R2 U2 ")
  await page.keyboard.press('Enter')
  await expect(box).toBeHidden()
  await expect(scramble).toHaveText(entered)
  await expect(enter).toBeFocused()

  // Focus is back on a button, so Space times the solve.
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await page.keyboard.press('Space')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect.poll(async () => (await storedSolves(page))[0]?.scramble).toBe(entered)

  // The generated scramble that was displayed is next; Last returns to the entered one.
  await expect(scramble).toHaveText(generated)
  await page.getByRole('button', { name: 'Last scramble' }).click()
  await expect(scramble).toHaveText(entered)
})

test('fullscreen timer keeps inspection, arming and solving together and restores the workspace', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  const settings = await openSettings(page)
  await chooseTestOption(page, 'timer-input-mode', 'both')
  await settings.getByTestId('inspection-setting').click()
  await settings.getByTestId('settings-done').click()
  await page.getByTestId('current-tool-button').click()
  const panel = page.getByTestId('tool-panel')
  const timer = page.locator(TIMER)
  await expect(panel).toBeVisible()
  const scramble = page.locator('.scramble-text')
  const first = await scramble.innerText()
  await timer.click({ position: { x: 20, y: 20 } })
  await expect(timer).toHaveAttribute('data-phase', 'inspection')
  await expect(panel).toBeHidden()
  await expect(page.locator('.app-header')).toBeHidden()
  await expect(page.locator('.side-column')).toBeHidden()
  await expect(page.locator('.scramble-panel')).toBeHidden()
  await expect(page.locator('.inspection-meter')).toBeVisible()
  await page.getByRole('button', { name: 'Reset inspection and timer' }).click()
  await expect(panel).toBeVisible()
  await expect(scramble).not.toHaveText(first)
  const second = await scramble.innerText()
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'inspection')
  await page.keyboard.press('Escape')
  await expect(panel).toBeVisible()
  await expect(scramble).not.toHaveText(second)
  const previous = page.getByRole('button', { name: 'Last scramble' })
  await previous.click()
  await expect(scramble).toHaveText(second)
  await previous.click()
  await expect(scramble).toHaveText(first)
  await expect(previous).toBeDisabled()
  await expect(page.getByTestId('solve-count')).toHaveText('0')
  await page.keyboard.press('Space')
  await page.keyboard.down('Space')
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  await expect(panel).toBeHidden()
  await page.keyboard.up('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await expect(panel).toBeHidden()
  await page.mouse.click(5, 5)
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(page.locator('.app-header')).toBeVisible()
  await expect(page.locator('.scramble-panel')).toBeVisible()
  await expect(panel).toBeVisible()
  await expect(page.getByTestId('solve-count')).toHaveText('1')
})

test('fullscreen timer fills a phone viewport when armed without inspection', async ({ page }) => {
  const viewport = { width: 360, height: 720 }
  await page.setViewportSize(viewport)
  await page.goto('/')
  await waitForApp(page)
  const settings = await openSettings(page)
  await chooseTestOption(page, 'timer-input-mode', 'both')
  await settings.getByTestId('settings-done').click()
  const timer = page.locator(TIMER)
  await timer.hover({ position: { x: 20, y: 20 } })
  await page.mouse.down()
  await expect(timer).toHaveAttribute('data-phase', 'ready')
  expect(await timer.boundingBox()).toEqual({ x: 0, y: 0, ...viewport })
  await page.mouse.up()
  await expect(timer).toHaveAttribute('data-phase', 'running')
  expect(await timer.boundingBox()).toEqual({ x: 0, y: 0, ...viewport })
  await page.mouse.click(5, 5)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect(page.locator('.app-header')).toBeVisible()
})

test('keyboard timing records exactly one solve and advances the scramble', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)

  const firstScramble = await page.locator('.scramble-text').innerText()
  await expect(page.getByTestId('solve-count')).toHaveText('0')

  // A short tap must cancel the arm sequence instead of starting the timer.
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('0')

  await recordSolve(page, 180)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect(page.locator('[data-testid="history-time"]')).toHaveCount(1)

  // The key-up after stopping must not add another solve.
  await page.waitForTimeout(350)
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  // The next scramble is promoted from the queue.
  await expect
    .poll(async () => page.locator('.scramble-text').innerText())
    .not.toBe(firstScramble)

  const solves = await storedSolves(page)
  expect(solves).toHaveLength(1)
  expect(solves[0]?.scramble).toBe(firstScramble)
})

test('releasing a keyboard hold after focus moves still releases the timer', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)

  const settings = await openSettings(page)
  await settings.getByRole('checkbox', { name: 'Fullscreen timer' }).uncheck()
  await settings.getByTestId('settings-done').click()
  await page.reload()
  await waitForApp(page)
  await page.getByTestId('current-tool-button').click()
  await expect(page.getByTestId('tool-panel')).toBeVisible()
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Metronome' }).click()
  const interval = page.getByLabel('Interval (ms)')

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  })
  await page.keyboard.down('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'ready')

  await expect(page.locator('.app-header')).toBeVisible()
  // Move focus inside the Space-owning tool while the key is still down.
  await interval.click()
  await page.keyboard.up('Space')
  await expect(interval).toBeVisible()
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')

  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur()
    }
  })
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
})

test('solve menu handles penalties, comments, copying, undo, and held clear', async ({
  page,
  context,
  browserName,
}) => {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  }
  await page.goto('/')
  await waitForApp(page)
  await recordSolve(page, 120)

  const row = page.locator('[data-testid="history-row"]').first()
  await expect(row.getByTestId('solve-plus-two')).toBeVisible()
  await expect(row.getByTestId('solve-dnf')).toBeVisible()

  const inlinePlusTwo = row.getByTestId('solve-plus-two')
  const inlineDnf = row.getByTestId('solve-dnf')
  await inlinePlusTwo.click()
  await expect(row.locator('.history-time')).toContainText('+2')
  await inlinePlusTwo.click()
  await expect(row.locator('.history-time')).not.toContainText('+2')

  await inlineDnf.click()
  await expect(row.locator('.history-time')).toContainText('DNF')
  await inlineDnf.click()
  await expect(row.locator('.history-time')).not.toContainText('DNF')

  let menu = await openFirstSolveMenu(page)
  await expect(menu).toContainText('Solve #1')
  await menu.getByRole('menuitem', { name: 'Add +2 penalty' }).click()
  await expect(menu).toBeHidden()
  await expect(row.locator('.history-time')).toContainText('+2')

  let solves = await storedSolves(page)
  expect(solves[0]?.penalty).toBe('+2')

  await page.reload()
  await waitForApp(page)
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  menu = await openFirstSolveMenu(page)
  await expect(
    menu.getByRole('menuitem', { name: 'Remove +2 penalty' }),
  ).toBeVisible()
  await menu.getByRole('menuitem', { name: 'Add comment' }).click()
  const commentBox = page.getByRole('textbox', { name: 'Solve comment' })
  await expect(commentBox).toBeFocused()
  await commentBox.fill('  Locked up on F2L  ')
  await page.keyboard.press('Escape')
  await expect(commentBox).toBeHidden()
  await expect(row.locator('.history-comment')).toHaveText('Locked up on F2L')

  solves = await storedSolves(page)
  expect(solves[0]?.comment).toBe('Locked up on F2L')
  const scramble = solves[0]?.scramble ?? ''

  menu = await openFirstSolveMenu(page)
  await expect(menu).toContainText('Locked up on F2L')
  await menu.getByRole('menuitem', { name: 'Copy scramble' }).click()
  await expect(page.getByRole('status')).toContainText(
    'Scramble copied to clipboard',
  )
  if (browserName === 'chromium') {
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(scramble)
  }

  menu = await openFirstSolveMenu(page)
  await menu.getByRole('menuitem', { name: 'Delete solve' }).click()
  await expect(page.getByTestId('solve-count')).toHaveText('0')
  await expect(page.getByRole('status')).toContainText('Solve deleted')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect(page.locator('.history-comment')).toHaveText('Locked up on F2L')

  // Clear lives in per-session settings and runs only after a completed hold.
  const sessionDialog = await openSessionSettings(page)
  await sessionDialog.getByTestId('session-clear').click()
  const confirm = page.getByRole('dialog', { name: 'Delete every solve?' })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByRole('button', { name: 'Keep solves' })).toBeFocused()
  const clearButton = confirm.getByRole('button', { name: 'Clear session' })

  await clearButton.click()
  await releaseHoldEarly(clearButton)
  await expect(confirm).toBeVisible()
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  // A held Space confirms. Its repeat and release must not reach the timer
  // once the dialog has closed underneath it.
  await clearButton.focus()
  await page.keyboard.down('Space')
  await expect(confirm).toBeHidden()
  await page.keyboard.down('Space')
  await page.keyboard.up('Space')
  await expect(page.getByTestId('timer-surface')).toHaveAttribute(
    'data-phase',
    'idle',
  )

  await expect(page.getByRole('status')).toContainText('Session cleared')
  await expect(page.getByTestId('solve-count')).toHaveText('0')
  await expect(sessionDialog).toBeHidden()
  expect(await storedSolves(page)).toHaveLength(0)
})

test('a pending replacement keeps an unsaved comment draft and retries durably', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)
  await recordSolve(page, 120)

  const live = await readLiveSessions(page)
  await page.evaluate((data) => {
    const session = data.sessions.find(
      (entry: { id: string }) => entry.id === data.activeSessionId,
    )
    const unrelated = {
      id: 'buffered-A',
      event: '333',
      rawMs: 9_000,
      penalty: 'none',
      scramble: 'R U F2',
      comment: '',
      createdAt: Date.now() - 1_000,
    }
    const completion = {
      version: 1,
      operationId: 'e2e-buffer',
      createdAt: Date.now(),
      entries: [{ session: { ...session, solves: [] }, solves: [unrelated] }],
    }
    localStorage.setItem(
      'cubelab:replacement-completion:v1:entry:buffered-A',
      JSON.stringify(completion),
    )
    localStorage.setItem(
      'cubelab:replacement:v1',
      JSON.stringify({
        version: 1,
        operationId: 'e2e-pending-replacement',
        kind: 'native-import',
        phase: 'prepared',
        createdAt: Date.now(),
        before: {
          sessions: JSON.stringify(data),
        },
      }),
    )
  }, live)

  const menu = await openFirstSolveMenu(page)
  await menu.getByRole('menuitem', { name: 'Add comment' }).click()
  const commentBox = page.getByRole('textbox', { name: 'Solve comment' })
  await commentBox.fill('Keep this pending draft')

  await expect(
    page.getByRole('alert').filter({ hasText: 'The comment was not saved' }),
  ).toBeVisible()
  await expect(commentBox).toHaveValue('Keep this pending draft')
  expect((await storedSolves(page))[0]?.comment).toBe('')
  expect(
    await page.evaluate(() => {
      const raw = localStorage.getItem(
        'cubelab:replacement-completion:v1:entry:buffered-A',
      )
      return raw ? JSON.parse(raw).entries[0].solves.map((solve: { id: string }) => solve.id) : []
    }),
  ).toEqual(['buffered-A'])

  await page.evaluate(() => {
    localStorage.removeItem('cubelab:replacement:v1')
  })
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(
    page.getByRole('alert').filter({ hasText: 'The comment was not saved' }),
  ).toBeHidden()
  await expect(page.locator('.history-comment')).toHaveText('Keep this pending draft')
  expect((await storedSolves(page))[0]?.comment).toBe('Keep this pending draft')
})

test('inspection supports count-down, count-up, and independent warnings', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)
  await page.clock.install()

  let settings = await openSettings(page)
  await page.getByTestId('settings-category-timer').click()
  await settings.getByTestId('inspection-setting').click()
  await chooseTestOption(page, 'inspection-direction', 'down')
  await settings.getByTestId('inspection-warnings').click()
  await expect(page.getByRole('option', { name: '7 seconds remaining' })).toBeVisible()
  await expect(page.getByRole('option', { name: '3 seconds remaining' })).toBeVisible()
  await page.keyboard.press('Escape')
  await chooseTestOption(page, 'inspection-warnings', 'both')
  // Inspection warnings keep their visual pulse regardless of the channel.
  await chooseTestOption(page, 'alert-channel', 'visual')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'inspection')
  await expect(page.getByTestId('timer-display')).toHaveText('15')

  await page.clock.fastForward(8_100)
  await expect(page.getByTestId('timer-display')).toHaveText('7')
  await expect(page.locator('.timer-alert')).toHaveClass(/is-warning/)
  await expect(page.locator('.sr-only[aria-live="polite"]')).toContainText(
    '7 seconds remaining',
  )

  await page.clock.fastForward(4_000)
  await expect(page.getByTestId('timer-display')).toHaveText('3')
  await expect(page.locator('.timer-alert')).toHaveClass(/is-danger/)
  await expect(page.locator('.sr-only[aria-live="polite"]')).toContainText(
    '3 seconds remaining',
  )

  await page.keyboard.press('Escape')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')

  settings = await openSettings(page)
  await chooseTestOption(page, 'inspection-direction', 'up')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await page.keyboard.press('Space')
  await expect(page.getByTestId('timer-display')).toHaveText('0')
  await page.clock.fastForward(8_100)
  await expect(page.getByTestId('timer-display')).toHaveText('8')
  await expect(page.locator('.timer-alert')).toHaveClass(/is-warning/)
  await expect(page.locator('.sr-only[aria-live="polite"]')).toContainText('8 seconds')

  await page.clock.fastForward(4_000)
  await expect(page.getByTestId('timer-display')).toHaveText('12')
  await expect(page.locator('.timer-alert')).toHaveClass(/is-danger/)

  await page.keyboard.press('Escape')
  const stored = await readLiveSettings(page)
  expect(stored?.settings.inspectionCountDirection).toBe('up')
  expect(stored?.settings.inspectionWarning8s).toBe(true)
  expect(stored?.settings.inspectionWarning12s).toBe(true)
})

test('inspection warnings stay visible with sound-only alerts', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)
  await page.clock.install()

  const settings = await openSettings(page)
  await page.getByTestId('settings-category-timer').click()
  await settings.getByTestId('inspection-setting').click()
  await chooseTestOption(page, 'alert-channel', 'sound')
  await chooseTestOption(page, 'inspection-warnings', '8')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'inspection')
  await page.clock.fastForward(8_100)

  await expect(page.locator('.timer-alert')).toBeVisible()
  await expect(page.locator('.timer-alert')).toHaveClass(/is-warning/)
  await expect(page.locator('.sr-only[aria-live="polite"]')).toContainText(
    '7 seconds remaining',
  )
})

test('settings dialog contains focus and restores it to the header button', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)

  const settings = await openSettings(page)
  const closeButton = settings.getByRole('button', { name: 'Close settings' })
  const doneButton = settings.getByTestId('settings-done')

  const search = settings.getByRole('searchbox', { name: 'Search settings' })
  await closeButton.focus()
  await page.keyboard.press('Shift+Tab')
  await expect(search).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(doneButton).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(search).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(closeButton).toBeFocused()

  await page.keyboard.press('Escape')
  await expect(settings).toBeHidden()
  await expect(page.getByTestId('settings-button')).toBeFocused()
})

test('custom Space hold time changes the arm threshold and persists', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)

  const settings = await openSettings(page)
  const holdDuration = settings.getByTestId('hold-duration')
  await expect(holdDuration).toHaveValue('300')
  await expect(settings.getByRole('radio', { name: /Standard/ })).toBeChecked()
  await settings.getByRole('searchbox').fill('deliberate')
  await settings.getByRole('button', { name: /Hold to start/ }).click()
  await settings.getByText('Deliberate · 0.50 s').click()
  await expect(holdDuration).toHaveValue('500')
  await settings.getByText('Quick · 0.15 s').click()
  await expect(holdDuration).toHaveValue('150')
  await holdDuration.fill('1000')
  await expect(settings.getByRole('radio', { checked: true })).toHaveCount(0)
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  // A hold shorter than the configured threshold must cancel.
  await page.keyboard.down('Space')
  await page.waitForTimeout(350)
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')

  // A hold beyond the threshold arms; release starts timing.
  await page.keyboard.down('Space')
  await page.waitForTimeout(1_100)
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await page.waitForTimeout(100)
  await stopWithSpace(page)
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  await page.reload()
  await waitForApp(page)
  const reopened = await openSettings(page)
  await expect(reopened.getByTestId('hold-duration')).toHaveValue('1000')
})

test('optional any-key stop records exactly one solve and persists', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)

  let settings = await openSettings(page)
  const toggle = settings.getByTestId('stop-with-any-key')
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await holdSpace(page)
  await page.keyboard.press('a')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  await page.reload()
  await waitForApp(page)
  settings = await openSettings(page)
  await expect(settings.getByTestId('stop-with-any-key')).toBeChecked()
  await settings.getByTestId('stop-with-any-key').uncheck()
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await holdSpace(page)
  await page.keyboard.press('a')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await stopWithSpace(page)
  await expect(page.getByTestId('solve-count')).toHaveText('2')
})

test('interface zoom fills the viewport and keeps dialogs usable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await waitForApp(page)

  const settings = await openSettings(page)
  await chooseTestOption(page, 'ui-zoom', '70')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  const zoomedOut = await page.evaluate(() => {
    const shell = document.querySelector('.app-shell')
    if (!shell) throw new Error('Missing app shell')
    const rect = shell.getBoundingClientRect()
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      shell: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
    }
  })
  expect(zoomedOut.scrollWidth).toBeLessThanOrEqual(zoomedOut.innerWidth + 1)
  expect(zoomedOut.scrollHeight).toBeLessThanOrEqual(zoomedOut.innerHeight + 1)
  expect(zoomedOut.shell.x).toBeCloseTo(0, 0)
  expect(zoomedOut.shell.width).toBeCloseTo(zoomedOut.innerWidth, 0)
  expect(zoomedOut.shell.height).toBeGreaterThanOrEqual(
    zoomedOut.innerHeight - 1,
  )

  const zoomedSettings = await openSettings(page)
  await chooseTestOption(page, 'ui-zoom', '150')
  await zoomedSettings.getByTestId('settings-done').click()
  await expect(zoomedSettings).toBeHidden()

  const zoomedIn = await page.evaluate(() => {
    const shell = document.querySelector('.app-shell')
    if (!shell) throw new Error('Missing app shell')
    const rect = shell.getBoundingClientRect()
    return {
      innerWidth: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      shell: { x: rect.x, width: rect.width },
    }
  })
  expect(zoomedIn.scrollWidth).toBeLessThanOrEqual(zoomedIn.innerWidth + 1)
  expect(zoomedIn.shell.x).toBeCloseTo(0, 0)
  expect(zoomedIn.shell.width).toBeCloseTo(zoomedIn.innerWidth, 0)

  // The Settings dialog must still fit and expose its footer at 150%.
  const largeSettings = await openSettings(page)
  const done = largeSettings.getByTestId('settings-done')
  await expect(done).toBeVisible()
  const doneBox = await done.boundingBox()
  expect(doneBox).not.toBeNull()
  if (!doneBox) throw new Error('Settings Done button has no bounding box')
  expect(doneBox.y + doneBox.height).toBeLessThanOrEqual(
    page.viewportSize()?.height ?? 1000,
  )
  await done.click()
  await expect(largeSettings).toBeHidden()
})

test('display and scramble preferences apply and keyboard activation works', async ({
  page,
  context,
  browserName,
}) => {
  if (browserName === 'chromium') {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  }
  await page.goto('/')
  await waitForApp(page)

  const initialScramble = await page.locator('.scramble-text').innerText()
  const scrambleBody = page.locator('.scramble-body')
  const bodyBox = await scrambleBody.boundingBox()
  expect(bodyBox).not.toBeNull()
  if (!bodyBox) throw new Error('Scramble body has no bounding box')
  const last = page.getByRole('button', { name: 'Last scramble' })
  await expect(last).toBeDisabled()
  await page.locator('.scramble-text').click()
  await expect(page.getByRole('status')).toContainText(
    'Scramble copied to clipboard',
  )
  if (browserName === 'chromium') {
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(initialScramble)
  }

  const settings = await openSettings(page)
  await page.getByTestId('settings-category-timer').click()
  await settings.locator('#decimal-small').check()
  await chooseTestOption(page, 'scramble-alignment', 'right')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  const decimal = page.locator('.timer-decimal')
  await expect(decimal).toHaveText('.00')
  const fontSizes = await page.evaluate(() => {
    const display = document.querySelector('.timer-display')
    const decimalPart = document.querySelector('.timer-decimal')
    if (!display || !decimalPart) throw new Error('Missing timer decimal')
    return {
      display: Number.parseFloat(getComputedStyle(display).fontSize),
      decimal: Number.parseFloat(getComputedStyle(decimalPart).fontSize),
    }
  })
  expect(fontSizes.decimal).toBeLessThan(fontSizes.display)

  const scramble = page.locator('.scramble-text')
  await expect(scramble).toHaveClass(/is-aligned-right/)
  expect(
    await scramble.evaluate((element) => getComputedStyle(element).textAlign),
  ).toBe('right')

  const before = await scramble.innerText()
  await page.getByRole('button', { name: 'Next scramble' }).focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => scramble.innerText()).not.toBe(before)
  await waitForApp(page)

  const second = await scramble.innerText()
  await last.click()
  await expect(scramble).toHaveText(before)
  await page.getByRole('button', { name: 'Next scramble' }).click()
  await expect(scramble).toHaveText(second)
  await last.click()
  await expect(scramble).toHaveText(before)

  // Space remains reserved for timing after keyboard scramble regeneration.
  await page.getByRole('button', { name: 'Next scramble' }).blur()
  await holdSpace(page)
  await stopWithSpace(page)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect(scramble).toHaveText(second)
  await expect(page.locator(".history-scramble")).toHaveText(before)
})

test('effective +2 labels are not clipped in the history rail', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 1000 })
  await page.addInitScript(() => {
    const now = Date.now()
    localStorage.setItem(
      'cubelab:sessions:v1',
      JSON.stringify({
        version: 2,
        activeSessionId: 'history-session',
        sessions: [
          {
            id: 'history-session',
            name: 'Session 1',
            createdAt: now - 60_000,
            updatedAt: now,
            solves: [
              {
                id: 'history-solve',
                event: '333',
                rawMs: 10_250,
                penalty: '+2',
                scramble: "R U R' U' F2 D2 L2 B2 R2 U2",
                comment: '',
                createdAt: now - 86_400_000 * 400,
              },
            ],
          },
        ],
      }),
    )
  })

  await page.goto('/')
  await waitForApp(page)

  const effective = page.locator('.effective-time')
  await expect(effective).toHaveText('Effective 12.25')
  const dimensions = await effective.evaluate((element) => ({
    display: getComputedStyle(element).display,
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth,
  }))
  expect(dimensions.display).not.toBe('none')
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth + 1)
})

test('alerts and accent settings apply and persist', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)

  const settings = await openSettings(page)
  await chooseTestOption(page, 'alert-channel', 'sound-visual')
  const volume = settings.getByTestId('alert-volume')
  await expect(volume).toHaveValue('70')
  await volume.press('ArrowRight')
  await volume.press('ArrowRight')
  await volume.press('ArrowRight')
  await expect(volume).toHaveValue('85')
  await chooseTestOption(page, 'inspection-direction', 'up')
  await chooseTestOption(page, 'inspection-warnings', 'both')
  await chooseTestOption(page, 'accent-color', 'blue')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  const shell = page.locator('.app-shell')
  await expect(shell).toHaveAttribute('data-accent', 'blue')
  expect(
    await shell.evaluate((element) =>
      getComputedStyle(element).getPropertyValue('--accent').trim(),
    ),
  ).toBe('#1f5f99')

  // The session picker is portalled to the body, outside the app shell.
  await page.getByTestId('session-select').click()
  const picker = page.locator('.session-picker-panel')
  await expect(picker).toBeVisible()
  expect(
    await picker.evaluate((element) =>
      getComputedStyle(element).getPropertyValue('--accent').trim(),
    ),
  ).toBe('#1f5f99')
  await page.keyboard.press('Escape')
  await expect(picker).toBeHidden()

  await recordSolve(page)
  await expect(page.locator('.timer-alert')).toHaveClass(/is-success/)

  await page.reload()
  await waitForApp(page)
  const reopened = await openSettings(page)
  await expect(reopened.getByTestId('alert-channel')).toContainText('Sound + visual')
  await expect(reopened.getByTestId('alert-volume')).toHaveValue('85')
  await expect(reopened.getByTestId('inspection-direction')).toContainText('Count up')
  await expect(reopened.getByTestId('inspection-warnings')).toContainText('Both warnings')
  await expect(reopened.getByTestId('accent-color')).toContainText('Blue')
})

test('theme setting applies dark palette, follows system, and persists', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await waitForApp(page)

  const html = page.locator('html')
  const shell = page.locator('.app-shell')
  const themeColor = page.locator('meta[name="theme-color"]')
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(shell).toHaveAttribute('data-theme', 'light')
  await expect(themeColor).toHaveAttribute('content', '#ffffff')

  const settings = await openSettings(page)
  await expect(settings.getByTestId('theme-setting')).toContainText('Light')
  await chooseTestOption(page, 'theme-setting', 'dark')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(shell).toHaveAttribute('data-theme', 'dark')
  await expect(themeColor).toHaveAttribute('content', '#0d1218')
  expect(
    await shell.evaluate((element) =>
      getComputedStyle(element).getPropertyValue('--bg').trim(),
    ),
  ).toBe('#0d1218')
  expect(
    await html.evaluate((element) => getComputedStyle(element).colorScheme),
  ).toBe('dark')

  await page.reload()
  await waitForApp(page)
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(shell).toHaveAttribute('data-theme', 'dark')

  const reopened = await openSettings(page)
  await expect(reopened.getByTestId('theme-setting')).toContainText('Dark')
  await chooseTestOption(page, 'theme-setting', 'system')
  await reopened.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()
  await expect(html).toHaveAttribute('data-theme', 'light')

  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(shell).toHaveAttribute('data-theme', 'dark')

  await page.emulateMedia({ colorScheme: 'light' })
  await expect(html).toHaveAttribute('data-theme', 'light')
  await expect(shell).toHaveAttribute('data-theme', 'light')
})

test('stored dark theme is applied before the app bundle loads', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'cubelab:settings:v1',
      JSON.stringify({
        version: 7,
        settings: { inspectionEnabled: false, theme: 'dark' },
      }),
    )
  })
  await page.route('**/assets/**/*.js', (route) => route.abort())
  await page.goto('/', { waitUntil: 'domcontentloaded' })

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
    'content',
    '#0d1218',
  )
})

test('DNF feedback uses the danger visual alert', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  await page.clock.install()

  const settings = await openSettings(page)
  await page.getByTestId('settings-category-timer').click()
  await settings.getByTestId('inspection-setting').click()
  await chooseTestOption(page, 'alert-channel', 'visual')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'inspection')
  await page.clock.fastForward(17_100)

  await page.keyboard.down('Space')
  await page.clock.fastForward(350)
  await page.keyboard.up('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')

  await page.clock.fastForward(1_000)
  await page.keyboard.press('Space')
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(page.locator('.timer-alert')).toHaveClass(/is-danger/)
  await expect(page.locator('.sr-only[aria-live="polite"][aria-atomic="true"]')).toContainText(
    'Solve recorded. DNF.',
  )
})

test('custom statistics are display-only and persist', async ({
  page,
}) => {
  const now = Date.now()
  await page.addInitScript(
    ({ now }) => {
      const solves = Array.from({ length: 130 }, (_, index) => ({
        id: `stats-solve-${index}`,
        event: '333',
        rawMs: 10_000 + index * 100,
        penalty: 'none',
        scramble: "R U R' U'",
        comment: '',
        createdAt: now - index * 1_000,
      }))
      localStorage.setItem(
        'cubelab:sessions:v1',
        JSON.stringify({
          version: 2,
          activeSessionId: 'stats-session',
          sessions: [
            {
              id: 'stats-session',
              name: 'Session 1',
              createdAt: now - 60_000,
              updatedAt: now,
              solves,
            },
          ],
        }),
      )
    },
    { now },
  )

  await page.goto('/')
  await waitForApp(page)

  let settings = await openSettings(page)
  await settings.getByTestId('stat-visible-mo3').uncheck()
  await settings.getByTestId('stat-visible-ao25').check()
  await settings.getByTestId('stat-visible-ao100').check()
  await chooseTestOption(page, 'stat-precision', 'tenths')
  await settings.getByTestId('add-custom-average').click()
  const customSize = settings.getByTestId('custom-average-size-0')
  await expect(customSize).toHaveValue('6')

  // Typing a multi-digit size must not clamp or reject intermediate digits.
  await customSize.fill('')
  await customSize.pressSequentially('101')
  await expect(customSize).toHaveValue('101')
  await customSize.press('Enter')
  await expect(customSize).toHaveValue('101')

  await customSize.fill('7')
  await customSize.press('Enter')
  await expect(customSize).toHaveValue('7')

  // A validation error does not survive closing and reopening Settings.
  await customSize.fill('5')
  await customSize.press('Enter')
  await expect(settings.getByRole('alert')).toContainText(
    'ao5 is already available above.',
  )
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  // Grow the statistics panel so the newly enabled averages remain visible.
  const _divider = page.getByTestId('stats-solves-divider')
  if (await _divider.count()) {
    const _handle = await _divider.boundingBox()
    await page.mouse.move(_handle!.x + _handle!.width / 2, _handle!.y + _handle!.height / 2)
    await page.mouse.down()
    await page.mouse.move(_handle!.x + _handle!.width / 2, _handle!.y + _handle!.height / 2 + 160, { steps: 10 })
    await page.mouse.up()
    await page.waitForTimeout(200)
  }

  await expect(page.getByTestId('best-mo3')).toHaveCount(0)
  await expect(page.getByTestId('best-single')).toHaveText('10.0')
  await expect(page.getByTestId('best-ao25')).toBeVisible()
  await expect(page.getByTestId('best-ao100')).toBeVisible()
  await expect(page.getByTestId('best-ao7')).toBeVisible()

  settings = await openSettings(page)
  await expect(settings.getByTestId('stat-visible-mo3')).not.toBeChecked()
  await expect(settings.getByTestId('stat-visible-ao25')).toBeChecked()
  await expect(settings.getByTestId('stat-visible-ao100')).toBeChecked()
  await expect(settings.getByTestId('custom-average-size-0')).toHaveValue('7')
  await expect(settings.getByRole('alert')).toHaveCount(0)

  await settings.getByTestId('stat-visible-single').uncheck()
  await settings.getByTestId('stat-visible-ao5').uncheck()
  await settings.getByTestId('stat-visible-ao12').uncheck()
  await settings.getByTestId('stat-visible-ao25').uncheck()
  await settings.getByTestId('stat-visible-ao100').uncheck()
  await settings.getByTestId('custom-average-visible-0').uncheck()
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await expect(page.locator('.stats-empty')).toBeVisible()
  // The readout below the timer has its own Timer switches, independent of these rows.
  await expect(page.locator('.quick-stats')).toContainText('ao5')
  await expect(page.locator('.quick-stats')).toContainText('ao12')
})

test('mobile layout supports hold-to-time pointer controls', async ({
  browser,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Pointer hold-to-time emulation is only exercised in Chromium.',
  )
  const context = await browser.newContext({
    storageState: 'e2e/storage-state.json',
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  await context.addInitScript(() => {
    if (localStorage.getItem('cubelab:settings:v1')) return
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 12, settings: { inspectionEnabled: false } }))
  })

  await page.goto('/')
  await waitForApp(page)

  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(noHorizontalOverflow).toBe(true)

  const timer = page.locator(TIMER)
  await timer.scrollIntoViewIfNeeded()
  const box = await timer.boundingBox()
  expect(box).not.toBeNull()
  if (!box) throw new Error('Timer has no bounding box')

  const x = box.x + box.width / 2
  const y = box.y + box.height / 2
  const cdp = await context.newCDPSession(page)
  for (const mode of ['keyboard', 'mouse', 'both']) {
    if (mode !== 'keyboard') {
      const settings = await openSettings(page)
      await chooseTestOption(page, 'timer-input-mode', mode)
      await settings.getByTestId('settings-done').click()
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await expect(timer).toHaveAttribute('data-phase', 'ready')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(timer).toHaveAttribute('data-phase', 'running')
    await page.touchscreen.tap(x, y)
    await expect(timer).toHaveAttribute('data-phase', 'idle')
  }
  await expect(page.getByTestId('solve-count')).toHaveText('3')

  await context.close()
})

test('narrow mobile layout keeps settings, session, and solve-menu targets usable', async ({
  browser,
}) => {
  const context = await browser.newContext({
    storageState: 'e2e/storage-state.json',
    viewport: { width: 320, height: 700 },
    hasTouch: true,
    isMobile: true,
  })
  const page = await context.newPage()
  await context.addInitScript(() => {
    if (localStorage.getItem('cubelab:settings:v1')) return
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({ version: 12, settings: { inspectionEnabled: false } }))
  })

  await page.goto('/')
  await waitForApp(page)

  const settingsButton = page.getByTestId('settings-button')
  await expect(settingsButton).toBeVisible()
  const settingsButtonBox = await settingsButton.boundingBox()
  expect(settingsButtonBox).not.toBeNull()
  if (!settingsButtonBox) throw new Error('Settings button has no bounding box')
  expect(settingsButtonBox.height).toBeGreaterThanOrEqual(28)

  const settings = await openSettings(page)
  await expect(settings.getByText('Inspection', { exact: true })).toBeVisible()

  const inspectionSwitch = settings.getByRole('switch', {
    name: /Inspection/,
  })
  const switchBox = await inspectionSwitch.boundingBox()
  expect(switchBox).not.toBeNull()
  if (!switchBox) throw new Error('Inspection switch has no bounding box')
  expect(switchBox.height).toBeGreaterThanOrEqual(28)

  const settingsBox = await settings.boundingBox()
  expect(settingsBox).not.toBeNull()
  if (!settingsBox) throw new Error('Settings dialog has no bounding box')
  expect(settingsBox.width).toBeLessThanOrEqual(320)

  const settingsBody = await settings.locator('.settings-body').evaluate(
    (element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }),
  )
  expect(settingsBody.scrollHeight).toBeGreaterThan(settingsBody.clientHeight)
  await expect(settings.getByTestId('settings-done')).toBeVisible()

  const noHorizontalOverflowWithSettings = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(noHorizontalOverflowWithSettings).toBe(true)

  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  await showPhonePane(page, 'solves')
  const sessionSettingsButton = page.getByTestId('session-settings')
  const sessionSettingsBox = await sessionSettingsButton.boundingBox()
  expect(sessionSettingsBox).not.toBeNull()
  if (!sessionSettingsBox) {
    throw new Error('Session settings button has no bounding box')
  }
  expect(sessionSettingsBox.width).toBeGreaterThanOrEqual(28)
  expect(sessionSettingsBox.height).toBeGreaterThanOrEqual(28)

  await sessionSettingsButton.click()
  const sessionSettings = page.getByRole('dialog', {
    name: 'Session settings',
  })
  await expect(
    sessionSettings.getByTestId('session-settings-done'),
  ).toBeVisible()
  await expect(sessionSettings.getByTestId('session-merge')).toBeVisible()
  await expect(sessionSettings.getByTestId('session-clear')).toBeVisible()
  const sessionBody = await sessionSettings
    .locator('.session-settings-body')
    .evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }))
  expect(sessionBody.scrollWidth).toBeLessThanOrEqual(sessionBody.clientWidth)
  await sessionSettings.getByTestId('session-settings-done').click()
  await expect(sessionSettings).toBeHidden()

  const sessionSelectBox = await page.getByTestId('session-select').boundingBox()
  expect(sessionSelectBox).not.toBeNull()
  if (!sessionSelectBox) throw new Error('Session select has no bounding box')
  expect(sessionSelectBox.height).toBeGreaterThanOrEqual(28)

  const newSessionBox = await page.getByTestId('new-session').boundingBox()
  expect(newSessionBox).not.toBeNull()
  if (!newSessionBox) throw new Error('New session button has no bounding box')
  expect(newSessionBox.width).toBeGreaterThanOrEqual(28)
  expect(newSessionBox.height).toBeGreaterThanOrEqual(28)

  const sessionDialog = await openSessionSettings(page)
  const sessionDialogBox = await sessionDialog.boundingBox()
  expect(sessionDialogBox).not.toBeNull()
  if (!sessionDialogBox) throw new Error('Session dialog has no bounding box')
  expect(sessionDialogBox.width).toBeLessThanOrEqual(320)
  const sessionSwitchBox = await sessionDialog
    .getByTestId('session-inspection-setting')
    .boundingBox()
  expect(sessionSwitchBox).not.toBeNull()
  if (!sessionSwitchBox) throw new Error('Session switch has no bounding box')
  expect(sessionSwitchBox.height).toBeGreaterThanOrEqual(28)
  await sessionDialog.getByTestId('session-settings-done').click()
  await expect(sessionDialog).toBeHidden()

  await recordSolve(page, 80)
  await showPhonePane(page, 'solves')
  const row = page.locator('[data-testid="history-row"]').first()
  await row.scrollIntoViewIfNeeded()
  await row.locator('[data-testid="history-main"]').click()
  const menu = page.getByRole('menu')
  await expect(menu).toBeVisible()
  const menuBox = await menu.boundingBox()
  expect(menuBox).not.toBeNull()
  if (!menuBox) throw new Error('Solve menu has no bounding box')
  expect(menuBox.width).toBeLessThanOrEqual(320)
  expect(menuBox.x).toBeGreaterThanOrEqual(0)
  expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(320)

  const actionBoxes = await menu
    .getByRole('menuitem')
    .evaluateAll((items) =>
      items.map((item) => {
        const rect = item.getBoundingClientRect()
        return { width: rect.width, height: rect.height }
      }),
    )
  expect(actionBoxes.length).toBeGreaterThanOrEqual(6)
  for (const box of actionBoxes) {
    expect(box.height).toBeGreaterThanOrEqual(28)
  }

  await page.keyboard.press('Escape')
  await expect(menu).toBeHidden()

  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(noHorizontalOverflow).toBe(true)

  await context.close()
})

test('long desktop sessions scroll inside the history panel', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.addInitScript(() => {
    const now = Date.now()
    const solves = Array.from({ length: 120 }, (_, index) => ({
      id: `history-${index}`,
      event: '333',
      rawMs: 9000 + index,
      penalty: 'none',
      scramble: "R U R' U' F2 D L2 B' R2 U2 F R2",
      comment: '',
      createdAt: now - index * 1000,
    }))
    localStorage.setItem(
      'cubelab:solves:v1',
      JSON.stringify({ version: 1, solves }),
    )
  })

  await page.goto('/')
  await waitForApp(page)
  await expect(page.getByTestId('solve-count')).toHaveText('120')
  await expect(page.locator('.history-row')).toHaveCount(120)

  await expect
    .poll(async () => (await storedSessions(page))?.sessions[0]?.solves.length)
    .toBe(120)
  const migrated = await storedSessions(page)
  expect(migrated?.sessions).toHaveLength(1)
  expect(migrated?.sessions[0]?.name).toBe('Session 1')

  await expect(page.locator('.history-scroll')).toHaveCSS('scrollbar-width', 'none')
  const metrics = await page.locator('.history-scroll').evaluate((element) => ({
    scrollHeight: element.scrollHeight,
    clientHeight: element.clientHeight,
    pageHeight: document.documentElement.scrollHeight,
    viewportHeight: window.innerHeight,
  }))
  expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight)
  expect(metrics.pageHeight).toBeLessThanOrEqual(metrics.viewportHeight + 1)
})

test('large histories window rows without losing actions or access', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.addInitScript(() => {
    const now = Date.now()
    const solves = Array.from({ length: 2000 }, (_, index) => ({
      id: `history-${index}`,
      event: '333',
      rawMs: 9000 + index,
      penalty: 'none',
      scramble: "R U R' U' F2 D L2 B' R2 U2 F R2",
      comment: index % 53 === 0 ? 'A persisted comment that makes this row taller.' : '',
      createdAt: now - index * 1000,
    }))
    localStorage.setItem(
      'cubelab:sessions:v1',
      JSON.stringify({
        version: 4,
        activeSessionId: 'history-session',
        sessions: [
          {
            id: 'history-session',
            name: 'Session 1',
            event: '333',
            createdAt: now,
            updatedAt: now,
            solves,
          },
        ],
      }),
    )
  })

  await page.goto('/')
  await waitForApp(page)
  await expect(page.getByTestId('solve-count')).toHaveText('2,000')

  const list = page.getByTestId('history-list')
  await expect(list).toHaveAttribute('data-virtualized', 'true')
  const rows = page.locator('[data-testid="history-row"]')
  expect(await rows.count()).toBeLessThan(100)
  expect(await rows.count()).toBeGreaterThan(0)
  await expect(rows.first()).toHaveAttribute('aria-setsize', '2000')

  // Scrolling reaches the oldest solve while keeping the rendered set small.
  const scroller = page.locator('.history-scroll')
  await scroller.evaluate((element) => {
    element.scrollTop = element.scrollHeight
  })
  await expect(rows.last()).toHaveAttribute('data-solve-id', 'history-1999', {
    timeout: 10_000,
  })
  expect(await rows.count()).toBeLessThan(100)

  // Penalty toggles still work on a windowed row and persist.
  const oldest = rows.last()
  await oldest.getByTestId('solve-plus-two').click()
  await expect(oldest.locator('.history-time')).toContainText('+2')

  // Deletion and durable undo work without rendering every row.
  await oldest.locator('[data-testid="history-main"]').click()
  await page.getByRole('menu').getByRole('menuitem', { name: 'Delete solve' }).click()
  await expect(page.getByTestId('solve-count')).toHaveText('1,999')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByTestId('solve-count')).toHaveText('2,000')

  await expect(page.getByTestId('history-window-toggle')).toHaveCount(0)
  await expect(list).toHaveAttribute('data-virtualized', 'true')

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(overflow).toBe(true)
})

test('large histories stay contained on mobile widths', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const now = Date.now()
    const solves = Array.from({ length: 2000 }, (_, index) => ({
      id: `history-${index}`,
      event: '333',
      rawMs: 9000 + index,
      penalty: 'none',
      scramble: "R U R' U' F2 D L2 B' R2 U2 F R2",
      comment: '',
      createdAt: now - index * 1000,
    }))
    localStorage.setItem(
      'cubelab:sessions:v1',
      JSON.stringify({
        version: 4,
        activeSessionId: 'history-session',
        sessions: [
          {
            id: 'history-session',
            name: 'Session 1',
            event: '333',
            createdAt: now,
            updatedAt: now,
            solves,
          },
        ],
      }),
    )
  })

  await page.goto('/')
  await waitForApp(page)
  await expect(page.getByTestId('solve-count')).toHaveText('2,000')
  await expect(page.getByTestId('history-list')).toHaveAttribute(
    'data-virtualized',
    'true',
  )

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  )
  expect(overflow).toBe(true)
})

test('named sessions create, switch, rename, delete, and persist', async ({
  page,
  browserName,
}) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto('/')
  await waitForApp(page)

  const select = page.getByTestId('session-select')
  await expect(page.getByTestId('solve-count')).toHaveText('0')
  expect(await selectedSessionName(page)).toBe('Session 1')

  await recordSolve(page, 100)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await page.waitForTimeout(300)
  await expect(page.getByTestId('new-session')).toBeEnabled()
  await page.getByTestId('new-session').click()
  const input = page.getByRole('textbox', { name: 'Session name' })
  await expect(input).toBeVisible()
  await expect(input).toHaveValue('3×3')
  await expect(input).toHaveAttribute('placeholder', '3×3')
  await expect(input).toBeFocused()

  // Duplicate names are rejected case-insensitively without closing the dialog.
  await input.fill('session 1')
  await page.getByRole('button', { name: 'Create session', exact: true }).click()
  const sessionError = page.getByTestId('session-error')
  await expect(sessionError).toHaveAttribute('role', 'alert')
  await expect(sessionError).toContainText(
    'Session name already exists. Please choose a different name.',
  )
  await expect(sessionError.locator('svg')).toHaveCount(1)
  await expect(sessionError).toHaveCSS('color', 'rgb(198, 40, 40)')
  await expect(input).toHaveAttribute('aria-invalid', 'true')
  expect((await storedSessions(page))?.sessions).toHaveLength(1)
  await expect(input).toBeVisible()

  // The validation message and invalid highlight clear as soon as the name is
  // corrected, and the corrected name can be created.
  await input.fill('Evening')
  await expect(sessionError).toHaveCount(0)
  await expect(input).not.toHaveAttribute('aria-invalid', 'true')
  await page.getByRole('button', { name: 'Create session', exact: true }).click()
  await expect(page.getByTestId('session-error')).toHaveCount(0)
  expect(await selectedSessionName(page)).toBe('Evening')
  await expect(page.getByTestId('solve-count')).toHaveText('0')
  await expect(select).toBeFocused()

  // Timer entry remains usable after the session dialog closes.
  await recordSolve(page, 100)
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  await selectSessionByName(page, 'Session 1')
  expect(await selectedSessionName(page)).toBe('Session 1')
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  await page.getByTestId('session-settings').click()
  const renameDialog = page.getByRole('dialog', { name: 'Session settings' })
  const renameInput = renameDialog.getByRole('textbox', { name: 'Session name' })
  await expect(renameInput).toHaveValue('Session 1')
  await renameInput.fill('Morning')
  await renameInput.blur()
  await renameDialog.getByTestId('session-settings-done').click()
  expect(await selectedSessionName(page)).toBe('Morning')

  await page.reload()
  await waitForApp(page)
  expect(await selectedSessionName(page)).toBe('Morning')
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  const sessionDialog = await openSessionSettings(page)
  await sessionDialog.getByTestId('session-delete').click()
  const confirm = page.getByRole('dialog', { name: /Delete .*Morning/ })
  await expect(confirm).toBeVisible()
  await expect(confirm.getByRole('button', { name: 'Keep session' })).toBeVisible()
  await confirm.getByRole('button', { name: 'Keep session' }).click()
  await expect(confirm).toBeHidden()
  await expect(sessionDialog).toBeVisible()
  expect(await selectedSessionName(page)).toBe('Morning')
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  await sessionDialog.getByTestId('session-delete').click()
  const deleteConfirm = page.getByRole('dialog', {
    name: /Delete .*Morning/,
  })
  const deleteButton = deleteConfirm.getByRole('button', {
    name: 'Delete session',
  })
  // A held Enter confirms. Its key repeat after the dialog closes must not
  // activate the control that receives focus next.
  await deleteButton.focus()
  await page.keyboard.down('Enter')
  await expect(deleteConfirm).toBeHidden()
  await page.keyboard.down('Enter')
  await page.keyboard.up('Enter')

  await expect(page.getByRole('status')).toContainText('Session deleted')
  await expect(sessionDialog).toBeHidden()
  expect(await selectedSessionName(page)).toBe('Evening')
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  const afterDelete = await openSessionSettings(page)
  await expect(afterDelete.getByTestId('session-delete')).toBeDisabled()
  await afterDelete.getByTestId('session-settings-done').click()
  await expect(afterDelete).toBeHidden()

  await expect
    .poll(async () => (await storedSessions(page))?.sessions.length)
    .toBe(1)
  const persisted = await storedSessions(page)
  expect(persisted?.sessions[0]?.name).toBe('Evening')
  expect(persisted?.sessions[0]?.solves).toHaveLength(1)

  await page.reload()
  await waitForApp(page)
  expect(await selectedSessionName(page)).toBe('Evening')
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  const unexpectedErrors = pageErrors.filter((message) => {
    // WebKit intermittently reports a non-fatal "Unexpected token '<'" while
    // parsing a prefetched/HTML response during reload; the test's functional
    // assertions still pass. Documented whitelist per Phase 5 P3.
    if (browserName === 'webkit' && message.includes("Unexpected token '<'")) {
      return false
    }
    return true
  })
  expect(unexpectedErrors).toEqual([])
})

test('per-session inspection overrides the global default and persists', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)

  let settings = await openSettings(page)
  await expect(
    settings.getByRole('switch', { name: /Inspection/ }),
  ).toHaveAttribute('aria-checked', 'false')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  let sessionDialog = await openSessionSettings(page)
  const sessionSwitch = sessionDialog.getByTestId('session-inspection-setting')
  await expect(sessionSwitch).toHaveAttribute('aria-checked', 'false')
  await sessionSwitch.click()
  await expect(sessionSwitch).toHaveAttribute('aria-checked', 'true')
  await sessionDialog.getByTestId('session-settings-done').click()
  await expect(sessionDialog).toBeHidden()
  await expect(page.getByTestId('settings-button')).toHaveAttribute(
    'aria-label',
    /Inspection on/,
  )

  // New sessions start from the global setting, not the active session.
  await page.getByTestId('new-session').click()
  await page.getByRole('textbox', { name: 'Session name' }).fill('Session 2')
  await page.getByRole('button', { name: 'Create session', exact: true }).click()
  expect(await selectedSessionName(page)).toBe('Session 2')

  sessionDialog = await openSessionSettings(page)
  await expect(
    sessionDialog.getByTestId('session-inspection-setting'),
  ).toHaveAttribute('aria-checked', 'false')
  await sessionDialog.getByTestId('session-settings-done').click()
  await expect(page.getByTestId('settings-button')).toHaveAttribute(
    'aria-label',
    /Inspection off/,
  )

  await selectSessionByName(page, 'Session 1')
  await expect(page.getByTestId('settings-button')).toHaveAttribute(
    'aria-label',
    /Inspection on/,
  )

  await page.reload()
  await waitForApp(page)
  await expect(page.getByTestId('settings-button')).toHaveAttribute(
    'aria-label',
    /Inspection on/,
  )
  await selectSessionByName(page, 'Session 2')
  await expect(page.getByTestId('settings-button')).toHaveAttribute(
    'aria-label',
    /Inspection off/,
  )

  // The global default remains unchanged.
  settings = await openSettings(page)
  await expect(
    settings.getByRole('switch', { name: /Inspection/ }),
  ).toHaveAttribute('aria-checked', 'false')

  // Session 2 was created without touching its switch, so it follows a change to it.
  await settings.getByRole('switch', { name: /Inspection/ }).click()
  await settings.getByTestId('settings-done').click()
  await expect(page.getByTestId('settings-button')).toHaveAttribute(
    'aria-label',
    /Inspection on/,
  )
})

test('per-session inspection follows the global setting again after switching back', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)

  let sessionDialog = await openSessionSettings(page)
  const sessionSwitch = sessionDialog.getByTestId('session-inspection-setting')
  await expect(sessionSwitch).toHaveAttribute('aria-checked', 'false')
  await sessionSwitch.click()
  await expect(sessionSwitch).toHaveAttribute('aria-checked', 'true')
  await sessionSwitch.click()
  await expect(sessionSwitch).toHaveAttribute('aria-checked', 'false')
  await sessionDialog.getByTestId('session-settings-done').click()
  await expect(sessionDialog).toBeHidden()

  const settings = await openSettings(page)
  await page.getByTestId('settings-category-timer').click()
  await settings.getByRole('switch', { name: /Inspection/ }).click()
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  sessionDialog = await openSessionSettings(page)
  await expect(
    sessionDialog.getByTestId('session-inspection-setting'),
  ).toHaveAttribute('aria-checked', 'true')
  await sessionDialog.getByTestId('session-settings-done').click()
  await expect(sessionDialog).toBeHidden()

  await page.reload()
  await waitForApp(page)
  sessionDialog = await openSessionSettings(page)
  await expect(
    sessionDialog.getByTestId('session-inspection-setting'),
  ).toHaveAttribute('aria-checked', 'true')
})

test('changing a session event saves its default name immediately', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)
  expect(await selectedSessionName(page)).toBe('Session 1')

  const sessionDialog = await openSessionSettings(page)
  await chooseTestOption(page, 'session-event-select', '222')
  // Close without focusing or blurring the name field. The rename must already
  // have been committed when the event-driven default name was chosen.
  await sessionDialog.getByTestId('session-settings-done').click()
  await expect(sessionDialog).toBeHidden()
  expect(await selectedSessionName(page)).toBe('2×2')

  const stored = await storedSessions(page)
  expect(stored?.sessions[0]?.name).toBe('2×2')

  await page.reload()
  await waitForApp(page)
  expect(await selectedSessionName(page)).toBe('2×2')
})

test.describe('per-event coverage — desktop', () => {
  for (const event of CUBELAB_EVENTS) {
    test(`records, penalizes, and persists ${event.label} solves`, async ({
      page,
    }) => {
      await runEventScenario(page, event)
    })
  }
})

test.describe('per-event coverage — mobile', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  })

  for (const event of CUBELAB_EVENTS) {
    test(`records, penalizes, and persists ${event.label} solves`, async ({
      page,
    }) => {
      await runEventScenario(page, event)
    })
  }
})

test('session controls lock while the timer is active', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)

  const select = page.getByTestId('session-select')
  await expect(select).toBeEnabled()

  await holdSpace(page)
  await expect(select).toBeDisabled()
  await expect(page.getByTestId('new-session')).toBeDisabled()
  await expect(page.getByTestId('session-settings')).toBeDisabled()
  await expect(page.getByTestId('settings-button')).toBeDisabled()

  await stopWithSpace(page)
  await expect(select).toBeEnabled()
  await expect(page.getByTestId('new-session')).toBeEnabled()
  await expect(page.getByTestId('session-settings')).toBeEnabled()
  await expect(page.getByTestId('settings-button')).toBeEnabled()
})

test('starts an eligible pointer hold on release even when animation frames are withheld', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)
  const settings = await openSettings(page)
  await chooseTestOption(page, 'timer-input-mode', 'both')
  await settings.getByTestId('settings-done').click()
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0
  })

  const surface = page.locator('[data-testid="timer-surface"]')
  const box = await surface.boundingBox()
  expect(box).not.toBeNull()
  if (!box) return
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(450)
  await page.mouse.up()
  await expect(surface).toHaveAttribute('data-phase', 'running')

  await page.waitForTimeout(700)
  await page.mouse.down()
  await page.mouse.up()
  await expect(surface).toHaveAttribute('data-phase', 'idle')
  // The solve is on screen before its save commits.
  await expect.poll(() => storedSolves(page)).toHaveLength(1)
  const solves = await storedSolves(page)
  expect(solves[0]!.rawMs).toBeGreaterThanOrEqual(400)
  expect(solves[0]!.scramble.length).toBeGreaterThan(0)

  await page.reload()
  await waitForApp(page)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  expect(await storedSolves(page)).toHaveLength(1)
})

test('backup export and import restore sessions, comments, and settings', async ({
  page,
}) => {
  await page.goto('/')
  await waitForApp(page)

  await recordSolve(page, 100)
  const menu = await openFirstSolveMenu(page)
  await menu.getByRole('menuitem', { name: 'Add comment' }).click()
  await page
    .getByRole('textbox', { name: 'Solve comment' })
    .fill('Backup comment')
  await page.keyboard.press('Escape')
  await expect(page.locator('.history-comment')).toHaveText('Backup comment')

  await page.getByTestId('new-session').click()
  const previousScramble = await page.locator('.scramble-text').innerText()
  await page.getByRole('textbox', { name: 'Session name' }).fill('Evening')
  await page
    .getByRole('dialog', { name: 'Create new session' })
  await chooseTestOption(page, 'session-setup-event', '555')
  await page.getByRole('button', { name: 'Create session', exact: true }).click()
  await waitForFreshEventScramble(page, previousScramble)
  await expect(page.locator('.scramble-badge')).toContainText('5×5')
  await recordSolve(page, 100)

  const settings = await openSettings(page)
  await page.getByTestId('settings-category-timer').click()
  await settings.getByRole('switch', { name: /Inspection/ }).click()
  await settings.getByRole('checkbox', { name: 'Fullscreen timer' }).uncheck()
  await chooseTestOption(page, 'inspection-direction', 'up')
  await chooseTestOption(page, 'inspection-warnings', '8')
  await settings.getByTestId('add-custom-average').click()
  await chooseTestOption(page, 'average-trim-better', 'p10')
  await chooseTestOption(page, 'average-trim-worse', '1')
  await settings.getByTestId('settings-done').click()
  await expect(settings).toBeHidden()

  const dialog = await openBackup(page)
  await expect(dialog.getByTestId('local-storage-summary')).toContainText('2 sessions')
  await expect(dialog.getByTestId('local-storage-summary')).toContainText('2 solves')

  // Invalid files fail inline and leave the dialog open.
  await page.getByTestId('backup-file-input').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{not valid json'),
  })
  await expect(page.getByTestId('backup-error')).toHaveText(
    'That file is not valid JSON.',
  )
  await dialog.getByTestId('settings-done').click()
  await expect(dialog).toBeHidden()
  await expect(page.getByTestId('settings-button')).toBeFocused()

  const escapedDialog = await openBackup(page)
  await page.keyboard.press('Escape')
  await expect(escapedDialog).toBeHidden()
  await expect(page.getByTestId('settings-button')).toBeFocused()

  const backupDialog = await openBackup(page)
  const downloadPromise = page.waitForEvent('download')
  await backupDialog.getByTestId('export-backup').click()
  const download = await downloadPromise
  await expect(backupDialog).toBeHidden()
  await expect(page.getByTestId('settings-button')).toBeFocused()
  expect(download.suggestedFilename()).toMatch(
    /^cubelab-backup-\d{4}-\d{2}-\d{2}\.json$/,
  )
  const downloadPath = await download.path()
  expect(downloadPath).not.toBeNull()
  if (!downloadPath) throw new Error('Backup download has no path')

  const backup = JSON.parse(readFileSync(downloadPath, 'utf8')) as {
    app: string
    format: string
    version: number
    sessions: StoredSessions
    settings: {
      averageTrimBetter: string
      averageTrimWorse: string
      inspectionEnabled: boolean
      fullscreenTimer: boolean
      inspectionCountDirection: string
      inspectionWarning8s: boolean
      customAverages: { size: number }[]
    }
  }
  expect(backup.app).toBe('CubeLab')
  expect(backup.format).toBe('cubelab-backup')
  expect(backup.version).toBe(1)
  expect(backup.sessions.sessions).toHaveLength(2)
  expect(backup.sessions.sessions.map((session) => session.name)).toEqual([
    'Session 1',
    'Evening',
  ])
  expect(
    backup.sessions.sessions.map((session) => session.event ?? '333'),
  ).toEqual(['333', '555'])
  expect(
    backup.sessions.sessions.reduce(
      (total, session) => total + session.solves.length,
      0,
    ),
  ).toBe(2)
  expect(backup.sessions.sessions[0]?.solves[0]?.comment).toBe('Backup comment')
  expect(backup.settings.averageTrimBetter).toBe('p10')
  expect(backup.settings.averageTrimWorse).toBe('1')
  expect(backup.settings.inspectionEnabled).toBe(true)
  expect(backup.settings.fullscreenTimer).toBe(false)
  expect(backup.settings.inspectionCountDirection).toBe('up')
  expect(backup.settings.inspectionWarning8s).toBe(true)
  expect(backup.settings.customAverages[0]?.size).toBe(6)
  await expect(dialog).toBeHidden()

  // Start from empty local data so the restore is observable.
  await page.evaluate(() => {
    localStorage.clear()
    localStorage.setItem(
      'cubelab:onboarding:v1',
      JSON.stringify({
        version: 1,
        decision: { status: 'completed', at: 1 },
      }),
    )
  })
  await remigrateFromLocalStorage(page)
  await page.reload()
  await waitForApp(page)
  expect(await selectedSessionName(page)).toBe('Session 1')
  await expect(page.getByTestId('solve-count')).toHaveText('0')
  const emptySettings = await openSettings(page)
  await emptySettings.getByTestId('settings-category-timer').click()
  await expect(emptySettings.getByRole('checkbox', { name: 'Fullscreen timer' })).toBeChecked()
  await expect(
    emptySettings.getByRole('switch', { name: /Inspection/ }),
  ).toHaveAttribute('aria-checked', 'false')
  await emptySettings.getByTestId('settings-done').click()
  await expect(emptySettings).toBeHidden()

  // Importing requires explicit confirmation; cancelling keeps local data.
  await openBackup(page)
  await page.getByTestId('backup-file-input').setInputFiles(downloadPath)
  const cancelDialog = page.getByRole('dialog', {
    name: 'Replace local sessions?',
  })
  await expect(cancelDialog).toBeVisible()
  await expect(cancelDialog).toContainText('2 sessions')
  await expect(cancelDialog).toContainText('2 solves')
  await expect(
    cancelDialog.getByRole('button', { name: 'Cancel import' }),
  ).toBeFocused()
  await cancelDialog.getByRole('button', { name: 'Cancel import' }).click()
  await expect(page.getByTestId('settings-button')).toBeFocused()
  expect(await selectedSessionName(page)).toBe('Session 1')
  await expect(page.getByTestId('solve-count')).toHaveText('0')
  expect(await sessionNames(page)).toHaveLength(1)

  await openBackup(page)
  await page.getByTestId('backup-file-input').setInputFiles(downloadPath)
  const importDialog = page.getByRole('dialog', {
    name: 'Replace local sessions?',
  })
  await expect(importDialog).toBeVisible()
  await importDialog.getByRole('button', { name: 'Import backup' }).click()
  await expect(page.getByRole('status')).toContainText('Backup imported')
  await expect(page.getByTestId('settings-button')).toBeFocused()
  expect(await selectedSessionName(page)).toBe('Evening')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect(page.locator('.scramble-badge')).toContainText('5×5')
  expect(await sessionNames(page)).toHaveLength(2)

  const importedSettings = await openSettings(page)
  await importedSettings.getByTestId('settings-category-timer').click()
  await expect(importedSettings.getByRole('checkbox', { name: 'Fullscreen timer' })).not.toBeChecked()
  await expect(
    importedSettings.getByRole('switch', { name: /Inspection/ }),
  ).toHaveAttribute('aria-checked', 'true')
  await expect(
    importedSettings.getByTestId('inspection-direction'),
  ).toContainText('Count up')
  await expect(
    importedSettings.getByTestId('inspection-warnings'),
  ).toContainText('8 seconds elapsed')
  await importedSettings.getByTestId('settings-category-statistics').click()
  await expect(importedSettings.getByTestId('custom-average-size-0')).toHaveValue(
    '6',
  )
  await expect(importedSettings.getByTestId('average-trim-better')).toContainText('10%')
  await expect(importedSettings.getByTestId('average-trim-worse')).toContainText('1 solve')
  await importedSettings.getByTestId('settings-done').click()
  await expect(importedSettings).toBeHidden()

  await selectSessionByName(page, 'Session 1')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect(page.locator('.scramble-badge')).toContainText('3×3')
  await expect(page.locator('.history-comment')).toHaveText('Backup comment')

  await page.reload()
  await waitForApp(page)
  expect(await selectedSessionName(page)).toBe('Session 1')
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  const persistedSettings = await openSettings(page)
  await persistedSettings.getByTestId('settings-category-timer').click()
  await expect(persistedSettings.getByRole('checkbox', { name: 'Fullscreen timer' })).not.toBeChecked()
  await expect(
    persistedSettings.getByRole('switch', { name: /Inspection/ }),
  ).toHaveAttribute('aria-checked', 'true')
  await persistedSettings.getByTestId('settings-done').click()
  await expect(persistedSettings).toBeHidden()
})

test.describe('an oversized export', () => {
  test.use({ serviceWorkers: 'block' })

  test('is blocked before creating a file and recovers after the limit clears', async ({ page }) => {
    // Exports are built in a worker, so the inflated encoder has to run there.
    let inflated = 0
    await page.route('**/backupWorker*', async (route) => {
      const response = await route.fetch()
      inflated += 1
      await route.fulfill({
        response,
        // WebKit would otherwise reuse this copy after the route is removed.
        headers: { ...response.headers(), 'cache-control': 'no-store' },
        body: `{
          const Original = self.TextEncoder
          self.TextEncoder = class extends Original {
            encode(input) {
              const bytes = new Uint8Array(11 * 1024 * 1024)
              bytes.set(super.encode(input))
              return bytes
            }
          }
        }
        ${await response.text()}`,
      })
    })
    await page.goto('/')
    await waitForApp(page)
    await recordSolve(page, 100)

    const dialog = await openBackup(page)
    let downloaded = false
    page.on('download', () => {
      downloaded = true
    })

    await dialog.getByTestId('export-backup').click()
    await expect(page.getByTestId('backup-error')).toContainText(
      'Backup not exported',
    )
    // The inflated encoder can trip either the portable size guard or the
    // mandatory decompressed read-back validation. Both must block the file.
    await expect(page.getByTestId('backup-error')).toContainText(
      /backup limit was exceeded|could not be read back safely/,
    )
    expect(inflated).toBe(1)
    expect(downloaded).toBe(false)
    await expect(dialog).toBeVisible()

    await page.unroute('**/backupWorker*')
    const downloadPromise = page.waitForEvent('download')
    await dialog.getByTestId('export-backup').click()
    const download = await downloadPromise
    expect(await download.path()).not.toBeNull()
    await expect(page.getByTestId('backup-error')).toHaveCount(0)
  })
})

test('scramble failure disables timing and offers retry', async ({ page }) => {
  await page.route('**/search-worker-entry*', (route) => route.abort())
  await page.goto('/')

  const error = page.locator('.scramble-error')
  await expect(error).toBeVisible({ timeout: 30_000 })
  await expect(error).toContainText('Could not generate a scramble')
  await expect(page.locator('.scramble-error')).toContainText('Could not generate a scramble')
  await expect(page.locator(TIMER)).toBeDisabled()
  await expect(page.locator(TIMER)).toHaveAttribute(
    'aria-label',
    /Scramble unavailable/,
  )
  await expect(
    error.getByRole('button', { name: 'Retry', exact: true }),
  ).toBeVisible()
  await expect(error.getByRole('alert')).toHaveCount(0)
})

test('scramble Retry starts a fresh worker after the cached one stalls', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await trackScrambleWorkers(page)
  let workerRequests = 0
  await page.route('**/search-worker-entry*', async (route) => {
    workerRequests += 1
    if (workerRequests === 1) {
      // The first request is the page module that exports the worker URL.
      await route.continue()
      return
    }
    if (workerRequests === 2) {
      // The worker loads a module that never exposes its comlink API, so it
      // stalls without holding a network request open. Reusing this cached
      // Worker would never make another script request.
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        headers: { 'cache-control': 'no-store' },
        body: '/* intentionally silent worker */',
      })
      return
    }
    await route.continue()
  })

  await page.goto('/')
  const error = page.locator('.scramble-error')
  await expect(error).toBeVisible({ timeout: 30_000 })
  await expect(error).toContainText('Could not generate a scramble')
  expect(workerRequests).toBe(2)
  const stalled = await scrambleWorkerStats(page)
  expect(stalled.live).toBe(0)

  await error.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(
    page.getByRole('button', { name: 'Next scramble' }),
  ).toBeEnabled({ timeout: 30_000 })
  // The service worker may serve the fresh worker from cache without invoking
  // page.route again. A visible scramble still proves the silent cached worker
  // was replaced: it could never expose comlink or return a scramble.
  await expect(page.locator(TIMER)).not.toHaveAttribute(
    'aria-label',
    /Scramble unavailable/,
  )
  const recovered = await scrambleWorkerStats(page)
  expect(recovered.live).toBe(0)
  expect(recovered.created).toBeGreaterThanOrEqual(2)
  expect(recovered.terminated).toBe(recovered.created)

  let previousCreated = recovered.created
  for (let index = 0; index < 4; index += 1) {
    await advanceScramble(page)
    const afterAdvance = await refilledWorkerStats(page, previousCreated)
    expect(afterAdvance.terminated + afterAdvance.live).toBe(
      afterAdvance.created,
    )
    expect(afterAdvance.maxLive).toBeLessThanOrEqual(2)
    previousCreated = afterAdvance.created
  }
  const finalStats = await scrambleWorkerStats(page)
  expect(finalStats.terminated).toBe(finalStats.created)
})

test.describe('scramble recovery without service-worker interception', () => {
  test.use({ serviceWorkers: 'block' })

  test('a failed replacement still allows Retry and bounds later workers', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await trackScrambleWorkers(page)
    let workerRequests = 0
    await page.route('**/search-worker-entry*', async (route) => {
      workerRequests += 1
      if (workerRequests === 1) {
        await route.continue()
        return
      }
      if (workerRequests <= 3) {
        // The original worker and the first recovery attempt both stall.
        await route.fulfill({
          status: 200,
          contentType: 'application/javascript',
          headers: { 'cache-control': 'no-store' },
          body: '/* intentionally silent worker */',
        })
        return
      }
      await route.continue()
    })

    await page.goto('/')
    const error = page.locator('.scramble-error')
    await expect(error).toBeVisible({ timeout: 30_000 })
    expect(workerRequests).toBe(2)

    await error.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(
      error.getByRole('button', { name: 'Reload to recover' }),
    ).toBeVisible({ timeout: 30_000 })
    expect(workerRequests).toBe(3)
    const failedRecovery = await scrambleWorkerStats(page)
    expect(failedRecovery.live).toBe(0)

    await error.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    await expect(
      page.getByRole('button', { name: 'Next scramble' }),
    ).toBeEnabled({ timeout: 30_000 })
    await expect(
      page.getByRole('button', { name: 'Reload to recover' }),
    ).toHaveCount(0)

    let previousCreated = failedRecovery.created
    for (let index = 0; index < 3; index += 1) {
      await advanceScramble(page)
      const afterAdvance = await refilledWorkerStats(page, previousCreated)
      expect(afterAdvance.terminated + afterAdvance.live).toBe(
        afterAdvance.created,
      )
      expect(afterAdvance.maxLive).toBeLessThanOrEqual(2)
      previousCreated = afterAdvance.created
    }
    const finalStats = await scrambleWorkerStats(page)
    expect(finalStats.terminated).toBe(finalStats.created)
  })

  test('a replacement script load failure appears promptly and Retry refills the queue', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await trackScrambleWorkers(page)
    let workerRequests = 0
    let replacementFailed = false
    await page.route('**/search-worker-entry*', async (route) => {
      workerRequests += 1
      if (workerRequests === 1) {
        // The first request is the page module that exports the worker URL.
        await route.continue()
        return
      }
      if (workerRequests === 2) {
        // Stall the original cached worker until CubeLab's 20-second deadline.
        await route.fulfill({
          status: 200,
          contentType: 'application/javascript',
          headers: { 'cache-control': 'no-store' },
          body: '/* intentionally silent worker */',
        })
        return
      }
      if (!replacementFailed) {
        // Fail only the first replacement's script load. cubing.js must not
        // spend a second deadline on its unowned asynchronous fallback.
        replacementFailed = true
        await route.abort()
        return
      }
      await route.continue()
    })

    await page.goto('/')
    const error = page.locator('.scramble-error')
    await expect(error).toBeVisible({ timeout: 30_000 })
    expect(workerRequests).toBe(2)

    const retryFailureStarted = Date.now()
    await error.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(error).toBeVisible({ timeout: 10_000 })
    expect(Date.now() - retryFailureStarted).toBeLessThan(10_000)
    expect(workerRequests).toBe(3)
    await expect(error).toContainText('Could not generate a scramble')
    await expect(
      error.getByRole('button', { name: 'Retry', exact: true }),
    ).toBeVisible()
    await expect(
      error.getByRole('button', { name: 'Reload to recover' }),
    ).toBeVisible()
    const failedReplacement = await scrambleWorkerStats(page)
    expect(failedReplacement.live).toBe(0)

    // The next Retry loads the script normally. Two successful fresh workers
    // refill both scramble slots: the current scramble and the queued next one.
    await error.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
    const scramble = (await page.locator('.scramble-text').innerText()).trim()
    expect(isPlausibleScramble(scramble)).toBe(true)
    await expect
      .poll(async () => (await scrambleWorkerStats(page)).created, {
        timeout: 30_000,
      })
      .toBeGreaterThanOrEqual(failedReplacement.created + 2)
    await expect
      .poll(
        async () => {
          const stats = await scrambleWorkerStats(page)
          return stats.live === 0 && stats.terminated === stats.created
        },
        { timeout: 30_000 },
      )
      .toBe(true)
    const recovered = await scrambleWorkerStats(page)
    expect(recovered.live).toBe(0)
    expect(recovered.terminated).toBe(recovered.created)
    expect(recovered.maxLive).toBeLessThanOrEqual(2)
    await expect(
      page.getByRole('button', { name: 'Next scramble' }),
    ).toBeEnabled({ timeout: 30_000 })

    await advanceScramble(page)
    const advanced = await refilledWorkerStats(page, recovered.created)
    expect(advanced.terminated).toBe(advanced.created)
    expect(advanced.maxLive).toBeLessThanOrEqual(2)
  })

  test('a puzzle switch receives the new scramble and abandons a pending recovery request', async ({
    page,
  }) => {
    test.setTimeout(120_000)
    await trackScrambleWorkers(page)
    let workerRequests = 0
    await page.route('**/search-worker-entry*', async (route) => {
      workerRequests += 1
      if (workerRequests === 1) {
        // The first request is the page module that exports the worker URL.
        await route.continue()
        return
      }
      if (workerRequests <= 3) {
        // The original worker stalls, then the first recovery worker stays
        // pending while the user switches puzzles.
        await route.fulfill({
          status: 200,
          contentType: 'application/javascript',
          headers: { 'cache-control': 'no-store' },
          body: '/* intentionally silent worker */',
        })
        return
      }
      await route.continue()
    })

    await page.goto('/')
    const error = page.locator('.scramble-error')
    await expect(error).toBeVisible({ timeout: 30_000 })
    expect(workerRequests).toBe(2)

    await error.getByRole('button', { name: 'Retry', exact: true }).click()
    await expect.poll(() => workerRequests, { timeout: 10_000 }).toBe(3)

    const sessionDialog = await openSessionSettings(page)
    await chooseTestOption(page, 'session-event-select', '222')
    await sessionDialog.getByTestId('session-settings-done').click()
    await expect(sessionDialog).toBeHidden()
    await expect(page.locator('.scramble-badge')).toContainText('2×2')

    await expect(page.locator('.scramble-text')).toBeVisible({
      timeout: 30_000,
    })
    const scramble = (await page.locator('.scramble-text').innerText()).trim()
    expect(isPlausibleScramble(scramble, '222')).toBe(true)
    expect(workerRequests).toBeGreaterThanOrEqual(4)
    await expect(
      page.getByRole('button', { name: 'Next scramble' }),
    ).toBeEnabled({ timeout: 30_000 })

    const stats = await scrambleWorkerStats(page)
    expect(stats.live).toBe(0)
    expect(stats.maxLive).toBeLessThanOrEqual(2)
    expect(stats.terminated).toBe(stats.created)
  })
})

test('installed app loads scrambles while completely offline', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Service-worker offline coverage remains Chromium-only in this environment.',
  )
  await page.goto('/')
  await waitForApp(page)

  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await expect
    .poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), {
      timeout: 15_000,
    })
    .toBe(true)

  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('.brand-name')).toContainText('CubeLab')
  await waitForApp(page)
  await recordSolve(page, 80)
  await expect(page.getByTestId('solve-count')).toHaveText('1')

  await context.setOffline(false)
})

test('csTimer rejects invalid values before preview and adds valid sessions without changing existing history', async ({ page }) => {
  test.setTimeout(60_000)
  await page.goto('/')
  await waitForApp(page)
  await recordSolve(page, 80)
  // The timer becomes idle before the IndexedDB write is acknowledged.
  await expect.poll(async () => (await storedSessions(page))?.sessions[0]?.solves.length).toBe(1)
  const before = await readLiveRepository(page)
  const sameLiveData = async () => {
    const current = await readLiveRepository(page)
    expect(current.sessions).toEqual(before.sessions)
    expect(current.settings).toEqual(before.settings)
  }
  const dialog = await openBackup(page)
  const invalidRows = [
    '[[0,1e400],"R U","",1700000001]',
    '[[0],"R U","",1700000001]',
    '[[0,12000],"R U","",8640000000001]',
  ]
  for (const row of invalidRows) {
    await page.getByTestId('backup-file-input').setInputFiles({ name: 'invalid-cstimer.txt', mimeType: 'text/plain',
      buffer: Buffer.from(`{"session1":[[[0,12345],"R U","valid",1700000000],${row}]}`) })
    await expect(page.getByTestId('backup-error')).toContainText('No data was imported.')
    await expect(page.getByTestId('cs-preview')).toHaveCount(0)
    await expect(page.getByRole('dialog', { name: 'Add imported sessions?' })).toHaveCount(0)
    await sameLiveData()
  }

  const valid = JSON.stringify({ session1: [
    [[2000, 12345], 'R U', 'first import', 1700000000],
    [[0, 54321], 'F R', 'second import', 1700000001],
  ], properties: { sessionData: { '1': { name: 'Imported practice', opt: { scrType: '333' }, date: [1700000000] } } } })
  const chooseValid = async () => {
    const picker = page.waitForEvent('filechooser')
    await dialog.getByTestId('import-cstimer').click()
    await (await picker).setFiles({ name: 'valid-cstimer.json', mimeType: 'application/json', buffer: Buffer.from(valid) })
    await expect(page.getByTestId('cs-preview')).toContainText(
      'Import csTimer backup',
    )
    await expect(page.getByTestId('cs-preview-summary')).toContainText(
      '1 session · 2 solves',
    )
    await expect(page.getByTestId('cs-preview-session')).toContainText(
      'Imported practice',
    )
    await expect(page.getByTestId('cs-preview')).not.toContainText(
      'Event mappings',
    )
  }
  await chooseValid()
  await page.keyboard.press('Escape')
  await expect(dialog.getByTestId('import-cstimer')).toBeFocused()
  await sameLiveData()
  await chooseValid()
  await page.getByTestId('cs-preview-import').click()
  const confirmation = page.getByRole('dialog', { name: 'Add imported sessions?' })
  await expect(confirmation).toBeVisible()
  await sameLiveData()
  await confirmation.getByRole('button', { name: 'Import sessions', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect.poll(async () => (await storedSessions(page))?.sessions.length).toBe(2)
  const imported = await storedSessions(page)
  const existing = before.sessions
  expect(imported?.sessions[0]).toEqual(existing?.sessions[0])
  expect(imported?.activeSessionId).toBe(existing?.activeSessionId)
  const added = imported?.sessions.find((s) => s.name === 'Imported practice')
  expect(added?.solves.map((s) => [s.rawMs, s.penalty, s.comment, s.createdAt])).toEqual([
    [54321, 'none', 'second import', 1700000001000],
    [12345, '+2', 'first import', 1700000000000],
  ])
  expect((await readLiveSettings(page))?.settings).toEqual(before.settings?.settings)
  await page.reload()
  await waitForApp(page)
  // Reload normalizes legacy missing event fields to the existing 3x3 default.
  // Every solve and the imported session must still round-trip unchanged.
  expect(await storedSessions(page)).toEqual({ ...imported,
    sessions: imported!.sessions.map((session) => ({ ...session, event: session.event ?? '333' })),
  })
  expect(await readLiveSettings(page)).toEqual(before.settings)
})

test('csTimer preview keeps ranked names, empty sessions, and omitted default types', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await page.goto('/')
  await waitForApp(page)
  const existing = await storedSessions(page)

  const csTimer = JSON.stringify({
    session1: [
      [[0, 1111], 'R U', 'kept', 1700000001],
      [[2000, 2222], 'F R', 'second', 1700000002],
    ],
    session2: [],
    session3: [[[0, 3333], 'U R', '', 1700000003]],
    properties: {
      sessionData: {
        '1': { name: 14, opt: {}, rank: 30, date: [1700000000] },
        '2': { name: 'Session 1', opt: {}, rank: 10, date: [null, null] },
        '3': {
          name: 'Explicit unsupported',
          opt: { scrType: 'oll' },
          rank: 20,
          date: [1700000000],
        },
      },
    },
  })

  const dialog = await openBackup(page)
  await page.getByTestId('backup-file-input').setInputFiles({
    name: 'ranked-cstimer.json',
    mimeType: 'application/json',
    buffer: Buffer.from(csTimer),
  })

  const preview = page.getByTestId('cs-preview')
  await expect(preview).toBeVisible()
  await expect(page.getByTestId('cs-preview-summary')).toHaveText(
    '3 sessions · 3 solves',
  )
  const rows = page.getByTestId('cs-preview-session')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('Session 1(1)')
  await expect(rows.nth(0)).toContainText('0')
  await expect(rows.nth(1)).toContainText('Explicit unsupported')
  await expect(rows.nth(1)).toContainText('1')
  await expect(rows.nth(2)).toContainText('14')
  await expect(rows.nth(2)).toContainText('2')
  await expect(preview).not.toContainText('Event mappings')
  await expect(preview).not.toContainText('scrType')
  await expect(preview).not.toContainText('Unknown')
  await expect(
    page.getByRole('button', { name: 'Import 3 sessions' }),
  ).toBeVisible()

  await page.getByTestId('cs-preview-import').click()
  const confirmation = page.getByRole('dialog', {
    name: 'Add imported sessions?',
  })
  await expect(confirmation).toBeVisible()
  await expect(confirmation).toContainText('3 new sessions')
  await expect(confirmation).toContainText('3 solves')
  await confirmation.getByRole('button', { name: 'Import sessions' }).click()
  await expect(dialog).toBeHidden()

  // The dialog closes before the IndexedDB generation switch can finish.
  await expect.poll(async () => (await storedSessions(page))?.sessions.length).toBe(4)
  const imported = await storedSessions(page)
  expect(imported?.sessions.slice(0, 1)).toEqual(existing?.sessions.slice(0, 1))
  expect(imported?.activeSessionId).toBe(existing?.activeSessionId)
  const added = imported?.sessions.slice(1) ?? []
  expect(added.map((session) => session.name)).toEqual([
    'Session 1(1)',
    'Explicit unsupported',
    '14',
  ])
  expect(added.map((session) => session.solves.length)).toEqual([0, 1, 2])
  expect(added[0]!.createdAt).toBeGreaterThan(0)
  expect(added[2]!.event).toBe('333')
  expect(added[1]!.event).toBe('misc')
  expect(
    added[2]!.solves.map((solve) => [
      solve.rawMs,
      solve.penalty,
      solve.comment,
      solve.createdAt,
    ]),
  ).toEqual([
    [2222, '+2', 'second', 1700000002000],
    [1111, 'none', 'kept', 1700000001000],
  ])

  await page.reload()
  await waitForApp(page)
  const reloaded = await storedSessions(page)
  expect(
    reloaded?.sessions.slice(1).map((session) => [session.name, session.solves.length]),
  ).toEqual([
    ['Session 1(1)', 0],
    ['Explicit unsupported', 1],
    ['14', 2],
  ])
  expect(await sessionNames(page)).toHaveLength(4)
  const optionTexts = await sessionNames(page)
  expect(optionTexts).toEqual([
    'Session 1',
    'Session 1(1)',
    'Explicit unsupported',
    '14',
  ])
})

test('main interface fits the viewport without document scrolling', async ({ page }) => {
  for (const [width, height] of [[320, 620], [390, 844], [1440, 600]] as const) {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await waitForApp(page)

    const metrics = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
    }))
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1)
    expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.innerHeight + 1)

    await expect(page.getByTestId('settings-button')).toBeVisible()
    await expect(page.getByTestId('timer-surface')).toBeVisible()
    await expect(page.getByTestId('app-version')).toHaveText(
      /^\d+\.\d{2}\.\d{6}:\d+$/,
    )

    if (width === 1440) {
      await page.getByTestId('current-tool-button').click()
      await expect(page.getByTestId('tool-panel')).toBeVisible()
      const overlayMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
      }))
      expect(overlayMetrics.scrollWidth).toBeLessThanOrEqual(
        overlayMetrics.innerWidth + 1,
      )
      expect(overlayMetrics.scrollHeight).toBeLessThanOrEqual(
        overlayMetrics.innerHeight + 1,
      )
    }
  }
})

test('search finds final time precision and the saved result survives reload', async ({ page }) => {
  await page.goto('/')
  await waitForApp(page)
  const settings = await openSettings(page)
  await settings.getByRole('searchbox').fill('milliseconds')
  const option = settings.getByRole('checkbox', { name: 'Use milliseconds' })
  await expect(option).toBeInViewport()
  await expect(option).not.toBeChecked()
  await option.check()
  await expect(settings.getByRole('searchbox')).toHaveValue('milliseconds')
  await settings.getByTestId('settings-done').click()
  await holdSpace(page)
  await stopWithSpace(page)
  const display = page.getByTestId('timer-display')
  await expect(display).toHaveText(/^\d+\.\d{3}$/)
  const value = await display.innerText()
  await page.reload()
  await waitForApp(page)
  await expect(display).toHaveText(value)
  await openSettings(page)
  await option.uncheck()
  await settings.getByTestId('settings-done').click()
  await expect(display).toHaveText(value.slice(0, -1))
})
