import { describe, expect, it } from 'vitest'
import {
  isSignInInput,
  maySignInNow,
  prefersRedirectSignIn,
  SIGN_IN_LOAD_MS,
  type SignInMoment,
} from './driveSignIn'

const loaded: SignInMoment = {
  now: 1_000, visible: true, online: true, occupied: false, loadedAt: 0, used: false, signedIn: false,
}

describe('maySignInNow', () => {
  it('opens at load only while the page is visible, online, free and unused', () => {
    expect(maySignInNow(loaded)).toBe(true)
    for (const change of [{ visible: false }, { online: false }, { occupied: true }, { used: true }]) {
      expect(maySignInNow({ ...loaded, ...change })).toBe(false)
    }
  })

  it('never opens later in the same page load', () => {
    expect(maySignInNow({ ...loaded, now: SIGN_IN_LOAD_MS - 1 })).toBe(true)
    expect(maySignInNow({ ...loaded, now: SIGN_IN_LOAD_MS })).toBe(false)
    expect(maySignInNow({ ...loaded, signedIn: true })).toBe(false)
  })
})

it('ignores what a reload shortcut leaves behind', () => {
  expect(isSignInInput(new KeyboardEvent('keydown', { key: 'Shift' }))).toBe(false)
  expect(isSignInInput(new KeyboardEvent('keydown', { key: 'R', repeat: true }))).toBe(false)
  expect(isSignInInput(new KeyboardEvent('keydown', { key: ' ' }))).toBe(true)
  expect(isSignInInput(new Event('pointerdown'))).toBe(true)
})

describe('prefersRedirectSignIn', () => {
  const firefoxAndroid = 'Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0'
  const chromeAndroid = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36'
  const firefoxDesktop = 'Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0'

  it('uses redirect sign-in only for Firefox on Android installed as a PWA', () => {
    expect(prefersRedirectSignIn({ userAgent: firefoxAndroid, standalone: true })).toBe(true)
    expect(prefersRedirectSignIn({ userAgent: firefoxAndroid, standalone: false })).toBe(false)
    expect(prefersRedirectSignIn({ userAgent: chromeAndroid, standalone: true })).toBe(false)
    expect(prefersRedirectSignIn({ userAgent: firefoxDesktop, standalone: true })).toBe(false)
  })
})
