import { useState } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { loadPractice, recordMemo } from '../../lib/blind/practice'
import { BLIND_METHODS, blindSetupFor } from '../../lib/blind/setup'
import { wordFor } from '../../lib/blind/words'
import type { BlindSetup, Session, Solve } from '../../types'
import BlindTrainer from './BlindTrainer'

// The first render of a whole screen can take over five seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

const onTimeSolves = vi.fn()
let now = 0

function Harness({ start = blindSetupFor(BLIND_METHODS[0]!), sessions = [] }: { start?: BlindSetup | null; sessions?: Session[] }) {
  const [setup, setSetup] = useState(start)
  return <BlindTrainer setup={setup} sessions={sessions} onSetup={setSetup} onOpenSetup={() => {}} onTimeSolves={onTimeSolves} />
}
const press = (name: string) => fireEvent.click(screen.getByText(name))
const key = (value: string) => fireEvent.keyDown(document.activeElement!, { key: value })
const choose = (testId: string, option: string) => {
  fireEvent.click(screen.getByTestId(testId))
  fireEvent.click(screen.getByTestId(`${testId}-option-${option}`))
}

beforeEach(() => {
  localStorage.clear()
  now = 1000
  vi.spyOn(performance, 'now').mockImplementation(() => now)
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  onTimeSolves.mockClear()
})

it('asks for the method before anything else', () => {
  render(<Harness start={null} />)
  expect(screen.queryByText('Practice pairs')).toBeNull()
  press('M2 and Old Pochmann')
  expect(screen.getByText('Practice pairs')).toBeInTheDocument()
})

it('times the word for each pair with the keyboard and keeps the results', () => {
  render(<Harness />)
  choose('blind-drill-pairs', 'C')
  press('Practice pairs')
  const seen: string[] = []
  for (let index = 0; index < 20; index += 1) {
    const pair = screen.getByTestId('blind-drill-pair').textContent!
    seen.push(pair)
    now += 1500
    key(' ')
    expect(screen.getByTestId('blind-drill-word')).toHaveTextContent(wordFor(pair, {}))
    key(index === 3 ? 'm' : 'Enter')
  }
  expect(screen.getByRole('heading', { name: '19 of 20 known' })).toBeInTheDocument()
  expect(screen.getByText('1.50 for a word on average.')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Missed pairs' })).getByRole('listitem')).toHaveTextContent(seen[3]!)
  const { pairs } = loadPractice()
  expect(Object.keys(pairs).sort()).toEqual([...seen].sort())
  expect(pairs[seen[3]!]).toEqual({ seen: 1, missed: 1, meanMs: null })
  expect(pairs[seen[0]!]).toEqual({ seen: 1, missed: 0, meanMs: 1500 })
  press('Done')
  expect(screen.getByText('20 of 552')).toBeInTheDocument()
  expect(screen.getByText('95%')).toBeInTheDocument()
})

it('takes an own word during a round and gives the keys back', () => {
  render(<Harness />)
  press('Practice pairs')
  const pair = screen.getByTestId('blind-drill-pair').textContent!
  key(' ')
  const word = screen.getByRole('textbox', { name: `Your word for ${pair}` })
  word.focus()
  // Typing m or a space in the field is not an answer.
  key('m')
  key(' ')
  fireEvent.change(word, { target: { value: 'Mammoth' } })
  key('Enter')
  expect(screen.getByTestId('blind-drill-word')).toHaveTextContent('Mammoth')
  key(' ')
  expect(screen.getByText('2 of 20')).toBeInTheDocument()
})

it('times memo and recall separately and marks what was missed', () => {
  render(<Harness />)
  choose('blind-memo-kind', '5')
  press('Practice memo')
  const pairs = screen.getAllByRole('listitem').map((item) => item.querySelector('b')!.textContent!)
  expect(pairs).toHaveLength(5)
  now += 12_000
  key(' ')
  expect(screen.queryByRole('listitem')).toBeNull()
  const input = screen.getByRole('textbox', { name: 'Pairs' })
  expect(input).toHaveFocus()
  fireEvent.change(input, { target: { value: [pairs[0], pairs[1], pairs[3], pairs[4]].join(' ') } })
  now += 7000
  press('Check')
  expect(screen.getByRole('status')).toHaveTextContent('4 of 5 pairs right')
  expect(screen.getAllByRole('listitem')[2]).toHaveTextContent('missed')
  expect(loadPractice().memos).toMatchObject([{ kind: 'pairs', pairs: 5, right: 4, memoMs: 12_000, recallMs: 7000 }])
  press('Done')
  expect(screen.getByRole('cell', { name: '12.00' })).toBeInTheDocument()
  expect(screen.getByRole('cell', { name: '7.00' })).toBeInTheDocument()
})

it('practices both piece types of a whole 3×3 and hides the words on request', () => {
  render(<Harness />)
  press('Practice memo')
  const letters = (name: string) => within(screen.getByRole('region', { name })).getAllByRole('listitem')
    .map((item) => item.querySelector('b')!.textContent!).join('')
  const typed = { Corners: letters('Corners'), Edges: letters('Edges') }
  expect(document.querySelector('.blind-pairs small')).not.toBeNull()
  press('Hide words')
  expect(document.querySelector('.blind-pairs small')).toBeNull()
  // The button gave the focus back, so Space still finishes the memo.
  key(' ')
  for (const [name, value] of Object.entries(typed)) fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } })
  press('Check')
  expect(screen.getByRole('status').textContent).toMatch(/^(\d+) of \1 pairs right$/)
})

it('goes on to an empty field with Enter instead of ending the round', () => {
  render(<Harness />)
  press('Practice memo')
  key(' ')
  const corners = screen.getByRole('textbox', { name: 'Corners' })
  const edges = screen.getByRole('textbox', { name: 'Edges' })
  fireEvent.change(corners, { target: { value: 'AB' } })
  expect(fireEvent.keyDown(corners, { key: 'Enter' })).toBe(false)
  expect(edges).toHaveFocus()
  fireEvent.change(edges, { target: { value: 'CD' } })
  expect(fireEvent.keyDown(edges, { key: 'Enter' })).toBe(true)
  expect(loadPractice().memos).toEqual([])
})

it('goes back to the weakest pairs when the chosen letter was replaced', () => {
  const props = { sessions: [], onSetup: () => {}, onOpenSetup: () => {}, onTimeSolves }
  const setup = blindSetupFor(BLIND_METHODS[0]!)
  const { rerender } = render(<BlindTrainer {...props} setup={setup} />)
  choose('blind-drill-pairs', 'C')
  const letters = setup.letters.corners.replace('C', 'Z')
  rerender(<BlindTrainer {...props} setup={{
    ...setup, letters: { corners: letters, edges: letters, wings: letters, xCenters: letters, tCenters: letters },
  }} />)
  expect(screen.getByTestId('blind-drill-pairs')).toHaveTextContent('Weakest first')
  press('Practice pairs')
  expect(screen.getByTestId('blind-drill-pair')).toBeInTheDocument()
})

it('sums up memo and execution from sessions that time both', () => {
  const solve = (id: number, split: number, rawMs: number, penalty: Solve['penalty'] = 'none') =>
    ({ id: String(id), event: '333bf', scramble: '', comment: '', createdAt: id, rawMs, penalty, phaseSplitsMs: [split] }) as Solve
  const session = { id: 's', name: 'BLD', event: '333bf', createdAt: 1, kind: 'phased', phases: ['Memo', 'Execution'], solves: [
    solve(3, 20_000, 50_000), solve(2, 40_000, 90_000), solve(1, 1000, 2000, 'dnf'),
  ] } as unknown as Session
  render(<Harness sessions={[session, { ...session, id: 't', event: '444bf' }]} />)
  const card = within(screen.getByRole('region', { name: 'Timed solves' }))
  const number = (name: string) => card.getByText(name, { selector: 'dt' }).nextElementSibling
  expect(number('Mean memo')).toHaveTextContent('30.00')
  expect(number('Mean execution')).toHaveTextContent('40.00')
  // Oldest first, with the DNF kept among the bars.
  expect(card.getAllByRole('row').slice(1).map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent)))
    .toEqual([['1.00', '1.00', 'DNF'], ['40.00', '50.00', '1:30.00'], ['20.00', '30.00', '50.00']])
  expect(card.getByText('2 of 3')).toBeInTheDocument()
  press('Open in Timer')
  expect(onTimeSolves).toHaveBeenCalledWith('333bf')
})

it('explains each practice before its first result', () => {
  render(<Harness />)
  const row = (name: string) => within(screen.getByRole('region', { name }))
  expect(row('Letter pairs').getAllByRole('listitem')[0]).toHaveTextContent(`CB${wordFor('CB', {})}`)
  expect(row('Memo').getByRole('heading', { name: 'Edges' })).toBeInTheDocument()
  choose('blind-memo-kind', '10')
  expect(row('Memo').getByText('10 random pairs in a row. Hide the words to make it harder.')).toBeInTheDocument()
  expect(row('Timed solves').getByText('Stop once')).toBeInTheDocument()
})

it('asks for words instead of showing examples when the letters have none', () => {
  const setup = blindSetupFor(BLIND_METHODS[0]!)
  const letters = 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ'
  render(<Harness start={{ ...setup, letters: { corners: letters, edges: letters, wings: letters, xCenters: letters, tCenters: letters } }} />)
  expect(screen.getByRole('heading', { name: 'No words yet' })).toBeInTheDocument()
  expect(screen.queryByRole('listitem')).toBeNull()
})

it('shows memos of the chosen kind, starting with the newest', () => {
  recordMemo({ at: 1, kind: 'cube', pairs: 10, right: 9, memoMs: 60_000, recallMs: 30_000 })
  recordMemo({ at: 2, kind: 'pairs', pairs: 5, right: 5, memoMs: 10_000, recallMs: 4000 })
  recordMemo({ at: 3, kind: 'pairs', pairs: 5, right: 3, memoMs: 20_000, recallMs: 6000 })
  render(<Harness />)
  const memo = within(screen.getByRole('region', { name: 'Memo' }))
  expect(memo.getByText('8 of 10')).toBeInTheDocument()
  expect(memo.getByText('15.00')).toBeInTheDocument()
  expect(memo.getAllByRole('row')).toHaveLength(3)
  choose('blind-memo-kind', 'cube')
  expect(memo.getByText('9 of 10')).toBeInTheDocument()
  expect(memo.getAllByRole('row')).toHaveLength(2)
})
