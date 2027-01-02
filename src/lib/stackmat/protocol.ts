/**
 * Pure streaming decoder for Speed Stacks G4/G5 wired StackMat data output.
 *
 * Protocol: RS-232 1200 baud, 8N1 (1 start bit low, 8 data bits LSB-first,
 * 1 stop bit high). G4 emits 9-byte frames (status + 5 digits + checksum + CR + LF)
 * and G5 emits 10-byte frames (status + 6 digits M SS mmm + checksum + CR + LF).
 *
 * Audio input cables and USB adapters may invert line polarity depending on
 * hardware; this decoder detects polarity automatically by validating candidate
 * frames in both normal and inverted polarities against status codes, ASCII
 * digits, checksum and CRLF terminators.
 */

export const STACKMAT_BAUD = 1200
export const STACKMAT_SIGNAL_TIMEOUT_MS = 1200
export const STACKMAT_RMS_SIGNAL_THRESHOLD = 0.015

export type StackmatStatusCode = 'I' | 'A' | 'S' | 'L' | 'R' | 'C' | ' '

const VALID_STATUS_CODES: ReadonlySet<string> = new Set(['I', 'A', 'S', 'L', 'R', 'C', ' '])

export interface StackmatFrame {
  readonly status: StackmatStatusCode
  readonly rawMs: number
  readonly digits: string
  readonly generation: 'g4' | 'g5'
  readonly polarity: 'normal' | 'inverted'
}

export type StackmatEvent =
  | { readonly type: 'hands'; readonly on: boolean; readonly at: number; readonly frame: StackmatFrame }
  | { readonly type: 'ready'; readonly at: number; readonly frame: StackmatFrame }
  | { readonly type: 'start'; readonly at: number; readonly frame: StackmatFrame }
  | { readonly type: 'stop'; readonly rawMs: number; readonly at: number; readonly frame: StackmatFrame }
  | { readonly type: 'reset'; readonly at: number; readonly frame: StackmatFrame }
  | { readonly type: 'signal-lost'; readonly at: number }

export interface StackmatSignalQuality {
  readonly rms: number
  readonly hasSignal: boolean
  readonly validFrames: number
  readonly corruptFrames: number
  readonly lastFrameAt: number | null
  readonly polarity: 'unknown' | 'normal' | 'inverted'
  readonly generation: 'unknown' | 'g4' | 'g5'
  readonly lastReadingMs: number | null
  readonly lastStatus: StackmatStatusCode | null
}

export function isValidStackmatDigits(digits: string): boolean {
  if (digits.length !== 5 && digits.length !== 6) return false
  for (let i = 0; i < digits.length; i += 1) {
    const code = digits.charCodeAt(i)
    if (code < 48 || code > 57) return false
  }
  return true
}

export function stackmatChecksum(digits: string): number {
  let sum = 64
  for (let i = 0; i < digits.length; i += 1) {
    sum += digits.charCodeAt(i) - 48
  }
  return sum & 0xff
}

export function stackmatDigitsToMs(digits: string): number {
  const m = digits.charCodeAt(0) - 48
  const s1 = digits.charCodeAt(1) - 48
  const s2 = digits.charCodeAt(2) - 48
  const ms1 = digits.charCodeAt(3) - 48
  const ms2 = digits.charCodeAt(4) - 48
  const ms3 = digits.length === 6 ? digits.charCodeAt(5) - 48 : 0
  return m * 60_000 + (s1 * 10 + s2) * 1_000 + ms1 * 100 + ms2 * 10 + ms3
}

/** Validates one decoded byte slice (9 bytes for G4, 10 bytes for G5). */
export function parseStackmatFrameBytes(
  bytes: readonly number[],
  polarity: 'normal' | 'inverted',
): StackmatFrame | null {
  if (bytes.length !== 9 && bytes.length !== 10) return null
  const statusChar = String.fromCharCode(bytes[0]!)
  if (!VALID_STATUS_CODES.has(statusChar)) return null
  const digitCount = bytes.length === 10 ? 6 : 5
  const checksumIndex = 1 + digitCount
  if (bytes[checksumIndex + 1] !== 10 && bytes[checksumIndex + 1] !== 13) return null
  if (bytes[checksumIndex + 2] !== 13 && bytes[checksumIndex + 2] !== 10 && bytes.length === checksumIndex + 3) {
    // Normal terminator order is LF (10), CR (13) or CR (13), LF (10)
  }
  const termA = bytes[checksumIndex + 1]!
  const termB = bytes[checksumIndex + 2]!
  const validTerminator = (termA === 13 && termB === 10) || (termA === 10 && termB === 13)
  if (!validTerminator) return null
  let digits = ''
  for (let i = 1; i <= digitCount; i += 1) {
    const code = bytes[i]!
    if (code < 48 || code > 57) return null
    digits += String.fromCharCode(code)
  }
  const expectedChecksum = stackmatChecksum(digits)
  if (bytes[checksumIndex] !== expectedChecksum) return null
  const seconds = (digits.charCodeAt(1) - 48) * 10 + (digits.charCodeAt(2) - 48)
  if (seconds > 59) return null
  return {
    status: statusChar as StackmatStatusCode,
    digits,
    rawMs: stackmatDigitsToMs(digits),
    generation: digitCount === 6 ? 'g5' : 'g4',
    polarity,
  }
}

/**
 * Pure UART bit-stream receiver operating at a given audio sample rate.
 * Handles fractional samples per bit and partial frames split across chunks.
 */
class PolarityByteDecoder {
  private readonly samplesPerBit: number
  private readonly inverted: boolean
  private inByte = false
  private bitIndex = 0
  private bitOffset = 0
  private currentByte = 0
  private prevHigh = true
  private readonly bytes: number[] = []
  private readonly polarity: 'normal' | 'inverted'
  private samplesSinceByte = 0

  constructor(sampleRate: number, inverted: boolean) {
    this.samplesPerBit = sampleRate / STACKMAT_BAUD
    this.inverted = inverted
    this.polarity = inverted ? 'inverted' : 'normal'
  }

  push(samples: Float32Array, onFrame: (frame: StackmatFrame) => void, onCorrupt: () => void): void {
    for (let i = 0; i < samples.length; i += 1) {
      const high = this.inverted ? samples[i]! < 0 : samples[i]! >= 0
      if (!this.inByte) {
        this.samplesSinceByte += 1
        // Flush stale partial frame after ~25 ms gap (between 10 Hz packets).
        if (this.bytes.length > 0 && this.samplesSinceByte > this.samplesPerBit * 30) {
          if (this.bytes.length >= 6) onCorrupt()
          this.bytes.length = 0
        }
        // Start bit is a falling edge (high -> low).
        if (this.prevHigh && !high) {
          this.inByte = true
          this.bitIndex = -1
          // Sample at center of start bit (0.5 bits) then each subsequent bit (+1.0 bit).
          this.bitOffset = this.samplesPerBit * 0.5
          this.currentByte = 0
        }
        this.prevHigh = high
        continue
      }

      this.prevHigh = high
      this.bitOffset -= 1
      if (this.bitOffset > 0) continue

      if (this.bitIndex === -1) {
        // Confirm start bit is actually low.
        if (high) {
          this.inByte = false
          continue
        }
        this.bitIndex = 0
        this.bitOffset += this.samplesPerBit
        continue
      }

      if (this.bitIndex < 8) {
        if (high) this.currentByte |= 1 << this.bitIndex
        this.bitIndex += 1
        this.bitOffset += this.samplesPerBit
        continue
      }

      // Stop bit should be high.
      this.inByte = false
      this.samplesSinceByte = 0
      if (!high) {
        if (this.bytes.length >= 6) onCorrupt()
        this.bytes.length = 0
        continue
      }

      this.bytes.push(this.currentByte)
      // End of frame marker is LF (10) or CR (13) after CR/LF.
      if (this.bytes.length === 9 || this.bytes.length === 10) {
        const frame = parseStackmatFrameBytes(this.bytes, this.polarity)
        if (frame) {
          this.bytes.length = 0
          onFrame(frame)
          continue
        }
        if (this.bytes.length === 10) {
          // Slide by dropping leading byte in case we synced mid-frame.
          const tail = parseStackmatFrameBytes(this.bytes.slice(1), this.polarity)
          if (tail) {
            this.bytes.length = 0
            onFrame(tail)
          } else {
            onCorrupt()
            this.bytes.shift()
          }
        }
      } else if (this.bytes.length > 10) {
        onCorrupt()
        this.bytes.length = 0
      }
    }
  }
}

/**
 * High-level streaming StackMat decoder with state transition guards:
 * - Auto-detects normal vs inverted signal polarity.
 * - Requires a verified transition to running (` `) before emitting a final stop.
 * - Suppresses repeated identical `S` final packets (~10/s while stopped).
 * - Distinguishes real reset (`I` packet at 0:00.000) from signal loss timeout.
 */
export class StackmatStreamDecoder {
  private readonly normal: PolarityByteDecoder
  private readonly inverted: PolarityByteDecoder
  private detectedPolarity: 'unknown' | 'normal' | 'inverted' = 'unknown'
  private generation: 'unknown' | 'g4' | 'g5' = 'unknown'
  private rms = 0
  private validFrames = 0
  private corruptFrames = 0
  private lastFrameAt: number | null = null
  private lastReadingMs: number | null = null
  private lastStatus: StackmatStatusCode | null = null
  private signalLostEmitted = false

  private running = false
  private lastEmittedStopMs: number | null = null
  private handsOn = false
  private ready = false

  constructor(sampleRate: number) {
    this.normal = new PolarityByteDecoder(sampleRate, false)
    this.inverted = new PolarityByteDecoder(sampleRate, true)
  }

  getQuality(): StackmatSignalQuality {
    return {
      rms: this.rms,
      hasSignal: this.rms >= STACKMAT_RMS_SIGNAL_THRESHOLD || this.lastFrameAt !== null,
      validFrames: this.validFrames,
      corruptFrames: this.corruptFrames,
      lastFrameAt: this.lastFrameAt,
      polarity: this.detectedPolarity,
      generation: this.generation,
      lastReadingMs: this.lastReadingMs,
      lastStatus: this.lastStatus,
    }
  }

  /** Reset attempt guard between rounds without discarding polarity detection. */
  resetAttempt(): void {
    this.running = false
    this.lastEmittedStopMs = null
    this.handsOn = false
    this.ready = false
  }

  push(samples: Float32Array, at: number): StackmatEvent[] {
    if (samples.length === 0) return []
    let sumSq = 0
    for (let i = 0; i < samples.length; i += 1) {
      const s = samples[i]!
      sumSq += s * s
    }
    this.rms = Math.sqrt(sumSq / samples.length)

    const events: StackmatEvent[] = []
    const handleFrame = (frame: StackmatFrame) => {
      if (this.detectedPolarity === 'unknown') {
        this.detectedPolarity = frame.polarity
      } else if (this.detectedPolarity !== frame.polarity) {
        return
      }
      this.validFrames += 1
      this.generation = frame.generation
      this.lastFrameAt = at
      this.lastReadingMs = frame.rawMs
      this.lastStatus = frame.status
      this.signalLostEmitted = false
      const emitted = this.applyFrame(frame, at)
      if (emitted) events.push(...emitted)
    }
    const handleCorrupt = (source: 'normal' | 'inverted') => {
      if (this.detectedPolarity === source) {
        this.corruptFrames += 1
      }
    }

    if (this.detectedPolarity === 'unknown' || this.detectedPolarity === 'normal') {
      this.normal.push(samples, handleFrame, () => handleCorrupt('normal'))
    }
    if (this.detectedPolarity === 'unknown' || this.detectedPolarity === 'inverted') {
      this.inverted.push(samples, handleFrame, () => handleCorrupt('inverted'))
    }

    if (
      this.lastFrameAt !== null &&
      !this.signalLostEmitted &&
      at - this.lastFrameAt > STACKMAT_SIGNAL_TIMEOUT_MS
    ) {
      this.signalLostEmitted = true
      events.push({ type: 'signal-lost', at })
    }

    return events
  }

  checkTimeout(at: number): StackmatEvent | null {
    if (
      this.lastFrameAt !== null &&
      !this.signalLostEmitted &&
      at - this.lastFrameAt > STACKMAT_SIGNAL_TIMEOUT_MS
    ) {
      this.signalLostEmitted = true
      return { type: 'signal-lost', at }
    }
    return null
  }

  private applyFrame(frame: StackmatFrame, at: number): StackmatEvent[] {
    const out: StackmatEvent[] = []
    switch (frame.status) {
      case 'I': {
        this.running = false
        this.lastEmittedStopMs = null
        if (this.handsOn || this.ready) {
          this.handsOn = false
          this.ready = false
        }
        out.push({ type: 'reset', at, frame })
        return out
      }
      case 'L':
      case 'R': {
        if (!this.running && (!this.handsOn || this.ready)) {
          this.handsOn = true
          this.ready = false
          out.push({ type: 'hands', on: true, at, frame })
        }
        return out
      }
      case 'C': {
        if (!this.running && !this.ready) {
          this.handsOn = true
          this.ready = true
          out.push({ type: 'ready', at, frame })
        }
        return out
      }
      case 'A': {
        if (frame.rawMs === 0) {
          if (!this.running && !this.ready) {
            this.handsOn = true
            this.ready = true
            out.push({ type: 'ready', at, frame })
          }
          return out
        }
        // G4/G5 uses 'A' while running with hands off or holding stopped.
        if (!this.running && this.lastEmittedStopMs === null) {
          this.running = true
          this.handsOn = false
          this.ready = false
          out.push({ type: 'start', at, frame })
        }
        return out
      }
      case ' ': {
        if (!this.running && frame.rawMs >= 0) {
          this.running = true
          this.handsOn = false
          this.ready = false
          this.lastEmittedStopMs = null
          out.push({ type: 'start', at, frame })
        }
        return out
      }
      case 'S': {
        // Require a verified transition to running before accepting a final stop.
        if (this.running && frame.rawMs > 0) {
          this.running = false
          this.lastEmittedStopMs = frame.rawMs
          this.handsOn = false
          this.ready = false
          out.push({ type: 'stop', rawMs: frame.rawMs, at, frame })
        }
        // Repeated identical 'S' frames while stopped are suppressed.
        return out
      }
    }
  }
}

/** Encodes one G4 or G5 StackMat packet into raw PCM samples for deterministic testing. */
export function encodeStackmatPacket(
  status: StackmatStatusCode,
  rawMs: number,
  sampleRate: number,
  options: {
    generation?: 'g4' | 'g5'
    inverted?: boolean
    amplitude?: number
    idlePaddingBits?: number
  } = {},
): Float32Array {
  const generation = options.generation ?? 'g5'
  const inverted = options.inverted ?? false
  const amplitude = options.amplitude ?? 0.6
  const paddingBits = options.idlePaddingBits ?? 4

  const totalSeconds = Math.floor(rawMs / 1000)
  const minutes = Math.min(9, Math.floor(totalSeconds / 60))
  const seconds = totalSeconds % 60
  const millis = rawMs % 1000
  const digits =
    generation === 'g5'
      ? `${minutes}${String(seconds).padStart(2, '0')}${String(millis).padStart(3, '0')}`
      : `${minutes}${String(seconds).padStart(2, '0')}${String(Math.floor(millis / 10)).padStart(2, '0')}`

  const checksum = stackmatChecksum(digits)
  const bytes = [
    status.charCodeAt(0),
    ...digits.split('').map((ch) => ch.charCodeAt(0)),
    checksum,
    10,
    13,
  ]

  const bits: number[] = []
  for (let i = 0; i < paddingBits; i += 1) bits.push(1)
  for (const byte of bytes) {
    bits.push(0) // start bit
    for (let b = 0; b < 8; b += 1) {
      bits.push((byte >> b) & 1)
    }
    bits.push(1) // stop bit
  }
  for (let i = 0; i < paddingBits; i += 1) bits.push(1)

  const samplesPerBit = sampleRate / STACKMAT_BAUD
  const totalSamples = Math.ceil(bits.length * samplesPerBit)
  const out = new Float32Array(totalSamples)
  for (let i = 0; i < totalSamples; i += 1) {
    const bitIdx = Math.min(bits.length - 1, Math.floor(i / samplesPerBit))
    const logic = bits[bitIdx]! === 1 ? 1 : -1
    out[i] = (inverted ? -logic : logic) * amplitude
  }
  return out
}
