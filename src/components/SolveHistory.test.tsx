import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Solve } from '../types'
import { SolveHistory } from './SolveHistory'

const solve: Solve = {
  id: 'solve-a',
  event: '333',
  rawMs: 12_340,
  penalty: 'none',
  scramble: "R U R' U' F2 D L2 B' R2 U2",
  comment: '',
  createdAt: 1_700_000_000_000,
}

function renderHistory(onSetComment: (id: string, comment: string) => boolean) {
  const onNotify = vi.fn()
  render(
    <SolveHistory
      solves={[solve]}
      onSetPenalty={vi.fn()}
      onDelete={vi.fn()}
      onSetComment={onSetComment}
      onNotify={onNotify}
    />,
  )
  fireEvent.click(screen.getByTestId('history-main'))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Add comment' }))
  const input = screen.getByRole('textbox', { name: 'Solve comment' })
  fireEvent.change(input, { target: { value: '  Draft note  ' } })
  return { input, onNotify }
}

describe('SolveHistory comment editing', () => {
  afterEach(cleanup)

  it('has no save button and saves the trimmed comment on blur without closing', () => {
    const onSetComment = vi.fn().mockReturnValue(true)
    const { input, onNotify } = renderHistory(onSetComment)
    expect(screen.queryByRole('button', { name: /save|cancel/i })).toBeNull()

    fireEvent.blur(input)

    expect(onSetComment).toHaveBeenCalledExactlyOnceWith('solve-a', 'Draft note')
    expect(onNotify).not.toHaveBeenCalled()
    expect(input).toBeInTheDocument()
  })

  it('saves an unfinished draft when Escape closes the menu', () => {
    const onSetComment = vi.fn().mockReturnValue(true)
    const { input } = renderHistory(onSetComment)

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(input).not.toBeInTheDocument()
    expect(onSetComment).toHaveBeenCalledExactlyOnceWith('solve-a', 'Draft note')
  })

  it('keeps the draft and offers a retry when the comment is not durable', () => {
    const onSetComment = vi.fn().mockReturnValueOnce(false).mockReturnValue(true)
    const { input } = renderHistory(onSetComment)

    fireEvent.blur(input)
    expect(input).toHaveValue('  Draft note  ')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The comment was not saved',
    )

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onSetComment).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('opens and focuses the comment box on typing, and saves and closes on Enter', async () => {
    const onSetComment = vi.fn().mockResolvedValueOnce(true)
    render(
      <SolveHistory
        solves={[{ ...solve, comment: 'F2L' }]}
        onSetPenalty={vi.fn()}
        onDelete={vi.fn()}
        onSetComment={onSetComment}
        onNotify={vi.fn()}
      />,
    )
    const trigger = screen.getByTestId('history-main')
    fireEvent.click(trigger)
    expect(screen.queryByRole('textbox', { name: 'Solve comment' })).toBeNull()

    // Space and shortcut chords do not open the comment box.
    fireEvent.keyDown(document, { key: ' ' })
    fireEvent.keyDown(document, { key: 'c', ctrlKey: true })
    expect(screen.queryByRole('textbox', { name: 'Solve comment' })).toBeNull()

    // Typing a printable character mounts and focuses the comment box at the end.
    fireEvent.keyDown(document, { key: '!' })
    const input = screen.getByRole('textbox', { name: 'Solve comment' }) as HTMLTextAreaElement
    expect(input).toHaveFocus()
    expect(input.selectionStart).toBe(3)
    expect(input.selectionEnd).toBe(3)

    fireEvent.change(input, { target: { value: 'F2L skip' } })
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true })
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true })
    expect(input).toBeInTheDocument()
    expect(onSetComment).not.toHaveBeenCalled()

    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull())
    expect(onSetComment).toHaveBeenCalledExactlyOnceWith('solve-a', 'F2L skip')
    expect(trigger).not.toHaveFocus()
  })

  it('keeps the menu open with the draft when Enter cannot save', () => {
    const onSetComment = vi.fn().mockReturnValue(false)
    const { input } = renderHistory(onSetComment)

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(input).toBeInTheDocument()
    expect(input).toHaveValue('  Draft note  ')
    expect(screen.getByRole('alert')).toHaveTextContent('The comment was not saved')
  })

  it('focuses the comment box on typing in one-line views and closes on Enter', () => {
    const onSetComment = vi.fn().mockReturnValue(true)
    render(
      <SolveHistory
        view="averages"
        solves={[solve]}
        onSetPenalty={vi.fn()}
        onDelete={vi.fn()}
        onSetComment={onSetComment}
        onNotify={vi.fn()}
      />,
    )
    const trigger = screen.getByTestId('latest-main')
    fireEvent.click(trigger)
    const input = screen.getByRole('textbox', { name: 'Solve comment' })
    expect(input).not.toHaveFocus()

    fireEvent.keyDown(document, { key: 'g' })
    expect(input).toHaveFocus()
    fireEvent.change(input, { target: { value: 'good cross' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(screen.queryByRole('menu')).toBeNull()
    expect(onSetComment).toHaveBeenCalledExactlyOnceWith('solve-a', 'good cross')
    expect(trigger).not.toHaveFocus()
  })

  it('does not steal typing into the comment box while the timer is active', () => {
    render(
      <SolveHistory
        solves={[solve]}
        timerActive
        onSetPenalty={vi.fn()}
        onDelete={vi.fn()}
        onSetComment={vi.fn().mockReturnValue(true)}
        onNotify={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByTestId('history-main'))
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.keyDown(document, { key: 'a' })
    expect(screen.queryByRole('textbox', { name: 'Solve comment' })).toBeNull()
  })

  it('closes an open menu when a solve starts, and keeps the typed comment', () => {
    const onSetComment = vi.fn().mockReturnValue(true)
    const history = (timerActive: boolean) => (
      <SolveHistory solves={[solve]} timerActive={timerActive} onSetPenalty={vi.fn()} onDelete={vi.fn()}
        onSetComment={onSetComment} onNotify={vi.fn()} />
    )
    const { rerender } = render(history(false))
    fireEvent.click(screen.getByTestId('history-main'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Add comment' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Solve comment' }), { target: { value: 'Draft note' } })

    rerender(history(true))
    expect(screen.queryByRole('menu')).toBeNull()
    expect(onSetComment).toHaveBeenCalledExactlyOnceWith('solve-a', 'Draft note')

    rerender(history(false))
    expect(screen.queryByRole('menu')).toBeNull()
  })
})

describe('csTimer Solves', () => {
  afterEach(cleanup)
  const solves = Array.from({ length: 13 }, (_, i) => ({
    ...solve, id: String(13 - i), rawMs: (13 - i) * 1000,
  }))
  const props = {
    solves, onSetPenalty: vi.fn(), onDelete: vi.fn(), onSetComment: () => true,
    onNotify: vi.fn(), onOpenDetails: vi.fn(),
  }

  it.each([false, true])('uses the menu preference independently of compact=%s', compact => {
    const details = vi.fn()
    const { rerender } = render(<SolveHistory {...props} compact={compact} onOpenDetails={details} />)
    const trigger = screen.getAllByTestId('history-main')[0]!
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu')
    fireEvent.click(trigger)
    expect(screen.getByRole('menu', { name: 'Solve 13 actions' })).toBeVisible()
    expect(details).not.toHaveBeenCalled()
    fireEvent.keyDown(document, { key: 'Escape' })
    rerender(<SolveHistory {...props} compact={compact} onOpenDetails={details} csTimerSolveMenu />)
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog')
    fireEvent.click(trigger)
    expect(details).toHaveBeenCalledWith('13', 1)
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it.each(['list', 'pace'] as const)('shows the phases of a phased solve in its %s menu', (view) => {
    const phased = props.solves.map((solve, index) => index < 2 ? { ...solve, rawMs: 12_000, phaseSplitsMs: [4_500] } : solve)
    render(<SolveHistory {...props} view={view} solves={phased} phases={['Memo', 'Execution']} />)
    const rows = screen.getAllByTestId('history-main')
    fireEvent.click(rows[0]!)
    expect(screen.getByTestId('solve-phases')).toHaveTextContent('Memo4.50Execution7.50')
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(rows[3]!)
    expect(screen.getByRole('menu')).toBeVisible()
    expect(screen.queryByTestId('solve-phases')).toBeNull()
  })

  it('keeps record identity and chronological windows through sorting and search', () => {
    const details = vi.fn()
    const times = [12330,11850,14170,12710,13230,10960,12560,13480,11920,11580,12630,12940]
    const sample = times.map((rawMs, i) => ({ ...solve, rawMs, id: String(i + 1), comment: i === 9 ? 'PLL skip' : '' })).reverse()
    render(<SolveHistory {...props} solves={sample} compact onOpenDetails={details} />)
    expect(screen.getByRole('button', { name: 'Solve 10, ao5 12.02' })).toHaveAttribute('data-record', 'true')
    expect(screen.getByRole('button', { name: 'Solve 12, ao5 12.50' })).not.toHaveAttribute('data-record', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Sort by time' }))
    expect(screen.getAllByTestId('history-time')[0]).toHaveTextContent('10.96')
    fireEvent.click(screen.getByRole('button', { name: 'Find a solve' }))
    const input = screen.getByRole('searchbox')
    fireEvent.change(input, { target: { value: 'skip' } })
    expect(screen.getAllByTestId('history-time')).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Solve 10, ao5 12.02' }))
    expect(details).toHaveBeenCalledWith('10', 5)
    fireEvent.change(input, { target: { value: '#1' } })
    expect(screen.getAllByTestId('history-time')).toHaveLength(1)
    fireEvent.change(input, { target: { value: 'no results' } })
    expect(screen.getByText('No matching solves.')).toBeVisible()
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.getAllByTestId('history-time')).toHaveLength(12)
  })

  it('sorts effective times both ways and highlights only strict improvements', () => {
    const sample = [
      { ...solve, id: '4', rawMs: 9000, penalty: 'dnf' as const },
      { ...solve, id: '3', rawMs: 11000 },
      { ...solve, id: '2', rawMs: 9000, penalty: '+2' as const },
      { ...solve, id: '1', rawMs: 12000 },
    ]
    render(<SolveHistory {...props} compact solves={sample} />)
    const times = () => screen.getAllByTestId('history-time')
    expect(times().map(row => row.dataset.record)).toEqual(['false', 'false', 'true', 'true'])
    const sort = screen.getByRole('button', { name: 'Sort by time' })
    fireEvent.click(sort)
    expect(times().map(row => row.textContent)).toEqual(['11.00', '11.00+', '12.00', 'DNF'])
    fireEvent.click(sort)
    expect(times().map(row => row.textContent)).toEqual(['12.00', '11.00', '11.00+', 'DNF'])
    fireEvent.click(sort)
    expect(times().map(row => row.textContent)).toEqual(['DNF', '11.00', '11.00+', '12.00'])
  })

  it('ends each window at its own solve and leaves incomplete averages inactive', () => {
    const { rerender } = render(<SolveHistory {...props} compact />)
    fireEvent.click(screen.getByRole('button', { name: 'Solve 12, ao5 10.00' }))
    expect(props.onOpenDetails).toHaveBeenCalledWith('12', 5)
    fireEvent.click(screen.getByRole('button', { name: 'Solve 12, ao12 6.50' }))
    expect(props.onOpenDetails).toHaveBeenCalledWith('12', 12)
    expect(screen.queryByRole('button', { name: /Solve 11, ao12/ })).toBeNull()
    rerender(<SolveHistory {...props} compact showAo5={false} />)
    expect(screen.queryByText('ao5')).toBeNull()
    expect(screen.getByText('ao12')).toBeVisible()
    rerender(<SolveHistory {...props} compact showAo12={false} />)
    expect(screen.queryByText('ao12')).toBeNull()
    expect(screen.getByText('ao5')).toBeVisible()
  })

  it('applies penalties, custom trimming and precision, and reuses the dialog on classic rows', () => {
    const changed = solves.map((item, i) => i < 2 ? { ...item, penalty: 'dnf' as const } : item)
    const { rerender } = render(<SolveHistory {...props} compact solves={changed} />)
    expect(screen.getByRole('button', { name: 'Solve 13, ao5 DNF' })).toBeVisible()
    rerender(<SolveHistory {...props} compact solves={changed} precision="tenths"
      trimming={{ better: 'median', worse: 'auto' }} />)
    expect(screen.getByRole('button', { name: 'Solve 13, ao5 11.0' })).toBeVisible()
    rerender(<SolveHistory {...props} csTimerSolveMenu />)
    fireEvent.click(screen.getAllByTestId('history-main')[0]!)
    expect(props.onOpenDetails).toHaveBeenCalledWith('13', 1)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.getAllByTestId('solve-plus-two')).toHaveLength(13)
  })
})

describe('one-line Solves views', () => {
  afterEach(cleanup)
  const solves = Array.from({ length: 13 }, (_, i) => ({
    ...solve, id: String(13 - i), rawMs: (13 - i) * 1000,
  }))
  const props = {
    solves, onSetPenalty: vi.fn(), onDelete: vi.fn(), onSetComment: () => true,
    onNotify: vi.fn(), onOpenDetails: vi.fn(),
  }

  it('keeps the detailed list unless a view is chosen, and lets the csTimer table win', () => {
    const { rerender } = render(<SolveHistory {...props} />)
    expect(screen.queryByTestId('latest-solve')).toBeNull()
    expect(screen.getAllByText(solve.scramble)).toHaveLength(13)
    rerender(<SolveHistory {...props} view="averages" />)
    expect(screen.getByTestId('latest-solve')).toBeVisible()
    expect(screen.queryByText(solve.scramble)).toBeNull()
    rerender(<SolveHistory {...props} view="averages" compact />)
    expect(screen.queryByTestId('latest-solve')).toBeNull()
    expect(screen.getByRole('button', { name: 'Find a solve' })).toBeVisible()
  })

  it('pins the latest solve once, but sorts the whole session', () => {
    render(<SolveHistory {...props} view="averages" />)
    expect(screen.getByTestId('latest-time')).toHaveTextContent('13.00')
    expect(screen.getAllByTestId('history-row')).toHaveLength(12)
    fireEvent.click(screen.getByRole('button', { name: 'Add +2 penalty to solve 13' }))
    expect(props.onSetPenalty).toHaveBeenCalledWith('13', '+2')
    fireEvent.click(screen.getByRole('button', { name: 'Sort by time' }))
    fireEvent.click(screen.getByRole('button', { name: 'Sort by time' }))
    expect(screen.getAllByTestId('history-time').map(node => node.textContent)[0]).toBe('13.00')
    expect(screen.getAllByTestId('history-row')).toHaveLength(13)
    fireEvent.click(screen.getByRole('button', { name: 'Solve 12, ao5 10.00' }))
    expect(props.onOpenDetails).toHaveBeenCalledWith('12', 5)
  })

  it.each([
    ['list', {}],
    ['averages', { view: 'averages' as const }],
    ['pace', { view: 'pace' as const }],
    ['csTimer table', { compact: true }],
  ])('keeps the open menu on the clicked solve while hovering others in the %s', (_, layout) => {
    render(<SolveHistory {...props} {...layout} />)
    const rows = screen.getAllByTestId('history-main')
    fireEvent.click(rows[1]!)
    const name = screen.getByRole('menu').getAttribute('aria-label')
    fireEvent.mouseEnter(rows[2]!)
    expect(screen.getByRole('menu')).toHaveAttribute('aria-label', name)
    fireEvent.pointerDown(rows[2]!)
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(rows[2]!)
    expect(screen.getByRole('menu')).not.toHaveAttribute('aria-label', name)
  })

  it('opens the solve card or the csTimer dialog from the pinned solve', () => {
    const { rerender } = render(<SolveHistory {...props} view="pace" />)
    fireEvent.click(screen.getByTestId('latest-main'))
    const card = screen.getByRole('menu', { name: 'Solve 13 actions' })
    expect(card).toHaveTextContent(solve.scramble)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }))
    expect(props.onDelete).toHaveBeenCalledWith('13')
    rerender(<SolveHistory {...props} view="pace" csTimerSolveMenu />)
    fireEvent.click(screen.getByTestId('latest-main'))
    expect(props.onOpenDetails).toHaveBeenCalledWith('13', 1)
  })

  it.each(['list', 'pace'] as const)('shows when the solve was done, to the second, in the %s menu', view => {
    const createdAt = new Date(2026, 0, 1, 23, 46, 5).getTime()
    const exact = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' }).format(createdAt)
    const { rerender } = render(<SolveHistory {...props} solves={[{ ...solve, createdAt }]} view={view} />)
    fireEvent.click(screen.getByTestId(view === 'list' ? 'history-main' : 'latest-main'))
    const menu = screen.getByRole('menu', { name: 'Solve 1 actions' })
    expect(menu).toHaveTextContent(exact)
    expect(exact).toMatch(/46.05/)
    rerender(<SolveHistory {...props} solves={[{ ...solve, createdAt: Number.NaN }]} view={view} />)
    expect(menu).toHaveTextContent('Unknown date')
  })

  it('keeps every attempt under its round in competition sessions', () => {
    const attempts = solves.slice(8)
    render(<SolveHistory {...props} solves={attempts} view="averages" competition={{
      format: { type: 'ao', size: 5 },
      rounds: [{
        id: 'r1', number: 1, solves: [...attempts].reverse(), attemptCount: 5, complete: true,
        contested: false, result: { status: 'value', ms: 3000 }, attempts: [],
      }],
    }} />)
    expect(screen.getAllByTestId('history-row')).toHaveLength(5)
    expect(screen.getByTestId('latest-solve')).toBeVisible()
  })

  it('handles empty, single and all-DNF sessions', () => {
    const { rerender } = render(<SolveHistory {...props} solves={[]} view="pace" />)
    expect(screen.getByText('No solves yet.')).toBeVisible()
    expect(screen.getByTestId('solves-mean')).toHaveTextContent('Mean —')
    rerender(<SolveHistory {...props} solves={[{ ...solve, penalty: 'dnf' }]} view="pace" />)
    expect(screen.getByTestId('latest-time')).toHaveTextContent('DNF')
    expect(screen.queryAllByTestId('history-row')).toHaveLength(0)
  })

  it('keeps compact solve card penalty buttons labeled +2 and DNF when active', () => {
    const dnfSolve = { ...solve, id: '13', penalty: 'dnf' as const }
    const { rerender } = render(<SolveHistory {...props} solves={[dnfSolve]} view="averages" />)
    fireEvent.click(screen.getByTestId('latest-main'))
    const card = screen.getByRole('menu', { name: 'Solve 1 actions' })
    const dnfButton = card.querySelector<HTMLButtonElement>('[data-penalty="dnf"]')!
    expect(dnfButton).toHaveTextContent('DNF')
    expect(dnfButton).not.toHaveTextContent('Remove')
    expect(dnfButton).toHaveClass('is-active')
    expect(dnfButton).toHaveAttribute('title', 'Remove DNF')

    rerender(<SolveHistory {...props} solves={[{ ...solve, id: '13', penalty: '+2' as const }]} view="averages" />)
    const plusTwoButton = screen.getByRole('menu', { name: 'Solve 1 actions' }).querySelector<HTMLButtonElement>('[data-penalty="+2"]')!
    expect(plusTwoButton).toHaveTextContent('+2')
    expect(plusTwoButton).not.toHaveTextContent('Remove')
    expect(plusTwoButton).toHaveClass('is-active')
    expect(plusTwoButton).toHaveAttribute('title', 'Remove +2 penalty')
  })

  it.each([undefined, 'averages'] as const)('offers a PB card only for a personal best (%s)', view => {
    const best = { id: '1', size: 1, mean: false }
    const findBests = vi.fn((id: string) => id === '1' ? [best] : [])
    const onOpenPbCard = vi.fn()
    const solves = ['2', '1'].map(id => ({ ...solve, id }))
    const { rerender } = render(<SolveHistory {...props} solves={solves.slice(1)} view={view} findBests={findBests} onOpenPbCard={onOpenPbCard} />)
    expect(findBests).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId(view ? 'latest-main' : 'history-main'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'PB card' }))
    expect(onOpenPbCard).toHaveBeenCalledWith([best])
    expect(screen.queryByRole('menu')).toBeNull()

    rerender(<SolveHistory {...props} solves={solves} view={view} findBests={findBests} onOpenPbCard={onOpenPbCard} />)
    fireEvent.click(screen.getAllByTestId(view ? 'latest-main' : 'history-main')[0]!)
    expect(screen.getByRole('menu', { name: 'Solve 2 actions' })).toBeVisible()
    expect(screen.queryByRole('menuitem', { name: 'PB card' })).toBeNull()
  })

  it.each(['list', 'averages'] as const)('toggles the 2D scramble net in the %s solve menu', view => {
    const target = view === 'list' ? 'history-main' : 'latest-main'
    render(<SolveHistory {...props} solves={[solve]} view={view} drawScrambleMode="net" />)
    fireEvent.click(screen.getByTestId(target))
    const show = screen.getByRole('menuitem', { name: 'Show 2D net' })
    expect(show).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('solve-scramble-diagram')).toBeNull()

    fireEvent.click(show)
    const hide = screen.getByRole('menuitem', { name: 'Hide 2D net' })
    expect(hide).toHaveAttribute('aria-expanded', 'true')
    const diagram = screen.getByTestId('solve-scramble-diagram')
    expect(diagram).toHaveAttribute('data-mode', 'net')
    expect(diagram.querySelector('[data-testid="scramble-net"]')).toHaveAttribute('data-size', '3')

    fireEvent.click(hide)
    expect(screen.queryByTestId('solve-scramble-diagram')).toBeNull()
    expect(screen.getByRole('menuitem', { name: 'Show 2D net' })).toHaveAttribute('aria-expanded', 'false')
  })

  it('uses 3D labels when drawScrambleMode is 3d and resets when switching solves', () => {
    const twoSolves = [
      { ...solve, id: 's2', scramble: "R U R' U'" },
      { ...solve, id: 's1', scramble: "F' L2 D" },
    ]
    render(<SolveHistory {...props} solves={twoSolves} drawScrambleMode="3d" />)
    const rows = screen.getAllByTestId('history-main')
    fireEvent.click(rows[0]!)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show 3D' }))
    expect(screen.getByRole('menuitem', { name: 'Hide 3D' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('solve-scramble-diagram')).toHaveAttribute('data-mode', '3d')

    fireEvent.click(rows[1]!)
    expect(screen.getByRole('menuitem', { name: 'Show 3D' })).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('solve-scramble-diagram')).toBeNull()
  })

  it('shows unavailable text for non-cube 2D nets, navigates MBLD cubes, and hides the button when unscrambled', () => {
    const pyramSolve: Solve = { ...solve, id: 'p1', event: 'pyram', scramble: 'U R L B' }
    const mbldSolve: Solve = { ...solve, id: 'm1', event: '333mbf', scramble: '1) x\n2) y\n3) R' }
    const miscSolve: Solve = { ...solve, id: 'x1', event: 'misc', scramble: 'custom' }
    const emptySolve: Solve = { ...solve, id: 'e1', event: '333', scramble: '   ' }
    const { rerender } = render(<SolveHistory {...props} solves={[pyramSolve]} drawScrambleMode="net" />)
    fireEvent.click(screen.getByTestId('history-main'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show 2D net' }))
    expect(screen.getByTestId('solve-scramble-unavailable')).toHaveTextContent('2D net is not available for Pyraminx')

    rerender(<SolveHistory {...props} solves={[mbldSolve]} drawScrambleMode="net" />)
    fireEvent.click(screen.getByTestId('history-main'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Show 2D net' }))
    const picker = screen.getByRole('group', { name: 'Cube to draw' })
    expect(picker).toHaveTextContent('Cube 1 of 3')
    fireEvent.click(screen.getByRole('button', { name: 'Next cube' }))
    expect(picker).toHaveTextContent('Cube 2 of 3')

    rerender(<SolveHistory {...props} solves={[miscSolve]} drawScrambleMode="net" />)
    fireEvent.click(screen.getByTestId('history-main'))
    expect(screen.queryByRole('menuitem', { name: /Show (2D net|3D)/ })).toBeNull()

    rerender(<SolveHistory {...props} solves={[emptySolve]} drawScrambleMode="net" />)
    fireEvent.click(screen.getByTestId('history-main'))
    expect(screen.queryByRole('menuitem', { name: /Show (2D net|3D)/ })).toBeNull()
  })

  it('disables penalty buttons and menu actions for solves penalized from inspection', () => {
    const lockedSolve: Solve = {
      ...solve,
      id: 'insp-1',
      penalty: '+2',
      inspectionPenalty: '+2',
    }
    render(<SolveHistory {...props} solves={[lockedSolve]} />)
    expect(screen.getByTestId('solve-plus-two')).toBeDisabled()
    expect(screen.getByTestId('solve-dnf')).toBeDisabled()
    fireEvent.click(screen.getByTestId('history-main'))
    expect(screen.getByRole('menuitem', { name: 'Remove +2 penalty' })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: 'Mark as DNF' })).toBeDisabled()
    expect(screen.getByRole('menuitem', { name: 'Delete solve' })).toBeEnabled()
  })
})
