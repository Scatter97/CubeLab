import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Penalty, Solve } from '../types'
import { PhoneSolveStrip } from './PhoneSolveStrip'

afterEach(cleanup)

const solve = (index: number, rawMs: number, penalty: Penalty = 'none'): Solve => ({
  id: `s${index}`, rawMs, penalty, comment: '', scramble: 'R U', event: '333', createdAt: 1_000 - index,
}) as Solve

// Newest first: solve numbers run 7 down to 1.
const solves = [solve(0, 12_560), solve(1, 12_870, '+2'), solve(2, 11_020), solve(3, 13_610, 'dnf'), solve(4, 12_000), solve(5, 14_000), solve(6, 15_000)]

function setup(overrides: Partial<Parameters<typeof PhoneSolveStrip>[0]> = {}) {
  const handlers = { onSetPenalty: vi.fn(), onOpenDetails: vi.fn() }
  render(<PhoneSolveStrip solves={solves} bestMs={11_020} {...handlers} {...overrides} />)
  return handlers
}

describe('PhoneSolveStrip', () => {
  it('shows the last five results with penalties and the session best', () => {
    setup()
    const recent = within(screen.getByRole('list', { name: 'Recent solves' })).getAllByRole('button')
    expect(recent.map(button => button.textContent)).toEqual(['12.56', '12.87+', '11.02', 'DNF', '12.00'])
    expect(recent[0]).toHaveAccessibleName('Solve 7, 12.56')
    expect(recent[2]).toHaveAccessibleName('Solve 5, 11.02, session best')
  })

  it('toggles a penalty on the latest solve only', () => {
    const handlers = setup()
    fireEvent.click(screen.getByRole('button', { name: '+2' }))
    expect(handlers.onSetPenalty).toHaveBeenLastCalledWith('s0', '+2')
    fireEvent.click(screen.getByRole('button', { name: 'DNF' }))
    expect(handlers.onSetPenalty).toHaveBeenLastCalledWith('s0', 'dnf')
  })

  it('clears a penalty that is already applied', () => {
    const handlers = setup({ solves: [solve(0, 12_560, 'dnf'), ...solves.slice(1)] })
    const dnf = screen.getByRole('button', { name: 'DNF' })
    expect(dnf).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(dnf)
    expect(handlers.onSetPenalty).toHaveBeenLastCalledWith('s0', 'none')
  })

  it('opens details for notes and older results without offering Delete', () => {
    const handlers = setup()
    expect(screen.getByRole('group', { name: 'Solve 7 actions' }).querySelectorAll('button')).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Note' }))
    expect(handlers.onOpenDetails).toHaveBeenLastCalledWith('s0', 1)
    fireEvent.click(screen.getByRole('button', { name: 'Solve 5, 11.02, session best' }))
    expect(handlers.onOpenDetails).toHaveBeenLastCalledWith('s2', 1)
  })

  it('locks every control while the timer is active', () => {
    const handlers = setup({ disabled: true })
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: '+2' }))
    expect(handlers.onSetPenalty).not.toHaveBeenCalled()
  })

  it('explains the empty state without any actions', () => {
    setup({ solves: [] })
    expect(screen.getByText('Your latest solves appear here.')).toBeVisible()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('disables penalty toggles when the latest solve was penalized from inspection', () => {
    const locked: Solve = { ...solve(0, 12_560, '+2'), inspectionPenalty: '+2' }
    const handlers = setup({ solves: [locked, ...solves.slice(1)] })
    expect(screen.getByRole('button', { name: '+2' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'DNF' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Note' })).toBeEnabled()
    fireEvent.click(screen.getByRole('button', { name: '+2' }))
    expect(handlers.onSetPenalty).not.toHaveBeenCalled()
  })
})
