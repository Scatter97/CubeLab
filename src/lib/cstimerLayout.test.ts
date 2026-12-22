import { afterEach, describe, expect, it } from 'vitest'
import {
  CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY,
  SCRAMBLE_FIT_SCALE_MIN,
  SCRAMBLE_HEIGHT_MAX,
  SCRAMBLE_HEIGHT_MIN,
  SCRAMBLE_TEXT_SCALE_MAX,
  SCRAMBLE_TEXT_SCALE_MIN,
  clampScrambleHeight,
  largestFittingScale,
  loadCsTimerPanels,
  loadScrambleHeight,
  logoHintDurationMs,
  maxScrambleHeightForWorkspace,
  publishLogoHint,
  saveCsTimerPanels,
  saveScrambleHeight,
  scrambleTextScale,
  subscribeLogoHint,
} from './cstimerLayout'
import { beginSiteResetGate, resetSiteResetGateForTests } from './siteReset'

afterEach(() => {
  localStorage.clear()
  resetSiteResetGateForTests()
})

describe('csTimer layout preferences', () => {
  it('starts with both panels open and remembers a closed scramble band', () => {
    expect(loadCsTimerPanels()).toEqual({ scramble: true, times: true })
    saveCsTimerPanels({ scramble: false, times: true })
    expect(loadCsTimerPanels()).toEqual({ scramble: false, times: true })
    localStorage.setItem('cubelab:cstimer-panels:v1', '{')
    expect(loadCsTimerPanels()).toEqual({ scramble: true, times: true })
  })

  it('scrolls a brand message for the csTimer character duration and queues it only while the badge is mounted', () => {
    expect(logoHintDurationMs('Scramble copied')).toBe(3000)
    expect(publishLogoHint('Saved')).toBe(false)
    const seen: string[] = []
    const unsubscribe = subscribeLogoHint((message) => seen.push(message))
    expect(publishLogoHint('  Saved  ')).toBe(true)
    expect(publishLogoHint('')).toBe(false)
    expect(seen).toEqual(['Saved'])
    unsubscribe()
    expect(publishLogoHint('Saved')).toBe(false)
  })

  it('clamps scramble height, computes workspace bounds, and scales text proportionally', () => {
    expect(clampScrambleHeight(40, SCRAMBLE_HEIGHT_MIN, 400)).toBe(SCRAMBLE_HEIGHT_MIN)
    expect(clampScrambleHeight(500, SCRAMBLE_HEIGHT_MIN, 400)).toBe(400)
    expect(clampScrambleHeight(180.6, SCRAMBLE_HEIGHT_MIN, 400)).toBe(181)

    expect(maxScrambleHeightForWorkspace(900, SCRAMBLE_HEIGHT_MIN)).toBe(495)
    expect(maxScrambleHeightForWorkspace(1400, SCRAMBLE_HEIGHT_MIN)).toBe(SCRAMBLE_HEIGHT_MAX)
    expect(maxScrambleHeightForWorkspace(100, SCRAMBLE_HEIGHT_MIN)).toBe(SCRAMBLE_HEIGHT_MIN)
    expect(maxScrambleHeightForWorkspace(0, SCRAMBLE_HEIGHT_MIN)).toBe(SCRAMBLE_HEIGHT_MAX)

    expect(scrambleTextScale(150, 150)).toBe(1)
    expect(scrambleTextScale(225, 150)).toBe(1.5)
    expect(scrambleTextScale(50, 150)).toBe(SCRAMBLE_TEXT_SCALE_MIN)
    expect(scrambleTextScale(450, 150)).toBe(SCRAMBLE_TEXT_SCALE_MAX)
    expect(scrambleTextScale(150, 0)).toBe(1)
  })

  it('persists, validates, resets, and guards scramble height during site reset', () => {
    expect(loadScrambleHeight(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY)).toBeNull()

    saveScrambleHeight(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY, { height: 220, baseHeight: 150 })
    expect(loadScrambleHeight(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY)).toEqual({
      height: 220,
      baseHeight: 150,
    })

    saveScrambleHeight(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY, null)
    expect(loadScrambleHeight(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY)).toBeNull()

    for (const invalid of [
      '{',
      JSON.stringify({ height: 20, baseHeight: 150 }),
      JSON.stringify({ height: 999, baseHeight: 150 }),
      JSON.stringify({ height: 200.5, baseHeight: 150 }),
      JSON.stringify({ height: 200, baseHeight: 10 }),
    ]) {
      localStorage.setItem(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY, invalid)
      expect(loadScrambleHeight(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY)).toBeNull()
    }

    localStorage.clear()
    beginSiteResetGate()
    saveScrambleHeight(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY, { height: 240, baseHeight: 150 })
    expect(localStorage.getItem(CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY)).toBeNull()
  })

  it('finds the largest text scale that fits, down to the readable minimum', () => {
    expect(largestFittingScale(1.8, () => true)).toBe(1.8)
    const fitted = largestFittingScale(2.2, (scale) => scale <= 1.3)
    expect(fitted).toBeLessThanOrEqual(1.3)
    expect(fitted).toBeGreaterThan(1.28)
    expect(largestFittingScale(2.2, () => false)).toBe(SCRAMBLE_FIT_SCALE_MIN)
  })
})
