import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MergeSessionsDialog } from './MergeSessionsDialog'
import { holdToConfirm } from '../test/holdToConfirm'
import type { Session, SessionsData, Solve } from '../types'

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = true
    }),
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = false
    }),
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function solve(id: string, event = '333'): Solve {
  return {
    id,
    event,
    rawMs: 10_000,
    penalty: 'none',
    scramble: 'R U',
    comment: '',
    createdAt: 1_700_000_000_000,
  }
}

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: 'destination',
    name: 'Destination',
    event: '333',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    solves: [solve('d1'), solve('d2')],
    ...overrides,
  }
}

function data(overrides: Partial<SessionsData> = {}): SessionsData {
  return {
    activeSessionId: 'destination',
    sessions: [
      session(),
      session({
        id: 'source-a',
        name: 'Source A',
        solves: [solve('a1'), solve('a2'), solve('a3')],
      }),
      session({
        id: 'source-b',
        name: 'Source B',
        event: '222',
        solves: [solve('b1', '222')],
      }),
      session({ id: 'empty', name: 'Empty', solves: [] }),
    ],
    ...overrides,
  }
}

function renderDialog(
  overrides: {
    sessions?: SessionsData
    initialTargetId?: string
    onMerge?: (
      sourceIds: readonly string[],
      targetId: string,
    ) => boolean | Promise<boolean>
    onClose?: () => void
  } = {},
) {
  const onMerge = overrides.onMerge ?? vi.fn(() => true)
  render(
    <MergeSessionsDialog
      open
      sessions={overrides.sessions ?? data()}
      initialTargetId={overrides.initialTargetId ?? 'destination'}
      onMerge={onMerge}
      onClose={overrides.onClose ?? vi.fn()}
    />,
  )
  return {
    dialog: screen.getByRole('dialog', { name: 'Merge sessions' }),
    onMerge,
  }
}

describe('MergeSessionsDialog', () => {
  it('disables incompatible events and previews names, counts and the merged total', () => {
    const { dialog, onMerge } = renderDialog()
    const incompatible = within(dialog).getByTestId('merge-source-source-b')
    expect(incompatible).toBeDisabled()
    expect(dialog).toHaveTextContent('Uses a different event')
    expect(
      within(dialog).getByRole('button', { name: 'Confirm merge' }),
    ).toBeDisabled()

    fireEvent.click(within(dialog).getByTestId('merge-source-source-a'))
    expect(within(dialog).getByTestId('merge-preview')).toHaveTextContent(
      'Source A',
    )
    expect(within(dialog).getByTestId('merge-preview')).toHaveTextContent(
      'After merge5',
    )
    expect(within(dialog).getByTestId('merge-preview')).toHaveTextContent(
      'Sources removed1',
    )
    const confirm = within(dialog).getByRole('button', { name: 'Confirm merge' })
    expect(confirm).toBeEnabled()
    expect(dialog).toHaveTextContent('Press and hold Merge sessions to confirm')

    // A click alone never merges: only a completed hold does.
    fireEvent.click(confirm)
    expect(onMerge).not.toHaveBeenCalled()
  })

  it('offers phased sessions only to a destination with as many phases', () => {
    const phased = (id: string, phases: string[]) => session({
      id, name: id, kind: 'phased', phases,
      solves: [{ ...solve(`${id}-1`), phaseSplitsMs: phases.slice(1).map((_, index) => (index + 1) * 1_000) }],
    })
    const { dialog } = renderDialog({
      sessions: data({ sessions: [
        phased('destination', ['Cross', 'F2L', 'OLL', 'PLL']),
        phased('imported', ['Phase 1', 'Phase 2', 'Phase 3', 'Phase 4']),
        phased('two', ['Memo', 'Execution']),
        session({ id: 'plain', name: 'plain', solves: [solve('p1')] }),
      ] }),
    })
    expect(within(dialog).getByTestId('merge-source-two')).toBeDisabled()
    expect(within(dialog).getByTestId('merge-source-plain')).toBeDisabled()
    expect(dialog).toHaveTextContent('Has 2 phases and the destination has 4, so it cannot be merged.')
    expect(dialog).toHaveTextContent('Has no phase times, so it cannot be merged into a phased session.')
    fireEvent.click(within(dialog).getByTestId('merge-source-imported'))
    expect(within(dialog).getByTestId('merge-phase-names')).toHaveTextContent(
      'Every solve keeps its phase times and uses the destination’s names: Cross, F2L, OLL, PLL.',
    )
  })

  it('supports selecting multiple compatible sources and empty sessions', () => {
    const { dialog, onMerge } = renderDialog()
    fireEvent.click(within(dialog).getByTestId('merge-select-all'))
    expect(within(dialog).getByTestId('merge-source-source-a')).toBeChecked()
    expect(within(dialog).getByTestId('merge-source-empty')).toBeChecked()
    expect(within(dialog).getByTestId('merge-source-source-b')).not.toBeChecked()
    expect(within(dialog).getByTestId('merge-preview')).toHaveTextContent(
      'Sources removed2',
    )
    expect(within(dialog).getByTestId('merge-preview')).toHaveTextContent(
      'Source solves moved3',
    )
    expect(dialog).toHaveTextContent(
      'Empty source sessions contain no solves',
    )

    holdToConfirm(within(dialog).getByRole('button', { name: 'Confirm merge' }))
    expect(onMerge).toHaveBeenCalledWith(
      ['source-a', 'empty'],
      'destination',
    )
  })

  it('closes the native dialog before the parent after a saved merge', async () => {
    const order: string[] = []
    const onClose = vi.fn(() => {
      order.push('parent')
    })
    let resolveMerge: (saved: boolean) => void = () => {}
    const { dialog } = renderDialog({
      onClose,
      onMerge: () =>
        new Promise<boolean>((resolve) => {
          resolveMerge = resolve
        }),
    })
    Object.defineProperty(HTMLDialogElement.prototype, 'close', {
      configurable: true,
      value: vi.fn(function (this: HTMLDialogElement) {
        order.push('close')
        this.open = false
      }),
    })
    fireEvent.click(within(dialog).getByTestId('merge-source-source-a'))
    holdToConfirm(within(dialog).getByRole('button', { name: 'Confirm merge' }))

    resolveMerge(true)
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
    expect(order).toEqual(['close', 'parent'])
  })

  it('keeps the dialog open and reports a failed merge', async () => {
    const onClose = vi.fn()
    const { dialog } = renderDialog({
      onMerge: () => false,
      onClose,
    })
    fireEvent.click(within(dialog).getByTestId('merge-source-source-a'))
    holdToConfirm(within(dialog).getByRole('button', { name: 'Confirm merge' }))

    expect(onClose).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(within(dialog).getByRole('alert')).toHaveTextContent(
        'Could not merge these sessions',
      ),
    )
  })

  it('shows duplicate-name review information without forcing an automatic merge', () => {
    const { dialog } = renderDialog({
      sessions: data({
        sessions: [
          session({ id: 'shared-a', name: 'Shared', solves: [solve('a')] }),
          session({ id: 'shared-b', name: 'Shared', solves: [solve('b')] }),
        ],
      }),
      initialTargetId: undefined,
    })

    expect(dialog).toHaveTextContent('Found 2 separate sessions named')
    expect(within(dialog).getByTestId('merge-source-shared-b')).toBeChecked()
  })
})
