import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { CrossRequest, CrossSolution } from '../lib/crossSolver'
import { runCrossSolver } from '../lib/crossSolverClient'
import { applyOwnCubeColors } from '../lib/cubeColors'
import { beginSiteResetGate, resetSiteResetGateForTests } from '../lib/siteReset'
import { CrossSolverTool } from './CrossSolverTool'

vi.mock('../lib/crossSolverClient', () => ({ runCrossSolver: vi.fn() }))
const run = vi.mocked(runCrossSolver)

const KEY = 'cubelab:crossSolver:v1'
const NO_COLORS = { U: null, D: null, F: null, B: null, R: null, L: null }
const props = { scramble: 'R U F', supported: true, disabled: false }
const cross = (...moves: string[]): CrossSolution[] => [{ rotation: 'z2', moves, slot: null, pair: null }]
const xcross: CrossSolution[] = [
  { rotation: '', moves: ['R', 'U'], slot: 'back left', pair: ['B', 'L'] },
  { rotation: '', moves: ['F', 'D', "L'"], slot: 'front right', pair: ['F', 'R'] },
]

/** Each request waits until the test answers it. */
let asked: { request: CrossRequest; resolve: (solutions: CrossSolution[] | null) => void; reject: () => void }[]
const answer = (solutions: CrossSolution[] | null, index = asked.length - 1) => act(async () => asked[index]!.resolve(solutions))
const status = () => screen.getByRole('status')
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  localStorage.clear()
  asked = []
  run.mockReset().mockImplementation((request) => new Promise((resolve, reject) => {
    asked.push({ request, resolve, reject: () => reject(new Error('stopped')) })
  }))
})
afterEach(() => {
  cleanup()
  applyOwnCubeColors(NO_COLORS)
  resetSiteResetGateForTests()
})

it('solves the white cross of the current scramble by itself', async () => {
  render(<CrossSolverTool {...props} />)
  expect(asked[0]!.request).toEqual({ scramble: 'R U F', kind: 'cross', face: 'U' })
  expect(status()).toHaveTextContent('Solving…')
  await answer(cross('F', "R'", 'D2'))
  expect(status()).toHaveTextContent("z2 F R' D23 moves")
  expect(screen.getByRole('button', { name: 'Cross' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'White' })).toHaveAttribute('aria-pressed', 'true')
})

it('lists the x-cross for every pair and remembers the choice', async () => {
  const { unmount } = render(<CrossSolverTool {...props} />)
  press('X-cross')
  press('Yellow')
  expect(asked.at(-1)!.request).toEqual({ scramble: 'R U F', kind: 'xcross', face: 'D' })
  await answer(xcross)
  const [first, second] = screen.getAllByRole('listitem')
  expect(within(first!).getByRole('img', { name: 'Blue and orange pair, back left' })).toBeInTheDocument()
  expect(first).toHaveTextContent('R U2')
  expect(within(second!).getByRole('img', { name: 'Green and red pair, front right' })).toBeInTheDocument()

  unmount()
  render(<CrossSolverTool {...props} />)
  expect(asked.at(-1)!.request).toMatchObject({ kind: 'xcross', face: 'D' })
})

it.each(['{', '"text"', '[]', '{"kind":"other","face":"X"}'])('uses the defaults for the damaged choice %s', (stored) => {
  localStorage.setItem(KEY, stored)
  render(<CrossSolverTool {...props} />)
  expect(asked[0]!.request).toMatchObject({ kind: 'cross', face: 'U' })
})

it('never shows an answer under another scramble or choice', async () => {
  const { rerender } = render(<CrossSolverTool {...props} />)
  await answer(cross('F'))
  expect(status()).toHaveTextContent('z2 F')
  rerender(<CrossSolverTool {...props} scramble="L2 D" />)
  expect(status()).not.toHaveTextContent('z2')
  press('Red')
  await answer(cross('U'), 1)
  expect(status()).toHaveTextContent('Solving…')
  await answer(cross('B2'), 2)
  expect(status()).toHaveTextContent('z2 B2')
})

it('waits while a solve is being timed and keeps what it already shows', async () => {
  const { rerender } = render(<CrossSolverTool {...props} />)
  await answer(cross('F'))
  rerender(<CrossSolverTool {...props} disabled />)
  expect(status()).toHaveTextContent('z2 F')
  expect(screen.getByRole('button', { name: 'X-cross' })).toBeDisabled()
  rerender(<CrossSolverTool {...props} scramble="L2 D" disabled />)
  expect(status()).toHaveTextContent('Solves after this attempt.')
  expect(run).toHaveBeenCalledOnce()
  rerender(<CrossSolverTool {...props} scramble="L2 D" />)
  expect(asked[1]!.request.scramble).toBe('L2 D')
})

it('explains what it cannot solve without asking', () => {
  const { rerender } = render(<CrossSolverTool {...props} supported={false} />)
  expect(status()).toHaveTextContent('The cross solver works with single 3×3 scrambles.')
  rerender(<CrossSolverTool {...props} scramble={null} />)
  expect(status()).toHaveTextContent('Preparing scramble…')
  expect(run).not.toHaveBeenCalled()
})

it('says when the cross is solved or the scramble cannot be read', async () => {
  const { rerender } = render(<CrossSolverTool {...props} />)
  await answer(cross())
  expect(status()).toHaveTextContent(/^Already solved$/)
  rerender(<CrossSolverTool {...props} scramble="hello" />)
  await answer(null)
  expect(status()).toHaveTextContent('This scramble cannot be solved.')
})

it('offers another try after a failure', async () => {
  render(<CrossSolverTool {...props} />)
  await act(async () => asked[0]!.reject())
  expect(status()).toHaveTextContent('Could not solve this scramble.')
  press('Try again')
  await answer(cross('F'))
  expect(status()).toHaveTextContent('z2 F')
})

it('names a changed color by its side', () => {
  applyOwnCubeColors({ ...NO_COLORS, U: '#ff69b4' })
  render(<CrossSolverTool {...props} />)
  expect(screen.getByRole('button', { name: 'Up' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.queryByRole('button', { name: 'White' })).toBeNull()
})

it('stores nothing during a site reset', () => {
  render(<CrossSolverTool {...props} />)
  beginSiteResetGate()
  press('X-cross')
  expect(localStorage.getItem(KEY)).toBeNull()
})
