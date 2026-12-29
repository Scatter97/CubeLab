import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { phasesWithoutBluetooth } from '../lib/phases'
import type { Solve } from '../types'
import { PhaseStrip } from './PhaseStrip'

const solve = (id: string, rawMs: number, phaseSplitsMs?: number[], penalty: Solve['penalty'] = 'none'): Solve => ({
  id, rawMs, penalty, event: '333', scramble: '', comment: '', createdAt: 1,
  ...(phaseSplitsMs ? { phaseSplitsMs } : {}),
})
const props = { phases: ['Memo', 'Execution'], useMilliseconds: false, hideRunningTimes: false }
const items = () => [...screen.getByTestId('phase-strip').children] as HTMLElement[]
const times = () => items().map((item) => within(item).getByText(/^[\d.–]+$/, { selector: 'strong' }).textContent)
const means = () => items().map((item) => item.querySelector('.phase-strip-mean')!.textContent?.trim())

describe('PhaseStrip', () => {
  afterEach(cleanup)

  it('shows the last solve and the session means while the timer is ready', () => {
    render(<PhaseStrip {...props} state={{ status: 'idle' }}
      solves={[solve('b', 10_000, [4_000]), solve('a', 14_000, [6_000]), solve('dnf', 90_000, [80_000], 'dnf')]} />)
    expect(times()).toEqual(['4.00', '6.00'])
    expect(means()).toEqual(['mean 5.00', 'mean 7.00'])
    expect(items().some((item) => item.hasAttribute('data-current'))).toBe(false)
  })

  it('shows dashes before the first solve and for a solve without splits', () => {
    const { rerender } = render(<PhaseStrip {...props} state={{ status: 'idle' }} solves={[]} />)
    expect(times()).toEqual(['–', '–'])
    expect(means()).toEqual(['', ''])
    rerender(<PhaseStrip {...props} state={{ status: 'idle' }} solves={[solve('a', 10_000)]} />)
    expect(times()).toEqual(['–', '–'])
  })

  it('marks the current phase during a solve and can hide its times', () => {
    const state = {
      status: 'running', startedAt: 0, inspectionPenalty: 'none', phases: { count: 2, splitsMs: [2_500] },
    } as unknown as Parameters<typeof PhaseStrip>[0]['state']
    const { rerender } = render(<PhaseStrip {...props} state={state} solves={[solve('a', 10_000, [4_000])]} />)
    expect(times()).toEqual(['2.50', '–'])
    expect(items().map((item) => item.dataset.current)).toEqual([undefined, 'true'])
    rerender(<PhaseStrip {...props} hideRunningTimes state={state} solves={[solve('a', 10_000, [4_000])]} />)
    expect(times()).toEqual(['–', '–'])
    expect(items()[1]!.dataset.current).toBe('true')
  })

  it('says between solves that the Bluetooth timer is not used', () => {
    const note = phasesWithoutBluetooth('keyboard')
    const { rerender } = render(<PhaseStrip {...props} note={note} state={{ status: 'idle' }} solves={[]} />)
    expect(screen.getByText('Use Space or touch here. Your Bluetooth timer can’t time phases.')).toBeInTheDocument()
    rerender(<PhaseStrip {...props} note={note} state={{ status: 'inspection', inspectionStartedAt: 0 }} solves={[]} />)
    expect(screen.queryByTestId('phase-note')).toBeNull()
  })
})
