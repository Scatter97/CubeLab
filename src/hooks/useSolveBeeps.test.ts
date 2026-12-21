import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const audio = vi.hoisted(() => ({ context: null as unknown }))
vi.mock('../lib/alerts', () => ({
  sharedAudioContext: () => audio.context,
}))

import { useSolveBeeps } from './useSolveBeeps'
import { resetMetronomePrefsCache, setMetronomePrefs } from '../lib/metronome'

function fakeContext(state: 'running' | 'suspended' = 'running') {
  const starts: number[] = []
  const disconnects: number[] = []
  const context = {
    currentTime: 40,
    state,
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createOscillator: () => ({
      frequency: { value: 0 },
      type: 'sine',
      connect: vi.fn(),
      start: (at: number) => starts.push(at),
      stop: vi.fn(),
    }),
    createGain: () => {
      const index = disconnects.push(0) - 1
      return {
        connect: vi.fn(),
        disconnect: () => {
          disconnects[index]! += 1
        },
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
      }
    },
  }
  return { context, starts, disconnects }
}

describe('useSolveBeeps', () => {
  beforeEach(() => {
    localStorage.clear()
    resetMetronomePrefsCache()
    vi.spyOn(performance, 'now').mockReturnValue(1_000)
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    audio.context = null
  })

  it('stays silent while beeps are off', () => {
    const fake = fakeContext()
    audio.context = fake.context
    renderHook(() => useSolveBeeps(1_000))
    expect(fake.starts).toEqual([])
  })

  it('queues the beeps from the solve start and cancels the rest at the stop', () => {
    const fake = fakeContext()
    audio.context = fake.context
    setMetronomePrefs({ beepEnabled: true, beepTimes: [5, 10] })

    const view = renderHook(({ startedAt }) => useSolveBeeps(startedAt), {
      initialProps: { startedAt: null as number | null },
    })
    expect(fake.starts).toEqual([])

    // The effect runs 250 ms after the recorded start.
    view.rerender({ startedAt: 750 })
    expect(fake.starts).toEqual([44.75, 49.75])

    fake.context.currentTime = 46
    view.rerender({ startedAt: null })
    expect(fake.disconnects).toEqual([0, 1])
  })

  it('waits for a suspended context and skips scheduling after the solve ended', async () => {
    const fake = fakeContext('suspended')
    audio.context = fake.context
    setMetronomePrefs({ beepEnabled: true, beepTimes: [5] })

    const view = renderHook(({ startedAt }) => useSolveBeeps(startedAt), {
      initialProps: { startedAt: 1_000 as number | null },
    })
    expect(fake.context.resume).toHaveBeenCalledTimes(1)
    view.rerender({ startedAt: null })
    await Promise.resolve()
    await Promise.resolve()
    expect(fake.starts).toEqual([])
  })
})
