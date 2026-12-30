import { useEffect, useRef, useState } from 'react'
import type { KPattern } from 'cubing/kpuzzle'
import { getEventDefinition } from '../lib/events'
import { VIRTUAL_CUBE_HELP, virtualCubeMove } from '../lib/virtualCube'
import type { PuzzleEvent } from '../types'
import type { TimerState } from '../timer/machine'
import './virtual-cube.css'

interface TwistyPlayerElement extends HTMLElement {
  experimentalAddMove?: (move: string) => void
  experimentalModel?: {
    currentPattern: {
      addFreshListener: (listener: (pattern: KPattern) => void) => void
      removeListener?: (listener: (pattern: KPattern) => void) => void
    }
  }
}

interface Props {
  event: PuzzleEvent
  scramble: string
  state: TimerState
  disabled: boolean
  inspectionEnabled: boolean
  onMoveStart: (at: number) => void
  onSolved: (at: number, rawMs: number) => void
}

function isSolved(pattern: KPattern): boolean {
  return pattern.experimentalIsSolved({
    ignorePuzzleOrientation: true,
    ignoreCenterOrientation: true,
  })
}

export function VirtualCube({
  event,
  scramble,
  state,
  disabled,
  inspectionEnabled,
  onMoveStart,
  onSolved,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const playerRef = useRef<TwistyPlayerElement | null>(null)
  const startedAtRef = useRef<number | null>(null)
  const scrambledPatternRef = useRef<KPattern | null>(null)
  const scrambleReadyRef = useRef(false)
  const puzzleId = getEventDefinition(event)?.puzzleId ?? ''
  const [status, setStatus] = useState<'loading' | 'ready' | 'unavailable' | 'error'>(puzzleId ? 'loading' : 'unavailable')

  useEffect(() => {
    let cancelled = false
    const host = hostRef.current
    if (!host) return
    if (!puzzleId) return
    scrambledPatternRef.current = null
    scrambleReadyRef.current = false
    void (async () => {
      try {
        const [{ puzzles }] = await Promise.all([
          import('cubing/puzzles'),
          import('cubing/twisty'),
        ])
        if (cancelled) return
        const loader = puzzles[puzzleId]
        if (!loader) {
          setStatus('unavailable')
          return
        }
        const kpuzzle = await loader.kpuzzle()
        if (cancelled) return
        scrambledPatternRef.current = scramble
          ? kpuzzle.defaultPattern().applyAlg(scramble)
          : kpuzzle.defaultPattern()
        const player = document.createElement('twisty-player') as TwistyPlayerElement
        player.setAttribute('puzzle', puzzleId)
        player.setAttribute('visualization', 'PG3D')
        player.setAttribute('background', 'none')
        player.setAttribute('control-panel', 'none')
        player.setAttribute('experimental-drag-input', 'auto')
        player.setAttribute('experimental-move-press-input', 'auto')
        player.setAttribute('alg', scramble)
        player.setAttribute('data-testid', 'virtual-cube-player')
        player.style.width = '100%'
        player.style.height = '100%'
        host.replaceChildren(player)
        playerRef.current = player
        setStatus('ready')
      } catch {
        if (!cancelled) setStatus('error')
      }
    })()
    return () => {
      cancelled = true
      playerRef.current = null
      host.replaceChildren()
    }
  }, [puzzleId, scramble])

  useEffect(() => {
    startedAtRef.current = state.status === 'running' ? state.startedAt : null
  }, [state])

  useEffect(() => {
    const player = playerRef.current
    if (!player || status !== 'ready') return

    const onPattern = (pattern: KPattern) => {
      if (disabled) return
      const scrambled = scrambledPatternRef.current
      // Applying the scramble changes the pattern. That is not a solve turn.
      if (!scrambled) return
      if (!scrambleReadyRef.current) {
        if (pattern.isIdentical(scrambled)) scrambleReadyRef.current = true
        return
      }
      if (pattern.isIdentical(scrambled)) return
      if (inspectionEnabled && state.status === 'idle') return
      const at = performance.now()
      if (state.status !== 'running') {
        startedAtRef.current = at
        onMoveStart(at)
      }
      if (isSolved(pattern)) {
        const started = startedAtRef.current ?? at
        onSolved(at, Math.max(1, at - started))
      }
    }

    let attached = false
    const attach = () => {
      if (attached || !player.experimentalModel) return
      player.experimentalModel.currentPattern.addFreshListener(onPattern)
      attached = true
    }
    attach()
    const retry = window.setTimeout(attach, 250)

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]')) return
      const move = virtualCubeMove(event.code, event.shiftKey)
      if (!move) return
      event.preventDefault()
      player.experimentalAddMove?.(move)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(retry)
      player.experimentalModel?.currentPattern.removeListener?.(onPattern)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [disabled, inspectionEnabled, onMoveStart, onSolved, scramble, state.status, status])

  return (
    <div className="virtual-cube" data-testid="virtual-cube" data-scramble={scramble}>
      <div className="virtual-cube-stage" ref={hostRef} />
      {status === 'loading' ? <p className="virtual-cube-note">Loading virtual cube…</p> : null}
      {status === 'unavailable' ? <p className="virtual-cube-note">This puzzle has no virtual cube.</p> : null}
      {status === 'error' ? <p className="virtual-cube-note">The virtual cube could not load.</p> : null}
      {status === 'ready' ? <p className="virtual-cube-help">{VIRTUAL_CUBE_HELP}</p> : null}
    </div>
  )
}
