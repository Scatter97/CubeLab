import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FakeTimer } from '../lib/bluetooth/testBluetooth'
import { useBluetoothTimer } from './useBluetoothTimer'
import { useTimer } from './useTimer'

let device: FakeTimer
const requestDevice = vi.fn()
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  device = new FakeTimer()
  requestDevice.mockReset().mockImplementation(async () => device.asDevice())
  Object.defineProperty(navigator, 'bluetooth', {
    configurable: true,
    value: { requestDevice, getAvailability: async () => true },
  })
})
afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'bluetooth')
})

/** The real timer with the Bluetooth timer feeding it, as the app wires them. */
async function setUp(connect = true) {
  const onSolve = vi.fn()
  const notify = vi.fn()
  const blocked = vi.fn((): string | null => null)
  const accept = vi.fn(() => true)
  const onConnected = vi.fn()
  const onStranded = vi.fn()
  const onProblem = vi.fn()
  const { result } = renderHook(() => {
    const timer = useTimer({
      inspectionEnabled: false, holdDurationMs: 0, onSolve, onStart: accept,
      onExternalRefused: () => bluetooth.refused(),
    })
    const bluetooth = useBluetoothTimer({ external: timer.external, blocked, notify, onConnected, onStranded, onProblem })
    return { timer, bluetooth }
  })
  if (connect) {
    act(() => result.current.bluetooth.connect())
    await settle()
    expect(notify.mock.calls).toEqual([['Connecting to GAN-STA90…'], ['GAN-STA90 connected']])
    expect(onConnected).toHaveBeenCalledTimes(1)
    notify.mockClear()
  }
  const say = async (state: number, ...time: number[]) => {
    act(() => device.say(state, ...time))
    await settle()
  }
  return { result, onSolve, notify, blocked, accept, say, onConnected, onStranded, onProblem, bluetooth: () => result.current.bluetooth }
}

it('saves the timer’s own time, once', async () => {
  const { onSolve, say, notify, bluetooth } = await setUp()
  expect(bluetooth()).toMatchObject({ status: 'connected', name: 'GAN-STA90' })
  await say(6)
  expect(bluetooth().hands).toBe('on')
  await say(1)
  expect(bluetooth().hands).toBe('ready')
  await say(3)
  expect(bluetooth().solving).toBe(true)
  await say(4, 0, 12, 0x22, 0x01)
  expect(onSolve.mock.calls).toEqual([[{ rawMs: 12_290, penalty: 'none' }]])
  // The same stop again, and the reset that follows, change nothing.
  await say(5)
  expect(onSolve).toHaveBeenCalledTimes(1)
  expect(notify).not.toHaveBeenCalled()
})

it('never saves the same stop twice', async () => {
  const { onSolve, say } = await setUp()
  await say(3)
  await say(4, 0, 12, 0, 0)
  await say(4, 0, 12, 0, 0)
  expect(onSolve).toHaveBeenCalledTimes(1)
})

it('says so when a solve cannot be saved, at the start and at the end', async () => {
  const { onSolve, say, notify, blocked } = await setUp()
  blocked.mockReturnValue('A window is open in CubeLab.')
  await say(3)
  expect(notify).toHaveBeenLastCalledWith('A window is open in CubeLab. This solve will not be saved.')
  blocked.mockReturnValue(null)
  await say(4, 0, 12, 0, 0)
  expect(notify).toHaveBeenLastCalledWith('The 12.000 on your timer was not saved.')
  expect(onSolve).not.toHaveBeenCalled()
})

it('handles a start that CubeLab’s timer turns down', async () => {
  const { onSolve, say, notify, accept, bluetooth } = await setUp()
  accept.mockReturnValue(false)
  await say(3)
  expect(notify).toHaveBeenCalledTimes(1)
  expect(bluetooth().solving).toBe(false)
  await say(4, 0, 12, 0, 0)
  expect(onSolve).not.toHaveBeenCalled()
})

it('keeps a solve through a lost connection', async () => {
  const { onSolve, say, bluetooth, notify } = await setUp()
  await say(3)
  device.reachable = false
  act(() => device.drop())
  await settle(1500)
  expect(bluetooth()).toMatchObject({ status: 'lost', solving: true })
  device.reachable = true
  await settle(3000)
  expect(bluetooth().status).toBe('connected')
  expect(notify.mock.calls).toEqual([['Lost GAN-STA90. Reconnecting…'], ['GAN-STA90 connected']])
  await say(4, 0, 12, 0, 0)
  expect(onSolve).toHaveBeenCalledTimes(1)
})

it('does not give the next solve’s time to one that was missed', async () => {
  const { onSolve, say, notify } = await setUp()
  await say(3)
  await say(3)
  await say(4, 0, 9, 0, 0)
  expect(onSolve.mock.calls).toEqual([[{ rawMs: 9000, penalty: 'none' }]])
  expect(notify).toHaveBeenCalledTimes(1)
})

it('lets go of a solve when the timer stays away', async () => {
  const { result, onSolve, say, bluetooth, onStranded } = await setUp()
  await say(3)
  device.reachable = false
  act(() => device.drop())
  await settle(60_000)
  expect(bluetooth()).toMatchObject({ status: 'gone', solving: true })
  expect(onStranded).toHaveBeenCalledTimes(1)
  act(() => bluetooth().discard())
  expect(result.current.timer.state.status).toBe('idle')
  expect(onSolve).not.toHaveBeenCalled()
  device.reachable = true
  act(() => bluetooth().reconnect())
  await settle()
  expect(bluetooth().status).toBe('connected')
  expect(requestDevice).toHaveBeenCalledTimes(1)
})

it('says when the timer was reset in the middle of a solve', async () => {
  const { result, onSolve, say, notify } = await setUp()
  await say(3)
  await say(5)
  expect(result.current.timer.state.status).toBe('idle')
  expect(onSolve).not.toHaveBeenCalled()
  expect(notify).toHaveBeenCalledTimes(1)
})

it('returns to the start when the list is closed or the device is something else', async () => {
  const { bluetooth, onProblem } = await setUp(false)
  requestDevice.mockRejectedValueOnce(new DOMException('Cancelled', 'NotFoundError'))
  act(() => bluetooth().connect())
  await settle()
  expect(bluetooth()).toMatchObject({ status: 'off', problem: expect.stringContaining('No timer was connected') })
  device = new FakeTimer('GAN12uiM_1234', false)
  act(() => bluetooth().connect())
  await settle()
  expect(bluetooth()).toMatchObject({ status: 'off', problem: 'That is not a GAN timer that CubeLab can use.' })
  expect(onProblem).toHaveBeenCalledTimes(2)
})

it('forgets the solve and the timer when disconnected', async () => {
  const { result, onSolve, say, bluetooth } = await setUp()
  await say(3)
  act(() => bluetooth().disconnect())
  await say(4, 0, 12, 0, 0)
  expect(bluetooth().status).toBe('off')
  expect(result.current.timer.state.status).toBe('idle')
  expect(device.gatt.connected).toBe(false)
  expect(onSolve).not.toHaveBeenCalled()
})
