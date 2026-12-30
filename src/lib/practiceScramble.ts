import type { CubeLabEvent } from './events'
import { MAX_CUBE_SIZE } from './cubeNet'

// Random-move practice scrambles. Choose a different axis at each step so
// adjacent moves cannot cancel or merely rotate the whole puzzle.
// Generation is synchronous, so one shared source is enough: a seeded scramble
// swaps it in for the length of its own call.
let random = () => Math.random()

function pick<T>(choices: readonly T[]): T {
  if (!choices.length) throw new Error('No legal moves')
  return choices[Math.floor(random() * choices.length)]!
}

const quarter = ['', "'", '2']
const third = ['', "'"]
const fifth = ['', "'", '2', "2'"]
const repeat = (count: number, make: (i: number) => string) => Array.from({ length: count }, (_, i) => make(i))

function moves(count: number, axes: string[], suffixes = quarter): string {
  const groups = axes.map(axis => axis.split(' '))
  let previous = -1
  return repeat(count, () => {
    const options = previous < 0 ? groups.length : groups.length - 1
    const index = Math.floor(random() * options)
    previous = index >= previous && previous >= 0 ? index + 1 : index
    return pick(groups[previous]!) + pick(suffixes)
  }).join(' ')
}

export const DEFAULT_CUBE_SIZE = 12
export function variableCube(text: string) {
  const match = /^(\d{1,2})×\1\s+(.+)$/s.exec(text)
  const size = Number(match?.[1])
  return match && size >= 2 && size <= MAX_CUBE_SIZE ? { size, moves: match[2]! } : null
}

function bigCube(size: number) {
  if (!Number.isInteger(size) || size < 2 || size > MAX_CUBE_SIZE) throw new Error('Invalid cube size')
  // One choice per internal cut. Only one face needs the half-width turn
  // on even cubes. Use explicit WCA wide turns for the scramble net.
  const axes = ['UD', 'RL', 'FB'].map(pair => repeat(size - 1, i => {
    const depth = 1 + Math.floor(i / 2)
    return (depth > 2 ? String(depth) : '') + pair[i % 2] + (depth > 1 ? 'w' : '')
  }).join(' '))
  return moves(size < 8 ? [0, 0, 11, 25, 40, 60, 80, 100][size]! : Math.max(120, size * 10), axes)
}

// Track the blocked cuts between adjacent 30° wedges. The slash exchanges
// the two half rings, carrying their blocked cuts with them.
type Rings = [string, string]
function squareStep([top, bottom]: Rings, fixed: boolean): [Rings, number, number] {
  function turns(ring: string) {
    return Array.from({ length: 12 }, (_, i) => {
      const rotation = i - 5
      const cut = (12 - rotation) % 12
      const next = ring.slice(cut) + ring.slice(0, cut)
      return { rotation, next }
    }).filter(({ next }) => next[5] === '0' && next[11] === '0')
  }
  const lower = fixed ? [{ rotation: 0, next: bottom }] : turns(bottom)
  const [a, b] = pick(turns(top).flatMap(a =>
    lower.filter(b => a.rotation || b.rotation).map(b => [a, b] as const)))
  const upperRing = a.next.slice(0, 6) + b.next.slice(0, 6)
  const lowerRing = a.next.slice(6) + b.next.slice(6)
  return [[upperRing, lowerRing], a.rotation, b.rotation]
}

function square(event: string) {
  let outer: Rings = ['100'.repeat(4), '010'.repeat(4)]
  let inner = outer
  return repeat(event === 'bsq' ? 25 : 20, () => {
    if (event === 'sq2') {
      const pair = 1 + Math.floor(random() * 143)
      const turn = (v: number) => v > 6 ? v - 12 : v
      return '(' + turn(pair % 12) + ',' + turn(Math.floor(pair / 12)) + ')/'
    }
    const [next, up, down] = squareStep(outer, event === 'bsq')
    outer = next
    if (event === 'bsq') return '(' + up + ',0)/'
    const [middle, a, b] = squareStep(inner, false)
    inner = middle
    return '(' + [up, a, b, down].join(',') + ')/'
  }).join(' ')
}

// The Bicube has eleven glued pairs and one free corner. Work in Cartesian
// coordinates (R, U, F positive). A turn may never split a glued pair.
type Point = [number, number, number]
const bicubePairs = ['UBL UB', 'UBR UR', 'UL U', 'UFL UF', 'BL DBL', 'L DL',
  'FL DFL', 'F DF', 'FR DFR', 'R BR', 'DBR DR']
function point(name: string): Point {
  return ['RL', 'UD', 'FB'].map(([plus, minus]) =>
    Number(name.includes(plus!)) - Number(name.includes(minus!))) as Point
}
const faces = ['U', 'F', 'L', 'R']
function inLayer([x, y, z]: Point, face: string) {
  return face === 'U' ? y === 1 : face === 'F' ? z === 1 : face === 'R' ? x === 1 : x === -1
}
function rotate(p: Point, face: string): Point {
  if (!inLayer(p, face)) return p
  const [x, y, z] = p
  switch (face) {
    case 'U': return [-z, y, x]
    case 'F': return [y, -x, z]
    case 'L': return [x, -z, y]
    default: return [x, z, -y]
  }
}
function bicube() {
  const initial = bicubePairs.flatMap(pair => pair.split(' ').map(point))
  function legal(state: Point[], face: string) {
    return state.every((p, i) => i % 2 || inLayer(p, face) === inLayer(state[i + 1]!, face))
  }
  // If a position only allows undoing the previous move, backtrack and
  // try a different turn. Bound the search even with a degenerate RNG.
  let remaining = 1024
  function walk(pieces: Point[], previous: string, count: number): string[] | null {
    if (!count) return []
    if (--remaining < 0) return null
    const choices = faces.filter(f => f !== previous && legal(pieces, f)).flatMap(face => {
      let next = pieces
      return ['', '2', "'"].map(suffix => {
        next = next.map(p => rotate(p, face))
        return { face, suffix, next }
      })
    })
    while (choices.length) {
      const step = choices.splice(Math.floor(random() * choices.length), 1)[0]!
      const rest = walk(step.next, step.face, count - 1)
      if (rest) return [step.face + step.suffix, ...rest]
    }
    return null
  }
  const sequence = walk(initial, '', 30)
  if (!sequence) throw new Error('Could not generate a legal Bicube scramble')
  return sequence.join(' ')
}

// Move the indicated tile into the empty space. Avoid immediate reversals.
function sliding(width: number) {
  let x = width - 1
  let y = x
  let previous = ''
  return repeat(width === 3 ? 40 : 80, () => {
    const dir = pick([x > 0 && 'R', x < width - 1 && 'L', y > 0 && 'D', y < width - 1 && 'U']
      .filter((d): d is string => Boolean(d) && d !== previous))
    x += dir === 'R' ? -1 : dir === 'L' ? 1 : 0
    y += dir === 'D' ? -1 : dir === 'U' ? 1 : 0
    previous = 'LRDU'['RLUD'.indexOf(dir)]!
    return dir
  }).join(' ')
}

function minxRows(giga: boolean) {
  return repeat(giga ? 30 : 7, () => {
    const sequence = repeat(10, i => {
      const face = i % 2 === 0 ? 'R' : 'D'
      return (giga ? pick([face, face.toLowerCase()]) : face) +
        pick(giga ? ['+', '-', '++', '--'] : ['++', '--'])
    })
    return [...sequence, giga ? 'y' + pick(fifth) : 'U' + pick(third)].join(' ')
  }).join('\n')
}

export function practiceScramble(
  event: CubeLabEvent,
  size = DEFAULT_CUBE_SIZE,
  source?: () => number,
): string {
  if (!source) return generate(event, size)
  const previous = random
  random = source
  try {
    return generate(event, size)
  } finally {
    random = previous
  }
}

function generate(event: CubeLabEvent, size: number): string {
  if (event.cubeSize) return bigCube(event.cubeSize)
  switch (event.id) {
    case 'cubennn': return size + '×' + size + ' ' + bigCube(size)
    case '133': return moves(9, ['R L', 'U D'], ['2'])
    case '223': return moves(18, ["U U' U2 D D' D2", 'R2', 'F2'], [''])
    case '233': return moves(25, ["U U' U2", 'R2 L2', 'F2 B2'], [''])
    case '334': case '335': case '336': case '337': {
      const layers = Number(event.id.at(-1))
      const horizontal = ['U', 'D', 'Uw', 'Dw', '3Uw', '3Dw'].slice(0, layers - 1)
      return moves(40, [horizontal.flatMap(f => quarter.map(s => f + s)).join(' '), 'R2 L2 M2', 'F2 B2 S2'], [''])
    }
    case 'sfl': return moves(25, ['R L', 'U D'])
    case 'giga': return minxRows(true)
    case 'prcp': return minxRows(false)
    case 'mpyrso': {
      const faces = ['U', 'L', 'R', 'B']
      const tips = faces.flatMap(f => pick([[], [f.toLowerCase()], [f.toLowerCase() + "'"]]))
      return [moves(42, faces.map(f => f + ' ' + f + 'w'), third), ...tips].join(' ')
    }
    case 'mfto': return moves(50, ['U D Uw', 'F B Fw', 'L BR Lw', 'R BL Rw'], third)
    case 'sq2': case 'ssq1t': case 'bsq': return square(event.id)
    case 'bic': return bicube()
    case 'sia113': case 'sia123': case 'sia222': {
      const corner = event.id === 'sia222'
      const axes = corner ? ['U', 'R', 'F'] : [event.id === 'sia113' ? 'U u' : 'U', 'R r']
      return moves(25, axes) + (corner ? ' z2 y ' : ' z2 ') + moves(25, axes)
    }
    case '8prp': return sliding(3)
    case '15prp': return sliding(4)
    case 'cm3': case 'cm2': return moves(25, event.id === 'cm3'
      ? ['U< U> U2 E< E> E2 D< D> D2', 'R^ Rv R2 M^ Mv M2 L^ Lv L2']
      : ['U< U> U2 D< D> D2', 'R^ Rv R2 L^ Lv L2'], [''])
    case 'ctico': return moves(60, ['UL', 'UR', 'UrUl', 'FlFr', 'LBl', 'RBr'], fifth)
    case 'gearso': return moves(10, ['U', 'R', 'F'], ['', '2', '3', '4', '5', '6', "'", "2'", "3'", "4'", "5'"])
    case '111': return moves(25, ['x', 'y', 'z'])
    case '112': return repeat(25, () => 'R' + pick(quarter)).join(' ')
    case '-1': return repeat(25, () => pick([... '!?%#@~^&*-+∞∅'])).join('') + ' Index out of range'
    case 'lol': return repeat(8, () => pick(['LOL', 'LO', 'OL', 'OLO'])).join('')
    case 'eide': return moves(25, ['WOW', 'OMG', 'YAY', 'XD', 'HAHA', 'YES', 'LOL', 'WOOHOO'], ['', '!!!'])
    default: throw new Error('Unsupported practice puzzle')
  }
}

// Grammar checks are for generated scrambles only. Imported and hand-entered
// notation stays intact even when it comes from a different generator.
const practiceTokens: Partial<Record<CubeLabEvent['id'], RegExp>> = {
  '133': /^[RLUD]2$/,
  '223': /^(?:[UD][2']?|[RF]2)$/,
  '233': /^(?:U[2']?|[RLFB]2)$/,
  sfl: /^[RLUD][2']?$/,
  klmso: /^(?:[URFLDBxyz]|B[LR]|D[LR]|DB[RL])2?'?$/,
  giga: /^(?:[RrDd](?:\+{1,2}|-{1,2})|y2?'?)$/,
  mpyrso: /^(?:[ULRB]w?|[ulrb])'?$/,
  prcp: /^(?:[RD](?:\+\+|--)|U'?)$/,
  dmdso: /^(?:B[LR]|[URFLBD])'?$/,
  mfto: /^(?:B[RL]|[URFL]w?|[BD])'?$/,
  sq2: /^\(-?\d,-?\d\)\/$/,
  ssq1t: /^\((-?\d,){3}-?\d\)\/$/,
  bsq: /^\(-?[1-6],0\)\/$/,
  bic: /^[UFLR][2']?$/,
  '8prp': /^[URLD]$/,
  '15prp': /^[URLD]$/,
  cm3: /^(?:[UDE][<>2]|[RLM][v^2])$/,
  cm2: /^(?:[UD][<>2]|[RL][v^2])$/,
  ctico: /^(?:UL|UR|UrUl|FlFr|LBl|RBr)2?'?$/,
  gearso: /^(?:[URF](?:[2-6]|[2-5]')?|[URF]')$/,
  '111': /^[xyz][2']?$/,
  '112': /^R[2']?$/,
  eide: /^(?:WOW|OMG|YAY|XD|HAHA|YES|LOL|WOOHOO)(?:!!!)?$/,
}

export function plausiblePracticeMoves(id: CubeLabEvent['id'], text: string): boolean {
  if (id === 'lol') return /^[LO]{16,24}$/.test(text)
  if (id === '-1') return /^\S{25} Index out of range$/.test(text)
  const pattern = id.startsWith('sia') ? /^(?:[UuRrF][2']?|z2|y)$/
    : /^33[4-7]$/.test(id) ? /^(?:[RLFBMS]2|(?:3?[UD]w|[UD])[2']?)$/
    : practiceTokens[id]
  const tokens = text.split(/\s+/)
  return !!pattern && tokens.length >= (id === 'dmdso' ? 1 : 8) && tokens.every(token => pattern.test(token))
}
