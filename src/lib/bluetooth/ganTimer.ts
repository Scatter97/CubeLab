import type { ExternalTimerEvent } from '../../timer/external.ts'

/**
 * GAN Halo and GAN Smart Timer messages. Adapted from gan-web-bluetooth and
 * smartcube-web-bluetooth (MIT); see public/third-party-licenses.txt.
 */

export const GAN_TIMER_SERVICE = '0000fff0-0000-1000-8000-00805f9b34fb'
export const GAN_TIMER_STATE = '0000fff5-0000-1000-8000-00805f9b34fb'

/** CRC-16/CCITT-FALSE. */
export function timerChecksum(bytes: Uint8Array): number {
  let crc = 0xffff
  for (const byte of bytes) {
    crc ^= byte << 8
    for (let bit = 0; bit < 8; bit += 1) {
      crc = ((crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff) >>> 0
    }
  }
  return crc
}

/** Minutes, seconds, then milliseconds low byte first. Null when it cannot be a time. */
function readTime(bytes: Uint8Array, offset: number): number | null {
  const [minutes, seconds, low, high] = bytes.subarray(offset, offset + 4)
  if (high === undefined) return null
  const milliseconds = low! + high * 256
  if (seconds! > 59 || milliseconds > 999) return null
  return minutes! * 60_000 + seconds! * 1000 + milliseconds
}

/** Null for a damaged message and for states that change nothing for a solve. */
export function decodeGanTimerMessage(
  message: Uint8Array,
  at: number,
): ExternalTimerEvent | null {
  const end = message.length - 2
  if (end < 4 || message[0] !== 0xfe) return null
  if (timerChecksum(message.subarray(2, end)) !== message[end]! + message[end + 1]! * 256) {
    return null
  }
  switch (message[3]) {
    case 1:
      return { type: 'ready', at }
    case 2:
      return { type: 'hands', at, on: false }
    case 3:
      return { type: 'start', at }
    case 4: {
      // The two checksum bytes are not part of the time.
      const rawMs = readTime(message.subarray(0, end), 4)
      return rawMs === null ? null : { type: 'stop', at, rawMs }
    }
    case 5:
      return { type: 'reset', at }
    case 6:
      return { type: 'hands', at, on: true }
    default:
      return null
  }
}
