/// <reference types="web-bluetooth" />
import {
  BluetoothDeviceSession,
  requestBluetoothTimerDevice,
  tryAcquireBluetoothLock,
  type BluetoothConnectionStatus,
} from './deviceSession'
import { connectBluetoothTimer, type TimerConnectionEvent } from './timerConnection'
import { otherSeat, SEATS, type Seat } from '../multiplayer/types'

export interface MatchBluetoothSeatState {
  status: BluetoothConnectionStatus
  name: string
  deviceId: string | null
  hands: 'off' | 'on' | 'ready'
  verified: boolean
  problem: string | null
  generation: number
}

export type MatchBluetoothDispatch =
  | { type: 'hands'; seat: Seat; on: boolean; at: number; generation: number }
  | { type: 'ready'; seat: Seat; at: number; generation: number }
  | { type: 'start'; seat: Seat; at: number; generation: number }
  | { type: 'stop'; seat: Seat; rawMs: number; at: number; generation: number }
  | { type: 'reset'; seat: Seat; at: number; generation: number }
  | { type: 'connection'; seat: Seat; connected: boolean; at: number; generation: number; lost?: boolean }

export interface MatchBluetoothOptions {
  requestDevice?: () => Promise<{ ok: true; device: BluetoothDevice } | { ok: false; problem: string }>
  acquireLock?: () => Promise<(() => void) | null>
  connectFn?: typeof connectBluetoothTimer
  onStateChange?: (state: Record<Seat, MatchBluetoothSeatState>) => void
  onEvent: (event: MatchBluetoothDispatch) => void
}

function emptySeatState(): MatchBluetoothSeatState {
  return {
    status: 'off',
    name: '',
    deviceId: null,
    hands: 'off',
    verified: false,
    problem: null,
    generation: 0,
  }
}

/**
 * Dual-GAN Bluetooth coordinator for Local match.
 *
 * - Owns ONE `cubelab-bluetooth-timer` Web Lock for the entire match (never one
 *   lock per seat, never steals another tab's lock).
 * - Maintains two completely independent `BluetoothDeviceSession` instances.
 * - Rejects duplicate `BluetoothDevice.id` before subscribing even if names match.
 * - Guards all notifications with the seat's connection generation.
 */
export class MatchBluetoothCoordinator {
  private readonly requestDeviceFn: NonNullable<MatchBluetoothOptions['requestDevice']>
  private readonly acquireLockFn: NonNullable<MatchBluetoothOptions['acquireLock']>
  private readonly onStateChange: MatchBluetoothOptions['onStateChange']
  private readonly onEvent: MatchBluetoothOptions['onEvent']
  private readonly sessions: Record<Seat, BluetoothDeviceSession>
  private readonly state: Record<Seat, MatchBluetoothSeatState> = {
    left: emptySeatState(),
    right: emptySeatState(),
  }
  private releaseLock: (() => void) | null = null
  private lockPromise: Promise<boolean> | null = null
  private disposed = false

  constructor(options: MatchBluetoothOptions) {
    this.requestDeviceFn = options.requestDevice ?? requestBluetoothTimerDevice
    this.acquireLockFn = options.acquireLock ?? tryAcquireBluetoothLock
    this.onStateChange = options.onStateChange
    this.onEvent = options.onEvent
    const connectFn = options.connectFn ?? connectBluetoothTimer
    this.sessions = {
      left: new BluetoothDeviceSession({
        connectFn,
        onEvent: (event, generation) => this.handleEvent('left', event, generation),
      }),
      right: new BluetoothDeviceSession({
        connectFn,
        onEvent: (event, generation) => this.handleEvent('right', event, generation),
      }),
    }
  }

  getState(): Record<Seat, MatchBluetoothSeatState> {
    return {
      left: { ...this.state.left },
      right: { ...this.state.right },
    }
  }

  private emitState(): void {
    this.onStateChange?.(this.getState())
  }

  private updateSeat(seat: Seat, patch: Partial<MatchBluetoothSeatState>): void {
    this.state[seat] = { ...this.state[seat], ...patch }
    this.emitState()
  }

  private async ensureLock(): Promise<boolean> {
    if (this.releaseLock) return true
    if (this.lockPromise) return this.lockPromise
    this.lockPromise = (async () => {
      const release = await this.acquireLockFn()
      this.lockPromise = null
      if (!release) return false
      if (this.disposed) {
        release()
        return false
      }
      this.releaseLock = release
      return true
    })()
    return this.lockPromise
  }

  private maybeReleaseLock(): void {
    const anyBound = SEATS.some((seat) => this.sessions[seat].device !== null || this.sessions[seat].attempt !== null)
    if (!anyBound && this.releaseLock) {
      const release = this.releaseLock
      this.releaseLock = null
      release()
    }
  }

  private handleEvent(seat: Seat, event: TimerConnectionEvent, generation: number): void {
    if (this.disposed || generation !== this.state[seat].generation) return
    switch (event.type) {
      case 'signal':
        this.updateSeat(seat, {
          status: event.connected ? 'connected' : 'lost',
          hands: 'off',
        })
        this.onEvent({
          type: 'connection',
          seat,
          connected: event.connected,
          at: event.at,
          generation,
        })
        return
      case 'disconnected':
        this.updateSeat(seat, {
          status: 'gone',
          hands: 'off',
        })
        this.onEvent({
          type: 'connection',
          seat,
          connected: false,
          lost: true,
          at: performance.now(),
          generation,
        })
        return
      case 'hands':
        this.updateSeat(seat, {
          hands: event.on ? 'on' : 'off',
          ...(event.on ? { verified: true } : {}),
        })
        this.onEvent({ type: 'hands', seat, on: event.on, at: event.at, generation })
        return
      case 'ready':
        this.updateSeat(seat, { hands: 'ready', verified: true })
        this.onEvent({ type: 'ready', seat, at: event.at, generation })
        return
      case 'start':
        this.updateSeat(seat, { hands: 'off', verified: true })
        this.onEvent({ type: 'start', seat, at: event.at, generation })
        return
      case 'stop':
        this.updateSeat(seat, { hands: 'off', verified: true })
        this.onEvent({ type: 'stop', seat, rawMs: event.rawMs, at: event.at, generation })
        return
      case 'reset':
        this.updateSeat(seat, { hands: 'off' })
        this.onEvent({ type: 'reset', seat, at: event.at, generation })
    }
  }

  /** Must be called from an explicit user click so the browser shows the device chooser. */
  async connect(seat: Seat): Promise<{ ok: true } | { ok: false; problem: string }> {
    if (this.disposed) return { ok: false, problem: 'Match Bluetooth coordinator is closed.' }
    const hasLock = await this.ensureLock()
    if (!hasLock) {
      const problem = 'Another CubeLab tab is using a Bluetooth timer. Disconnect it there first.'
      this.updateSeat(seat, { status: 'off', problem })
      return { ok: false, problem }
    }
    this.updateSeat(seat, { status: 'connecting', problem: null, verified: false })
    const picked = await this.requestDeviceFn()
    if (!picked.ok) {
      this.updateSeat(seat, { status: 'off', problem: picked.problem })
      this.maybeReleaseLock()
      return { ok: false, problem: picked.problem }
    }
    return this.bindDevice(seat, picked.device)
  }

  /** Adopts a device explicitly handed off from the solo Bluetooth timer. */
  async adoptSoloDevice(seat: Seat, device: BluetoothDevice): Promise<{ ok: true } | { ok: false; problem: string }> {
    if (this.disposed) return { ok: false, problem: 'Match Bluetooth coordinator is closed.' }
    const hasLock = await this.ensureLock()
    if (!hasLock) {
      const problem = 'Another CubeLab tab is using a Bluetooth timer. Disconnect it there first.'
      this.updateSeat(seat, { status: 'off', problem })
      return { ok: false, problem }
    }
    return this.bindDevice(seat, device)
  }

  private async bindDevice(seat: Seat, device: BluetoothDevice): Promise<{ ok: true } | { ok: false; problem: string }> {
    const opponent = otherSeat(seat)
    const opponentId = this.sessions[opponent].device?.id ?? this.state[opponent].deviceId
    if (opponentId && device.id && opponentId === device.id) {
      const problem = `That timer is already assigned to ${opponent === 'left' ? 'Player 1' : 'Player 2'}. Choose a different timer.`
      this.updateSeat(seat, {
        status: this.sessions[seat].device ? this.state[seat].status : 'off',
        problem,
      })
      this.maybeReleaseLock()
      return { ok: false, problem }
    }
    const nextGeneration = this.sessions[seat].generation + 1
    this.updateSeat(seat, {
      status: 'connecting',
      name: device.name || 'GAN timer',
      deviceId: device.id,
      hands: 'off',
      verified: false,
      problem: null,
      generation: nextGeneration,
    })
    const opened = await this.sessions[seat].open(device)
    if (!opened.ok) {
      if (opened.cancelled) return { ok: false, problem: '' }
      this.updateSeat(seat, {
        status: 'gone',
        problem: opened.problem,
      })
      this.onEvent({
        type: 'connection',
        seat,
        connected: false,
        lost: true,
        at: performance.now(),
        generation: this.state[seat].generation,
      })
      return { ok: false, problem: opened.problem }
    }
    this.updateSeat(seat, {
      status: 'connected',
      name: device.name || 'GAN timer',
      deviceId: device.id,
      hands: 'off',
      problem: null,
      generation: opened.generation,
    })
    this.onEvent({
      type: 'connection',
      seat,
      connected: true,
      at: performance.now(),
      generation: opened.generation,
    })
    return { ok: true }
  }

  /** Reconnects a dropped seat without opening the chooser or disturbing the opponent. */
  async reconnect(seat: Seat): Promise<{ ok: true } | { ok: false; problem: string }> {
    const device = this.sessions[seat].device
    if (!device) return this.connect(seat)
    const hasLock = await this.ensureLock()
    if (!hasLock) {
      const problem = 'Another CubeLab tab is using a Bluetooth timer. Disconnect it there first.'
      this.updateSeat(seat, { status: 'gone', problem })
      return { ok: false, problem }
    }
    const nextGeneration = this.sessions[seat].generation + 1
    this.updateSeat(seat, { status: 'connecting', problem: null, generation: nextGeneration })
    const opened = await this.sessions[seat].open(device)
    if (!opened.ok) {
      if (opened.cancelled) return { ok: false, problem: '' }
      this.updateSeat(seat, { status: 'gone', problem: opened.problem })
      return { ok: false, problem: opened.problem }
    }
    this.updateSeat(seat, {
      status: 'connected',
      hands: 'off',
      problem: null,
      generation: opened.generation,
    })
    this.onEvent({
      type: 'connection',
      seat,
      connected: true,
      at: performance.now(),
      generation: opened.generation,
    })
    return { ok: true }
  }

  /** Marks a seat verified manually when hardware test completed. */
  markVerified(seat: Seat, verified: boolean): void {
    this.updateSeat(seat, { verified })
  }

  /** Swaps the bound handles and states between Player 1 and Player 2 atomically. */
  swapSeats(): void {
    const leftSession = this.sessions.left
    const rightSession = this.sessions.right
    const leftState = this.state.left
    const rightState = this.state.right
    this.sessions.left = rightSession
    this.sessions.right = leftSession
    this.state.left = rightState
    this.state.right = leftState
    this.emitState()
  }

  disconnectSeat(seat: Seat): void {
    this.sessions[seat].disconnect()
    this.state[seat] = emptySeatState()
    this.maybeReleaseLock()
    this.emitState()
  }

  dispose(): void {
    this.disposed = true
    this.sessions.left.disconnect()
    this.sessions.right.disconnect()
    this.state.left = emptySeatState()
    this.state.right = emptySeatState()
    const release = this.releaseLock
    this.releaseLock = null
    release?.()
  }
}
