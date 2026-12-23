import { describe, expect, it } from 'vitest'
import { isSignInInput, maySignInNow, SIGN_IN_LOAD_MS, type SignInMoment } from './driveSignIn'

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
