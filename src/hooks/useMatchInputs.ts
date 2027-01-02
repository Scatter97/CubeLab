import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isTextEntryTarget } from '../lib/keyboardTargets'
import {
  MatchBluetoothCoordinator,
  type MatchBluetoothDispatch,
  type MatchBluetoothSeatState,
} from '../lib/bluetooth/matchBluetooth'
import {
  StackmatAudioManager,
  type AudioInputDeviceOption,
  type StackmatCaptureDispatch,
  type StackmatSeatState,
} from '../lib/stackmat/audioCapture'
import { routeMultiplayerKeyEvent } from '../lib/multiplayer/keyboard'
import type { LiveMatchEvent, LiveMatchState } from '../lib/multiplayer/machine'
import { SEATS, type MatchInputKind, type MultiplayerStartKeys, type Seat } from '../lib/multiplayer/types'

export interface UseMatchInputsOptions {
  active: boolean
  liveRef: React.RefObject<LiveMatchState | null>
  /** True while the race surface (scrambling/countdown/inspection/active) accepts timing keys. */
  raceSurfaceActive: boolean
  seatInputs: Record<Seat, MatchInputKind>
  startKeys: MultiplayerStartKeys
  stopWithAnyKey: boolean
  dispatch: (event: LiveMatchEvent) => unknown
  onEscapeInterrupt: () => void
  onKeyboardRehearsal?: (info: { code: string; seat: Seat | null; kind: 'down' | 'up'; held: readonly string[] }) => void
}

const INITIAL_BT_SEAT: MatchBluetoothSeatState = {
  status: 'off',
  name: '',
  deviceId: null,
  hands: 'off',
  verified: false,
  problem: null,
  generation: 0,
}

const INITIAL_STACKMAT_SEAT: StackmatSeatState = {
  status: 'off',
  deviceId: null,
  label: '',
  quality: {
    rms: 0,
    hasSignal: false,
    validFrames: 0,
    corruptFrames: 0,
    lastFrameAt: null,
    polarity: 'unknown',
    generation: 'unknown',
    lastReadingMs: null,
    lastStatus: null,
  },
  verified: false,
  problem: null,
  generation: 0,
}

export function useMatchInputs(options: UseMatchInputsOptions) {
  const [btState, setBtState] = useState<Record<Seat, MatchBluetoothSeatState>>({
    left: INITIAL_BT_SEAT,
    right: INITIAL_BT_SEAT,
  })
  const [stackmatState, setStackmatState] = useState<Record<Seat, StackmatSeatState>>({
    left: INITIAL_STACKMAT_SEAT,
    right: INITIAL_STACKMAT_SEAT,
  })
  const [audioDevices, setAudioDevices] = useState<AudioInputDeviceOption[]>([])
  const [audioPermissionError, setAudioPermissionError] = useState<string | null>(null)
  const [heldCodesSnapshot, setHeldCodesSnapshot] = useState<readonly string[]>([])

  const optionsRef = useRef(options)
  const heldCodesRef = useRef<Set<string>>(new Set())
  const btCoordinatorRef = useRef<MatchBluetoothCoordinator | null>(null)
  const stackmatManagerRef = useRef<StackmatAudioManager | null>(null)
  const keyboardGenRef = useRef<Record<Seat, number>>({ left: 1, right: 1 })

  useLayoutEffect(() => {
    optionsRef.current = options
  })

  const handleBluetoothDispatch = useCallback((event: MatchBluetoothDispatch) => {
    const { dispatch, liveRef } = optionsRef.current
    const live = liveRef.current
    if (!live || live.match.players[event.seat].inputKind !== 'gan') return
    switch (event.type) {
      case 'hands':
        dispatch({ type: 'external-hands', seat: event.seat, on: event.on, at: event.at, sourceGeneration: event.generation })
        return
      case 'ready':
        dispatch({ type: 'external-ready', seat: event.seat, at: event.at, sourceGeneration: event.generation })
        return
      case 'start':
        dispatch({ type: 'external-start', seat: event.seat, at: event.at, sourceGeneration: event.generation })
        return
      case 'stop':
        dispatch({ type: 'external-stop', seat: event.seat, rawMs: event.rawMs, at: event.at, sourceGeneration: event.generation })
        return
      case 'reset':
        dispatch({ type: 'external-reset', seat: event.seat, at: event.at, sourceGeneration: event.generation })
        return
      case 'connection':
        dispatch({ type: 'set-connection', seat: event.seat, connected: event.connected, at: event.at, sourceGeneration: event.generation })
    }
  }, [])

  const handleStackmatDispatch = useCallback((event: StackmatCaptureDispatch) => {
    const { dispatch, liveRef } = optionsRef.current
    const live = liveRef.current
    if (!live || live.match.players[event.seat].inputKind !== 'stackmat') return
    if (event.type === 'connection') {
      dispatch({ type: 'set-connection', seat: event.seat, connected: event.connected, at: event.at, sourceGeneration: event.generation })
      return
    }
    if (event.type === 'mirror') {
      dispatch({ type: 'set-connection', seat: event.seat, connected: false, at: performance.now(), sourceGeneration: event.generation })
      return
    }
    const inner = event.event
    switch (inner.type) {
      case 'hands':
        dispatch({ type: 'external-hands', seat: event.seat, on: inner.on, at: inner.at, sourceGeneration: event.generation })
        return
      case 'ready':
        dispatch({ type: 'external-ready', seat: event.seat, at: inner.at, sourceGeneration: event.generation })
        return
      case 'start':
        dispatch({ type: 'external-start', seat: event.seat, at: inner.at, sourceGeneration: event.generation })
        return
      case 'stop':
        dispatch({ type: 'external-stop', seat: event.seat, rawMs: inner.rawMs, at: inner.at, sourceGeneration: event.generation })
        return
      case 'reset':
        dispatch({ type: 'external-reset', seat: event.seat, at: inner.at, sourceGeneration: event.generation })
        return
      case 'signal-lost':
        dispatch({ type: 'set-connection', seat: event.seat, connected: false, at: inner.at, sourceGeneration: event.generation })
    }
  }, [])

  const getBtCoordinator = useCallback(() => {
    if (!btCoordinatorRef.current) {
      btCoordinatorRef.current = new MatchBluetoothCoordinator({
        onStateChange: setBtState,
        onEvent: handleBluetoothDispatch,
      })
    }
    return btCoordinatorRef.current
  }, [handleBluetoothDispatch])

  const getStackmatManager = useCallback(() => {
    if (!stackmatManagerRef.current) {
      stackmatManagerRef.current = new StackmatAudioManager({
        onStateChange: setStackmatState,
        onDispatch: handleStackmatDispatch,
      })
    }
    return stackmatManagerRef.current
  }, [handleStackmatDispatch])

  // Single match-wide listener for keyboard lanes + blur/visibility safety.
  useEffect(() => {
    if (!options.active) return

    const syncHeld = () => {
      setHeldCodesSnapshot([...heldCodesRef.current])
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const at = performance.now()
      const opts = optionsRef.current
      const live = opts.liveRef.current

      // Always keep text entry and dialogs completely untouched outside active timing.
      const isDialogOpen = Boolean(document.querySelector('dialog[open]'))
      if (isDialogOpen) return

      const code = event.code
      if (!opts.raceSurfaceActive) {
        if (!isTextEntryTarget(event.target) && opts.onKeyboardRehearsal && code) {
          if (!event.repeat) heldCodesRef.current.add(code)
          const startKeys = opts.startKeys
          const seat: Seat | null =
            code === startKeys.left ? 'left' : code === startKeys.right ? 'right' : null
          opts.onKeyboardRehearsal({ code, seat, kind: 'down', held: [...heldCodesRef.current] })
          syncHeld()
        }
        return
      }

      if (code === 'Escape' && !event.repeat && live && (live.phase === 'countdown' || live.phase === 'inspection' || live.phase === 'active')) {
        event.preventDefault()
        event.stopPropagation()
        opts.onEscapeInterrupt()
        return
      }

      // Allow typing in manual field only when no automatic lane is running.
      if (isTextEntryTarget(event.target)) {
        const autoRunning = live && SEATS.some((seat) =>
          live.match.players[seat].inputKind !== 'manual' && live.lanes[seat].phase === 'running',
        )
        if (!autoRunning) return
      }

      const effectiveStartKeys = live?.settings.startKeys ?? opts.startKeys
      const effectiveStopWithAnyKey = live?.settings.stopWithAnyKey ?? opts.stopWithAnyKey
      const seatInputs = live
        ? { left: live.match.players.left.inputKind, right: live.match.players.right.inputKind }
        : opts.seatInputs
      const seatRunning: Record<Seat, boolean> = live
        ? { left: live.lanes.left.phase === 'running', right: live.lanes.right.phase === 'running' }
        : { left: false, right: false }

      const routed = routeMultiplayerKeyEvent({
        event,
        type: 'keydown',
        heldCodes: heldCodesRef.current,
        startKeys: effectiveStartKeys,
        stopWithAnyKey: effectiveStopWithAnyKey,
        seatInputs,
        seatRunning,
      })

      if (code && !event.repeat) {
        heldCodesRef.current.add(code)
        syncHeld()
      }

      if (!routed) {
        // Prevent Space from accidentally triggering solo timer or focused UI during active race timing.
        if (code === 'Space' && live && (live.phase === 'countdown' || live.phase === 'inspection' || live.phase === 'active')) {
          event.preventDefault()
          event.stopPropagation()
        }
        return
      }

      if (event.cancelable) event.preventDefault()
      event.stopPropagation()

      const gen = live ? live.lanes[routed.seat].sourceGeneration : keyboardGenRef.current[routed.seat]
      opts.dispatch({
        type: 'keyboard-down',
        seat: routed.seat,
        code: routed.code,
        kind: routed.kind,
        at,
        sourceGeneration: gen,
      })
    }

    const onKeyUp = (event: KeyboardEvent) => {
      const at = performance.now()
      const opts = optionsRef.current
      const live = opts.liveRef.current
      const code = event.code
      if (code) {
        heldCodesRef.current.delete(code)
        syncHeld()
      }

      if (!opts.raceSurfaceActive) {
        if (!isTextEntryTarget(event.target) && opts.onKeyboardRehearsal && code) {
          const startKeys = opts.startKeys
          const seat: Seat | null =
            code === startKeys.left ? 'left' : code === startKeys.right ? 'right' : null
          opts.onKeyboardRehearsal({ code, seat, kind: 'up', held: [...heldCodesRef.current] })
        }
        return
      }

      const effectiveStartKeys = live?.settings.startKeys ?? opts.startKeys
      const effectiveStopWithAnyKey = live?.settings.stopWithAnyKey ?? opts.stopWithAnyKey
      const seatInputs = live
        ? { left: live.match.players.left.inputKind, right: live.match.players.right.inputKind }
        : opts.seatInputs

      const routed = routeMultiplayerKeyEvent({
        event,
        type: 'keyup',
        heldCodes: heldCodesRef.current,
        startKeys: effectiveStartKeys,
        stopWithAnyKey: effectiveStopWithAnyKey,
        seatInputs,
        seatRunning: { left: false, right: false },
      })
      if (!routed) return

      if (event.cancelable) event.preventDefault()
      event.stopPropagation()

      const gen = live ? live.lanes[routed.seat].sourceGeneration : keyboardGenRef.current[routed.seat]
      opts.dispatch({
        type: 'keyboard-up',
        seat: routed.seat,
        code: routed.code,
        at,
        sourceGeneration: gen,
      })

      // Update neutral state once all bound keys are released during scrambling.
      if (live?.phase === 'scrambling' && !heldCodesRef.current.has(routed.code)) {
        opts.dispatch({ type: 'set-neutral', seat: routed.seat, neutral: true })
      }
    }

    const handleLossOfFocus = () => {
      const at = performance.now()
      heldCodesRef.current.clear()
      syncHeld()
      optionsRef.current.dispatch({ type: 'window-blur', at })
    }

    const onVisibilityChange = () => {
      if (document.hidden) handleLossOfFocus()
    }

    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', handleLossOfFocus)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', handleLossOfFocus)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      heldCodesRef.current.clear()
    }
  }, [options.active])

  // Full cleanup of hardware connections and Web Locks on unmount.
  useEffect(() => () => {
    btCoordinatorRef.current?.dispose()
    btCoordinatorRef.current = null
    stackmatManagerRef.current?.dispose()
    stackmatManagerRef.current = null
  }, [])

  const connectBluetooth = useCallback((seat: Seat) => getBtCoordinator().connect(seat), [getBtCoordinator])
  const reconnectBluetooth = useCallback((seat: Seat) => getBtCoordinator().reconnect(seat), [getBtCoordinator])
  const disconnectBluetooth = useCallback((seat: Seat) => btCoordinatorRef.current?.disconnectSeat(seat), [])
  const adoptSoloBluetooth = useCallback((seat: Seat, device: BluetoothDevice) => getBtCoordinator().adoptSoloDevice(seat, device), [getBtCoordinator])
  const verifyBluetooth = useCallback((seat: Seat, verified: boolean) => btCoordinatorRef.current?.markVerified(seat, verified), [])

  const requestAudioPermission = useCallback(async () => {
    const result = await getStackmatManager().requestPermissionAndList()
    if (!result.ok) {
      setAudioPermissionError(result.problem)
      return result
    }
    setAudioPermissionError(null)
    setAudioDevices(result.devices)
    return result
  }, [getStackmatManager])

  const connectStackmat = useCallback((seat: Seat, deviceId: string) => getStackmatManager().connectSeat(seat, deviceId), [getStackmatManager])
  const disconnectStackmat = useCallback((seat: Seat) => stackmatManagerRef.current?.disconnectSeat(seat), [])
  const setStackmatIsolationCheck = useCallback((active: boolean) => stackmatManagerRef.current?.setIsolationCheck(active), [])
  const resetStackmatAttempts = useCallback(() => {
    stackmatManagerRef.current?.resetAttempt('left')
    stackmatManagerRef.current?.resetAttempt('right')
  }, [])

  const swapHardwareSeats = useCallback(() => {
    btCoordinatorRef.current?.swapSeats()
    stackmatManagerRef.current?.swapSeats()
    const leftGen = keyboardGenRef.current.left
    keyboardGenRef.current = { left: keyboardGenRef.current.right, right: leftGen }
  }, [])

  const getSeatConnectionSnapshot = useCallback((inputs: Record<Seat, MatchInputKind>) => {
    const connected: Record<Seat, boolean> = { left: true, right: true }
    const generations: Record<Seat, number> = { left: 1, right: 1 }
    for (const seat of SEATS) {
      if (inputs[seat] === 'gan') {
        connected[seat] = btState[seat].status === 'connected'
        generations[seat] = Math.max(1, btState[seat].generation)
      } else if (inputs[seat] === 'stackmat') {
        connected[seat] = stackmatState[seat].status === 'connected'
        generations[seat] = Math.max(1, stackmatState[seat].generation)
      } else if (inputs[seat] === 'keyboard') {
        connected[seat] = true
        generations[seat] = keyboardGenRef.current[seat]
      }
    }
    return { connected, generations }
  }, [btState, stackmatState])

  return {
    btState,
    stackmatState,
    audioDevices,
    audioPermissionError,
    heldCodes: heldCodesSnapshot,
    connectBluetooth,
    reconnectBluetooth,
    disconnectBluetooth,
    adoptSoloBluetooth,
    verifyBluetooth,
    requestAudioPermission,
    connectStackmat,
    disconnectStackmat,
    setStackmatIsolationCheck,
    resetStackmatAttempts,
    swapHardwareSeats,
    getSeatConnectionSnapshot,
  }
}
