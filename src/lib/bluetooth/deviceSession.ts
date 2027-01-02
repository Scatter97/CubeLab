/// <reference types="web-bluetooth" />
import {
  connectBluetoothTimer,
  NotATimerError,
  TIMER_REQUEST,
  type TimerConnection,
  type TimerConnectionEvent,
} from './timerConnection'

/** One Web Lock across the entire tab/match so two tabs never claim the same timer(s). */
export const BLUETOOTH_TIMER_LOCK = 'cubelab-bluetooth-timer'

export type BluetoothConnectionStatus = 'off' | 'connecting' | 'connected' | 'lost' | 'gone'

export function bluetoothProblemText(error: unknown): string {
  if (error instanceof NotATimerError) return 'That is not a GAN timer that CubeLab can use.'
  return 'Could not connect. Check that the timer is on, close to this device and not connected to another app, then try again.'
}

export async function requestBluetoothTimerDevice(): Promise<
  { ok: true; device: BluetoothDevice } | { ok: false; problem: string }
> {
  if (typeof navigator === 'undefined' || !navigator.bluetooth) {
    return {
      ok: false,
      problem: 'Bluetooth timers are not supported in this browser. Use Chrome or Edge on a secure origin.',
    }
  }
  try {
    const device = await navigator.bluetooth.requestDevice(TIMER_REQUEST)
    return { ok: true, device }
  } catch (error) {
    if ((error as Error).name === 'NotFoundError') {
      const on = await navigator.bluetooth.getAvailability?.().catch(() => true)
      return {
        ok: false,
        problem: on === false
          ? 'CubeLab cannot find Bluetooth on this device. Turn it on, then connect again.'
          : 'No timer was connected. Turn on your timer to see it in the list.',
      }
    }
    return {
      ok: false,
      problem: 'The browser did not allow Bluetooth. Check the permissions of this site.',
    }
  }
}

export async function tryAcquireBluetoothLock(): Promise<(() => void) | null> {
  if (typeof navigator === 'undefined' || !navigator.locks) return () => {}
  return new Promise<(() => void) | null>((resolve) => {
    navigator.locks
      .request(BLUETOOTH_TIMER_LOCK, { ifAvailable: true }, (lock) => {
        if (!lock) {
          resolve(null)
          return
        }
        return new Promise<void>((done) => {
          resolve(done)
        })
      })
      .catch(() => resolve(null))
  })
}

export interface BluetoothDeviceSessionOptions {
  connectFn?: typeof connectBluetoothTimer
  onEvent: (event: TimerConnectionEvent, generation: number) => void
}

/**
 * Single-device Bluetooth connection lifecycle factored from `useBluetoothTimer`.
 * Does NOT acquire a Web Lock itself so solo mode and dual-GAN matches can own
 * exactly one shared `cubelab-bluetooth-timer` lock per active scope.
 */
export class BluetoothDeviceSession {
  device: BluetoothDevice | null = null
  connection: TimerConnection | null = null
  attempt: AbortController | null = null
  generation = 0
  private readonly connectFn: typeof connectBluetoothTimer
  private readonly onEvent: (event: TimerConnectionEvent, generation: number) => void

  constructor(options: BluetoothDeviceSessionOptions) {
    this.connectFn = options.connectFn ?? connectBluetoothTimer
    this.onEvent = options.onEvent
  }

  async open(device: BluetoothDevice): Promise<
    { ok: true; generation: number } | { ok: false; cancelled?: boolean; problem: string }
  > {
    this.cancelAttempt()
    this.connection?.disconnect()
    this.connection = null
    this.device = device
    this.generation += 1
    const generation = this.generation
    const cancelled = new AbortController()
    this.attempt = cancelled
    try {
      const opened = await this.connectFn(
        device,
        (event) => {
          if (this.device !== device || this.generation !== generation || cancelled.signal.aborted) {
            return
          }
          this.onEvent(event, generation)
        },
        cancelled.signal,
      )
      if (this.attempt !== cancelled || this.generation !== generation) {
        opened.disconnect()
        return { ok: false, cancelled: true, problem: '' }
      }
      this.attempt = null
      this.connection = opened
      return { ok: true, generation }
    } catch (error) {
      if (this.attempt !== cancelled || this.generation !== generation) {
        return { ok: false, cancelled: true, problem: '' }
      }
      this.attempt = null
      return { ok: false, problem: bluetoothProblemText(error) }
    }
  }

  cancelAttempt(): void {
    const current = this.attempt
    this.attempt = null
    current?.abort()
  }

  /** Disconnects the GATT handle and invalidates all callbacks from prior generations. */
  disconnect(): void {
    this.generation += 1
    this.cancelAttempt()
    const current = this.connection
    this.connection = null
    this.device = null
    current?.disconnect()
  }

  /**
   * Stops listening on this session without disconnecting the underlying
   * `BluetoothDevice`, returning it for explicit handoff into a local match.
   */
  detach(): BluetoothDevice | null {
    const handed = this.device
    this.generation += 1
    this.cancelAttempt()
    // Stop notifications/listeners on the old handle safely: callers re-subscribe
    // via `open(handed)` immediately inside the match coordinator.
    const oldConnection = this.connection
    this.connection = null
    this.device = null
    oldConnection?.disconnect()
    return handed
  }
}
