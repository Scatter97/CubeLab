import { expect, it } from 'vitest'
import { bluetoothSupport } from './support'

it.each([
  ['ready', 'any', {}],
  ['linux-setting', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36', undefined],
  ['unavailable', 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0', undefined],
  ['unavailable', 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/159.0.0.0 Mobile Safari/537.36', undefined],
  ['unavailable', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/26.0 Safari/605.1.15', undefined],
])('says "%s" for %s', (expected, userAgent, bluetooth) => {
  expect(bluetoothSupport({ userAgent, bluetooth })).toBe(expected)
})
