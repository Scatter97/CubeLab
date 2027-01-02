import { STACKMAT_CAPTURE_LOCK, tryHold } from '../repository/tabLocks'
import { otherSeat, SEATS, type Seat } from '../multiplayer/types'
import {
  StackmatStreamDecoder,
  type StackmatEvent,
  type StackmatSignalQuality,
} from './protocol'

export interface AudioInputDeviceOption {
  readonly deviceId: string
  readonly groupId: string
  readonly label: string
}

export type StackmatSeatStatus =
  | 'off'
  | 'requesting'
  | 'connected'
  | 'mirror'
  | 'lost'
  | 'error'

export interface StackmatSeatState {
  status: StackmatSeatStatus
  deviceId: string | null
  label: string
  quality: StackmatSignalQuality
  verified: boolean
  problem: string | null
  generation: number
}

export type StackmatCaptureDispatch =
  | { type: 'event'; seat: Seat; event: StackmatEvent; generation: number }
  | { type: 'connection'; seat: Seat; connected: boolean; at: number; generation: number; problem?: string }
  | { type: 'mirror'; seat: Seat; problem: string; generation: number }

export interface AudioCaptureDeps {
  isSecureContext?: () => boolean
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStream>
  enumerateDevices?: () => Promise<MediaDeviceInfo[]>
  createAudioContext?: () => AudioContext
  addDeviceChangeListener?: (listener: () => void) => void
  removeDeviceChangeListener?: (listener: () => void) => void
  acquireLock?: () => Promise<(() => void) | null>
  /** Optional raw sample sink override for deterministic tests without AudioWorklet. */
  attachProcessor?: (
    context: AudioContext,
    stream: MediaStream,
    onSamples: (chunk: Float32Array) => void,
  ) => Promise<{ sampleRate: number; disconnect: () => void }>
  now?: () => number
}

function emptyQuality(): StackmatSignalQuality {
  return {
    rms: 0,
    hasSignal: false,
    validFrames: 0,
    corruptFrames: 0,
    lastFrameAt: null,
    polarity: 'unknown',
    generation: 'unknown',
    lastReadingMs: null,
    lastStatus: null,
  }
}

function emptySeatState(): StackmatSeatState {
  return {
    status: 'off',
    deviceId: null,
    label: '',
    quality: emptyQuality(),
    verified: false,
    problem: null,
    generation: 0,
  }
}

interface ActiveSeatCapture {
  deviceId: string
  resolvedDeviceId: string
  groupId: string
  label: string
  stream: MediaStream
  track: MediaStreamTrack
  context: AudioContext
  disconnectGraph: () => void
  decoder: StackmatStreamDecoder
  generation: number
  lastChunk: Float32Array | null
  cleanupTrackListeners: () => void
}

/** Normalized cross-correlation magnitude in [0, 1]. Returns 0 when either chunk is quiet. */
export function normalizedCrossCorrelation(a: Float32Array, b: Float32Array): number {
  const n = Math.min(a.length, b.length)
  if (n < 32) return 0
  let sumA = 0
  let sumB = 0
  let sumAB = 0
  for (let i = 0; i < n; i += 1) {
    const x = a[i]!
    const y = b[i]!
    sumA += x * x
    sumB += y * y
    sumAB += x * y
  }
  const denom = Math.sqrt(sumA * sumB)
  if (denom < 1e-4) return 0
  return Math.min(1, Math.abs(sumAB / denom))
}

async function defaultAttachProcessor(
  context: AudioContext,
  stream: MediaStream,
  onSamples: (chunk: Float32Array) => void,
): Promise<{ sampleRate: number; disconnect: () => void }> {
  await context.audioWorklet.addModule('/stackmat-worklet.js')
  const source = context.createMediaStreamSource(stream)
  const worklet = new AudioWorkletNode(context, 'cubelab-stackmat-processor', {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
  })
  const mute = context.createGain()
  mute.gain.value = 0
  worklet.port.onmessage = (message: MessageEvent<Float32Array>) => {
    if (message.data instanceof Float32Array) onSamples(message.data)
  }
  source.connect(worklet)
  worklet.connect(mute)
  mute.connect(context.destination)
  if (context.state === 'suspended') {
    await context.resume().catch(() => undefined)
  }
  return {
    sampleRate: context.sampleRate,
    disconnect: () => {
      worklet.port.onmessage = null
      try { source.disconnect() } catch { /* already disconnected */ }
      try { worklet.disconnect() } catch { /* already disconnected */ }
      try { mute.disconnect() } catch { /* already disconnected */ }
    },
  }
}

/**
 * Manages up to two independent wired StackMat audio inputs.
 *
 * Guarantees:
 * - Requests microphone permission only from explicit setup action on a secure origin.
 * - Uses exact `deviceId` constraints with AGC/AEC/NS disabled.
 * - Rejects duplicate or aliased (`default` / `communications`) physical inputs.
 * - Verifies the first stream remains live after opening the second stream.
 * - Uses a silent AudioWorklet graph (zero speaker monitoring, zero audio storage).
 * - Flags mirrored waveforms during setup isolation checks ONLY — never rejects
 *   identical legitimate race times during an active round!
 */
export class StackmatAudioManager {
  private readonly deps: Required<Pick<AudioCaptureDeps, 'isSecureContext' | 'now' | 'acquireLock' | 'attachProcessor'>> &
    Omit<AudioCaptureDeps, 'isSecureContext' | 'now' | 'acquireLock' | 'attachProcessor'>
  private readonly onStateChange: ((state: Record<Seat, StackmatSeatState>) => void) | undefined
  private readonly onDispatch: (dispatch: StackmatCaptureDispatch) => void
  private readonly state: Record<Seat, StackmatSeatState> = {
    left: emptySeatState(),
    right: emptySeatState(),
  }
  private readonly captures: Record<Seat, ActiveSeatCapture | null> = {
    left: null,
    right: null,
  }
  private devices: AudioInputDeviceOption[] = []
  private releaseLock: (() => void) | null = null
  private deviceChangeHandler: (() => void) | null = null
  private isolationCheckActive = false
  private mirrorConsecutiveHits = 0
  private generationCounter = 0
  private disposed = false

  constructor(options: {
    deps?: AudioCaptureDeps
    onStateChange?: (state: Record<Seat, StackmatSeatState>) => void
    onDispatch: (dispatch: StackmatCaptureDispatch) => void
  }) {
    this.deps = {
      isSecureContext: () => typeof window !== 'undefined' && window.isSecureContext,
      acquireLock: () => tryHold(STACKMAT_CAPTURE_LOCK),
      attachProcessor: defaultAttachProcessor,
      now: () => performance.now(),
      ...options.deps,
    }
    this.onStateChange = options.onStateChange
    this.onDispatch = options.onDispatch
  }

  getState(): Record<Seat, StackmatSeatState> {
    return {
      left: { ...this.state.left, quality: { ...this.state.left.quality } },
      right: { ...this.state.right, quality: { ...this.state.right.quality } },
    }
  }

  getDevices(): AudioInputDeviceOption[] {
    return this.devices.map((d) => ({ ...d }))
  }

  setIsolationCheck(active: boolean): void {
    this.isolationCheckActive = active
    this.mirrorConsecutiveHits = 0
  }

  resetAttempt(seat: Seat): void {
    this.captures[seat]?.decoder.resetAttempt()
  }

  private emitState(): void {
    this.onStateChange?.(this.getState())
  }

  private updateSeat(seat: Seat, patch: Partial<StackmatSeatState>): void {
    this.state[seat] = { ...this.state[seat], ...patch }
    this.emitState()
  }

  private async ensureLock(): Promise<boolean> {
    if (this.releaseLock) return true
    const release = await this.deps.acquireLock()
    if (!release) return false
    if (this.disposed) {
      release()
      return false
    }
    this.releaseLock = release
    return true
  }

  private releaseLockIfIdle(): void {
    if (!this.captures.left && !this.captures.right && this.releaseLock) {
      const release = this.releaseLock
      this.releaseLock = null
      release()
    }
  }

  private attachDeviceChange(): void {
    if (this.deviceChangeHandler) return
    const add = this.deps.addDeviceChangeListener ?? ((listener) => {
      navigator.mediaDevices?.addEventListener?.('devicechange', listener)
    })
    this.deviceChangeHandler = () => {
      void this.refreshDevices()
      for (const seat of SEATS) {
        const cap = this.captures[seat]
        if (!cap) continue
        if (cap.track.readyState !== 'live') {
          this.handleTrackLost(seat, cap.generation, 'Audio input disconnected.')
        }
      }
    }
    add(this.deviceChangeHandler)
  }

  async requestPermissionAndList(): Promise<
    { ok: true; devices: AudioInputDeviceOption[] } | { ok: false; problem: string }
  > {
    if (!this.deps.isSecureContext()) {
      return {
        ok: false,
        problem: 'Wired StackMat capture requires HTTPS or localhost.',
      }
    }
    const getUserMedia = this.deps.getUserMedia ?? (
      typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
        ? (constraints: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(constraints)
        : null
    )
    if (!getUserMedia) {
      return {
        ok: false,
        problem: 'Audio input capture is not available in this browser.',
      }
    }
    try {
      const probe = await getUserMedia({
        audio: {
          autoGainControl: false,
          echoCancellation: false,
          noiseSuppression: false,
        },
      })
      for (const track of probe.getTracks()) track.stop()
    } catch {
      return {
        ok: false,
        problem: 'Microphone permission was denied. Allow audio input in your browser or switch this seat to Manual.',
      }
    }
    this.attachDeviceChange()
    const devices = await this.refreshDevices()
    return { ok: true, devices }
  }

  async refreshDevices(): Promise<AudioInputDeviceOption[]> {
    const enumerate = this.deps.enumerateDevices ?? (
      typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices
        ? () => navigator.mediaDevices.enumerateDevices()
        : null
    )
    if (!enumerate) return []
    try {
      const list = await enumerate()
      this.devices = list
        .filter((d) => d.kind === 'audioinput')
        .map((d, index) => ({
          deviceId: d.deviceId,
          groupId: d.groupId,
          label: d.label || `Audio input ${index + 1}`,
        }))
      return this.getDevices()
    } catch {
      return []
    }
  }

  async connectSeat(
    seat: Seat,
    deviceId: string,
  ): Promise<{ ok: true } | { ok: false; problem: string }> {
    if (this.disposed) return { ok: false, problem: 'Audio manager is closed.' }
    if (!this.deps.isSecureContext()) {
      const problem = 'Wired StackMat capture requires HTTPS or localhost.'
      this.updateSeat(seat, { status: 'error', problem })
      return { ok: false, problem }
    }
    const lockOk = await this.ensureLock()
    if (!lockOk) {
      const problem = 'Another CubeLab tab is currently capturing wired StackMat audio.'
      this.updateSeat(seat, { status: 'error', problem })
      return { ok: false, problem }
    }
    const getUserMedia = this.deps.getUserMedia ?? (
      typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia
        ? (constraints: MediaStreamConstraints) => navigator.mediaDevices.getUserMedia(constraints)
        : null
    )
    const createContext = this.deps.createAudioContext ?? (
      typeof AudioContext !== 'undefined' ? () => new AudioContext() : null
    )
    if (!getUserMedia || !createContext) {
      const problem = 'Web Audio input capture is unavailable in this browser.'
      this.updateSeat(seat, { status: 'error', problem })
      return { ok: false, problem }
    }

    // Release prior capture on this seat before opening a new one.
    this.disconnectSeat(seat)
    this.generationCounter += 1
    const generation = this.generationCounter
    const deviceLabel = this.devices.find((d) => d.deviceId === deviceId)?.label ?? 'Audio input'
    this.updateSeat(seat, {
      status: 'requesting',
      deviceId,
      label: deviceLabel,
      verified: false,
      problem: null,
      generation,
    })

    let stream: MediaStream
    try {
      stream = await getUserMedia({
        audio: {
          deviceId: { exact: deviceId },
          autoGainControl: false,
          echoCancellation: false,
          noiseSuppression: false,
          channelCount: 1,
        },
      })
    } catch {
      const problem = 'Could not open the selected audio input. Check the cable and device permissions.'
      this.updateSeat(seat, { status: 'error', problem })
      this.releaseLockIfIdle()
      return { ok: false, problem }
    }

    const track = stream.getAudioTracks()[0]
    if (!track || track.readyState !== 'live') {
      stream.getTracks().forEach((t) => t.stop())
      const problem = 'The selected audio input is not live.'
      this.updateSeat(seat, { status: 'error', problem })
      this.releaseLockIfIdle()
      return { ok: false, problem }
    }

    const settings = track.getSettings?.() ?? {}
    const resolvedDeviceId = settings.deviceId || deviceId
    const groupId = settings.groupId || ''

    // Reject duplicate or aliased inputs pointing to the same physical device.
    const opponent = otherSeat(seat)
    const opponentCap = this.captures[opponent]
    if (opponentCap) {
      if (
        resolvedDeviceId === opponentCap.resolvedDeviceId ||
        deviceId === opponentCap.deviceId
      ) {
        stream.getTracks().forEach((t) => t.stop())
        const problem = `That audio input resolves to the same device as ${opponent === 'left' ? 'Player 1' : 'Player 2'}. Use two separate USB audio adapters.`
        this.updateSeat(seat, { status: 'error', problem })
        return { ok: false, problem }
      }
      // Verify the opponent's stream stayed live after opening this second stream.
      if (opponentCap.track.readyState !== 'live') {
        this.handleTrackLost(
          opponent,
          opponentCap.generation,
          'Opening the second audio input stopped the first stream. Use two independent capture adapters.',
        )
      }
    }

    const context = createContext()
    let processor: { sampleRate: number; disconnect: () => void }
    try {
      processor = await this.deps.attachProcessor(context, stream, (chunk) => {
        this.handleSamples(seat, generation, chunk)
      })
    } catch {
      stream.getTracks().forEach((t) => t.stop())
      void context.close().catch(() => undefined)
      const problem = 'Could not start the local StackMat audio processor.'
      this.updateSeat(seat, { status: 'error', problem })
      this.releaseLockIfIdle()
      return { ok: false, problem }
    }

    const decoder = new StackmatStreamDecoder(processor.sampleRate)
    const onEnded = () => this.handleTrackLost(seat, generation, 'Audio input stream ended.')
    const onMute = () => this.handleTrackLost(seat, generation, 'Audio input was muted by the system.')
    track.addEventListener?.('ended', onEnded)
    track.addEventListener?.('mute', onMute)

    const cleanupTrackListeners = () => {
      track.removeEventListener?.('ended', onEnded)
      track.removeEventListener?.('mute', onMute)
    }

    this.captures[seat] = {
      deviceId,
      resolvedDeviceId,
      groupId,
      label: track.label || deviceLabel,
      stream,
      track,
      context,
      disconnectGraph: processor.disconnect,
      decoder,
      generation,
      lastChunk: null,
      cleanupTrackListeners,
    }
    this.attachDeviceChange()
    this.updateSeat(seat, {
      status: context.state === 'suspended' ? 'error' : 'connected',
      deviceId: resolvedDeviceId,
      label: track.label || deviceLabel,
      quality: decoder.getQuality(),
      problem: context.state === 'suspended'
        ? 'Audio context is suspended. Click Test to resume audio capture.'
        : null,
      generation,
    })
    if (context.state !== 'suspended') {
      this.onDispatch({ type: 'connection', seat, connected: true, at: this.deps.now(), generation })
    }
    return { ok: true }
  }

  private handleTrackLost(seat: Seat, generation: number, problem: string): void {
    const cap = this.captures[seat]
    if (!cap || cap.generation !== generation) return
    this.disconnectSeat(seat)
    this.updateSeat(seat, {
      status: 'lost',
      problem,
      generation,
    })
    this.onDispatch({
      type: 'connection',
      seat,
      connected: false,
      at: this.deps.now(),
      generation,
      problem,
    })
  }

  private handleSamples(seat: Seat, generation: number, chunk: Float32Array): void {
    const cap = this.captures[seat]
    if (!cap || cap.generation !== generation || this.disposed) return
    const at = this.deps.now()
    cap.lastChunk = chunk

    // During setup isolation test ONLY, reject strongly correlated raw waveforms
    // (passive splitter / mirrored driver). Never check during an active race!
    if (this.isolationCheckActive) {
      const other = this.captures[otherSeat(seat)]
      if (other?.lastChunk) {
        const correlation = normalizedCrossCorrelation(chunk, other.lastChunk)
        if (correlation > 0.92) {
          this.mirrorConsecutiveHits += 1
          if (this.mirrorConsecutiveHits >= 3) {
            const problem = 'Both audio inputs appear to carry the same mirrored signal. Passive splitters are unsupported; use two separate adapters.'
            this.updateSeat('left', { status: 'mirror', problem, verified: false })
            this.updateSeat('right', { status: 'mirror', problem, verified: false })
            this.onDispatch({ type: 'mirror', seat, problem, generation })
            return
          }
        } else {
          this.mirrorConsecutiveHits = 0
        }
      }
    }

    const events = cap.decoder.push(chunk, at)
    const quality = cap.decoder.getQuality()
    const gotFrame = events.some((e) => e.type !== 'signal-lost')
    const lost = events.some((e) => e.type === 'signal-lost')

    if (gotFrame || lost || quality.validFrames === 0) {
      this.state[seat] = {
        ...this.state[seat],
        quality,
        ...(gotFrame ? { verified: true, status: this.state[seat].status === 'mirror' ? 'mirror' : 'connected', problem: null } : {}),
        ...(lost ? { status: 'lost', problem: 'StackMat signal timed out. Check the cable and power.' } : {}),
      }
      this.emitState()
    }

    for (const event of events) {
      this.onDispatch({ type: 'event', seat, event, generation })
    }
  }

  /** Helper used by deterministic simulation/E2E adapters. */
  injectSamplesForTest(seat: Seat, chunk: Float32Array): void {
    const cap = this.captures[seat]
    if (!cap) return
    this.handleSamples(seat, cap.generation, chunk)
  }

  swapSeats(): void {
    const leftCap = this.captures.left
    const rightCap = this.captures.right
    const leftState = this.state.left
    const rightState = this.state.right
    this.captures.left = rightCap
    this.captures.right = leftCap
    this.state.left = rightState
    this.state.right = leftState
    this.emitState()
  }

  disconnectSeat(seat: Seat): void {
    const cap = this.captures[seat]
    this.captures[seat] = null
    if (cap) {
      cap.cleanupTrackListeners()
      try { cap.disconnectGraph() } catch { /* ignore */ }
      for (const track of cap.stream.getTracks()) {
        try { track.stop() } catch { /* ignore */ }
      }
      void cap.context.close().catch(() => undefined)
    }
    this.state[seat] = emptySeatState()
    this.releaseLockIfIdle()
    this.emitState()
  }

  dispose(): void {
    this.disposed = true
    this.disconnectSeat('left')
    this.disconnectSeat('right')
    if (this.deviceChangeHandler) {
      const remove = this.deps.removeDeviceChangeListener ?? ((listener) => {
        navigator.mediaDevices?.removeEventListener?.('devicechange', listener)
      })
      remove(this.deviceChangeHandler)
      this.deviceChangeHandler = null
    }
    const release = this.releaseLock
    this.releaseLock = null
    release?.()
  }
}
