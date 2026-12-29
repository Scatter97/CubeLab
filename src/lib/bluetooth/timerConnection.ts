/// <reference types="web-bluetooth" />
import type { ExternalTimerEvent } from '../../timer/external'
import { decodeGanTimerMessage, GAN_TIMER_SERVICE, GAN_TIMER_STATE } from './ganTimer'

const RETRY_DELAYS_MS = [0, 1000, 2000, 4000, 8000, 15_000]

/** What the browser's device list shows, and the one service CubeLab may use. */
export const TIMER_REQUEST: RequestDeviceOptions = {
  filters: ['GAN', 'Gan', 'gan'].map((namePrefix) => ({ namePrefix })),
  optionalServices: [GAN_TIMER_SERVICE],
}

/** The device connected, but it does not offer what a GAN timer does. */
export class NotATimerError extends Error {
  override readonly name = 'NotATimerError'
}

/** `signal` marks a drop or a return. `disconnected` comes once, when retrying is over. */
export type TimerConnectionEvent = ExternalTimerEvent | { type: 'disconnected' }

export interface TimerConnection {
  disconnect(): void
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Connects to a timer the person picked, and reconnects by itself when it drops. */
export async function connectBluetoothTimer(
  device: BluetoothDevice,
  onEvent: (event: TimerConnectionEvent) => void,
  cancelled?: AbortSignal,
): Promise<TimerConnection> {
  const gatt = device.gatt
  if (!gatt) throw new NotATimerError()
  let established = false
  let closed = false
  let reconnecting = false
  let listening = new AbortController()

  async function open(server: BluetoothRemoteGATTServer) {
    if (!server.connected) await server.connect()
    // Some browsers hand back the same object after reconnecting, and listening
    // to it twice would report every stop twice.
    listening.abort()
    const current = new AbortController()
    listening = current
    const state = await server
      .getPrimaryService(GAN_TIMER_SERVICE)
      .then((service) => service.getCharacteristic(GAN_TIMER_STATE))
      .catch((error: Error) => {
        if (error.name === 'NotFoundError') throw new NotATimerError()
        throw error
      })
    state.addEventListener(
      'characteristicvaluechanged',
      () => {
        const at = performance.now()
        const { value } = state
        if (closed || !value) return
        const message = new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
        const event = decodeGanTimerMessage(message, at)
        if (event) onEvent(event)
      },
      { signal: current.signal },
    )
    await state.startNotifications()
  }

  function shutDown() {
    if (closed) return
    closed = true
    listening.abort()
    cancelled?.removeEventListener('abort', shutDown)
    device.removeEventListener('gattserverdisconnected', onLost)
    // Also ends an attempt that is still going on.
    gatt!.disconnect()
    if (established) onEvent({ type: 'disconnected' })
  }

  async function onLost() {
    if (closed || reconnecting || !established) return
    reconnecting = true
    onEvent({ type: 'signal', at: performance.now(), connected: false })
    for (const delay of RETRY_DELAYS_MS) {
      await wait(delay)
      if (closed) return
      try {
        await open(gatt!)
        if (closed) {
          gatt!.disconnect()
          return
        }
        if (!gatt!.connected) continue
        reconnecting = false
        onEvent({ type: 'signal', at: performance.now(), connected: true })
        return
      } catch {
        // Out of range or switched off. Try again after a longer wait.
      }
    }
    shutDown()
  }

  cancelled?.addEventListener('abort', shutDown)
  device.addEventListener('gattserverdisconnected', onLost)
  try {
    cancelled?.throwIfAborted()
    // The first attempt after switching a device on often fails.
    await open(gatt).catch((error: unknown) => {
      if (closed || error instanceof NotATimerError) throw error
      return open(gatt)
    })
    cancelled?.throwIfAborted()
  } catch (error) {
    shutDown()
    throw error
  }
  established = true
  cancelled?.removeEventListener('abort', shutDown)
  if (!gatt.connected) void onLost()
  return { disconnect: shutDown }
}
