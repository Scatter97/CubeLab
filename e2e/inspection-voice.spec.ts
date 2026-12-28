import { expect, test, type Page } from '@playwright/test'

declare global {
  interface Window { calls: string[] }
}

/** Test browsers have no speech engine, so this one writes down what it is asked to say. */
async function open(page: Page, voices: { lang: string; localService: boolean; default: boolean }[]) {
  await page.addInitScript((voices) => {
    window.calls = []
    const speech = Object.assign(new EventTarget(), {
      speaking: false, pending: false,
      getVoices: () => voices,
      speak: (utterance: { text: string; onstart?: () => void }) => {
        if (utterance.text.trim()) window.calls.push(utterance.text)
        utterance.onstart?.()
      },
      cancel: () => {},
    })
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: speech })
    window.SpeechSynthesisUtterance = class {
      constructor(readonly text: string) {}
    } as unknown as typeof SpeechSynthesisUtterance
    const start = OscillatorNode.prototype.start
    OscillatorNode.prototype.start = function (when) {
      window.calls.push(`tone ${this.frequency.value}`)
      start.call(this, when)
    }
    localStorage.setItem('cubelab:settings:v1', JSON.stringify({
      version: 34,
      settings: {
        inspectionEnabled: true, inspectionVoice: true, holdDurationMs: 0,
        alertChannel: 'sound', inspectionWarning8s: true,
      },
    }))
  }, voices)
  await page.goto('/')
  await expect(page.locator('.scramble-text')).toBeVisible({ timeout: 30_000 })
}

const english = { lang: 'en-US', localService: true, default: true }

test('says 8 seconds instead of the warning tone and stops when the solve starts', async ({ page }) => {
  await open(page, [english])
  await page.keyboard.press('Space')
  await expect.poll(() => page.evaluate(() => window.calls), { timeout: 12_000 }).toEqual(['8 seconds'])
  await page.keyboard.press('Space')
  await page.waitForTimeout(4_500)
  expect(await page.evaluate(() => window.calls)).toEqual(['8 seconds'])
})

test('plays the warning tone once when the browser has no voice', async ({ page }) => {
  await open(page, [])
  await page.keyboard.press('Space')
  await expect.poll(() => page.evaluate(() => window.calls), { timeout: 12_000 }).toEqual(['tone 660', 'tone 660'])
  await page.keyboard.press('Escape')
})
