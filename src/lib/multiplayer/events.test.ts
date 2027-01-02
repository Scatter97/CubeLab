import { describe, expect, it } from 'vitest'
import {
  DEFAULT_MULTIPLAYER_EVENT,
  getMultiplayerEventOptions,
  isEligibleMultiplayerEvent,
} from './events'

describe('multiplayer event eligibility', () => {
  it('defaults to 3x3 and excludes score-based, multi-result, virtual, novelty and unscrambled events', () => {
    expect(DEFAULT_MULTIPLAYER_EVENT).toBe('333')
    expect(isEligibleMultiplayerEvent('333')).toBe(true)
    expect(isEligibleMultiplayerEvent('222')).toBe(true)
    expect(isEligibleMultiplayerEvent('333oh')).toBe(true)
    expect(isEligibleMultiplayerEvent('333bf')).toBe(true)
    expect(isEligibleMultiplayerEvent('fto')).toBe(true)

    for (const excluded of ['333fm', '333mbf', 'misc', 'virtual', '111', '-1', '112', 'lol', 'eide', 'custom:foo']) {
      expect(isEligibleMultiplayerEvent(excluded), excluded).toBe(false)
    }

    const options = getMultiplayerEventOptions()
    expect(options[0]?.id).toBe('333')
    expect(options.some((o) => o.id === '333fm')).toBe(false)
    expect(options.some((o) => o.id === '333mbf')).toBe(false)
    expect(options.some((o) => o.id === 'misc')).toBe(false)
  })
})
