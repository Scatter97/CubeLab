import type { DrawScrambleMode } from '../hooks/useDrawScrambleMode'
import { getEventDefinition, getEventLabel, hasScrambleNet, isUnscrambledEvent, type CubeLabEvent } from './events'
import { splitMultiScramble } from './multiScramble'
import { variableCube } from './practiceScramble'
import type { PuzzleEvent, WcaEvent } from '../types'

export function canDrawSolveScramble(event: PuzzleEvent, scramble: string): boolean {
  return !isUnscrambledEvent(event) && scramble.trim().length > 0
}

export function solveScrambleButtonLabel(mode: DrawScrambleMode, open: boolean): string {
  if (mode === '3d') return open ? 'Hide 3D' : 'Show 3D'
  return open ? 'Hide 2D net' : 'Show 2D net'
}

export interface TwistySlot {
  hostClassName: string
  playerTestId: string
  observeCsTimerSideColumn?: boolean
  solveMenuPortal?: boolean
  topLayerInDialog?: boolean
  clipToContainer?: boolean
}

export const toolTwistySlot: TwistySlot = {
  hostClassName: 'scramble-draw-3d-host scramble-draw-3d-floating-host',
  playerTestId: 'draw-scramble-player',
  observeCsTimerSideColumn: true,
}

export const solveTwistySlot: TwistySlot = {
  hostClassName: 'scramble-draw-3d-host solve-scramble-3d-floating-host',
  playerTestId: 'solve-scramble-player',
  solveMenuPortal: true,
  topLayerInDialog: true,
  clipToContainer: true,
}

export interface ResolvedScrambleDiagram {
  definition: CubeLabEvent | undefined
  customEvent: boolean
  cubes: string[] | null
  cubeIndex: number
  leg: WcaEvent | undefined
  drawing: CubeLabEvent | undefined
  label: string
  variable: ReturnType<typeof variableCube>
  size: number | null
  puzzle: string | undefined
  isFto: boolean
  hasNet: boolean
  drawnScramble: string | null | undefined
}

export function resolveScrambleDiagram(
  event: PuzzleEvent,
  scramble: string | null,
  cubeIndex = 0,
): ResolvedScrambleDiagram {
  const definition = getEventDefinition(event)
  const customEvent = isUnscrambledEvent(event)
  const cubes =
    scramble && (definition?.scrambleFormat === 'multi-cube' || definition?.relay)
      ? splitMultiScramble(scramble)
      : null
  const safeIndex =
    cubes && cubes.length > 0 ? Math.max(0, Math.min(cubeIndex, cubes.length - 1)) : 0
  const leg = definition?.relay?.[safeIndex]
  const drawing = leg ? getEventDefinition(leg) : definition
  const label = getEventLabel(leg ?? event)
  const variable = event === 'cubennn' && scramble ? variableCube(scramble) : null
  const size = variable?.size ?? drawing?.cubeSize ?? null
  const puzzle = drawing?.puzzleId
  const isFto = puzzle === 'fto'
  const hasNet = hasScrambleNet(drawing)
  const line = cubes ? cubes[safeIndex] ?? '' : scramble
  const drawnScramble = variable?.moves ?? (leg ? line?.split(' · ').at(-1) : line)

  return {
    definition,
    customEvent,
    cubes,
    cubeIndex: safeIndex,
    leg,
    drawing,
    label,
    variable,
    size,
    puzzle,
    isFto,
    hasNet,
    drawnScramble,
  }
}
