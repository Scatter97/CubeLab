import { cleanup, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TrainingController } from '../../lib/training/controller'
import { NOW, setup } from '../../lib/training/persistenceFixtures.test-support'
import { createTrainingVisit } from '../../lib/training/records'
import { createEmptyTrainingData } from '../../lib/training/storage'
import type { TrainingData } from '../../lib/training/types'
import { activeTrainingSession, beginTrainingSession } from '../../lib/training/visits'
import { TrainingNotices } from './TrainingNotices'

const UNFINISHED_VISIT = 'Finish your previous Training visit before starting a session.'

/** `saved` is what storage holds; `data` is what Training shows. */
function show(data: TrainingData, saved: TrainingData = data) {
  const controller = new TrainingController({ storage: { getItem: () => null, setItem: vi.fn() }, now: () => NOW })
  render(<TrainingNotices view="training" blindTrainer={false} state={{ ...controller.getSnapshot(), data }} controller={controller}
    savedSession={activeTrainingSession(saved)} reportRequired={false} timerActive={false} endRequest={null}
    onCancelEnd={vi.fn()} onEndSession={vi.fn()} onResumed={vi.fn()} />)
}

type Props = ComponentProps<typeof TrainingNotices>

function retryButton(props: Pick<Props, 'view' | 'blindTrainer'>) {
  const controller = new TrainingController({ storage: { getItem: () => null, setItem: vi.fn() }, now: () => NOW })
  render(<TrainingNotices {...props} state={{ ...controller.getSnapshot(), pendingSave: true }} controller={controller}
    savedSession={undefined} reportRequired={false} timerActive={false} endRequest={null}
    onCancelEnd={vi.fn()} onEndSession={vi.fn()} onResumed={vi.fn()} />)
  return screen.queryByRole('button', { name: 'Retry save' })
}

describe('Training notices', () => {
  afterEach(cleanup)

  it('says nothing about an old visit while a new session is being saved', () => {
    const before = createEmptyTrainingData()
    const { generated, generatorAlgorithm } = setup()
    const algorithm = { ...generatorAlgorithm, notation: generated.targetAlgorithmNotation }
    const started = beginTrainingSession(before, {
      id: 'session', at: NOW, categoryId: 'oll:execution',
      session: { version: 1, name: 'OLL Execution', cases: [{ caseId: 'oll:27', algorithm }] },
    })
    show(started, before)
    expect(screen.queryByText(UNFINISHED_VISIT)).not.toBeInTheDocument()
  })

  it('asks to end an old visit that is not a session', () => {
    const empty = createEmptyTrainingData()
    const visit = createTrainingVisit('oll:execution', NOW, 'old')
    show({ ...empty, activeVisitId: visit.id, visits: [visit] })
    expect(screen.getByText(UNFINISHED_VISIT)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'End visit' })).toBeEnabled()
  })

  it('leaves unsaved changes to the Training pages, which the blindfolded trainer replaces', () => {
    expect(retryButton({ view: 'training', blindTrainer: false })).toBeNull()
    cleanup()
    expect(retryButton({ view: 'training', blindTrainer: true })).toBeInTheDocument()
    cleanup()
    expect(retryButton({ view: 'timer', blindTrainer: false })).toBeInTheDocument()
  })
})
