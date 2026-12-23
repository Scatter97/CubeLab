import { describe, expect, it } from 'vitest'
import { isSignInInput, maySignInNow, SIGN_IN_QUIET_MS, type SignInMoment } from './driveSignIn'

const loaded: SignInMoment = {
  now: 1_000, visible: true, focused: false, online: true, occupied: false,
  arrivedAt: 0, lastInputAt: null, signedInAt: null,
}

describe('maySignInNow', () => {
  it('opens at load only while the page is visible, online and free', () => {
    expect(maySignInNow(loaded)).toBe(true)
    for (const change of [{ visible: false }, { online: false }, { occupied: true }, { lastInputAt: 500 }]) {
      expect(maySignInNow({ ...loaded, ...change })).toBe(false)
    }
  })

  it('waits for three quiet minutes and focus after use', () => {
    const used = { ...loaded, focused: true, lastInputAt: 5_000 }
    expect(maySignInNow({ ...used, now: 5_000 + SIGN_IN_QUIET_MS - 1 })).toBe(false)
    expect(maySignInNow({ ...used, now: 5_000 + SIGN_IN_QUIET_MS })).toBe(true)
    expect(maySignInNow({ ...used, now: 5_000 + SIGN_IN_QUIET_MS, focused: false })).toBe(false)
  })

  it('opens on returning to the page, but not again for an unattended page', () => {
    const hour = 3_600_000
    const signedIn = { ...loaded, focused: true, signedInAt: 2_000, now: hour }
    expect(maySignInNow(signedIn)).toBe(false)
    expect(maySignInNow({ ...signedIn, arrivedAt: 3_000 })).toBe(false)
    expect(maySignInNow({ ...signedIn, arrivedAt: hour - 1 })).toBe(true)
    expect(maySignInNow({ ...signedIn, lastInputAt: 60_000 })).toBe(true)
  })
})

it('ignores what a reload shortcut leaves behind', () => {
  expect(isSignInInput(new KeyboardEvent('keydown', { key: 'Shift' }))).toBe(false)
  expect(isSignInInput(new KeyboardEvent('keydown', { key: 'R', repeat: true }))).toBe(false)
  expect(isSignInInput(new KeyboardEvent('keydown', { key: ' ' }))).toBe(true)
  expect(isSignInInput(new Event('pointerdown'))).toBe(true)
})
