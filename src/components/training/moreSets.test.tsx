import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { useState } from 'react'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { trainingCasesOf } from '../../lib/training/catalog/trainingCases'
import { TrainingController } from '../../lib/training/controller'
import { diagramFile, diagramSymbol } from '../../lib/training/diagrams/sprites'
import { NOW, setup } from '../../lib/training/persistenceFixtures.test-support'
import { createEmptyTrainingData } from '../../lib/training/storage'
import { TRAINING_SETS, type TrainingCaseId, type TrainingSetId } from '../../lib/training/types'
import AlgorithmsAnalytics from './AlgorithmsAnalytics'
import { CaseDiagram } from './CaseDiagram'
import { CaseSelectionDialog } from './CaseSelectionDialog'

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
afterEach(() => { cleanup(); localStorage.clear() })

function openCases(setId: TrainingSetId, caseIds: readonly TrainingCaseId[]) {
  let raw = JSON.stringify(createEmptyTrainingData())
  const controller = new TrainingController({
    storage: { getItem: () => raw, setItem: (_key, value) => { raw = value } }, now: () => NOW, generate: async () => setup(),
  })
  let applied: readonly TrainingCaseId[] | undefined
  function View() {
    const [data] = useState(() => controller.getSnapshot().data!)
    return <CaseSelectionDialog data={data} setId={setId} controller={controller} locked={false} onClose={() => {}}
      draft={{ caseIds, includeSetupMoves: false, onApply: ids => { applied = ids } }} />
  }
  render(<View />)
  return { applied: () => applied }
}

describe('case diagrams', () => {
  it('has a drawing for every case without an approved file', () => {
    const files = new Map<string, string>()
    for (const item of TRAINING_SETS.flatMap(trainingCasesOf).filter(entry => !entry.diagramAsset && entry.setId !== 'cross')) {
      const file = diagramFile(item)
      if (!files.has(file)) files.set(file, readFileSync(`src/assets/training/sprites/${file}`, 'utf8'))
      expect(files.get(file), item.id).toContain(`id="${diagramSymbol(item)}"`)
    }
    expect([...files.keys()].filter(file => !file.startsWith('1lll-')).sort()).toEqual(['coll.svg', 'f2l.svg', 'vls.svg', 'zbll-antisune.svg', 'zbll-h.svg', 'zbll-l.svg', 'zbll-pi.svg', 'zbll-sune.svg', 'zbll-t.svg', 'zbll-u.svg'])
    expect([...files.keys()].filter(file => file.startsWith('1lll-'))).toHaveLength(58)
  })

  it('names the drawing unless it is decorative', () => {
    const { container, rerender } = render(<CaseDiagram caseId="f2l:1" />)
    expect(screen.getByRole('img', { name: 'F2L 1 case diagram' })).toBeInTheDocument()
    expect(container.querySelector('use')!.getAttribute('href')).toMatch(/f2l.*#f2l-1$/)
    rerender(<CaseDiagram caseId="f2l:1" decorative />)
    expect(screen.queryByRole('img')).toBeNull()
    rerender(<CaseDiagram caseId="oll:27" />)
    expect(container.querySelector('img')).toHaveAttribute('alt', 'OLL 27 case diagram')
  })
})

describe('choosing cases', () => {
  it('opens every ZBLL case and adds a filtered group to the selection', () => {
    const view = openCases('zbll', ['zbll:t1-01'])
    expect(screen.getAllByRole('img')).toHaveLength(472)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'T2' } })
    expect(screen.getAllByRole('img')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: 'Add filtered cases' }))
    expect(screen.getByText('13 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Use filtered cases' }))
    expect(screen.getByText('12 selected')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Apply selection' }))
    expect(view.applied()).toHaveLength(12)
  })

  it('keeps a chosen ZBLL family while searching', () => {
    openCases('zbll', ['zbll:u3-01'])
    expect(screen.getAllByRole('img')).toHaveLength(472)
    expect(screen.getByRole('img', { name: 'ZBLL U1-01 case diagram' })).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Pi3' } })
    expect(screen.getAllByRole('img')).toHaveLength(12)
    fireEvent.change(screen.getByLabelText('Case family'), { target: { value: 'T' } })
    expect(screen.queryAllByRole('img')).toHaveLength(0)
    expect(screen.getByText('No cases match.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Use filtered cases' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Add filtered cases' })).toBeDisabled()
  })

  it('offers no recognition session for F2L', () => {
    openCases('f2l', ['f2l:1'])
    expect(screen.getAllByRole('img')).toHaveLength(41)
    expect(screen.queryByText(/Recognition session/)).toBeNull()
  })

  it('opens every VLS case and offers no recognition session', () => {
    openCases('vls', ['vls:wv-01'])
    expect(screen.getAllByRole('img')).toHaveLength(216)
    expect(screen.queryByText(/Recognition session/)).toBeNull()
    fireEvent.change(screen.getByLabelText('Case family'), { target: { value: 'WV' } })
    expect(screen.getAllByRole('img')).toHaveLength(27)
  })

  it('opens one 1LLL family and offers recognition', () => {
    openCases('1lll', ['1lll:01-01'])
    expect(screen.getAllByRole('img')).toHaveLength(40)
    expect(screen.getByText(/Recognition session/)).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Case family'), { target: { value: 'PLL' } })
    expect(screen.getAllByRole('img')).toHaveLength(21)
  })
})

it('lists only practiced ZBLL cases in Algorithms', () => {
  const stored = JSON.parse(readFileSync('tests/fixtures/storage/training-v1-more-sets.json', 'utf8'))
  render(<AlgorithmsAnalytics data={stored} hidden={false} onStart={() => {}} onHistory={() => {}} />)
  fireEvent.change(screen.getByLabelText('Date range'), { target: { value: '0' } })
  const table = screen.getByRole('region', { name: 'Case performance table' })
  expect(within(table).getAllByRole('row')).toHaveLength(2)
  expect(within(table).getByText('ZBLL T1-07')).toBeInTheDocument()
})
