/** Stand-ins for the browser's Bluetooth objects, for tests only. */

import { GAN_TIMER_SERVICE, GAN_TIMER_STATE, timerChecksum } from './ganTimer'

/** A message as a Halo sends it: marker, length, a fixed byte, state, time. */
export function timerMessage(state: number, ...time: number[]): Uint8Array {
  const body = Uint8Array.of(0x01, state, ...time)
  const crc = timerChecksum(body)
  return Uint8Array.of(0xfe, body.length + 2, ...body, crc & 0xff, crc >> 8)
}

const missing = () => new DOMException('Not offered', 'NotFoundError')

export class FakeTimer extends EventTarget {
  readonly name: string
  reachable = true
  connects = 0
  readonly #state = Object.assign(new EventTarget(), {
    value: null as DataView | null,
    startNotifications: async () => undefined,
  })
  gatt = {
    connected: false,
    connect: async () => {
      if (!this.reachable) throw new DOMException('Out of range', 'NetworkError')
      this.connects += 1
      this.gatt.connected = true
    },
    disconnect: () => {
      if (this.gatt.connected) this.drop()
    },
    getPrimaryService: async (service: string) => {
      if (!this.isTimer || service !== GAN_TIMER_SERVICE) throw missing()
      return {
        getCharacteristic: async (id: string) => {
          if (id !== GAN_TIMER_STATE) throw missing()
          return this.#state
        },
      }
    },
  }

  readonly isTimer: boolean

  constructor(name = 'GAN-STA90', isTimer = true) {
    super()
    this.name = name
    this.isTimer = isTimer
  }

  say(state: number, ...time: number[]) {
    const message = timerMessage(state, ...time)
    // Browsers may hand over a view into a larger buffer.
    const padded = Uint8Array.of(0, 0, 0, ...message, 0, 0)
    this.#state.value = new DataView(padded.buffer, 3, message.length)
    this.#state.dispatchEvent(new Event('characteristicvaluechanged'))
  }

  drop() {
    this.gatt.connected = false
    this.dispatchEvent(new Event('gattserverdisconnected'))
  }

  asDevice() {
    return this as unknown as BluetoothDevice
  }
}
