import type { Solve } from '../types'
import { effectiveTimeMs } from '../lib/stats'

// Each path is one bar of a 100 × 191 digit, clockwise from the top.
const bars: Record<string, string> = {
  a: 'M6 5L11 0H89L94 5L83 16H17Z',
  b: 'M95 7L100 12V84L92 92L84 84V18Z',
  c: 'M92 98L100 106V179L95 184L84 173V106Z',
  d: 'M6 186L17 175H83L94 186L89 191H11Z',
  e: 'M8 98L16 106V173L5 184L0 179V106Z',
  f: 'M5 7L16 18V84L8 92L0 84V12Z',
  g: 'M10 95L18 87H82L90 95L82 103H18Z',
}
const digits = ['abcdef', 'bc', 'abdeg', 'abcdg', 'bcfg', 'acdfg', 'acdefg', 'abc', 'abcdefg', 'abcdfg']
  .map(parts => [...parts].map(key => bars[key]).join(' '))

export function SegmentClock({ value, smallDecimals, centerInk }: { value: string; smallDecimals: boolean; centerInk?: boolean }) {
  const dot = value.indexOf('.')
  const scale = smallDecimals ? 0.8 : 1
  const offsets = [0]
  for (const [index, char] of [...value].entries()) {
    const step = char === '.' ? 31 : char === ':' ? 36 : dot >= 0 && index > dot ? 100 * scale + 20 : 110
    offsets.push(offsets[index]! + step)
  }
  // Match the paths above. A 1 starts at x=84, and the top bars of 3 and
  // 7 start at x=6. Trim only inspection whitespace, keeping the same scale.
  const inset = value.startsWith('1') ? 84 : /^[37]/.test(value) ? 6 : 0
  const left = centerInk ? inset : 0
  const width = offsets[value.length]! - 10 - left
  return (
    <svg className="segment-clock" fill="currentColor" viewBox={left + ' 0 ' + width + ' 191'}
      style={{ width: 'calc(var(--digit-width) * ' + Math.min(1, width / 531) + ')' }}>
      {[...value].map((char, index) => {
        const factor = dot >= 0 && index > dot ? scale : 1
        const transform = 'translate(' + offsets[index] + ' ' + 191 * (1 - factor) + ') scale(' + factor + ')'
        const path = char === '.' ? 'M0 181L10 171L20 181L10 191Z'
          : char === ':' ? 'M0 55L10 45L20 55L10 65Z M0 135L10 125L20 135L10 145Z'
          : digits[Number(char)]
        return <path key={index} transform={transform} d={path} />
      })}
    </svg>
  )
}

export function SolveDelta({ latest, previous, milliseconds }: {
  latest: Solve; previous: Solve; milliseconds: boolean
}) {
  const time = (solve: Solve) => milliseconds && solve.penalty !== 'dnf'
    ? solve.rawMs + (solve.penalty === '+2' ? 2000 : 0)
    : effectiveTimeMs(solve)
  const last = time(latest)
  const prior = time(previous)
  if (last == null || prior == null) return null
  const delta = last - prior
  return (
    <span className="cl-diff" data-slower={delta > 0}>
      {delta < 0 ? '−' : '+'}{(Math.abs(delta) / 1000).toFixed(milliseconds ? 3 : 2)}
    </span>
  )
}
