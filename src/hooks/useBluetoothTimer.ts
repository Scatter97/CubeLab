import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  connectBluetoothTimer,
  NotATimerError,
  TIMER_REQUEST,
  type TimerConnection,
  type TimerConnectionEvent,
} from '../lib/bluetooth/timerConnection'
import { formatTime } from '../lib/format'
import type { ExternalTimerEvent } from '../timer/external'

/** One tab at a time, or two tabs would each save the same solve. */
const BLUETOOTH_TIMER_LOCK = 'cubelab-bluetooth-timer'

export interface BluetoothTimerState {
  /**
   * `lost` while CubeLab is trying to get the timer back, and `gone` once it
   * has given up. Either can happen in the middle of a solve.
   */
  status: 'off' | 'connecting' | 'connected' | 'lost' | 'gone'
  name: string
  hands: 'off' | 'on' | 'ready'
  /** Why the last attempt to connect failed. */
  problem: string | null
  /** A solve from the timer is being timed. */
  solving: boolean
}

export interface BluetoothTimer extends BluetoothTimerState {
  /** Must be called from a click, which the browser needs to show its device list. */
  connect: () => void
  /** Connects again to the timer that was lost, without the device list. */
  reconnect: () => void
  disconnect: () => void
  /** Gives up on a solve whose timer is gone. */
  discard: () => void
  /** Call when CubeLab's timer would not take a start it was given. */
  refused: () => void
}

interface Options {
  /** Feeds CubeLab's timer. */
  external: (event: ExternalTimerEvent) => void
  /** Why a solve starting now could not be saved, or null when it can. */
  blocked: () => string | null
  notify: (message: string) => void
  onConnected: () => void
  /** Connecting failed, and `problem` says why. */
  onProblem: () => void
  /** The timer went away in the middle of a solve and did not come back. */
  onStranded: () => void
}

const OFF: BluetoothTimerState = { status: 'off', name: '', hands: 'off', problem: null, solving: false }

function problemText(error: unknown): string {
  if (error instanceof NotATimerError) return 'That is not a GAN timer that CubeLab can use.'
  return 'Could not connect. Check that the timer is on, close to this device and not connected to another app, then try again.'
}

export function useBluetoothTimer(options: Options): BluetoothTimer {
  const [state, setState] = useState<BluetoothTimerState>(OFF)
  const optionsRef = useRef(options)
  useLayoutEffect(() => { optionsRef.current = options })

  const device = useRef<BluetoothDevice | null>(null)
  const connection = useRef<TimerConnection | null>(null)
  const attempt = useRef<AbortController | null>(null)
  const unlock = useRef<(() => void) | null>(null)
  /** What became of the timer's current solve: passed on, turned down, or never seen. */
  const solve = useRef<'timing' | 'refused' | null>(null)
  const missed = useRef(false)

  const update = useCallback(
    (next: Partial<BluetoothTimerState>) => setState((current) => ({ ...current, ...next })),
    [],
  )
  const setSolve = useCallback((next: 'timing' | 'refused' | null) => {
    solve.current = next
    update({ solving: next === 'timing' })
  }, [update])

  const release = useCallback(() => {
    connection.current = null
    attempt.current = null
    unlock.current?.()
    unlock.current = null
  }, [])

  /** Ends the solve being timed without saving it. */
  const drop = useCallback(() => {
    if (solve.current !== 'timing') return false
    setSolve(null)
    optionsRef.current.external({ type: 'reset', at: performance.now() })
    return true
  }, [setSolve])

  const receive = useCallback((event: TimerConnectionEvent) => {
    const { external, blocked, notify, onConnected, onStranded } = optionsRef.current
    const name = device.current?.name ?? 'GAN timer'
    switch (event.type) {
      case 'signal':
        update({ status: event.connected ? 'connected' : 'lost', hands: 'off' })
        notify(event.connected ? `${name} connected` : `Lost ${name}. Reconnecting…`)
        if (event.connected) onConnected()
        return
      case 'disconnected':
        release()
        update({ status: 'gone', hands: 'off' })
        if (solve.current === 'timing') onStranded()
        else notify(`${name} disconnected`)
        return
      case 'hands':
        update({ hands: event.on ? 'on' : 'off' })
        return
      case 'ready':
        update({ hands: 'ready' })
        return
      case 'start': {
        update({ hands: 'off' })
        // The timer finished the last solve while it was out of reach. Say so
        // after this one, because messages are hidden during a solve.
        if (drop()) missed.current = true
        const reason = blocked()
        setSolve(reason ? 'refused' : 'timing')
        if (reason) notify(`${reason} This solve will not be saved.`)
        else external(event)
        return
      }
      case 'stop': {
        update({ hands: 'off' })
        const taken = solve.current === 'timing'
        const time = formatTime(event.rawMs, true)
        setSolve(null)
        if (taken && event.rawMs > 0) external(event)
        else {
          if (taken) external({ type: 'reset', at: event.at })
          notify(`The ${time} on your timer was not saved.`)
        }
        if (missed.current) notify('CubeLab did not get the time of the solve before this one, so it was not saved.')
        missed.current = false
        return
      }
      case 'reset':
        update({ hands: 'off' })
        if (drop()) notify('The timer was reset, so that solve was not saved.')
        else setSolve(null)
    }
  }, [drop, release, setSolve, update])

  const open = useCallback(async (choose: boolean) => {
    if (attempt.current || connection.current) return
    const cancelled = new AbortController()
    attempt.current = cancelled
    if (choose) drop()
    const over = () => attempt.current !== cancelled
    update({ status: 'connecting', problem: null, ...(choose ? { name: '' } : {}) })
    const stop = (problem: string | null) => {
      if (over()) return
      release()
      update({ status: choose ? 'off' : 'gone', problem })
      if (problem) optionsRef.current.onProblem()
    }

    if (navigator.locks) {
      const free = await new Promise<boolean>((resolve) => {
        navigator.locks.request(BLUETOOTH_TIMER_LOCK, { ifAvailable: true }, (lock) => {
          if (!lock || over()) {
            resolve(false)
            return
          }
          return new Promise<void>((done) => {
            unlock.current = done
            resolve(true)
          })
        }).catch(() => resolve(false))
      })
      if (!free) {
        stop('Another CubeLab tab is using a Bluetooth timer. Disconnect it there first.')
        return
      }
    }

    if (choose) {
      try {
        device.current = await navigator.bluetooth.requestDevice(TIMER_REQUEST)
      } catch (error) {
        if ((error as Error).name === 'NotFoundError') {
          // Chrome's own list says when Bluetooth is switched off. This only
          // reports a device that has none, or a closed list.
          const on = await navigator.bluetooth.getAvailability?.().catch(() => true)
          stop(on === false
            ? 'CubeLab cannot find Bluetooth on this device. Turn it on, then connect again.'
            : 'No timer was connected. Turn on your timer to see it in the list.')
        } else stop('The browser did not allow Bluetooth. Check the permissions of this site.')
        return
      }
    }
    const chosen = device.current
    if (over()) return
    if (!chosen) {
      stop(null)
      return
    }
    update({ name: chosen.name ?? 'GAN timer' })
    optionsRef.current.notify(`Connecting to ${chosen.name ?? 'GAN timer'}…`)
    try {
      const opened = await connectBluetoothTimer(chosen, (event) => {
        if (device.current === chosen && !cancelled.signal.aborted) receive(event)
      }, cancelled.signal)
      if (over()) {
        opened.disconnect()
        return
      }
      attempt.current = null
      connection.current = opened
      update({ status: 'connected', hands: 'off' })
      optionsRef.current.notify(`${chosen.name ?? 'GAN timer'} connected`)
      optionsRef.current.onConnected()
    } catch (error) {
      stop(problemText(error))
    }
  }, [drop, receive, release, update])

  const disconnect = useCallback(() => {
    drop()
    solve.current = null
    const cancelling = attempt.current
    const connected = connection.current
    release()
    device.current = null
    cancelling?.abort()
    connected?.disconnect()
    setState(OFF)
  }, [drop, release])

  const discard = useCallback(() => { drop() }, [drop])
  const refused = useCallback(() => {
    if (solve.current !== 'timing') return
    setSolve('refused')
    optionsRef.current.notify('CubeLab could not take this solve, so it will not be saved.')
  }, [setSolve])

  // Leaving the page must not leave the timer connected to nothing.
  useEffect(() => () => {
    attempt.current?.abort()
    connection.current?.disconnect()
    device.current = null
    release()
  }, [release])

  return {
    ...state,
    connect: useCallback(() => void open(true), [open]),
    reconnect: useCallback(() => void open(false), [open]),
    disconnect,
    discard,
    refused,
  }
}
