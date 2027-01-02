import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  BluetoothDeviceSession,
  requestBluetoothTimerDevice,
  tryAcquireBluetoothLock,
  type BluetoothConnectionStatus,
} from '../lib/bluetooth/deviceSession'
import type { TimerConnectionEvent } from '../lib/bluetooth/timerConnection'
import { formatTime } from '../lib/format'
import type { ExternalTimerEvent } from '../timer/external'

export interface BluetoothTimerState {
  /**
   * `lost` while CubeLab is trying to get the timer back, and `gone` once it
   * has given up. Either can happen in the middle of a solve.
   */
  status: BluetoothConnectionStatus
  name: string
  deviceId: string | null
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
  /**
   * Releases solo ownership and returns the underlying BluetoothDevice for an
   * explicit handoff into Local match.
   */
  detachForMatch: () => BluetoothDevice | null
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

const OFF: BluetoothTimerState = { status: 'off', name: '', deviceId: null, hands: 'off', problem: null, solving: false }

export function useBluetoothTimer(options: Options): BluetoothTimer {
  const [state, setState] = useState<BluetoothTimerState>(OFF)
  const optionsRef = useRef(options)
  useLayoutEffect(() => { optionsRef.current = options })

  const sessionRef = useRef<BluetoothDeviceSession | null>(null)
  const openingRef = useRef(0)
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

  const releaseLock = useCallback(() => {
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
    const name = sessionRef.current?.device?.name ?? 'GAN timer'
    switch (event.type) {
      case 'signal':
        update({ status: event.connected ? 'connected' : 'lost', hands: 'off' })
        notify(event.connected ? `${name} connected` : `Lost ${name}. Reconnecting…`)
        if (event.connected) onConnected()
        return
      case 'disconnected':
        sessionRef.current?.connection?.disconnect()
        if (sessionRef.current) sessionRef.current.connection = null
        releaseLock()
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
  }, [drop, releaseLock, setSolve, update])

  const getSession = useCallback(() => {
    if (!sessionRef.current) {
      sessionRef.current = new BluetoothDeviceSession({
        onEvent: (event) => receive(event),
      })
    }
    return sessionRef.current
  }, [receive])

  const open = useCallback(async (choose: boolean) => {
    const session = getSession()
    if (openingRef.current !== 0 || session.attempt || session.connection) return
    const token = Math.random() + 1
    openingRef.current = token
    if (choose) drop()
    const over = () => openingRef.current !== token
    update({ status: 'connecting', problem: null, ...(choose ? { name: '', deviceId: null } : {}) })
    const stop = (problem: string | null) => {
      if (over()) return
      openingRef.current = 0
      session.cancelAttempt()
      releaseLock()
      update({ status: choose ? 'off' : 'gone', problem })
      if (problem) optionsRef.current.onProblem()
    }

    if (!unlock.current) {
      const release = await tryAcquireBluetoothLock()
      if (over()) {
        release?.()
        return
      }
      if (!release) {
        stop('Another CubeLab tab is using a Bluetooth timer. Disconnect it there first.')
        return
      }
      unlock.current = release
    }

    let chosen = session.device
    if (choose) {
      const picked = await requestBluetoothTimerDevice()
      if (over()) return
      if (!picked.ok) {
        stop(picked.problem)
        return
      }
      chosen = picked.device
    }
    if (!chosen) {
      stop(null)
      return
    }
    update({ name: chosen.name ?? 'GAN timer', deviceId: chosen.id })
    optionsRef.current.notify(`Connecting to ${chosen.name ?? 'GAN timer'}…`)
    const opened = await session.open(chosen)
    if (over() || (!opened.ok && opened.cancelled)) return
    if (!opened.ok) {
      stop(opened.problem)
      return
    }
    openingRef.current = 0
    update({ status: 'connected', hands: 'off' })
    optionsRef.current.notify(`${chosen.name ?? 'GAN timer'} connected`)
    optionsRef.current.onConnected()
  }, [drop, getSession, releaseLock, update])

  const disconnect = useCallback(() => {
    openingRef.current = 0
    drop()
    solve.current = null
    sessionRef.current?.disconnect()
    releaseLock()
    setState(OFF)
  }, [drop, releaseLock])

  const detachForMatch = useCallback((): BluetoothDevice | null => {
    openingRef.current = 0
    drop()
    solve.current = null
    const handed = sessionRef.current?.detach() ?? null
    releaseLock()
    setState(OFF)
    return handed
  }, [drop, releaseLock])

  const discard = useCallback(() => { drop() }, [drop])
  const refused = useCallback(() => {
    if (solve.current !== 'timing') return
    setSolve('refused')
    optionsRef.current.notify('CubeLab could not take this solve, so it will not be saved.')
  }, [setSolve])

  // Leaving the page must not leave the timer connected to nothing.
  useEffect(() => () => {
    openingRef.current = 0
    sessionRef.current?.disconnect()
    releaseLock()
  }, [releaseLock])

  return {
    ...state,
    connect: useCallback(() => void open(true), [open]),
    reconnect: useCallback(() => void open(false), [open]),
    disconnect,
    detachForMatch,
    discard,
    refused,
  }
}
