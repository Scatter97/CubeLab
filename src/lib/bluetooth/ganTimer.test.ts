import { describe, expect, it } from 'vitest'
import { decodeGanTimerMessage, timerChecksum } from './ganTimer'
import { timerMessage } from './testBluetooth'

describe('GAN timer', () => {
  it('uses the standard checksum', () => {
    expect(timerChecksum(new TextEncoder().encode('123456789'))).toBe(0x29b1)
  })

  it('reads a whole solve', () => {
    const states = [6, 1, 3, 4, 7, 5].map((state) =>
      decodeGanTimerMessage(state === 4 ? timerMessage(4, 1, 2, 0x59, 0x01) : timerMessage(state), 50),
    )
    expect(states).toEqual([
      { type: 'hands', at: 50, on: true },
      { type: 'ready', at: 50 },
      { type: 'start', at: 50 },
      { type: 'stop', at: 50, rawMs: 62_345 },
      null,
      { type: 'reset', at: 50 },
    ])
  })

  it('reports hands lifted too early', () => {
    expect(decodeGanTimerMessage(timerMessage(2), 1)).toEqual({ type: 'hands', at: 1, on: false })
  })

  it('ignores damaged messages', () => {
    const good = timerMessage(4, 0, 9, 0x10, 0x00)
    for (let i = 0; i < good.length; i += 1) {
      if (i === 1) continue // The length is not covered by the checksum.
      const bad = Uint8Array.from(good)
      bad[i] = bad[i]! ^ 0x04
      expect(decodeGanTimerMessage(bad, 0)).toBeNull()
    }
    expect(decodeGanTimerMessage(good.subarray(0, 5), 0)).toBeNull()
    expect(decodeGanTimerMessage(new Uint8Array(), 0)).toBeNull()
  })

  it('ignores a stop with no time or an impossible one', () => {
    expect(decodeGanTimerMessage(timerMessage(4), 0)).toBeNull()
    expect(decodeGanTimerMessage(timerMessage(4, 0, 75, 0, 0), 0)).toBeNull()
  })
})
