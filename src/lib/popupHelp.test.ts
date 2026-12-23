import { describe, expect, it } from 'vitest'
import { popupHelp } from './popupHelp'

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
const CHROME = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36'
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

describe('popupHelp', () => {
  it.each([
    ['Firefox and Zen', 'Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0', 0, 'Firefox', 'Preferences'],
    ['Chrome', CHROME, 0, 'Chrome', 'Always allow pop-ups and redirects from cubelab.test'],
    ['Edge', `${CHROME} Edg/140.0.0.0`, 0, 'Edge', 'address bar'],
    ['Safari on a Mac', MAC, 0, 'Safari', 'Pop-up Windows'],
    ['Chrome on Android', ANDROID, 5, 'Chrome', 'Always show'],
    ['Safari on an iPhone', IPHONE, 5, 'Safari', 'Block Pop-ups'],
    ['Safari on an iPad', MAC, 5, 'Safari', 'Block Pop-ups'],
    ['Chrome on an iPhone', IPHONE.replace('Version/18.0', 'CriOS/140.0'), 5, 'Chrome', 'Always show'],
    ['Firefox on Android', 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0', 5, 'your browser', 'Sign in here each time'],
    ['Opera', `${CHROME} OPR/120.0.0.0`, 0, 'your browser', 'site settings'],
    ['an unknown browser', '', 0, 'your browser', 'cubelab.test'],
  ])('names the steps for %s', (_name, userAgent, maxTouchPoints, browser, text) => {
    const help = popupHelp({ userAgent, maxTouchPoints }, 'cubelab.test')
    expect(help.browser).toBe(browser)
    expect(help.steps.join(' ')).toContain(text)
  })
})
