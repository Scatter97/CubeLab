import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { beginSiteResetGate, resetSiteResetGateForTests } from '../lib/siteReset'
import {
  DRAW_SCRAMBLE_ROTATE_KEY,
  loadDrawScrambleRotate,
  useDrawScrambleRotate,
} from './useDrawScrambleRotate'

describe('Draw Scramble 3D rotate preference', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    cleanup()
    resetSiteResetGateForTests()
    localStorage.clear()
  })

  it('starts off and ignores damaged stored values', () => {
    expect(loadDrawScrambleRotate()).toBe(false)
    localStorage.setItem(DRAW_SCRAMBLE_ROTATE_KEY, 'yes')
    expect(loadDrawScrambleRotate()).toBe(false)
  })

  it('saves the on choice and restores it after a reload', () => {
    const { result, unmount } = renderHook(() => useDrawScrambleRotate())
    expect(result.current[0]).toBe(false)
    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
    expect(localStorage.getItem(DRAW_SCRAMBLE_ROTATE_KEY)).toBe('1')
    unmount()
    expect(renderHook(() => useDrawScrambleRotate()).result.current[0]).toBe(true)
  })

  it('does not write while a site reset is in progress', () => {
    beginSiteResetGate()
    const { result } = renderHook(() => useDrawScrambleRotate())
    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)
    expect(localStorage.getItem(DRAW_SCRAMBLE_ROTATE_KEY)).toBeNull()
  })
})
