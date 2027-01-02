import { Toggle } from '@/components/ui/controls'
import { Alert, Button } from '@/components/ui/elements'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
  type CSSProperties,
} from 'react'
import { createPortal } from 'react-dom'
import { applyCubeFaceColors, applyFtoFaceColors } from '../lib/cubeColors'
import { cubeNetForScramble } from '../lib/cubeNet'
import { ftoNetForScramble } from '../lib/ftoNet'
import { isBlindfoldedEvent } from '../lib/events'
import { resolveScrambleDiagram, toolTwistySlot } from '../lib/scrambleDiagram'
import {
  clampToolPanelLayout,
  isCompactTool,
  resizeToolPanelLayout,
  toolPanelMinimum,
  type StageSize,
  type ToolPanelLayout,
} from '../lib/toolPanelLayout'
import type { ScrambleSeedController } from '../hooks/useScrambleSeed'
import type { DrawScrambleMode } from '../hooks/useDrawScrambleMode'
import {
  hasChosenDrawScrambleMode,
  markDrawScrambleModeChosen,
} from '../hooks/useDrawScrambleMode'
import { limitToolPanelResize, nearestFreeLayout } from '../lib/toolPanelArrangement'
import { TOOL_PANEL_LAYOUT_STORAGE_KEY, useToolPanelLayout } from '../hooks/useToolPanelLayout'
import { toolLabel, toolOptionsFor, toolPanelKey, type CurrentTool } from '../lib/tools'
import type { BlindSetup, Penalty, Session, Solve, TimeTrendCutoff, TimeTrendScale } from '../types'
import type { PuzzleEvent } from '../types'
import { FtoScrambleNet } from './FtoScrambleNet'
import { ArrowLeftIcon, ArrowRightIcon, CloseIcon } from './Icons'
import { TwistyCube } from './ScrambleDiagram'
import { ScrambleNet } from './ScrambleNet'
import { DEFAULT_AVERAGE_TRIMMING } from '../lib/averageTrimming'
import type { AverageTrimming } from '../types'
import { TimeTrend } from './TimeTrend'
import { ConfirmTimeTool } from './ConfirmTimeTool'
import { HeatMapTool } from './HeatMapTool'
import { CommentTool, TagTool } from './LatestSolveTools'
import {
  DailyStatsTool,
  DistributionTool,
  StatisticsTool,
} from './SessionTools'
import { AlgHelperTool } from './AlgHelperTool'
import { MetronomeTool } from './MetronomeTool'
import { ScrambleSheetTool } from './ScrambleSheetTool'
import { CrossSolverTool } from './CrossSolverTool'
import { LetterPairsTool } from './blind/LetterPairsTool'
import { MemoCheckTool } from './blind/MemoCheckTool'
import { TodayCard, type TodayProps } from './practice/TodayCard'
import { SeededScramblesTool } from './SeededScramblesTool'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ChevronUpIcon } from 'lucide-react'

/** Where a panel is among the other open ones. */
export interface ToolPanelPlace {
  /** `null` while there is no room for the panel, which stays open unseen. */
  layout: ToolPanelLayout | null
  /** The panels this one stops at. */
  others: readonly ToolPanelLayout[]
  /** Its height in the stack while panels may overlap. */
  layer?: number
  onMove: (layout: ToolPanelLayout) => void
}

interface Props {
  slot?: number
  /** Without it the panel keeps its own place, as in Training. */
  place?: ToolPanelPlace
  inFront?: boolean
  onActivate?: () => void
  onClose?: () => void
  openTools?: readonly CurrentTool[]
  /** Shared floating frame used by Training; regular tools retain their defaults. */
  panelId?: string
  title?: string
  children?: ReactNode
  defaultSide?: 'left' | 'right'
  minimized?: boolean
  onToggleMinimized?: () => void
  scramble: string | null
  event: PuzzleEvent
  cubeSize?: number
  /** Shared seed controls, and the displayed scramble's place in the seed. */
  seed?: ScrambleSeedController
  seedNumber?: number | null
  mode: DrawScrambleMode
  onSelectMode?: (mode: DrawScrambleMode) => void
  /** When on, dragging the 3D drawing orbits the camera. */
  rotate3d?: boolean
  activeTool: CurrentTool
  onSelectTool: (tool: CurrentTool) => void
  sessions?: readonly Session[]
  activeSessionId?: string
  solves?: readonly Solve[]
  timerActive?: boolean
  trimming?: AverageTrimming
  timeTrendScale?: TimeTrendScale
  timeTrendCutoff?: TimeTrendCutoff
  onSetPenalty?: (id: string, penalty: Penalty) => void
  onSetComment?: (id: string, comment: string) => boolean | Promise<boolean>
  onSetAlgHelper?: (sessionId: string, text: string) => void
  onNotify?: (message: string) => void
  today?: TodayProps
  /** Add Comment's text box, focused when typing starts elsewhere. */
  commentRef?: RefObject<HTMLTextAreaElement | null>
  /** Lettering and buffers of the blindfolded tools; `null` until chosen. */
  blindSetup?: BlindSetup | null
  onBlindSetup?: (setup: BlindSetup) => void
  onOpenBlindSetup?: () => void
}

const ignore = () => {}

type InteractionMode = 'drag' | 'resize'

interface InteractionState {
  pointerId: number
  mode: InteractionMode
  startX: number
  startY: number
  origin: ToolPanelLayout
  latest: ToolPanelLayout
  stage: StageSize
  scale: number
}

export function ToolPanel({
  slot = 0, place, inFront, onActivate, onClose, openTools = [],
  scramble, event, cubeSize, seed, seedNumber = null, mode, onSelectMode, rotate3d = false, activeTool, onSelectTool,
  sessions = [], activeSessionId = '', solves = [], timerActive = false, trimming = DEFAULT_AVERAGE_TRIMMING,
  timeTrendScale = 'full', timeTrendCutoff = 'balanced', onSetPenalty, onSetComment, onSetAlgHelper, onNotify,
  commentRef, today,
  blindSetup = null, onBlindSetup = ignore, onOpenBlindSetup,
  panelId, title, children, defaultSide = 'right', minimized = false, onToggleMinimized,
}: Props) {
  const toolOptions = toolOptionsFor(isBlindfoldedEvent(event))
  const [menuOpen, setMenuOpen] = useState(false)
  const [alignMenuLeft, setAlignMenuLeft] = useState(false)
  const [modePromptOpen, setModePromptOpen] = useState(
    () => Boolean(onSelectMode) && !hasChosenDrawScrambleMode(),
  )
  const [promptMode, setPromptMode] = useState<DrawScrambleMode>(mode)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const panelRef = useRef<HTMLElement | null>(null)
  const ghostRef = useRef<HTMLDivElement | null>(null)
  const interactionRef = useRef<InteractionState | null>(null)
  const { layout, setLayout, persist } = useToolPanelLayout(
    panelId ? `cubelab:${panelId}:layout:v1` : toolPanelKey(TOOL_PANEL_LAYOUT_STORAGE_KEY, slot),
  )
  const [stageBounds, setStageBounds] = useState<StageSize | null>(null)
  const [dragLayout, setDragLayout] = useState<ToolPanelLayout | null>(null)
  const [interaction, setInteraction] = useState<InteractionMode | null>(null)
  const [ghostPortalContainer, setGhostPortalContainer] = useState<HTMLElement | null>(null)
  const minimum = toolPanelMinimum(panelId ? 'drawScramble' : activeTool)
  const freezeResizePreview = !children &&
    activeTool === 'drawScramble' &&
    mode === '3d'

  const stageSize = useCallback((): StageSize | null => {
    const stage = panelRef.current?.parentElement
    if (!stage) return null
    const width = stage.clientWidth
    const height = stage.clientHeight
    if (width <= 0 || height <= 0) return null
    return { width, height }
  }, [])

  const cancelInteraction = useCallback(() => {
    if (!interactionRef.current) return
    interactionRef.current = null
    setInteraction(null)
    setDragLayout(null)
    const ghost = ghostRef.current
    if (ghost) ghost.style.display = 'none'
  }, [])

  useLayoutEffect(() => {
    const stage = panelRef.current?.parentElement
    if (!stage) return
    setGhostPortalContainer(stage)
    const measure = () => {
      const size = stageSize()
      if (!size) return
      const previous = interactionRef.current?.stage
      if (previous && (previous.width !== size.width || previous.height !== size.height ||
        getComputedStyle(panelRef.current!).position !== 'absolute')) cancelInteraction()
      setStageBounds(current => current?.width === size.width && current.height === size.height ? current : size)
    }
    measure()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    observer?.observe(stage)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [cancelInteraction, stageSize])

  // A constrained viewport projects the preferred layout without replacing it.
  // The panel may cover the timer, but another tool panel only if `place` allows it.
  const waiting = place?.layout === null
  const projected = place ? place.layout : layout && stageBounds
    ? clampToolPanelLayout(layout, stageBounds, minimum)
    : layout
  const renderedLayout = dragLayout ?? projected
  // Follow the panel during a drag, but use its starting position throughout
  // a resize so the handle never jumps away from the captured pointer.
  const handleLayout = interaction === 'resize' ? projected : renderedLayout
  const onLeft = handleLayout && stageBounds
    ? handleLayout.x + handleLayout.width / 2 < stageBounds.width / 2
    : slot % 2 === 1
  const resizeEdge = !panelId && onLeft ? 'right' : 'left'

  const beginInteraction = useCallback(
    (mode: InteractionMode) => (event: ReactPointerEvent<HTMLElement>) => {
      if (interactionRef.current || minimized) return
      if (event.pointerType === 'mouse' && event.button !== 0) return
      if (mode === 'drag') {
        if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea')) {
          return
        }
      }
      const panel = panelRef.current
      const stage = panel?.parentElement
      const size = stageSize()
      if (!panel || !stage || !size || (panelId && getComputedStyle(panel).position !== 'absolute')) return

      event.preventDefault()
      setMenuOpen(false)

      const scale = stage.getBoundingClientRect().width / stage.offsetWidth || 1
      const origin = renderedLayout ?? {
        x: panel.offsetLeft,
        y: panel.offsetTop,
        width: panel.offsetWidth || minimum.width,
        height: panel.offsetHeight || minimum.height,
      }
      const start = clampToolPanelLayout(origin, size, minimum)

      try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* noop */ }

      if (mode === 'resize') {
        const ghost = ghostRef.current
        if (ghost) {
          if (freezeResizePreview) {
            ghost.style.display = 'block'
            ghost.style.left = `${start.x}px`
            ghost.style.top = `${start.y}px`
            ghost.style.width = `${start.width}px`
            ghost.style.height = `${start.height}px`
          } else {
            ghost.style.display = 'none'
          }
        }
      }

      interactionRef.current = {
        pointerId: event.pointerId,
        mode,
        startX: event.clientX,
        startY: event.clientY,
        origin: start,
        latest: start,
        stage: size,
        scale,
      }
      setInteraction(mode)
    },
    [freezeResizePreview, minimized, minimum, panelId, renderedLayout, stageSize],
  )

  const moveInteraction = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = interactionRef.current
      if (!state || state.pointerId !== event.pointerId) return
      event.preventDefault()

      const dx = (event.clientX - state.startX) / state.scale
      const dy = (event.clientY - state.startY) / state.scale

      if (state.mode === 'drag') {
        const wanted = clampToolPanelLayout(
          { ...state.origin, x: state.origin.x + dx, y: state.origin.y + dy },
          state.stage,
          minimum,
        )
        const next = place ? nearestFreeLayout(wanted, place.others, state.stage) ?? state.latest : wanted
        state.latest = next
        setDragLayout(next)
      } else {
        const wanted = resizeToolPanelLayout(
          state.origin,
          state.origin.width + (resizeEdge === 'right' ? dx : -dx),
          state.origin.height - dy,
          state.stage,
          minimum,
          resizeEdge,
        )
        const next = place ? limitToolPanelResize(wanted, place.others, minimum, resizeEdge) ?? state.latest : wanted
        state.latest = next
        if (!freezeResizePreview) {
          // Reflow the active tool continuously. The 3D Draw Scramble keeps
          // its renderer frozen until the gesture ends to avoid recreating the
          // cubing.js graphic surface mid-resize.
          setDragLayout(next)
        }
        const ghost = ghostRef.current
        if (ghost && freezeResizePreview) {
          ghost.style.left = `${next.x}px`
          ghost.style.top = `${next.y}px`
          ghost.style.width = `${next.width}px`
          ghost.style.height = `${next.height}px`
        }
      }
    },
    [freezeResizePreview, minimum, place, resizeEdge],
  )

  const endInteraction = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const state = interactionRef.current
      if (!state || state.pointerId !== event.pointerId) return
      cancelInteraction()
      try { event.currentTarget.releasePointerCapture(event.pointerId) } catch { /* noop */ }
      const finalLayout = state.latest
      if (finalLayout.x !== state.origin.x || finalLayout.y !== state.origin.y ||
        finalLayout.width !== state.origin.width || finalLayout.height !== state.origin.height) {
        if (place) {
          place.onMove(finalLayout)
          return
        }
        setLayout(finalLayout)
        persist(finalLayout)
      }
    },
    [cancelInteraction, persist, place, setLayout],
  )

  const cancelPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (interactionRef.current?.pointerId === event.pointerId) cancelInteraction()
  }

  useEffect(() => {
    const handler = () => {
      if (interactionRef.current) cancelInteraction()
    }
    window.addEventListener('blur', handler)
    return () => window.removeEventListener('blur', handler)
  }, [cancelInteraction])

  const [pickedCube, setPickedCube] = useState<{ scramble: string | null; index: number }>({ scramble: null, index: 0 })
  const requestedIndex = pickedCube.scramble === scramble ? pickedCube.index : 0
  // A multi-cube scramble is drawn one cube at a time, starting at the first
  // cube of every new scramble.
  const { definition, customEvent, cubes, cubeIndex, leg, label, variable, size, puzzle, isFto, hasNet, drawnScramble } =
    useMemo(
      () => resolveScrambleDiagram(event, scramble, requestedIndex),
      [event, scramble, requestedIndex],
    )
  const net = useMemo(
    () =>
      activeTool === 'drawScramble' && mode === 'net' && drawnScramble && size
        ? cubeNetForScramble(drawnScramble, size)
        : null,
    [activeTool, mode, drawnScramble, size],
  )
  const ftoNet = useMemo(
    () =>
      activeTool === 'drawScramble' && mode === 'net' && scramble && isFto
        ? ftoNetForScramble(scramble)
        : null,
    [activeTool, mode, scramble, isFto],
  )

  const chooseDrawMode = (nextMode: DrawScrambleMode) => {
    setModePromptOpen(false)
    markDrawScrambleModeChosen()
    onSelectMode?.(nextMode)
  }

  return (
    <>
    <section
      id={panelId ?? (slot === 0 ? 'tool-panel' : `tool-panel-${slot + 1}`)}
      ref={panelRef}
      className={`scramble-draw-panel tool-panel${panelId ? ` training-floating is-${defaultSide}${minimized ? ' is-minimized' : ''}` : ''}${interaction ? ` is-${interaction}` : ''}${interaction === 'resize' && !freezeResizePreview ? ' is-live-resize' : ''}`}
      aria-label={title ?? `${toolLabel(activeTool)} tool panel`}
      data-testid={panelId ?? 'tool-panel'}
      data-mode={mode}
      data-rotate={mode === '3d' && rotate3d ? 'true' : undefined}
      data-tool={activeTool}
      data-scramble={scramble ?? ''}
      data-interaction={interaction ?? undefined}
      data-resize-edge={resizeEdge}
      data-front={inFront || undefined}
      data-compact={!panelId && isCompactTool(activeTool) ? '' : undefined}
      onPointerDownCapture={onActivate}
      onFocusCapture={onActivate}
      style={waiting ? { display: 'none' } : renderedLayout ? (panelId ? {
        '--tool-left': `${renderedLayout.x}px`,
        '--tool-top': `${renderedLayout.y}px`,
        '--tool-right': 'auto',
        '--tool-bottom': 'auto',
        '--tool-width': `${renderedLayout.width}px`,
        '--tool-height': `${renderedLayout.height}px`,
      } as CSSProperties : {
        left: renderedLayout.x, top: renderedLayout.y, right: 'auto', bottom: 'auto',
        width: renderedLayout.width, height: renderedLayout.height,
        ...(place?.layer ? { '--tool-layer': place.layer } : {}),
      } as CSSProperties) : panelId ? undefined : {
        minWidth: minimum.width, minHeight: minimum.height,
      }}>

      <div className="scramble-draw-header" data-testid="tool-panel-drag-handle" title={panelId ? undefined : 'Drag to move'} onPointerDown={beginInteraction('drag')} onPointerMove={moveInteraction} onPointerUp={endInteraction} onPointerCancel={cancelPointer} onLostPointerCapture={cancelPointer}>
        <span>{title ?? toolLabel(activeTool)}</span>
        {onToggleMinimized ? <Button type="button" disabled={timerActive} onClick={onToggleMinimized} aria-label={`${minimized ? 'Expand' : 'Minimize'} ${title}`}>{minimized ? '+' : '−'}</Button> : null}
        {!children && activeTool === 'drawScramble' && !modePromptOpen && onSelectMode ? <div className="tool-mode-buttons" onPointerDown={event => event.stopPropagation()}>
          {(['net', '3d'] as const).map(option => <Toggle key={option} type="button" disabled={timerActive} aria-pressed={mode === option} onClick={() => chooseDrawMode(option)}>{option === 'net' ? '2D' : '3D'}</Toggle>)}
        </div> : null}
        {onClose ? (
          <Button type="button" className="tool-panel-close" data-testid="tool-panel-close"
            aria-label={`Close ${toolLabel(activeTool)} tool panel`} title="Close tool panel"
            onClick={onClose}>
            <CloseIcon size={15} />
          </Button>
        ) : null}
      </div>
      {!minimized ? <>{!children && activeTool === 'drawScramble' && !modePromptOpen && cubes && cubes.length > 1 ? (
        <div className="tool-cube-picker" role="group" aria-label="Cube to draw">
          <Button type="button" disabled={timerActive || cubeIndex === 0} aria-label="Previous cube" title="Previous cube" onClick={() => setPickedCube({ scramble, index: cubeIndex - 1 })}><ArrowLeftIcon size={13} /></Button>
          <span aria-live="polite">{leg ? label : 'Cube'} {cubeIndex + 1} of {cubes.length}</span>
          <Button type="button" disabled={timerActive || cubeIndex === cubes.length - 1} aria-label="Next cube" title="Next cube" onClick={() => setPickedCube({ scramble, index: cubeIndex + 1 })}><ArrowRightIcon size={13} /></Button>
        </div>
      ) : null}<div className="scramble-draw-stage" style={{ position: 'relative' }}>
        {children ?? (activeTool === 'drawScramble' ? (
          modePromptOpen ? (
            <div className="draw-scramble-mode-prompt" data-testid="draw-scramble-mode-prompt">
              <p>How should scrambles be drawn?</p>
              <div
                className="pill-switch draw-scramble-mode-switch"
                role="group"
                aria-label="Scramble drawing style"
                data-selected-index={promptMode === 'net' ? 0 : 1}
              >
                <Toggle
                  type="button"
                  aria-pressed={promptMode === 'net'}
                  onClick={() => setPromptMode('net')}
                >
                  2D net
                </Toggle>
                <Toggle
                  type="button"
                  aria-pressed={promptMode === '3d'}
                  onClick={() => setPromptMode('3d')}
                >
                  3D cube
                </Toggle>
              </div>
              <Button
                type="button"
                className="button button-primary button-small"
                onClick={() => chooseDrawMode(promptMode)}
              >
                Confirm
              </Button>
              <span>You can change this later in the tool header.</span>
            </div>
          ) : customEvent ? (
            <p
              className="scramble-draw-status"
              role="status"
              data-testid="draw-scramble-unavailable"
            >
              Scramble visualization is not available for {label}.
            </p>
          ) : mode === 'net' && !hasNet ? (
            <p className="scramble-draw-status" role="status" data-testid="draw-scramble-unavailable">
              2D net is not available for {label}.{puzzle && ' Switch Draw Scramble to 3D in the tool header to see this puzzle.'}
            </p>
          ) : !scramble ? (
            <p className="scramble-draw-status">Preparing scramble…</p>
          ) : mode === 'net' ? (
            net ? <ScrambleNet net={net} /> : ftoNet ? <FtoScrambleNet net={ftoNet} /> : (
              <Alert className="scramble-draw-status" role="alert">
                This scramble cannot be drawn.
              </Alert>
            )
          ) : !puzzle ? (
            <p className="scramble-draw-status" role="status" data-testid="draw-scramble-unavailable">
              3D diagram unavailable for {label}.{hasNet && ' Switch to the 2D net.'}
            </p>
          ) : (
            <TwistyCube
              slot={toolTwistySlot}
              scramble={drawnScramble ?? ''}
              puzzle={puzzle}
              applyColors={isFto ? applyFtoFaceColors : size !== null ? applyCubeFaceColors : null}
              rotate={rotate3d}
              onActivate={onActivate}
            />
          )
        ) : activeTool === 'seededScrambles' ? (
          seed && <SeededScramblesTool seed={seed} event={event} cubeSize={cubeSize} number={seedNumber}
            disabled={timerActive} onNotify={onNotify} />
        ) : activeTool === 'timeTrend' ? (
          <TimeTrend
            solves={solves}
            disabled={timerActive}
            trimming={trimming}
            scale={timeTrendScale}
            cutoff={timeTrendCutoff}
          />
        ) : activeTool === 'confirmTime' ? (
          <ConfirmTimeTool
            solve={solves[0] ?? null}
            disabled={timerActive}
            onSetPenalty={onSetPenalty}
          />
        ) : activeTool === 'comment' ? (
          <CommentTool solve={solves[0] ?? null} disabled={timerActive}
            onSetComment={onSetComment} onNotify={onNotify} boxRef={waiting ? undefined : commentRef} />
        ) : activeTool === 'tags' ? (
          <TagTool solve={solves[0] ?? null} disabled={timerActive} onNotify={onNotify ?? ignore} />
        ) : activeTool === 'algHelper' ? (
          <AlgHelperTool key={activeSessionId} sessionId={activeSessionId} disabled={timerActive} onSave={onSetAlgHelper}
            text={sessions.find(({ id }) => id === activeSessionId)?.algHelper ?? ''} />
        ) : activeTool === 'statistics' ? (
          <StatisticsTool solves={solves} />
        ) : activeTool === 'distribution' ? (
          <DistributionTool solves={solves} />
        ) : activeTool === 'dailyStats' ? (
          <DailyStatsTool solves={solves} />
        ) : activeTool === 'heatMap' ? (
          <HeatMapTool sessions={sessions} activeSessionId={activeSessionId} disabled={timerActive} />
        ) : activeTool === 'metronome' ? (
          <MetronomeTool />
        ) : activeTool === 'scrambleSheet' ? (
          <ScrambleSheetTool event={event} cubeSize={variable?.size} disabled={timerActive} onNotify={onNotify} />
        ) : activeTool === 'crossSolver' ? (
          <CrossSolverTool scramble={scramble} disabled={timerActive}
            supported={definition?.cubeSize === 3 && definition.scrambleFormat === 'cube'} />
        ) : activeTool === 'memoCheck' ? (
          <MemoCheckTool scramble={scramble} event={event} solves={solves} disabled={timerActive}
            setup={blindSetup} onSetup={onBlindSetup} onOpenSetup={onOpenBlindSetup} />
        ) : activeTool === 'letterPairs' ? (
          <LetterPairsTool scramble={scramble} event={event} solves={solves} disabled={timerActive}
            setup={blindSetup} onSetup={onBlindSetup} onOpenSetup={onOpenBlindSetup} />
        ) : activeTool === 'today' && today ? (
          <div className="tool-today today-panel"><TodayCard small today={today} /></div>
        ) : null)}
      </div>
      {!children ? <footer className="scramble-draw-footer">
        <span className="scramble-draw-footer-label">Function</span>
        <div className="scramble-tool-menu-wrap">
          <DropdownMenu
            open={menuOpen}
            onOpenChange={(nextOpen) => {
              if (nextOpen) {
                onActivate?.()
                const stage = panelRef.current?.parentElement
                const trigger = buttonRef.current
                if (stage && trigger) {
                  const stageRect = stage.getBoundingClientRect()
                  const triggerRect = trigger.getBoundingClientRect()
                  setAlignMenuLeft(
                    triggerRect.right - stageRect.left < stageRect.right - triggerRect.left,
                  )
                } else {
                  setAlignMenuLeft(false)
                }
              }
              setMenuOpen(nextOpen)
            }}
          >
            <DropdownMenuTrigger asChild>
              <Button
                ref={buttonRef}
                type="button"
                className="scramble-draw-select shadcn-tool-trigger"
                aria-label={`Function: ${toolLabel(activeTool)}`}
                data-testid="tool-select-button"
              >
                <span className="scramble-draw-select-value">{toolLabel(activeTool)}</span>
                <ChevronUpIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              sideOffset={6}
              align={alignMenuLeft ? 'start' : 'end'}
              aria-label="Function"
              data-testid="tool-select-menu"
              className="shadcn-tool-menu min-w-[11rem]"
              onEscapeKeyDown={(event) => {
                event.stopPropagation()
              }}
            >
              <DropdownMenuLabel>Function</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup
                value={activeTool}
                onValueChange={(nextValue) => {
                  const option = toolOptions.find((item) => item.id === nextValue)
                  if (!option) return
                  const selected = option.id === activeTool
                  if (option.id === 'drawScramble' && !selected) {
                    setModePromptOpen(Boolean(onSelectMode) && !hasChosenDrawScrambleMode())
                  }
                  onSelectTool(option.id)
                }}
              >
                {toolOptions.map((option) => {
                  const selected = option.id === activeTool
                  const inUse = !selected && openTools.includes(option.id)
                  return (
                    <DropdownMenuRadioItem
                      key={option.id}
                      value={option.id}
                      disabled={inUse}
                      indicator={!inUse}
                      title={inUse ? 'Already open in another panel' : option.description}
                      className="text-xs"
                    >
                      <span>{option.label}</span>
                      {inUse ? (
                        <span className="ml-auto text-[0.65rem] text-muted-foreground" aria-hidden="true">
                          Open
                        </span>
                      ) : null}
                    </DropdownMenuRadioItem>
                  )
                })}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </footer> : null}
      <span className="scramble-draw-resize" data-testid="tool-panel-resize-handle" aria-hidden="true" onPointerDown={beginInteraction('resize')} onPointerMove={moveInteraction} onPointerUp={endInteraction} onPointerCancel={cancelPointer} onLostPointerCapture={cancelPointer} />
      </> : null}
    </section>
    {ghostPortalContainer
      ? createPortal(
          <div className="scramble-draw-ghost" ref={ghostRef} aria-hidden="true" data-testid="tool-panel-ghost" />,
          ghostPortalContainer,
        )
      : null}
    </>
  )
}
