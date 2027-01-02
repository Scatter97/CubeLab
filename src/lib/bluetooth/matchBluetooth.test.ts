import { describe, expect, it, vi } from 'vitest'
import { MatchBluetoothCoordinator, type MatchBluetoothDispatch } from './matchBluetooth'
import type { TimerConnectionEvent } from './timerConnection'

function fakeDevice(id: string, name = 'GAN Halo'): BluetoothDevice {
  return { id, name } as unknown as BluetoothDevice
}

interface FakeConn {
  emit: (event: TimerConnectionEvent) => void
  disconnect: ReturnType<typeof vi.fn>
}

describe('MatchBluetoothCoordinator', () => {
  it('accepts two distinct devices with matching names and uses one lock', async () => {
    const devices = [fakeDevice('gan-1', 'GAN Halo'), fakeDevice('gan-2', 'GAN Halo')]
    const conns: FakeConn[] = []
    const events: MatchBluetoothDispatch[] = []
    const release = vi.fn()
    const acquireLock = vi.fn(async () => release)

    const coordinator = new MatchBluetoothCoordinator({
      acquireLock,
      requestDevice: async () => ({ ok: true, device: devices.shift()! }),
      connectFn: async (_device, onEvent) => {
        const disconnect = vi.fn()
        conns.push({ emit: onEvent, disconnect })
        return { disconnect }
      },
      onEvent: (event) => events.push(event),
    })

    expect((await coordinator.connect('left')).ok).toBe(true)
    expect((await coordinator.connect('right')).ok).toBe(true)
    expect(acquireLock).toHaveBeenCalledTimes(1)

    conns[0]!.emit({ type: 'start', at: 100 })
    conns[1]!.emit({ type: 'start', at: 105 })
    conns[0]!.emit({ type: 'stop', at: 200, rawMs: 10_010 })
    conns[1]!.emit({ type: 'stop', at: 200, rawMs: 9_850 })

    expect(events.filter((e) => e.type === 'stop')).toEqual([
      expect.objectContaining({ seat: 'left', rawMs: 10_010 }),
      expect.objectContaining({ seat: 'right', rawMs: 9_850 }),
    ])

    coordinator.dispose()
    expect(conns[0]!.disconnect).toHaveBeenCalledTimes(1)
    expect(conns[1]!.disconnect).toHaveBeenCalledTimes(1)
    expect(release).toHaveBeenCalledTimes(1)
  })

  it('rejects duplicate BluetoothDevice.id before subscribing', async () => {
    const connectFn = vi.fn(async () => ({ disconnect: vi.fn() }))
    const coordinator = new MatchBluetoothCoordinator({
      acquireLock: async () => () => {},
      requestDevice: async () => ({ ok: true, device: fakeDevice('same-id', 'GAN Halo') }),
      connectFn,
      onEvent: () => {},
    })

    expect((await coordinator.connect('left')).ok).toBe(true)
    const second = await coordinator.connect('right')
    expect(second.ok).toBe(false)
    if (!second.ok) expect(second.problem).toContain('already assigned')
    expect(connectFn).toHaveBeenCalledTimes(1)
  })

  it('guards stale generation callbacks and leaves opponent live during reconnect', async () => {
    const devices = [fakeDevice('gan-1', 'GAN 1'), fakeDevice('gan-2', 'GAN 2')]
    const conns: FakeConn[] = []
    const events: MatchBluetoothDispatch[] = []

    const coordinator = new MatchBluetoothCoordinator({
      acquireLock: async () => () => {},
      requestDevice: async () => ({ ok: true, device: devices.shift()! }),
      connectFn: async (_device, onEvent) => {
        const disconnect = vi.fn()
        conns.push({ emit: onEvent, disconnect })
        return { disconnect }
      },
      onEvent: (event) => events.push(event),
    })

    await coordinator.connect('left')
    await coordinator.connect('right')
    const oldLeft = conns[0]!
    const liveRight = conns[1]!

    expect((await coordinator.reconnect('left')).ok).toBe(true)
    const newLeft = conns[2]!

    // Stale callback from prior generation must be ignored.
    oldLeft.emit({ type: 'stop', at: 500, rawMs: 1111 })
    expect(events.some((e) => e.type === 'stop')).toBe(false)

    // Both current seats operate independently.
    liveRight.emit({ type: 'start', at: 600 })
    liveRight.emit({ type: 'stop', at: 700, rawMs: 12_340 })
    newLeft.emit({ type: 'start', at: 650 })
    newLeft.emit({ type: 'stop', at: 750, rawMs: 14_200 })

    expect(events.filter((e) => e.type === 'stop')).toEqual([
      expect.objectContaining({ seat: 'right', rawMs: 12_340 }),
      expect.objectContaining({ seat: 'left', rawMs: 14_200 }),
    ])
  })

  it('reports lock contention when another tab owns the Bluetooth timer lock', async () => {
    const requestDevice = vi.fn()
    const coordinator = new MatchBluetoothCoordinator({
      acquireLock: async () => null,
      requestDevice,
      onEvent: () => {},
    })
    const result = await coordinator.connect('left')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problem).toContain('Another CubeLab tab')
    expect(requestDevice).not.toHaveBeenCalled()
  })

  it('emits connection loss without fabricating a stop time', async () => {
    const events: MatchBluetoothDispatch[] = []
    let emit!: (event: TimerConnectionEvent) => void
    const coordinator = new MatchBluetoothCoordinator({
      acquireLock: async () => () => {},
      requestDevice: async () => ({ ok: true, device: fakeDevice('gan-1') }),
      connectFn: async (_device, onEvent) => {
        emit = onEvent
        return { disconnect: vi.fn() }
      },
      onEvent: (event) => events.push(event),
    })
    await coordinator.connect('left')
    emit({ type: 'start', at: 100 })
    emit({ type: 'disconnected' })
    expect(events.some((e) => e.type === 'stop')).toBe(false)
    expect(events.some((e) => e.type === 'connection' && e.seat === 'left' && !e.connected)).toBe(true)
  })
})
