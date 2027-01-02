import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_AVERAGE_TRIMMING } from '../../lib/averageTrimming'
import type { PracticeGoal } from '../../lib/practiceGoal'
import { createEmptyTrainingData } from '../../lib/training/storage'
import type { Session, Solve } from '../../types'
import GoalDialog from './GoalDialog'
import { GoalsButton } from './GoalsButton'
import GoalsDialog from './GoalsDialog'
import { TodayCard, type TodayProps } from './TodayCard'

const NOW = new Date(2026, 11, 29, 12).getTime()
const GOAL: PracticeGoal = { event: '333', average: 'ao5', targetMs: 15_000, minutes: 30, setAt: NOW - 3_600_000, pinned: true }
const SECOND: PracticeGoal = { ...GOAL, event: '222', average: 'ao12', targetMs: 4_000, pinned: false }
const sessionOf = (times: number[]) => ({
  id: 'a', name: 'a', event: '333', createdAt: 0, updatedAt: 0,
  solves: times.map((rawMs, index): Solve => ({ id: `s${index}`, event: '333', rawMs, penalty: 'none', scramble: '', comment: '', createdAt: NOW - index * 60_000 })),
}) as unknown as Session
const today = (change: Partial<TodayProps> = {}): TodayProps => ({
  goals: [GOAL], shownGoal: null, onShowGoal: vi.fn(), sessions: [sessionOf([15_620, 15_620, 15_620, 15_620, 15_620])], training: createEmptyTrainingData(), trimming: DEFAULT_AVERAGE_TRIMMING,
  disabled: false, solvesReady: () => false, onEditGoal: vi.fn(), onPinGoal: vi.fn(), onStartSolves: vi.fn(), onStartTraining: vi.fn(), ...change,
})

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
})
beforeEach(() => { vi.useFakeTimers({ now: NOW, toFake: ['Date'] }) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('Today', () => {
  it('asks for a goal until one is set', () => {
    const props = today({ goals: [] })
    render(<TodayCard today={props} />)
    const card = screen.getByRole('region', { name: 'Today' })
    expect(card.textContent).toContain("Set a time to beat, and today's practice will show here.")
    fireEvent.click(screen.getByRole('button', { name: 'Set a goal' }))
    expect(props.onEditGoal).toHaveBeenCalledExactlyOnceWith(null)
  })

  it('shows the goal, the average and the three blocks', () => {
    const props = today()
    render(<TodayCard today={props} />)
    expect(screen.queryByRole('button', { name: 'Set a goal' })).toBeNull()
    const card = screen.getByRole('region', { name: 'Today' })
    expect(card.textContent).toContain('3×3 ao5 under 15.00')
    expect(screen.getByTestId('today-current').textContent).toBe('15.62')
    expect(card.textContent).toContain('0.62 to go')
    const rows = within(card).getAllByRole('listitem').map((row) => row.textContent)
    expect(rows[0]).toContain('Cross0 of 10')
    expect(rows[1]).toMatch(/^Weak (OLL|PLL) cases0 of 30/)
    expect(rows[2]).toContain('Solves5 of 20')

    fireEvent.click(screen.getByRole('button', { name: 'Start Cross' }))
    expect(props.onStartTraining).toHaveBeenCalledWith(expect.objectContaining({ categoryId: 'cross:execution' }), new Date(2026, 11, 29).getTime())
    fireEvent.click(screen.getByRole('button', { name: 'Continue Solves' }))
    expect(props.onStartSolves).toHaveBeenCalledExactlyOnceWith(GOAL)
  })

  it('needs no solves button on a Timer that is ready for them', () => {
    render(<TodayCard today={today({ solvesReady: () => true })} />)
    expect(screen.queryByRole('button', { name: /Solves/ })).toBeNull()
  })

  it('says when the goal is reached and offers a faster one', () => {
    const props = today({ sessions: [sessionOf(Array(20).fill(14_000))] })
    render(<TodayCard today={props} />)
    expect(screen.getByRole('status').textContent).toMatch(/^Goal reached .+\. Set a faster goal$/)
    expect(screen.getByText('Done')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Set a faster goal' }))
    expect(props.onEditGoal).toHaveBeenCalledExactlyOnceWith(GOAL)
  })

  it('counts down to the first average', () => {
    render(<TodayCard today={today({ sessions: [sessionOf([15_000, 15_000])] })} />)
    expect(screen.getByRole('region', { name: 'Today' }).textContent).toContain('3 solves until your first ao5')
  })
})

describe('several goals', () => {
  const goals = [SECOND, GOAL]

  it('shows the pinned goal first and lists the others', () => {
    const props = today({ goals })
    const { rerender } = render(<TodayCard today={props} />)
    const list = within(screen.getByRole('group', { name: 'Goals' }))
    expect(screen.getByText('3×3 ao5 under 15.00')).toBeTruthy()
    expect(list.getByRole('button', { name: '3×3 ao5, pinned' })).toHaveAttribute('aria-pressed', 'true')
    expect(list.getAllByRole('button').map((button) => button.textContent)).toEqual(['3×3 ao5', '2×2 ao12'])
    fireEvent.click(list.getByRole('button', { name: '2×2 ao12' }))
    expect(props.onShowGoal).toHaveBeenCalledExactlyOnceWith('222:ao12')

    rerender(<TodayCard today={{ ...props, shownGoal: '222:ao12' }} />)
    expect(screen.getByText('2×2 ao12 under 4.00')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Edit goal' }))
    expect(props.onEditGoal).toHaveBeenLastCalledWith(SECOND)
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }))
    expect(props.onEditGoal).toHaveBeenLastCalledWith(null)
  })

  it('pins the goal on screen, or takes it out of the top bar', () => {
    const props = today({ goals, shownGoal: '222:ao12' })
    const { rerender } = render(<TodayCard today={props} />)
    const pin = () => screen.getByRole('button', { name: 'Pin to the top bar' })
    expect(pin()).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(pin())
    expect(props.onPinGoal).toHaveBeenLastCalledWith('222:ao12')
    rerender(<TodayCard today={{ ...props, shownGoal: '333:ao5' }} />)
    expect(pin()).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(pin())
    expect(props.onPinGoal).toHaveBeenLastCalledWith(null)
  })

  it('falls back when the goal on screen is gone, and uses a menu in a tool panel', () => {
    render(<TodayCard small today={today({ goals: [SECOND, { ...GOAL, pinned: false }], shownGoal: '444:ao5' })} />)
    expect(screen.queryByRole('group', { name: 'Goals' })).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Goal' }).textContent).toBe('2×2 ao12 < 4.00')
  })
})

describe('the goals button', () => {
  const show = (change: Partial<Parameters<typeof GoalsButton>[0]> = {}) => {
    const onOpen = vi.fn()
    render(<GoalsButton goal={GOAL} sessions={today().sessions} training={createEmptyTrainingData()} dock={false} locked={false} onOpen={onOpen} {...change} />)
    return { onOpen, button: screen.getByTestId('goals-button') }
  }

  it('says each part of today and draws a bar for it', () => {
    const { onOpen, button } = show()
    expect(button).toHaveAccessibleName(/^Today's goals\. 3×3 ao5 under 15\.00\. Cross 0 of 10, Weak (OLL|PLL) cases 0 of 30, Solves 5 of 20$/)
    expect([...button.querySelectorAll('.goals-shortcut-bar > span')].map((bar) => (bar as HTMLElement).style.width)).toEqual(['0%', '0%', '25%'])
    fireEvent.click(button)
    expect(onOpen).toHaveBeenCalledOnce()
  })

  it('has only solves for another puzzle, and is locked while timing', () => {
    const { button } = show({ goal: { ...GOAL, event: '333bf' }, locked: true })
    expect(button).toHaveAccessibleName("Today's goals. 3×3 BLD ao5 under 15.00. Solves 0 of 40")
    expect(button).toBeDisabled()
  })

  it('opens a window that closes when practice starts', () => {
    const props = today()
    const onClose = vi.fn()
    render(<GoalsDialog today={props} onClose={onClose} />)
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Goals' })).getByRole('button', { name: 'Start Cross' }))
    expect(onClose).toHaveBeenCalledOnce()
    expect(props.onStartTraining).toHaveBeenCalledOnce()
  })
})

describe('the goal window', () => {
  const sessions = [sessionOf([15_620, 15_620, 15_620, 15_620, 15_620])]
  const onRemove = vi.fn()
  const open = (goal: PracticeGoal | null, goals = goal ? [goal] : []) => {
    const onSave = vi.fn()
    render(<GoalDialog goal={goal} goals={goals} onRemove={onRemove} defaultEvent="333" sessions={sessions} trimming={DEFAULT_AVERAGE_TRIMMING} onSave={onSave} onClose={() => {}} />)
    return onSave
  }
  const target = (value: string) => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Target time' }), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
  }

  it('saves a new goal from now', () => {
    const onSave = open(null)
    target('')
    expect(screen.getByRole('alert').textContent).toBe('Enter a target time.')
    target('14.5')
    expect(onSave).toHaveBeenCalledWith({ event: '333', average: 'ao100', targetMs: 14_500, minutes: 30, setAt: NOW })
    expect(screen.queryByRole('button', { name: 'Remove goal' })).toBeNull()
  })

  it('asks for a faster time when the goal is already beaten', () => {
    const onSave = open(GOAL)
    target('16')
    expect(screen.getByRole('alert').textContent).toBe('Your ao5 is already 15.62. Choose a faster time.')
    expect(onSave).not.toHaveBeenCalled()
  })

  it('keeps the start of an unchanged goal and can remove it', () => {
    const onSave = open(GOAL)
    fireEvent.click(screen.getByRole('button', { name: 'Save goal' }))
    const { pinned: _pinned, ...same } = GOAL
    expect(onSave).toHaveBeenLastCalledWith(same)
    fireEvent.click(screen.getByRole('button', { name: 'Remove goal' }))
    expect(onRemove).toHaveBeenCalledOnce()
  })

  it('has one goal for each event and average', () => {
    const taken = { ...GOAL, average: 'ao100' } as const
    const onSave = open(null, [taken])
    target('12')
    expect(screen.getByRole('alert').textContent).toBe('You already have a goal for 3×3 ao100. Edit that one instead.')
    expect(onSave).not.toHaveBeenCalled()
  })
})
