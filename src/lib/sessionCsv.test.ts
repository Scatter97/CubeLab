import { expect, it } from 'vitest'
import type { Session, Solve } from '../types'
import { getEventLabel } from './events'
import { allSessionsCsv, sessionCsv, sessionCsvFileName } from './sessionCsv'

const at = (second: number) => new Date(2026, 0, 2, 13, 4, second).getTime()

function solve(id: string, overrides: Partial<Solve> = {}): Solve {
  return { id, event: '333', rawMs: 12_345, penalty: 'none', scramble: "R U R' U'", comment: '', createdAt: at(1), ...overrides }
}

function session(solves: Solve[], overrides: Partial<Session> = {}): Session {
  return { id: 's', name: 'Main', event: '333', createdAt: 1, updatedAt: 1, solves, ...overrides }
}

/** Reads the file back as a spreadsheet would, so the quoting is checked too. */
function parse(csv: string): string[][] {
  expect(csv.startsWith('\uFEFF')).toBe(true)
  expect(csv.endsWith('\r\n')).toBe(true)
  const rows: string[][] = [[]]
  let quoted = false
  let value = ''
  const text = csv.slice(1)
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quoted) {
      if (char !== '"') value += char
      else if (text[i + 1] === '"') { value += '"'; i++ }
      else quoted = false
    } else if (char === '"') quoted = true
    else if (char === ',') { rows.at(-1)!.push(value); value = '' }
    else if (char === '\r') { rows.at(-1)!.push(value); value = ''; rows.push([]); i++ }
    else value += char
  }
  return rows.slice(0, -1)
}

it('writes one row for each solve, oldest first, with numeric times', () => {
  const rows = parse(sessionCsv(session([
    solve('3', { penalty: 'dnf', rawMs: 9_000, createdAt: at(30) }),
    solve('2', { penalty: '+2', rawMs: 75_456, createdAt: at(20) }),
    solve('1', { rawMs: 12_349.7, createdAt: at(5) }),
  ])))
  expect(rows).toEqual([
    ['No.', 'Time (s)', 'Penalty', 'Time without penalty (s)', 'Scramble', 'Date', 'Comment'],
    ['1', '12.34', '', '12.349', "R U R' U'", '2026-01-02 13:04:05', ''],
    ['2', '77.45', '+2', '75.456', "R U R' U'", '2026-01-02 13:04:20', ''],
    ['3', 'DNF', 'DNF', '9.000', "R U R' U'", '2026-01-02 13:04:30', ''],
  ])
})

it('keeps commas, quotes, line breaks and other alphabets intact', () => {
  const comment = 'Pop, "again"\nÜber gut 魔方'
  const scramble = '1) R U\n2) F B'
  const [, row] = parse(sessionCsv(session([solve('1', { comment, scramble })])))
  expect(row?.[6]).toBe(comment)
  expect(row?.[4]).toBe(scramble)
})

it.each(['=HYPERLINK("http://x")', '+1', '-2', '@SUM(A1)'])('marks %s as text so it cannot run as a formula', (comment) => {
  const [, row] = parse(sessionCsv(session([solve('1', { comment })])))
  expect(row?.[6]).toBe(`'${comment}`)
})

it('adds the round number for competition sessions only', () => {
  const solves = [
    solve('3', { roundId: 'b', roundIndex: 0, createdAt: at(3) }),
    solve('2', { roundId: 'a', roundIndex: 1, createdAt: at(2) }),
    solve('1', { roundId: 'a', roundIndex: 0, createdAt: at(1) }),
  ]
  const rows = parse(sessionCsv(session(solves, { kind: 'competition', competitionFormat: { type: 'mo', size: 3 } })))
  expect(rows.map((row) => row[7])).toEqual(['Round', '1', '1', '2'])
  expect(parse(sessionCsv(session(solves)))[0]).toHaveLength(7)
})

it('leaves an unreadable date empty', () => {
  const [, row] = parse(sessionCsv(session([solve('1', { createdAt: Number.NaN })])))
  expect(row?.[5]).toBe('')
})

it('names the file after the session without characters that systems reject', () => {
  const now = new Date(2026, 11, 28)
  expect(sessionCsvFileName('3×3 / main: "best"?', now)).toBe('CubeLab 3×3 main best 2026-12-28.csv')
  expect(sessionCsvFileName('???', now)).toBe('CubeLab session 2026-12-28.csv')
  expect(sessionCsvFileName('x'.repeat(200), now).length).toBeLessThan(90)
})

it('adds a column for each phase of a phased session', () => {
  const rows = parse(sessionCsv(session([
    solve('2', { rawMs: 9_000 }),
    solve('1', { rawMs: 10_000, phaseSplitsMs: [4_250] }),
  ], { kind: 'phased', phases: ['Memo', 'Execution'] })))
  expect(rows[0]!.slice(-2)).toEqual(['Memo (s)', 'Execution (s)'])
  expect(rows[1]!.slice(-2)).toEqual(['4.250', '5.750'])
  expect(rows[2]!.slice(-2)).toEqual(['', ''])
})

it('writes every session to one file, naming the session and event of each solve', () => {
  const rows = parse(allSessionsCsv([
    session([solve('2'), solve('1')], { name: '=Main, "A"' }),
    session([], { id: 'empty', name: 'Empty' }),
    session([solve('3', { event: '222' })], { id: 't', name: 'Second' }),
  ]))
  expect(rows[0]).toEqual(['Session', 'Event', 'No.', 'Time (s)', 'Penalty', 'Time without penalty (s)', 'Scramble', 'Date', 'Comment'])
  expect(rows.slice(1).map((row) => row.slice(0, 3))).toEqual([
    [`'=Main, "A"`, getEventLabel('333'), '1'],
    [`'=Main, "A"`, getEventLabel('333'), '2'],
    ['Second', getEventLabel('222'), '1'],
  ])
  expect(rows.every((row) => row.length === 9)).toBe(true)
})

it('shares round and phase columns between sessions and leaves the others empty', () => {
  const phased = (id: string, phases: string[], phaseSplitsMs: number[]) =>
    session([solve(id, { rawMs: 10_000, phaseSplitsMs })], { id, name: id, kind: 'phased', phases })
  const rows = parse(allSessionsCsv([
    session([solve('p')], { name: 'Plain' }),
    phased('a', ['Memo', 'Execution'], [4_000]),
    phased('b', ['Execution', 'Memo', 'Memo'], [1_000, 3_000]),
    session([solve('c', { roundId: 'r', roundIndex: 0 })], { name: 'Comp', kind: 'competition', competitionFormat: { type: 'mo', size: 3 } }),
  ]))
  expect(rows.map((row) => row.slice(9))).toEqual([
    ['Round', 'Memo (s)', 'Execution (s)', 'Memo 2 (s)'],
    ['', '', '', ''],
    ['', '4.000', '6.000', ''],
    ['', '2.000', '1.000', '7.000'],
    ['1', '', '', ''],
  ])
})

it('adds a tags column only when a solve has tags', () => {
  const rows = parse(sessionCsv(session([solve('2', { tags: ['=new cube', 'lockup'] }), solve('1')])))
  expect(rows.map((row) => row[7])).toEqual(['Tags', '', "'=new cube, lockup"])

  const all = parse(allSessionsCsv([session([solve('3')]), session([solve('4', { tags: ['pop'] })], { id: 't' })]))
  expect(all.map((row) => row.slice(9))).toEqual([['Tags'], [''], ['pop']])
})
