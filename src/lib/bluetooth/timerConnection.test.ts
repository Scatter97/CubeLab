import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeTimer } from './testBluetooth'
import { connectBluetoothTimer, NotATimerError, type TimerConnectionEvent } from './timerConnection'

const types = (events: TimerConnectionEvent[]) => events.map((event) => event.type)

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
afterEach(() => vi.useRealTimers())

async function connected(device = new FakeTimer()) {
  const events: TimerConnectionEvent[] = []
  const connection = await connectBluetoothTimer(device.asDevice(), (event) => events.push(event))
  return { device, events, connection }
}

describe('connecting a GAN timer', () => {
  it('passes on what the timer says', async () => {
    const { device, events } = await connected()
    device.say(3)
    device.say(4, 0, 12, 0x22, 0x01)
    expect(events).toMatchObject([{ type: 'start' }, { type: 'stop', rawMs: 12_290 }])
  })

  it('turns down a device that is not a timer, and lets go of it', async () => {
    const device = new FakeTimer('GAN12uiM_1234', false)
    const onEvent = vi.fn()
    await expect(connectBluetoothTimer(device.asDevice(), onEvent)).rejects.toBeInstanceOf(NotATimerError)
    expect(device.gatt.connected).toBe(false)
    expect(onEvent).not.toHaveBeenCalled()
  })

  it('tries a second time before giving up', async () => {
    const device = new FakeTimer()
    device.reachable = false
    const connect = vi.spyOn(device.gatt, 'connect').mockRejectedValueOnce(new Error('Busy'))
    device.reachable = true
    await connected(device)
    expect(connect).toHaveBeenCalledTimes(2)
  })

  it('reconnects by itself, and reports a later stop once', async () => {
    const { device, events } = await connected()
    device.reachable = false
    device.drop()
    await vi.advanceTimersByTimeAsync(1500)
    expect(events).toMatchObject([{ type: 'signal', connected: false }])
    device.reachable = true
    await vi.advanceTimersByTimeAsync(2000)
    expect(events[1]).toMatchObject({ type: 'signal', connected: true })
    device.say(4, 0, 12, 0, 0)
    expect(types(events)).toEqual(['signal', 'signal', 'stop'])
  })

  it('gives up after a while, once', async () => {
    const { device, events } = await connected()
    device.reachable = false
    device.drop()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(types(events)).toEqual(['signal', 'disconnected'])
  })

  it('stays silent and closed after disconnecting', async () => {
    const { device, events, connection } = await connected()
    connection.disconnect()
    connection.disconnect()
    device.say(3)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(types(events)).toEqual(['disconnected'])
    expect(device.connects).toBe(1)
  })

  it('can be cancelled while it is connecting', async () => {
    const device = new FakeTimer()
    const cancelled = new AbortController()
    const onEvent = vi.fn()
    const connecting = connectBluetoothTimer(device.asDevice(), onEvent, cancelled.signal)
    cancelled.abort()
    await expect(connecting).rejects.toThrow()
    expect(device.gatt.connected).toBe(false)
    expect(onEvent).not.toHaveBeenCalled()
  })
})
