import { afterEach, describe, expect, it } from 'vitest'
import {
  loadCsTimerPanels,
  logoHintDurationMs,
  publishLogoHint,
  saveCsTimerPanels,
  subscribeLogoHint,
} from './cstimerLayout'

afterEach(() => {
  localStorage.clear()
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
})
