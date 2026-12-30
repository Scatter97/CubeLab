import { expect, test, type Page } from '@playwright/test'
import { readLiveSessions } from './liveRepository'

const TIMER = '[data-testid="timer-surface"]'

/** Puts a pretend GAN timer in the browser. `window.halo` presses its buttons. */
async function addTimer(page: Page) {
  await page.addInitScript(() => {
    const state = Object.assign(new EventTarget(), {
      value: null as DataView | null,
      startNotifications: async () => undefined,
    })
    const device = Object.assign(new EventTarget(), {
      name: 'GAN-STA90',
      reachable: true,
      gatt: {
        connected: false,
        async connect() {
          if (!device.reachable) throw new DOMException('Out of range', 'NetworkError')
          device.gatt.connected = true
        },
        disconnect() {
          if (!device.gatt.connected) return
          device.gatt.connected = false
          device.dispatchEvent(new Event('gattserverdisconnected'))
        },
        getPrimaryService: async () => ({ getCharacteristic: async () => state }),
      },
    })
    Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => device } })
    Object.assign(window, {
      halo: {
        say(kind: number, ...time: number[]) {
          const body = [1, kind, ...time]
          let crc = 0xffff
          for (const byte of body) {
            crc ^= byte << 8
            for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff
          }
          state.value = new DataView(Uint8Array.of(0xfe, body.length + 2, ...body, crc & 255, crc >> 8).buffer)
          state.dispatchEvent(new Event('characteristicvaluechanged'))
        },
        reach(reachable: boolean) {
          device.reachable = reachable
          if (!reachable) device.gatt.disconnect()
        },
      },
    })
  })
}

interface Halo { say(kind: number, ...time: number[]): void; reach(reachable: boolean): void }
const say = (page: Page, kind: number, ...time: number[]) =>
  page.evaluate(([k, ...t]) => (window as unknown as { halo: Halo }).halo.say(k!, ...t), [kind, ...time])
const reach = (page: Page, on: boolean) =>
  page.evaluate((value) => (window as unknown as { halo: Halo }).halo.reach(value), on)

async function open(page: Page) {
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

async function choose(page: Page) {
  await page.getByTestId('settings-button').click()
  // Choosing it closes Settings and opens the browser's own list.
  await page.getByTestId('solve-entry-mode').click()
  await page.getByRole('option', { name: 'Bluetooth timer' }).click()
}

async function connect(page: Page) {
  await choose(page)
  await expect(page.locator('.toast')).toHaveText(/GAN-STA90 connected/)
  await expect(page.locator('dialog[open]')).toHaveCount(0)
}

async function solves(page: Page) {
  const data = (await readLiveSessions(page)) as {
    activeSessionId: string
    sessions: { id: string; solves: { rawMs: number; penalty: string; scramble: string }[] }[]
  } | null
  return data?.sessions.find(({ id }) => id === data.activeSessionId)?.solves ?? []
}

test('a Bluetooth timer starts, stops and saves each solve once with its own time', async ({ page }) => {
  await addTimer(page)
  await open(page)
  await connect(page)
  const timer = page.locator(TIMER)
  const stage = page.locator('.timer-stage')
  const count = page.getByTestId('solve-count')

  // A solve behind an open window is not saved, and says so.
  await page.getByTestId('settings-button').click()
  await say(page, 3)
  await say(page, 4, 0, 5, 0, 0)
  await page.getByTestId('settings-done').click()
  await expect(page.locator('.toast')).toContainText('5.000 on your timer was not saved')
  await expect(count).toHaveText('0')

  const scramble = await page.locator('.scramble-text').innerText()
  await say(page, 6)
  await expect(stage).toHaveClass(/phase-holding/)
  await say(page, 1)
  await expect(stage).toHaveClass(/phase-ready/)
  await say(page, 3)
  await expect(timer).toHaveAttribute('data-phase', 'running')
  // Only the timer itself can stop it.
  await page.keyboard.press('Space')
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await say(page, 4, 0, 12, 0x22, 0x01)
  await say(page, 4, 0, 12, 0x22, 0x01)
  await say(page, 5)
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(count).toHaveText('1')
  await expect(page.locator('.scramble-text')).not.toHaveText(scramble)
  await expect.poll(() => solves(page)).toMatchObject([{ rawMs: 12_290, penalty: 'none', scramble }])

  // The choice is kept, so a window asks for the timer after a reload. Enter is enough.
  await page.reload()
  const dialog = page.getByTestId('bluetooth-timer-dialog')
  await expect(dialog.getByRole('button', { name: 'Connect' })).toBeFocused({ timeout: 30_000 })
  await expect(count).toHaveText('1')
  await page.keyboard.press('Enter')
  await expect(page.locator('.toast')).toHaveText(/GAN-STA90 connected/)
  await expect(dialog).toBeHidden()
  await expect(timer).toHaveAttribute('data-phase', 'idle')
})

test('a connected timer shows an icon beside Weekly recap, Backup and Settings', async ({ page }) => {
  await addTimer(page)
  await open(page)
  await expect(page.getByTestId('bluetooth-timer-button')).toHaveCount(0)
  await connect(page)
  const icon = page.getByTestId('bluetooth-timer-button')
  await expect(icon).toBeVisible()
  await expect(icon).toHaveAccessibleName('GAN-STA90 connected')
  const [recap, backup, bluetooth, settings] = await Promise.all([
    page.getByTestId('recap-button').boundingBox(),
    page.getByTestId('home-backups-button').boundingBox(),
    icon.boundingBox(),
    page.getByTestId('settings-button').boundingBox(),
  ])
  expect(recap!.x).toBeLessThan(backup!.x)
  expect(backup!.x).toBeLessThan(bluetooth!.x)
  expect(bluetooth!.x).toBeLessThan(settings!.x)
  expect(bluetooth!.y).toBeCloseTo(settings!.y, 0)

  await icon.click()
  const dialog = page.getByTestId('bluetooth-timer-dialog')
  await expect(dialog).toContainText('GAN-STA90 is connected')
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toBeHidden()
  await expect(icon).toBeVisible()

  await icon.click()
  await dialog.getByRole('button', { name: 'Disconnect' }).click()
  await expect(dialog).toBeHidden()
  await expect(icon).toHaveCount(0)
  await page.getByTestId('settings-button').click()
  await expect(page.getByTestId('solve-entry-mode')).toContainText('Bluetooth')
})

test('a Bluetooth solve survives a reload before its database save finishes', async ({ page }) => {
  await addTimer(page)
  await open(page)
  await connect(page)
  await say(page, 3)
  // Hold the database writer so the save cannot finish. Leaving the page releases it.
  await page.evaluate(() => new Promise<void>((held) => {
    void navigator.locks.request('cubelab-db-writer', () => {
      held()
      return new Promise(() => {})
    })
  }))
  await say(page, 4, 0, 12, 0x22, 0x01)
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await page.reload()
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  await expect.poll(() => solves(page)).toMatchObject([{ rawMs: 12_290, penalty: 'none' }])
  await page.reload()
  await expect(page.getByTestId('solve-count')).toHaveText('1')
  expect(await solves(page)).toHaveLength(1)
})

test('closing the list offers to connect again or use the keyboard timer', async ({ page }) => {
  await addTimer(page)
  await open(page)
  await page.evaluate(() => {
    const { bluetooth } = navigator as unknown as { bluetooth: { requestDevice: () => Promise<unknown> } }
    const pick = bluetooth.requestDevice
    let closed = 0
    bluetooth.requestDevice = async () => {
      if (closed++ < 2) throw new DOMException('Closed', 'NotFoundError')
      return pick()
    }
  })
  const dialog = page.getByTestId('bluetooth-timer-dialog')
  const again = dialog.getByRole('button', { name: 'Connect again' })
  await choose(page)
  await expect(dialog).toContainText('No timer was connected')
  await expect(again).toBeFocused()
  await again.click()
  await expect(again).toBeFocused()
  await again.click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('.toast')).toHaveText(/GAN-STA90 connected/)

  // Inspection is off in this profile, so Space does nothing once connected.
  await page.keyboard.press('Space', { delay: 500 })
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(page.getByTestId('solve-count')).toHaveText('0')

  await page.reload()
  await dialog.getByRole('button', { name: 'Use keyboard timer' }).click()
  await expect(dialog).toBeHidden()
  await page.getByTestId('settings-button').click()
  await expect(page.getByTestId('solve-entry-mode')).not.toContainText('Bluetooth')
  await page.reload()
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
  await expect(dialog).toBeHidden()
})

test('a solve survives a lost connection and can be discarded', async ({ page }) => {
  await addTimer(page)
  await open(page)
  await connect(page)
  const count = page.getByTestId('solve-count')

  await say(page, 3)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await reach(page, false)
  // Space asks for the timer only once the page shows that it is lost.
  await expect(page.locator('.toast')).toContainText('Lost GAN-STA90')
  await page.keyboard.press('Space')
  const dialog = page.getByTestId('bluetooth-timer-dialog')
  await expect(dialog).toContainText('Lost GAN-STA90')
  await reach(page, true)
  await expect(dialog).toBeHidden({ timeout: 10_000 })
  await say(page, 4, 0, 9, 0, 0)
  await expect(count).toHaveText('1')

  await say(page, 3)
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'running')
  await reach(page, false)
  await expect(page.locator('.toast')).toContainText('Lost GAN-STA90')
  await page.keyboard.press('Space')
  await dialog.getByRole('button', { name: 'Discard solve' }).click()
  await expect(page.locator(TIMER)).toHaveAttribute('data-phase', 'idle')
  await expect(count).toHaveText('1')
  await expect.poll(() => solves(page)).toMatchObject([{ rawMs: 9_000, penalty: 'none' }])
})

test('a phased session is timed with the keyboard while a Bluetooth timer is chosen', async ({ page }) => {
  await addTimer(page)
  await open(page)
  await connect(page)
  const timer = page.locator(TIMER)
  const count = page.getByTestId('solve-count')
  await page.getByTestId('new-session').click()
  const setup = page.getByRole('dialog', { name: 'Create new session' })
  await setup.getByRole('textbox', { name: 'Session name' }).fill('Steps')
  await setup.getByTestId('session-setup-kind-phased').click()
  await setup.getByRole('button', { name: 'Create session', exact: true }).click()
  await expect(setup).toBeHidden()

  const note = page.getByTestId('phase-note')
  await expect(note).toHaveText('Use Space or touch here. Your Bluetooth timer can’t time phases.')
  await say(page, 3)
  await expect(page.locator('.toast')).toContainText('Phased sessions use the keyboard or touch.')
  await say(page, 4, 0, 5, 0, 0)
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(count).toHaveText('0')

  await timer.focus()
  await page.keyboard.press('Space', { delay: 600 })
  await expect(timer).toHaveAttribute('data-phase', 'running')
  await expect(note).toBeHidden()
  // Losing the Bluetooth timer must not put a window over the solve.
  await reach(page, false)
  const phases = await page.locator('.phase-strip-item').count()
  for (let phase = 0; phase < phases; phase += 1) {
    await page.waitForTimeout(120)
    await page.keyboard.press('Space')
  }
  await expect(timer).toHaveAttribute('data-phase', 'idle')
  await expect(count).toHaveText('1')

  // A reload does not ask for a timer this session cannot use.
  await page.reload()
  await expect(note).toBeVisible({ timeout: 30_000 })
  await expect(page.getByTestId('bluetooth-timer-dialog')).toBeHidden()
})

for (const [name, userAgent, text] of [
  ['a browser without Bluetooth explains itself', 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0', 'Use Chrome or Edge'],
  ['Chrome on Linux explains the setting it needs', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36', 'chrome://flags/#enable-experimental-web-platform-features'],
] as const) {
  test(name, async ({ page }) => {
    await page.addInitScript((value) => {
      Object.defineProperty(navigator, 'bluetooth', { value: undefined })
      Object.defineProperty(navigator, 'userAgent', { value })
    }, userAgent)
    await open(page)
    await choose(page)
    const dialog = page.getByTestId('bluetooth-timer-dialog')
    await expect(dialog).toContainText(text)
    await expect(dialog.getByRole('button', { name: 'Connect' })).toHaveCount(0)
    // Closing goes back to a timer that works.
    await page.keyboard.press('Escape')
    await page.getByTestId('settings-button').click()
    await expect(page.getByTestId('solve-entry-mode')).toContainText('Timer')
    await expect(page.getByTestId('solve-entry-mode')).not.toContainText('Bluetooth')
  })
}

test('a solve on a Bluetooth timer takes the keyboard from the comment and tag tools', async ({ page }) => {
  await addTimer(page)
  await open(page)
  await connect(page)
  const timer = page.locator(TIMER)
  const row = page.getByTestId('history-row').first()
  const solve = async (seconds: number) => {
    await say(page, 6)
    await say(page, 1)
    await say(page, 3)
    await expect(timer).toHaveAttribute('data-phase', 'running')
    await expect(page.locator('body')).toBeFocused()
    await page.keyboard.type('x')
    await say(page, 4, 0, seconds, 0, 0)
    await expect(timer).toHaveAttribute('data-phase', 'idle')
  }
  await solve(12)

  await page.getByTestId('current-tool-button').click()
  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Add Comment', exact: true }).click()
  await page.getByRole('textbox', { name: 'Comment on the latest solve' }).click()
  await page.keyboard.type('first')
  await solve(13)
  await expect(page.getByRole('textbox', { name: 'Comment on the latest solve' })).toHaveValue('')
  await expect(page.getByTestId('history-row').nth(1).locator('.history-comment')).toHaveText('first')

  await page.getByTestId('tool-select-button').click()
  await page.getByRole('menuitemradio', { name: 'Add Tags', exact: true }).click()
  await page.getByTestId('tag-tool').getByRole('button', { name: 'New tag' }).click()
  await page.keyboard.type('second')
  await solve(14)
  await expect(row.locator('.solve-tags')).toHaveCount(0)
  await expect(page.getByTestId('history-row').nth(1).locator('.solve-tags')).toHaveText('second')
})
