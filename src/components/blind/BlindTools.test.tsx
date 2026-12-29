import { useState } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { bestMemo } from '../../lib/blind/scrambleMemo'
import { BLIND_METHODS, blindSetupFor } from '../../lib/blind/setup'
import { forgetTypedMemosForTests } from '../../lib/blind/typedMemos'
import { pairsOf, wordFor } from '../../lib/blind/words'
import type { BlindSetup, PuzzleEvent, Solve } from '../../types'
import { LetterPairsTool } from './LetterPairsTool'
import { MemoCheckTool } from './MemoCheckTool'

// The first render of a whole screen can take over five seconds on a busy computer.
vi.setConfig({ testTimeout: 30_000 })

const FIRST = "R U2 F' L D B2 U' R2 F D' L2 B U F2 Rw Uw'"
const SECOND = "D2 F' R2 B U L' D' F2 R U2 B' L2 Uw"
const setup = blindSetupFor(BLIND_METHODS[2]!)
const solve = (scramble: string, event: PuzzleEvent = '333bf') =>
  ({ id: 'a', event, scramble, rawMs: 1, penalty: 'none', comment: '', createdAt: 1 }) as Solve
const lettersFor = (scramble: string, index: number, size = 3) => bestMemo(scramble, size, setup)!.pieces[index]!.letters
const field = (name: string) => screen.getByRole('textbox', { name })
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

interface ToolProps { scramble?: string | null; event?: PuzzleEvent; solves?: Solve[]; disabled?: boolean; start?: BlindSetup | null }

function Harness({ Tool, scramble = FIRST, event = '333bf', solves = [], disabled = false, start = setup }: ToolProps & {
  Tool: typeof MemoCheckTool
}) {
  const [own, setOwn] = useState(start)
  return <Tool scramble={scramble} event={event} solves={solves} disabled={disabled} setup={own} onSetup={setOwn} onOpenSetup={openSetup} />
}
const openSetup = vi.fn()

afterEach(() => {
  cleanup()
  forgetTypedMemosForTests()
  openSetup.mockClear()
})

it('asks for the method first and then checks with its buffers', () => {
  render(<Harness Tool={MemoCheckTool} start={null} />)
  expect(screen.queryByRole('textbox')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: /^3-style/ }))
  type('Corners', lettersFor(FIRST, 0))
  press('Check')
  expect(screen.getByTestId('memo-check-corners')).toHaveTextContent('Right.')
})

it('checks each piece type on its own and forgets the answer when the text changes', () => {
  render(<Harness Tool={MemoCheckTool} />)
  expect(screen.getByRole('button', { name: 'Check' })).toBeDisabled()
  type('Corners', lettersFor(FIRST, 0))
  type('Edges', `${lettersFor(FIRST, 1).slice(0, -1)}`)
  fireEvent.submit(field('Edges').closest('form')!)
  expect(screen.getByTestId('memo-check-corners')).toHaveTextContent('Right.')
  expect(screen.getByTestId('memo-check-edges')).toHaveTextContent('Right so far, but 1 letter is missing.')
  type('Edges', lettersFor(FIRST, 1))
  expect(screen.getByTestId('memo-check-edges')).toBeEmptyDOMElement()
  expect(screen.getByTestId('memo-check-corners')).toHaveTextContent('Right.')
  press('Check')
  expect(screen.getByTestId('memo-check-edges')).toHaveTextContent('Right.')
})

it('keeps a memo typed before the solve for the last solve', () => {
  const { rerender } = render(<Harness Tool={MemoCheckTool} />)
  expect(screen.getByRole('button', { name: 'Last solve' })).toBeDisabled()
  type('Corners', lettersFor(FIRST, 0))
  rerender(<Harness Tool={MemoCheckTool} scramble={SECOND} solves={[solve(FIRST)]} />)
  expect(field('Corners')).toHaveValue('')
  press('Last solve')
  expect(field('Corners')).toHaveValue(lettersFor(FIRST, 0))
  press('Check')
  expect(screen.getByTestId('memo-check-corners')).toHaveTextContent('Right.')
})

it('keeps typed memos while the panel shows something else, for the last 12 scrambles', () => {
  const { unmount } = render(<Harness Tool={MemoCheckTool} />)
  type('Corners', 'AB')
  unmount()
  const again = render(<Harness Tool={MemoCheckTool} />)
  expect(field('Corners')).toHaveValue('AB')
  for (let index = 0; index < 12; index += 1) {
    again.rerender(<Harness Tool={MemoCheckTool} scramble={`${SECOND}${' U'.repeat(index)}`} />)
    type('Corners', String(index))
  }
  again.rerender(<Harness Tool={MemoCheckTool} scramble={SECOND} />)
  expect(field('Corners')).toHaveValue('0')
  again.rerender(<Harness Tool={MemoCheckTool} />)
  expect(field('Corners')).toHaveValue('')
})

it('gives the keys back to the timer after Enter and Escape', () => {
  render(<Harness Tool={MemoCheckTool} />)
  field('Corners').focus()
  type('Corners', lettersFor(FIRST, 0))
  fireEvent.submit(field('Corners').closest('form')!)
  expect(document.body).toHaveFocus()
  field('Corners').focus()
  fireEvent.keyDown(field('Corners'), { key: 'Escape' })
  expect(document.body).toHaveFocus()
})

it('locks while a solve is timed and without a scramble', () => {
  const { rerender } = render(<Harness Tool={MemoCheckTool} disabled />)
  for (const box of screen.getAllByRole('textbox')) expect(box).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Lettering and buffers' })).toBeDisabled()
  rerender(<Harness Tool={MemoCheckTool} scramble={null} />)
  for (const box of screen.getAllByRole('textbox')) expect(box).toBeDisabled()
  press('Lettering and buffers')
  expect(openSetup).toHaveBeenCalledOnce()
})

it('checks one cube of a multi-blind scramble at a time', () => {
  render(<Harness Tool={MemoCheckTool} event="333mbf" scramble={`1) ${FIRST}\n2) ${SECOND}`} />)
  expect(screen.getByText('Cube 1 of 2')).toBeInTheDocument()
  press('Next cube')
  type('Edges', lettersFor(SECOND, 1))
  press('Check')
  expect(screen.getByTestId('memo-check-edges')).toHaveTextContent('Right.')
  press('Previous cube')
  expect(field('Edges')).toHaveValue('')
})

it('shows the shortest memo with its words, hidden at first in a blindfolded session', () => {
  const { rerender } = render(<Harness Tool={LetterPairsTool} />)
  expect(screen.queryByRole('list')).toBeNull()
  press('Show the shortest memo')
  const corners = within(screen.getByRole('region', { name: 'Corners' }))
  const letters = lettersFor(FIRST, 0)
  const pairs = pairsOf(letters)
  expect(corners.getAllByRole('listitem').map((item) => item.textContent))
    .toEqual(pairs.map((pair) => pair + wordFor(pair, {})))
  expect(corners.getByRole('heading')).toHaveTextContent(`${letters.length} letters from UFR`)
  // The next scramble is hidden again.
  rerender(<Harness Tool={LetterPairsTool} scramble={SECOND} />)
  expect(screen.queryByRole('list')).toBeNull()
  rerender(<Harness Tool={LetterPairsTool} scramble={SECOND} event="333" />)
  expect(screen.getAllByRole('list')).toHaveLength(2)
})

it('names the hold and all three piece types of a 4×4', () => {
  render(<Harness Tool={LetterPairsTool} event="444" />)
  for (const name of ['Corners', 'Wings', 'X-centers']) expect(screen.getByRole('region', { name })).toBeInTheDocument()
  expect(screen.getByText(/the fewest these buffers allow/)).toBeInTheDocument()
})

it('says which scrambles it works with', () => {
  const { rerender } = render(<Harness Tool={LetterPairsTool} event="sq1" scramble="(1,0)/" />)
  expect(screen.getByText('Letter Pairs works with 3×3, 4×4 and 5×5 scrambles.')).toBeInTheDocument()
  rerender(<Harness Tool={LetterPairsTool} event="333" scramble="not a scramble" />)
  expect(screen.getByText('This scramble cannot be read.')).toBeInTheDocument()
})
