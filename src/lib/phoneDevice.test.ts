import { afterEach, describe, expect, it, vi } from 'vitest'
import { isPhoneDevice } from './phoneDevice'

function device(userAgent: string, width: number, height: number, touch: boolean) {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(userAgent)
  vi.stubGlobal('screen', { width, height })
  vi.stubGlobal('matchMedia', () => ({ matches: touch }))
}

const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
const ANDROID_PHONE = 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'

describe('isPhoneDevice', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it.each([
    ['an Android phone', ANDROID_PHONE, 412, 891, true, true],
    ['an Android phone on its side', ANDROID_PHONE, 1004, 464, true, true],
    ['an Android phone with a pen', ANDROID_PHONE, 412, 891, false, true],
    ['an iPhone', IPHONE, 440, 956, true, true],
    ['a phone asking for desktop sites', LINUX, 412, 891, true, true],
    ['a computer', LINUX, 1920, 1080, false, false],
    ['a computer with a touch screen', LINUX, 1280, 720, true, false],
    ['a small computer screen without touch', LINUX, 960, 540, false, false],
    ['an Android tablet', ANDROID_PHONE.replace(' Mobile', ''), 800, 1280, true, false],
    ['an iPad', IPHONE.replace('iPhone; CPU iPhone OS 26_0 like Mac OS X', 'Macintosh; Intel Mac OS X 10_15_7'), 820, 1180, true, false],
  ])('%s', (_name, userAgent, width, height, touch, expected) => {
    device(userAgent, width, height, touch)
    expect(isPhoneDevice()).toBe(expected)
  })
})
