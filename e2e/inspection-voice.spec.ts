import { expect, test, type Page } from '@playwright/test'

declare global {
  interface Window { calls: string[] }
}

/** Writes down each sound as it starts: a recording by its length, a tone by its pitch. */
async function open(page: Page) {
  await page.addInitScript(() => {
    window.calls = []
    const startRecording = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...when) {
      window.calls.push(`recording ${this.buffer?.duration.toFixed(1)}`)
      startRecording.apply(this, when)
    }
    const startTone = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when) {
      window.calls.push(`tone ${this.frequency.value}`)
      startTone.call(this, when)
    }
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 34,
      settings: {
        inspectionEnabled: true, inspectionVoice: true, holdDurationMs: 0,
        alertChannel: 'sound', inspectionWarning8s: true,
      },
    }))
  })
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}
const calls = (page: Page) => page.evaluate(() => window.calls)

test('plays both recorded calls instead of the warning tone', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Space')
  await expect.poll(() => calls(page), { timeout: 12_000 }).toEqual([expect.stringMatching(/^recording (0\.9|1\.0)$/)])
  await expect.poll(() => calls(page), { timeout: 8_000 }).toHaveLength(2)
  expect((await calls(page))[1]).toMatch(/^recording 1\.[01]$/)
  await page.keyboard.press('Escape')
})

test('makes no second call once the solve has started', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Space')
  await expect.poll(() => calls(page), { timeout: 12_000 }).toHaveLength(1)
  await page.keyboard.press('Space')
  await page.waitForTimeout(4_500)
  expect(await calls(page)).toHaveLength(1)
})

test.describe('without the recordings', () => {
  // Otherwise the offline copy may already hold them.
  test.use({ serviceWorkers: 'block' })

  test('plays the warning tone when a recording cannot be loaded', async ({ page }) => {
    await page.route('**/*.mp3', (route) => route.abort())
    await open(page)
    await page.keyboard.press('Space')
    await expect.poll(() => calls(page), { timeout: 12_000 }).toEqual(['tone 660', 'tone 660'])
    await page.keyboard.press('Escape')
  })
})
