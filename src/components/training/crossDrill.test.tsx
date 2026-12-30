import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { TrainingController } from '../../lib/training/controller'
import { crossSetup, NOW } from '../../lib/training/persistenceFixtures.test-support'
import { createEmptyTrainingData } from '../../lib/training/storage'
import type { TrainingData } from '../../lib/training/types'
import { CaseDiagram } from './CaseDiagram'
import TrainingHub from './TrainingHub'

afterEach(() => { cleanup(); localStorage.clear() })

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
