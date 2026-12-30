import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Solve } from '../types'
import { SolveHistory } from './SolveHistory'

/** Newest first: solve-6 is 6.00 and sits on top. */
const solves: Solve[] = Array.from({ length: 6 }, (_, index) => ({
  id: `solve-${6 - index}`, event: '333', rawMs: (6 - index) * 1000, penalty: 'none',
  scramble: 'R U', comment: '', createdAt: 1_700_000_000_000 - index,
}))

type Props = Partial<Parameters<typeof SolveHistory>[0]>
const actions = {
  onSetPenalty: vi.fn(), onDelete: vi.fn(), onDeleteMany: vi.fn(), onConfirmingChange: vi.fn(),
  onOpenDetails: vi.fn(), onSetComment: vi.fn(() => true), onNotify: vi.fn(),
}
const history = (props: Props = {}) => <SolveHistory solves={solves} {...actions} {...props} />
const row = (number: number) => document.querySelector<HTMLElement>(`[data-history-id="solve-${number}"]`)!
const main = (number: number) => within(row(number)).getAllByRole('button')[0]!
const picked = () => [...document.querySelectorAll<HTMLElement>('[data-selected="true"]')].map(item => Number(item.dataset.historyId!.slice(6)))
const shift = (number: number) => fireEvent.click(main(number), { shiftKey: true })
const ctrl = (number: number) => fireEvent.click(main(number), { ctrlKey: true })

describe('SolveHistory selection', () => {
  beforeEach(() => {
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false }
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('has no Select button, and an ordinary click only opens the menu', () => {
    render(history())
    expect(screen.queryByRole('button', { name: /^select/i })).toBeNull()
    fireEvent.click(main(4))
    expect(screen.getByRole('menu', { name: 'Solve 4 actions' })).toBeInTheDocument()
    expect(picked()).toEqual([])
  })

  it('takes a range that follows the last Shift-click, and single solves with Ctrl', () => {
    render(history())
    shift(5)
    expect(picked()).toEqual([5])
    expect(screen.queryByRole('menu')).toBeNull()
    shift(2)
    expect(picked()).toEqual([5, 4, 3, 2])
    shift(4)
    expect(picked()).toEqual([5, 4])
    ctrl(1)
    expect(picked()).toEqual([5, 4, 1])
    ctrl(5)
    expect(picked()).toEqual([4, 1])
    expect(main(4)).toHaveAccessibleName(/, selected\. Open/)
  })

  it('lets a second Shift-click on the only solve take it back', () => {
    render(history())
    shift(3)
    shift(3)
    expect(picked()).toEqual([])
    expect(screen.queryByTestId('solve-select-bar')).toBeNull()
  })

  it.each([
    ['averages', { view: 'averages' }],
    ['pace', { view: 'pace' }],
    ['csTimer table', { compact: true }],
  ] as [string, Props][])('covers the newest solve and every cell in %s', (_name, props) => {
    render(history(props))
    shift(6)
    const cells = row(4).children
    fireEvent.click(cells[cells.length - 1]!, { shiftKey: true })
    expect(picked()).toEqual([6, 5, 4])
    expect(actions.onOpenDetails).not.toHaveBeenCalled()
  })

  it('takes a range in the sorted order, and only matches while searching', () => {
    render(history({ compact: true, solves: solves.map(solve => ({ ...solve, comment: Number(solve.id.slice(6)) % 2 ? 'odd' : '' })) }))
    fireEvent.click(screen.getByRole('button', { name: 'Find a solve' }))
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'odd' } })
    shift(5)
    shift(1)
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '' } })
    expect(picked()).toEqual([5, 3, 1])
  })

  it('works with Shift+Enter, and ends with Escape', () => {
    render(history())
    fireEvent.keyDown(main(3), { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(main(2), { key: 'Enter', shiftKey: true })
    expect(picked()).toEqual([3, 2])
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(picked()).toEqual([])
  })

  it('asks before Delete removes the selected solves', () => {
    vi.useFakeTimers()
    render(history())
    shift(3)
    shift(2)
    fireEvent.keyDown(document.body, { key: 'Delete' })
    expect(screen.getByText('Delete 2 solves?')).toBeInTheDocument()
    expect(actions.onConfirmingChange).toHaveBeenLastCalledWith(true)
    expect(actions.onDeleteMany).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Keep solves'))
    expect(actions.onConfirmingChange).toHaveBeenLastCalledWith(false)
    expect(picked()).toEqual([3, 2])
  })

  it('selects all, clears, and forgets solves that are gone', () => {
    const { rerender } = render(history())
    shift(3)
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
    expect(picked()).toHaveLength(6)
    rerender(history({ solves: solves.slice(1) }))
    expect(screen.getByTestId('solve-select-bar')).toHaveTextContent('5 selected')
    fireEvent.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(picked()).toEqual([])
  })

  it('ends when a solve starts, also under the delete question', () => {
    const { rerender } = render(history())
    shift(3)
    fireEvent.keyDown(document.body, { key: 'Delete' })
    rerender(history({ timerActive: true }))
    expect(picked()).toEqual([])
    expect(actions.onConfirmingChange).toHaveBeenLastCalledWith(false)
    shift(3)
    expect(picked()).toEqual([])
  })

  it('selects with press and hold, then taps, and leaves scrolling alone', () => {
    vi.useFakeTimers()
    render(history())
    const down = (number: number) => fireEvent.pointerDown(main(number), { pointerType: 'touch', isPrimary: true, clientX: 5, clientY: 5 })
    const tap = (number: number) => {
      down(number)
      fireEvent.pointerUp(main(number), { pointerType: 'touch' })
      fireEvent.click(main(number), { detail: 1 })
    }
    down(5)
    fireEvent.pointerCancel(main(5), { pointerType: 'touch' })
    act(() => { vi.advanceTimersByTime(600) })
    expect(picked()).toEqual([])

    down(5)
    act(() => { vi.advanceTimersByTime(600) })
    expect(picked()).toEqual([5])
    // Letting go still sends a click, which must not undo the hold.
    fireEvent.pointerUp(main(5), { pointerType: 'touch' })
    fireEvent.click(main(5), { detail: 1 })
    expect(picked()).toEqual([5])
    tap(2)
    expect(picked()).toEqual([5, 2])
    tap(5)
    tap(2)
    expect(picked()).toEqual([])
    tap(2)
    expect(screen.getByRole('menu', { name: 'Solve 2 actions' })).toBeInTheDocument()
  })
})
