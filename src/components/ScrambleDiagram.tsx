import { Alert, Button } from '@/components/ui/elements'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  activeCubeColors,
  applyCubeFaceColors,
  applyFtoFaceColors,
  subscribeCubeColors,
  type PuzzleGeometryColors,
} from '../lib/cubeColors'
import { cubeNetForScramble } from '../lib/cubeNet'
import { ftoNetForScramble } from '../lib/ftoNet'
import { resolveScrambleDiagram, solveTwistySlot, type TwistySlot } from '../lib/scrambleDiagram'
import type { DrawScrambleMode } from '../hooks/useDrawScrambleMode'
import type { PuzzleEvent } from '../types'
import { FtoScrambleNet } from './FtoScrambleNet'
import { ArrowLeftIcon, ArrowRightIcon } from './Icons'
import { ScrambleNet } from './ScrambleNet'

interface TwistyPlayerElement extends HTMLElement {
  pause?: () => void
  experimentalModel?: {
    twistySceneModel: {
      orbitCoordinatesRequest: { set: (value: 'auto') => void }
    }
  }
}

interface TwistyRuntime {
  host: HTMLDivElement | null
  player: TwistyPlayerElement | null
  /** The colours the player's current scene was built with. */
  colors: Readonly<Record<string, string>>
}

// cubing.js allocates dedicated WebGL renderers for only the first two 3D
// vantages and then copies a shared renderer into a 2D canvas. Its inner scene
// wrappers also add another vantage whenever the player is disconnected and
// reconnected. Keep one player per slot connected to a persistent offscreen host
// for the lifetime of the app, and only move/hide that host's fixed overlay.
const runtimes = new WeakMap<TwistySlot, TwistyRuntime>()

/** A colour picker reports every step of a drag; the scene is rebuilt after the last one. */
const RECOLOR_DELAY_MS = 250

function getRuntime(slot: TwistySlot): TwistyRuntime {
  let runtime = runtimes.get(slot)
  if (!runtime) {
    runtime = { host: null, player: null, colors: activeCubeColors() }
    runtimes.set(slot, runtime)
  }
  return runtime
}

function ensureHost(slot: TwistySlot): HTMLDivElement {
  const runtime = getRuntime(slot)
  if (runtime.host) return runtime.host
  const host = document.createElement('div')
  host.className = slot.hostClassName
  host.setAttribute('aria-hidden', 'true')
  if (slot.solveMenuPortal) host.setAttribute('data-solve-menu-portal', 'true')
  document.body.appendChild(host)
  runtime.host = host
  return host
}

function positionHost(host: HTMLDivElement, target: HTMLElement, slot: TwistySlot) {
  const rect = target.getBoundingClientRect()
  host.style.left = `${rect.left}px`
  host.style.top = `${rect.top}px`
  host.style.width = `${rect.width}px`
  host.style.height = `${rect.height}px`

  if (!slot.clipToContainer) return
  const clipContainer = target.closest('.solve-menu, dialog[open]')
  if (!clipContainer) {
    host.style.visibility = ''
    host.style.clipPath = ''
    return
  }
  const clip = clipContainer.getBoundingClientRect()
  const top = Math.max(0, clip.top - rect.top)
  const right = Math.max(0, rect.right - clip.right)
  const bottom = Math.max(0, rect.bottom - clip.bottom)
  const left = Math.max(0, clip.left - rect.left)
  if (rect.width <= 0 || rect.height <= 0 || top + bottom >= rect.height || left + right >= rect.width) {
    host.style.visibility = 'hidden'
  } else {
    host.style.visibility = ''
    host.style.clipPath =
      top || right || bottom || left ? `inset(${top}px ${right}px ${bottom}px ${left}px)` : ''
  }
}

function hidePopoverSafe(host: HTMLDivElement) {
  try {
    if (typeof host.hidePopover === 'function' && host.matches(':popover-open')) {
      host.hidePopover()
    }
  } catch {
    // ignore unsupported pseudo-class or detached popover errors
  }
}

function showHost(host: HTMLDivElement, slot: TwistySlot, inDialog: boolean) {
  if (slot.topLayerInDialog && inDialog && typeof host.showPopover === 'function') {
    host.setAttribute('popover', 'manual')
    host.style.display = 'block'
    try {
      if (!host.matches(':popover-open')) host.showPopover()
    } catch {
      // ignore unsupported pseudo-class or top-layer errors
    }
  } else {
    if (slot.topLayerInDialog) {
      hidePopoverSafe(host)
      host.removeAttribute('popover')
    }
    host.style.display = 'block'
  }
}

function hideHost(host: HTMLDivElement, slot: TwistySlot) {
  if (slot.topLayerInDialog) {
    hidePopoverSafe(host)
    host.removeAttribute('popover')
  }
  host.style.display = 'none'
  host.style.visibility = ''
  host.style.clipPath = ''
  host.classList.remove('is-rotatable')
}

function applyTwistyRotate(runtime: TwistyRuntime, enabled: boolean) {
  const { host, player } = runtime
  if (host) host.classList.toggle('is-rotatable', enabled)
  if (!player) return
  player.setAttribute('experimental-drag-input', enabled ? 'auto' : 'none')
  player.setAttribute('experimental-move-press-input', 'none')
  if (!enabled) player.experimentalModel?.twistySceneModel.orbitCoordinatesRequest.set('auto')
}

export function TwistyCube({
  slot,
  scramble,
  puzzle,
  applyColors,
  rotate,
  onActivate,
}: {
  slot: TwistySlot
  scramble: string
  puzzle: string
  /** Recolours the shared geometry to match the 2D net; `null` keeps cubing.js' palette. */
  applyColors: ((geometry: PuzzleGeometryColors) => void) | null
  rotate: boolean
  onActivate?: () => void
}) {
  const targetRef = useRef<HTMLDivElement | null>(null)
  const scrambleRef = useRef(scramble)
  const rotateRef = useRef(rotate)
  const colors = useSyncExternalStore(subscribeCubeColors, activeCubeColors)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => { scrambleRef.current = scramble }, [scramble])
  useEffect(() => { rotateRef.current = rotate }, [rotate])

  useLayoutEffect(() => {
    const target = targetRef.current
    const host = getRuntime(slot).host
    if (!target || !host) return

    const update = () => positionHost(host, target, slot)
    update()
    const frameId = slot.solveMenuPortal ? requestAnimationFrame(update) : null
    const observer =
      typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null
    observer?.observe(target)
    if (slot.observeCsTimerSideColumn) {
      // Resizing Times can move a left-anchored 3D diagram without resizing it.
      const times = target.closest('.workspace.is-cstimer')?.querySelector('.side-column')
      if (times) observer?.observe(times)
    }
    const solveMenu = slot.solveMenuPortal ? target.closest('.solve-menu') : null
    const styleObserver =
      solveMenu && typeof MutationObserver === 'function'
        ? new MutationObserver(update)
        : null
    if (solveMenu && styleObserver) {
      styleObserver.observe(solveMenu, { attributes: true, attributeFilter: ['style'] })
    }
    const dialog = slot.topLayerInDialog ? target.closest('dialog[open]') : null
    if (dialog) dialog.addEventListener('animationend', update)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      if (frameId !== null) cancelAnimationFrame(frameId)
      observer?.disconnect()
      styleObserver?.disconnect()
      if (dialog) dialog.removeEventListener('animationend', update)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  })

  useEffect(() => {
    let cancelled = false
    const target = targetRef.current
    if (!target) return
    const runtime = getRuntime(slot)
    const host = ensureHost(slot)
    const inDialog = Boolean(slot.topLayerInDialog && target.closest('dialog[open]'))
    positionHost(host, target, slot)
    const player = runtime.player
    const samePuzzle = player?.getAttribute('puzzle') === puzzle
    if (player && samePuzzle) {
      player.setAttribute('alg', scrambleRef.current)
      showHost(host, slot, inDialog)
      // oxlint-disable-next-line react/set-state-in-effect
      setStatus('ready')
    } else {
      hideHost(host, slot)
      // oxlint-disable-next-line react/set-state-in-effect
      setStatus('loading')
    }

    void (async () => {
      try {
        const { puzzles } = await import('cubing/puzzles')
        const loader = puzzles[puzzle]
        const geometry = await loader?.pg?.()
        if (geometry && applyColors) {
          applyColors(geometry as unknown as PuzzleGeometryColors)
          const typed = geometry as unknown as PuzzleGeometryColors & {
            get3d?: (...args: unknown[]) => unknown
            __cubeColorsWrapped?: boolean
          }
          if (typeof typed.get3d === 'function' && !typed.__cubeColorsWrapped) {
            const originalGet3d = typed.get3d.bind(typed)
            typed.get3d = (...args: unknown[]) => {
              applyColors(typed)
              return originalGet3d(...args)
            }
            typed.__cubeColorsWrapped = true
          }
          if (loader && typeof loader.pg === 'function') {
            const loaderTyped = loader as { pg: () => Promise<unknown>; __cubeColorsWrapped?: boolean }
            if (!loaderTyped.__cubeColorsWrapped) {
              const originalPg = loaderTyped.pg.bind(loader)
              loaderTyped.pg = async () => {
                const g = await originalPg()
                applyColors(g as unknown as PuzzleGeometryColors)
                return g
              }
              loaderTyped.__cubeColorsWrapped = true
            }
          }
        }
        if (cancelled) return
        let nextPlayer = runtime.player
        if (!nextPlayer) {
          await import('cubing/twisty')
          if (cancelled) return
          nextPlayer = document.createElement('twisty-player') as TwistyPlayerElement
          nextPlayer.setAttribute('data-testid', slot.playerTestId)
          nextPlayer.setAttribute('visualization', 'PG3D')
          nextPlayer.setAttribute('background', 'none')
          nextPlayer.setAttribute('control-panel', 'none')
          nextPlayer.setAttribute('experimental-drag-input', rotateRef.current ? 'auto' : 'none')
          nextPlayer.setAttribute('experimental-move-press-input', 'none')
          nextPlayer.style.display = 'grid'
          nextPlayer.style.width = '100%'
          nextPlayer.style.height = '100%'
          host.replaceChildren(nextPlayer)
          runtime.player = nextPlayer
        }
        if (applyColors && samePuzzle && runtime.colors !== colors) {
          await new Promise((resolve) => setTimeout(resolve, RECOLOR_DELAY_MS))
          if (cancelled) return
          // The player keeps its scene for the same puzzle, so switch away and back.
          hideHost(host, slot)
          nextPlayer.setAttribute('puzzle', puzzle === '2x2x2' ? '3x3x3' : '2x2x2')
          await new Promise((resolve) => setTimeout(resolve, RECOLOR_DELAY_MS))
          if (cancelled) return
        }
        runtime.colors = colors
        nextPlayer.setAttribute('puzzle', puzzle)
        nextPlayer.setAttribute('alg', scrambleRef.current)
        applyTwistyRotate(runtime, rotateRef.current)
        const currentTarget = targetRef.current
        if (currentTarget) {
          positionHost(host, currentTarget, slot)
          showHost(host, slot, Boolean(slot.topLayerInDialog && currentTarget.closest('dialog[open]')))
        }
        if (!cancelled) setStatus('ready')
      } catch {
        if (!cancelled) setStatus('error')
      }
    })()

    return () => {
      cancelled = true
      hideHost(host, slot)
    }
  }, [slot, puzzle, applyColors, colors])

  useEffect(() => {
    const player = getRuntime(slot).player
    if (player) player.setAttribute('alg', scramble)
  }, [slot, scramble])

  useEffect(() => {
    applyTwistyRotate(getRuntime(slot), rotate)
  }, [slot, rotate, status])

  useEffect(() => {
    const host = getRuntime(slot).host
    if (!host || !rotate || !onActivate) return
    const activate = () => onActivate()
    host.addEventListener('pointerdown', activate)
    return () => host.removeEventListener('pointerdown', activate)
  }, [slot, rotate, onActivate, status])

  return (
    <div className="scramble-draw-3d">
      <div className="scramble-draw-3d-host" ref={targetRef} />
      {status !== 'ready' ? (
        <p className="scramble-draw-status" role={status === 'error' ? 'alert' : 'status'}>
          {status === 'error' ? '3D diagram unavailable' : 'Loading 3D diagram…'}
        </p>
      ) : null}
    </div>
  )
}

export function ScrambleDiagram({
  event,
  scramble,
  mode,
  rotate3d = false,
  onLayoutChange,
}: {
  event: PuzzleEvent
  scramble: string
  mode: DrawScrambleMode
  rotate3d?: boolean
  onLayoutChange?: () => void
}) {
  const [pickedCube, setPickedCube] = useState<{ scramble: string; index: number }>({
    scramble,
    index: 0,
  })
  const requestedIndex = pickedCube.scramble === scramble ? pickedCube.index : 0
  const { customEvent, cubes, cubeIndex, leg, label, size, puzzle, isFto, hasNet, drawnScramble } =
    useMemo(
      () => resolveScrambleDiagram(event, scramble, requestedIndex),
      [event, scramble, requestedIndex],
    )
  const net = useMemo(
    () => (mode === 'net' && drawnScramble && size ? cubeNetForScramble(drawnScramble, size) : null),
    [mode, drawnScramble, size],
  )
  const ftoNet = useMemo(
    () => (mode === 'net' && scramble && isFto ? ftoNetForScramble(scramble) : null),
    [mode, scramble, isFto],
  )

  useLayoutEffect(() => {
    onLayoutChange?.()
  }, [onLayoutChange, mode, scramble, cubeIndex])

  return (
    <div
      className="solve-scramble-diagram"
      data-testid="solve-scramble-diagram"
      data-mode={mode}
    >
      {cubes && cubes.length > 1 ? (
        <div className="tool-cube-picker" role="group" aria-label="Cube to draw">
          <Button
            type="button"
            disabled={cubeIndex === 0}
            aria-label="Previous cube"
            title="Previous cube"
            onClick={() => setPickedCube({ scramble, index: cubeIndex - 1 })}
          >
            <ArrowLeftIcon size={13} />
          </Button>
          <span aria-live="polite">
            {leg ? label : 'Cube'} {cubeIndex + 1} of {cubes.length}
          </span>
          <Button
            type="button"
            disabled={cubeIndex === cubes.length - 1}
            aria-label="Next cube"
            title="Next cube"
            onClick={() => setPickedCube({ scramble, index: cubeIndex + 1 })}
          >
            <ArrowRightIcon size={13} />
          </Button>
        </div>
      ) : null}
      {customEvent || !scramble.trim() ? (
        <p className="scramble-draw-status" role="status" data-testid="solve-scramble-unavailable">
          Scramble visualization is not available for {label}.
        </p>
      ) : mode === 'net' && !hasNet ? (
        <p className="scramble-draw-status" role="status" data-testid="solve-scramble-unavailable">
          2D net is not available for {label}.
          {puzzle ? ' Switch Draw Scramble to 3D in Settings to see this puzzle.' : ''}
        </p>
      ) : mode === 'net' ? (
        net ? (
          <ScrambleNet net={net} />
        ) : ftoNet ? (
          <FtoScrambleNet net={ftoNet} />
        ) : (
          <Alert className="scramble-draw-status" role="alert">
            This scramble cannot be drawn.
          </Alert>
        )
      ) : !puzzle ? (
        <p className="scramble-draw-status" role="status" data-testid="solve-scramble-unavailable">
          3D diagram unavailable for {label}.
          {hasNet ? ' Switch Draw Scramble to 2D net in Settings.' : ''}
        </p>
      ) : (
        <TwistyCube
          slot={solveTwistySlot}
          scramble={drawnScramble ?? ''}
          puzzle={puzzle}
          applyColors={isFto ? applyFtoFaceColors : size !== null ? applyCubeFaceColors : null}
          rotate={rotate3d}
        />
      )}
    </div>
  )
}
