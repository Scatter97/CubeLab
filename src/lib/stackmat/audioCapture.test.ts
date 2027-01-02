import { describe, expect, it, vi } from 'vitest'
import { normalizedCrossCorrelation, StackmatAudioManager, type StackmatCaptureDispatch } from './audioCapture'
import { encodeStackmatPacket } from './protocol'

function fakeTrack(id: string, groupId = 'g1') {
  const listeners = new Map<string, Set<() => void>>()
  const track = {
    readyState: 'live' as MediaStreamTrackState,
    label: `Mic ${id}`,
    stop: vi.fn(() => { track.readyState = 'ended' }),
    getSettings: () => ({ deviceId: id, groupId }),
    addEventListener: (event: string, listener: () => void) => {
      const set = listeners.get(event) ?? new Set()
      set.add(listener)
      listeners.set(event, set)
    },
    removeEventListener: (event: string, listener: () => void) => {
      listeners.get(event)?.delete(listener)
    },
    fire: (event: string) => {
      for (const listener of listeners.get(event) ?? []) listener()
    },
  }
  return track
}

function fakeStream(track: ReturnType<typeof fakeTrack>): MediaStream {
  return {
    getTracks: () => [track],
    getAudioTracks: () => [track],
  } as unknown as MediaStream
}

describe('StackmatAudioManager', () => {
  it('handles denied microphone permission gracefully', async () => {
    const manager = new StackmatAudioManager({
      deps: {
        isSecureContext: () => true,
        acquireLock: async () => () => {},
        getUserMedia: async () => { throw new DOMException('Denied', 'NotAllowedError') },
      },
      onDispatch: () => {},
    })
    const result = await manager.requestPermissionAndList()
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problem).toContain('permission was denied')
  })

  it('rejects default/alias devices resolving to the same physical deviceId', async () => {
    const leftTrack = fakeTrack('hw-usb-1', 'g1')
    const rightTrack = fakeTrack('hw-usb-1', 'g1') // alias resolved to same hw id!
    const manager = new StackmatAudioManager({
      deps: {
        isSecureContext: () => true,
        acquireLock: async () => () => {},
        getUserMedia: async (constraints) => {
          const exact = (constraints.audio as MediaTrackConstraints).deviceId
          const requested = typeof exact === 'object' && 'exact' in exact ? exact.exact : ''
          return fakeStream(requested === 'default' ? rightTrack : leftTrack)
        },
        createAudioContext: () => ({ state: 'running', sampleRate: 48_000, close: async () => {} }) as unknown as AudioContext,
        attachProcessor: async () => ({ sampleRate: 48_000, disconnect: vi.fn() }),
      },
      onDispatch: () => {},
    })
    expect((await manager.connectSeat('left', 'hw-usb-1')).ok).toBe(true)
    const second = await manager.connectSeat('right', 'default')
    expect(second.ok).toBe(false)
    if (!second.ok) expect(second.problem).toContain('same device')
    expect(rightTrack.stop).toHaveBeenCalled()
    manager.dispose()
  })

  it('flags capture takeover if opening the second stream kills the first', async () => {
    const leftTrack = fakeTrack('usb-1', 'g1')
    const rightTrack = fakeTrack('usb-2', 'g2')
    const dispatches: StackmatCaptureDispatch[] = []
    const manager = new StackmatAudioManager({
      deps: {
        isSecureContext: () => true,
        acquireLock: async () => () => {},
        getUserMedia: async (constraints) => {
          const exact = (constraints.audio as MediaTrackConstraints).deviceId
          const requested = typeof exact === 'object' && 'exact' in exact ? exact.exact : ''
          if (requested === 'usb-2') {
            leftTrack.readyState = 'ended'
            return fakeStream(rightTrack)
          }
          return fakeStream(leftTrack)
        },
        createAudioContext: () => ({ state: 'running', sampleRate: 48_000, close: async () => {} }) as unknown as AudioContext,
        attachProcessor: async () => ({ sampleRate: 48_000, disconnect: vi.fn() }),
      },
      onDispatch: (d) => dispatches.push(d),
    })
    expect((await manager.connectSeat('left', 'usb-1')).ok).toBe(true)
    expect((await manager.connectSeat('right', 'usb-2')).ok).toBe(true)
    expect(manager.getState().left.status).toBe('lost')
    expect(dispatches.some((d) => d.type === 'connection' && d.seat === 'left' && !d.connected)).toBe(true)
    manager.dispose()
  })

  it('detects mirrored signal during setup isolation check but accepts identical times during race', async () => {
    const leftTrack = fakeTrack('usb-1', 'g1')
    const rightTrack = fakeTrack('usb-2', 'g2')
    const dispatches: StackmatCaptureDispatch[] = []
    const manager = new StackmatAudioManager({
      deps: {
        isSecureContext: () => true,
        acquireLock: async () => () => {},
        getUserMedia: async (constraints) => {
          const exact = (constraints.audio as MediaTrackConstraints).deviceId
          const requested = typeof exact === 'object' && 'exact' in exact ? exact.exact : ''
          return fakeStream(requested === 'usb-1' ? leftTrack : rightTrack)
        },
        createAudioContext: () => ({ state: 'running', sampleRate: 48_000, close: async () => {} }) as unknown as AudioContext,
        attachProcessor: async () => ({ sampleRate: 48_000, disconnect: vi.fn() }),
      },
      onDispatch: (d) => dispatches.push(d),
    })
    await manager.connectSeat('left', 'usb-1')
    await manager.connectSeat('right', 'usb-2')

    const wave = encodeStackmatPacket('I', 0, 48_000)
    expect(normalizedCrossCorrelation(wave, wave)).toBeGreaterThan(0.99)
    manager.setIsolationCheck(true)
    for (let i = 0; i < 4; i += 1) {
      manager.injectSamplesForTest('left', wave)
      manager.injectSamplesForTest('right', wave)
    }
    expect(dispatches.some((d) => d.type === 'mirror')).toBe(true)

    // During active race (isolation check off), identical legitimate times are ACCEPTED.
    manager.setIsolationCheck(false)
    dispatches.length = 0
    for (const pkt of [encodeStackmatPacket(' ', 100, 48_000), encodeStackmatPacket('S', 11_111, 48_000)]) {
      manager.injectSamplesForTest('left', pkt)
      manager.injectSamplesForTest('right', pkt)
    }
    expect(dispatches.filter((d) => d.type === 'event' && d.event.type === 'stop')).toHaveLength(2)
    expect(dispatches.some((d) => d.type === 'mirror')).toBe(false)
    manager.dispose()
  })
})
