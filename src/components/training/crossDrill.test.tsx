import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { runCrossSolver } from '../../lib/crossSolverClient'
import { applyOwnCubeColors } from '../../lib/cubeColors'
import { TrainingController } from '../../lib/training/controller'
import { CROSS_GENERATOR } from '../../lib/training/catalog/crossCases'
import { crossSetup, NOW } from '../../lib/training/persistenceFixtures.test-support'
import { createEmptyTrainingData } from '../../lib/training/storage'
import type { TrainingData, TrainingSetupSnapshot } from '../../lib/training/types'
import { CaseDiagram } from './CaseDiagram'
import { ScrambleHold } from './ScrambleHold'
import { ShortestCross } from './ShortestCross'
import TrainingHub from './TrainingHub'

vi.mock('../../lib/crossSolverClient', () => ({
  runCrossSolver: vi.fn(async () => [{ rotation: '', moves: ['R'], slot: null, pair: null }]),
}))

const OWN = { U: null, L: null, F: null, R: null, B: null, D: null }

afterEach(() => { cleanup(); localStorage.clear(); applyOwnCubeColors(OWN) })

function openHub() {
  let raw = JSON.stringify(createEmptyTrainingData())
  const controller = new TrainingController({
    storage: { getItem: () => raw, setItem: (_key, value) => { raw = value } }, now: () => NOW, generate: async () => crossSetup(),
  })
  render(<TrainingHub data={controller.getSnapshot().data!} controller={controller} locked={false} error={null} hidden={false} pendingSave={false}
    onOpenHistory={() => {}} onOpenAlgorithms={() => {}} />)
  return { controller, read: () => JSON.parse(raw) as TrainingData }
}

it('begins a cross session in the chosen colors, without a goal', async () => {
  const hub = openHub()
  fireEvent.click(within(screen.getByRole('group', { name: 'Training set' })).getByRole('button', { name: 'Cross' }))
  expect(screen.queryByRole('group', { name: 'Practice type' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Edit cases' })).toBeNull()
  const colors = within(screen.getByRole('group', { name: 'Cross color' }))
  // One color always stays on.
  fireEvent.click(colors.getByRole('button', { name: 'White' }))
  expect(screen.getByText('White cross')).toBeTruthy()
  fireEvent.click(colors.getByRole('button', { name: 'Yellow' }))
  fireEvent.click(colors.getByRole('button', { name: 'White' }))
  expect(screen.getByText('Yellow cross')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'All' }))
  expect(screen.getByText('Any color cross')).toBeTruthy()
  expect(screen.getByRole('button', { name: 'All' }).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: 'Begin training' }))
  await Promise.resolve()
  expect(hub.read().visits.at(-1)?.session?.cases).toEqual([{ caseId: 'cross:ulfrbd', algorithm: null }])
  expect(hub.read().preferences.selectedSetId).toBe('cross')
})

it('draws a cross in its colors', () => {
  const { container } = render(<CaseDiagram caseId="cross:ud" />)
  expect(container.querySelector('svg')).not.toBeNull()
})

const heldSetup = (caseId: string, generatorVersion = CROSS_GENERATOR): TrainingSetupSnapshot => {
  const setup = crossSetup()
  return { ...setup, generatorVersion, generated: { ...setup.generated, caseId } } as TrainingSetupSnapshot
}

it.each([
  ['cross:u', CROSS_GENERATOR, 'Hold  white on the bottom', ['D']],
  ['cross:r', CROSS_GENERATOR, 'Hold  red on the bottom', ['D']],
  ['cross:ud', CROSS_GENERATOR, 'Hold  white on top,  green in front', ['U', 'D']],
  ['cross:ulfrbd', CROSS_GENERATOR, 'Hold  white on top,  green in front', ['U', 'L', 'F', 'R', 'B', 'D']],
  // Attempts from before keep the hold their shortest cross was shown for.
  ['cross:u', 'official-scramble:v1', 'Hold  white on top,  green in front', ['U']],
])('holds %s from %s and solves from that hold', async (caseId, version, text, faces) => {
  vi.mocked(runCrossSolver).mockClear()
  const setup = heldSetup(caseId, version)
  render(<><ScrambleHold setup={setup} /><ShortestCross setup={setup} /></>)
  expect(screen.getByTestId('scramble-hold').textContent).toBe(text)
  expect(await screen.findByText(/Shortest cross: 1 move/)).toBeTruthy()
  expect(vi.mocked(runCrossSolver).mock.calls.map(([request]) => request.face)).toEqual(faces)
})

it('shows a color of their own by its swatch', () => {
  render(<ScrambleHold setup={heldSetup('cross:u')} />)
  act(() => applyOwnCubeColors({ ...OWN, U: '#111111' }))
  expect(screen.getByTestId('scramble-hold').textContent).toBe('Hold  your Up color on the bottom')
})
