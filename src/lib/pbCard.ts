/** What a PB card says. `pbCardImage.ts` draws it. */
import type { AverageTrimming, PuzzleEvent, Session, Solve } from '../types'
import { getAverageTrimCounts } from './averageTrimming'
import { CUBE_FACES, CUBE_NET_FACE_GAP, CUBE_NET_ORIGIN, CUBE_NET_STICKER_GAP, cubeNetForScramble } from './cubeNet'
import { isDateTimestamp } from './dates'
import { getEventDefinition, getEventLabel } from './events'
import { formatEffectiveSolveTime, formatTime } from './format'
import { FTO_NET_HEIGHT, FTO_NET_WIDTH, FTO_STICKER_LAYOUT } from './ftoNetLayout'
import { ftoNetForScramble } from './ftoNet'
import { bestHistory, personalBests, windowLabel, type BestHistoryPoint } from './personalBests'
import { variableCube } from './practiceScramble'
import { localDate, safeFileName } from './sessionCsv'
import { effectiveTimeMs } from './stats'
import type { StatWindow } from './statWindows'

export interface PbCardSolve {
  time: string
  /** Left out of a trimmed average. */
  excluded: boolean
  scramble: string
}

export interface PbCard {
  /** "single" or "ao5". */
  kind: string
  /** "3×3 single". */
  name: string
  time: string
  /** "1.33 seconds faster", or null for the first result of its kind. */
  improvement: string | null
  date: string | null
  /** The solves behind it, oldest first. */
  solves: PbCardSolve[]
  /** Fastest and slowest solve that is not a DNF, for windows too long to list. */
  range: { fastest: string; slowest: string } | null
  net: ScrambleDrawing | null
  /** Every result of this kind up to this one, oldest first. */
  history: BestHistoryPoint[]
  alt: string
  fileName: string
}

const improvementLabel = (ms: number) => `${formatTime(ms)}${ms < 60_000 ? ' seconds' : ''} faster`

const cardDate = (timestamp: number) =>
  new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** A +2 is part of the time and marked with a plus, as in a solve report. */
function solveTime(solve: Solve): string {
  return formatEffectiveSolveTime(solve) + (solve.penalty === '+2' ? '+' : '')
}

function excludedSolves(solves: readonly Solve[], { size, mean }: StatWindow, trimming: AverageTrimming): Set<Solve> {
  if (size === 1 || mean) return new Set()
  const { better, worse } = getAverageTrimCounts(size, trimming)
  const sorted = [...solves].sort((a, b) => (effectiveTimeMs(a) ?? Infinity) - (effectiveTimeMs(b) ?? Infinity))
  return new Set([...sorted.slice(0, better), ...sorted.slice(size - worse)])
}

/** A card for each of these results that is a personal best. */
export function buildPbCards(
  sessions: readonly Session[],
  sessionId: string,
  windows: readonly StatWindow[],
  trimming: AverageTrimming,
): PbCard[] {
  const session = sessions.find(item => item.id === sessionId)
  if (!session) return []
  return personalBests(sessions, sessionId, windows, trimming).map(best => {
    const start = session.solves.findIndex(solve => solve.id === best.id)
    const solves = session.solves.slice(start, start + best.size).reverse()
    const newest = solves[solves.length - 1]!
    const excluded = excludedSolves(solves, best, trimming)
    const history = bestHistory(sessions, sessionId, best, trimming)
    const kind = windowLabel(best)
    const cube = newest.event === 'cubennn' ? variableCube(newest.scramble)?.size : undefined
    const event = cube ? `${cube}×${cube}` : getEventLabel(newest.event)
    const time = best.size === 1 ? solveTime(newest) : formatTime(best.ms)
    const date = isDateTimestamp(newest.createdAt) ? cardDate(newest.createdAt) : null
    const finished = solves.flatMap(solve => effectiveTimeMs(solve) ?? [])
    const name = `${event} ${kind}`
    return {
      kind,
      name,
      time,
      improvement: best.previousMs === null ? null : improvementLabel(best.previousMs - best.ms),
      date,
      solves: solves.map(solve => ({
        time: solve.penalty === 'dnf' ? 'DNF' : solveTime(solve),
        excluded: excluded.has(solve),
        scramble: solve.scramble.replaceAll('\\n', '\n').trim(),
      })),
      range: finished.length > 1
        ? { fastest: formatTime(Math.min(...finished)), slowest: formatTime(Math.max(...finished)) }
        : null,
      net: best.size === 1 ? drawScramble(newest.event, newest.scramble) : null,
      history,
      alt: `Personal best ${name}: ${time}${date ? `, ${date}` : ''}`,
      fileName: safeFileName(`CubeLab ${event.replaceAll('×', 'x')} ${kind} ${time.replaceAll(':', '-')}${isDateTimestamp(newest.createdAt) ? ` ${localDate(new Date(newest.createdAt))}` : ''}`) + '.png',
    }
  })
}

/** Every new best in the history, oldest first. The last one is the card's own. */
export function bestSteps(history: readonly BestHistoryPoint[]): { index: number; ms: number }[] {
  const steps: { index: number; ms: number }[] = []
  let best = Infinity
  history.forEach(({ ms }, index) => {
    if (ms === null || ms >= best) return
    best = ms
    steps.push({ index, ms })
  })
  return steps
}

/** Flat sticker shapes. `color` is the CSS variable that Draw Scramble uses. */
export interface ScrambleDrawing {
  width: number
  height: number
  stickers: { color: string; points: (readonly [number, number])[] }[]
}

/** The 2D net for one scrambled puzzle, or null where CubeLab has no net for it. */
export function drawScramble(event: PuzzleEvent, scramble: string): ScrambleDrawing | null {
  const definition = getEventDefinition(event)
  if (!definition || definition.relay || definition.scrambleFormat === 'multi-cube') return null
  if (definition.puzzleId === 'fto') {
    const net = ftoNetForScramble(scramble)
    return net && {
      width: FTO_NET_WIDTH,
      height: FTO_NET_HEIGHT,
      stickers: net.map((face, index) => ({
        color: ['L', 'BR', 'BL'].includes(face) ? `--fto-face-${face.toLowerCase()}` : `--cube-face-${face.toLowerCase()}`,
        points: FTO_STICKER_LAYOUT[index]!.points.split(' ').map(point => {
          const [x = 0, y = 0] = point.split(',').map(Number)
          return [x, y] as const
        }),
      })),
    }
  }
  const variable = event === 'cubennn' ? variableCube(scramble) : null
  const size = variable?.size ?? definition.cubeSize
  const net = size ? cubeNetForScramble(variable?.moves ?? scramble, size) : null
  if (!net || !size) return null
  const half = CUBE_NET_STICKER_GAP / 2
  return {
    width: 4 * size + 3 * CUBE_NET_FACE_GAP,
    height: 3 * size + 2 * CUBE_NET_FACE_GAP,
    stickers: CUBE_FACES.flatMap(face => {
      const { col, row } = CUBE_NET_ORIGIN[face]
      return net.faces[face].flatMap((line, down) => line.map((sticker, across) => {
        const x = col * (size + CUBE_NET_FACE_GAP) + across
        const y = row * (size + CUBE_NET_FACE_GAP) + down
        return {
          color: `--cube-face-${sticker.toLowerCase()}`,
          points: [[x + half, y + half], [x + 1 - half, y + half], [x + 1 - half, y + 1 - half], [x + half, y + 1 - half]] as const,
        }
      }).map(({ color, points }) => ({ color, points: [...points] })))
    }),
  }
}
