import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ScramblePanel } from './ScramblePanel'

const baseProps = {
  event: '333' as const,
  scramble: "R U R' U' F2 D L2 B' R2 U2",
  nextScramble: "F R U' R' U' R U R' F'",
  isLoading: false,
  error: null,
  canNavigate: true,
  hasPrevious: false,
  onPrevious: vi.fn(),
  canEnter: true,
  onEnter: vi.fn(),
  onNext: vi.fn(),
  onRetry: vi.fn(),
  onNotify: vi.fn(),
  onAddToolPanel: vi.fn(),
}

describe('ScramblePanel current tool', () => {
  afterEach(cleanup)

  it('uses the standard scramble-toolbar icon button', () => {
    render(<ScramblePanel {...baseProps} />)
    const button = screen.getByTestId('current-tool-button')
    expect(button).toHaveAccessibleName(
      'Add tool panel',
    )
    expect(button).toHaveClass('icon-button')
    expect(button).not.toHaveAttribute('aria-expanded')
    // The toolbar button is an icon only: no "Current tool" text, no caret.
    expect(button).toHaveTextContent('')
    expect(button.querySelector('svg')).not.toBeNull()
    expect(button.querySelector('.scramble-tool-caret')).toBeNull()
    expect(screen.queryByTestId('tool-select-menu')).not.toBeInTheDocument()
  })

  it('adds panels without opening a tool dropdown', () => {
    const onAddToolPanel = vi.fn()
    render(
      <ScramblePanel
        {...baseProps}
        onAddToolPanel={onAddToolPanel}
      />,
    )

    fireEvent.click(screen.getByTestId('current-tool-button'))
    fireEvent.click(screen.getByTestId('current-tool-button'))
    expect(onAddToolPanel).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('disables adding when every tool is open', () => {
    render(<ScramblePanel {...baseProps} allToolsOpen />)
    expect(screen.getByTestId('current-tool-button')).toBeDisabled()
  })

  it('shows one alert and one retry action when the initial scramble fails', () => {
    const onRetry = vi.fn()
    render(
      <ScramblePanel
        {...baseProps}
        scramble={null}
        error="Could not generate a scramble."
        onRetry={onRetry}
      />,
    )

    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(
      screen.getAllByRole('button', { name: 'Retry' }),
    ).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })

  it('keeps recovery available when the queued scramble fails but the current one is visible', () => {
    render(
      <ScramblePanel
        {...baseProps}
        error="Could not generate the next scramble."
      />,
    )

    expect(screen.getByText(baseProps.scramble)).toBeInTheDocument()
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(
      screen.getByRole('button', { name: 'Retry' }),
    ).toBeInTheDocument()
  })

  it('offers an explicit reload only after retries cannot recover', () => {
    const onReload = vi.fn()
    const { rerender } = render(
      <ScramblePanel
        {...baseProps}
        scramble={null}
        error="Could not generate a scramble."
        onReload={onReload}
      />,
    )
    expect(
      screen.queryByRole('button', { name: 'Reload to recover' }),
    ).not.toBeInTheDocument()

    rerender(
      <ScramblePanel
        {...baseProps}
        scramble={null}
        error="Could not generate a scramble."
        showReload
        onReload={onReload}
      />,
    )
    const reload = screen.getByRole('button', { name: 'Reload to recover' })
    expect(reload).toBeEnabled()
    fireEvent.click(reload)
    expect(onReload).toHaveBeenCalledTimes(1)

    rerender(
      <ScramblePanel
        {...baseProps}
        scramble={null}
        error="Could not generate a scramble."
        showReload
        canReload={false}
        onReload={onReload}
      />,
    )
    expect(
      screen.getByRole('button', { name: 'Reload to recover' }),
    ).toBeDisabled()
  })
})

describe('ScramblePanel hidden scramble text', () => {
  afterEach(cleanup)

  it('keeps the toolbar and hides the visible scramble', () => {
    render(<ScramblePanel {...baseProps} hideBody />)
    expect(screen.queryByRole('button', { name: /Copy scramble/ })).not.toBeInTheDocument()
    expect(document.querySelector('.scramble-body')).toBeNull()
    expect(screen.getByText(baseProps.scramble)).toHaveClass('sr-only')
    expect(document.querySelector('.scramble-text')).toBeNull()
    expect(screen.getByRole('button', { name: 'Next scramble' })).toBeEnabled()
  })
})

describe('ScramblePanel scramble entry', () => {
  afterEach(cleanup)

  const open = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Enter scramble' }))
    return screen.getByRole('textbox', { name: 'Scramble to use' })
  }

  it('sits beside the last and next buttons and opens a focused text box', () => {
    render(<ScramblePanel {...baseProps} />)
    const names = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'))
    expect(names.indexOf('Enter scramble')).toBe(names.indexOf('Next scramble') + 1)

    const box = open()
    expect(box).toHaveFocus()
    expect(box).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Enter scramble' })).toHaveAttribute('aria-pressed', 'true')
    // The copy target is replaced, so typing cannot trigger a copy.
    expect(screen.queryByRole('button', { name: /Copy scramble/ })).not.toBeInTheDocument()
  })

  it('applies the cleaned text on Enter and returns focus to the button', () => {
    const onEnter = vi.fn()
    render(<ScramblePanel {...baseProps} onEnter={onEnter} />)
    const box = open()
    fireEvent.change(box, { target: { value: "  R U  R'\nU'  " } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onEnter).toHaveBeenCalledExactlyOnceWith(["R U R' U'"])
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enter scramble' })).toHaveFocus()
  })

  it('takes a pasted list, says how many it found and keeps Shift+Enter for a new line', () => {
    const onEnter = vi.fn()
    render(<ScramblePanel {...baseProps} event="222" onEnter={onEnter} />)
    const box = open()
    fireEvent.change(box, { target: { value: "1. R U F2 R' U2 F R\n2. F R2 U F' R U' F2" } })
    expect(box).toHaveAccessibleDescription('2 scrambles, used in order')
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true })
    expect(onEnter).not.toHaveBeenCalled()
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(onEnter).toHaveBeenCalledExactlyOnceWith(["R U F2 R' U2 F R", "F R2 U F' R U' F2"])
  })

  it('shows the place in the list and skips the rest of it', () => {
    const onLeaveList = vi.fn()
    const { rerender } = render(<ScramblePanel {...baseProps} list={{ position: 3, total: 12 }} onLeaveList={onLeaveList} />)
    expect(screen.getByTestId('scramble-list')).toHaveTextContent('3 of 12')
    fireEvent.click(screen.getByRole('button', { name: 'Skip the rest of the list' }))
    expect(onLeaveList).toHaveBeenCalledOnce()
    rerender(<ScramblePanel {...baseProps} canNavigate={false} list={{ position: 3, total: 12 }} />)
    expect(screen.getByRole('button', { name: 'Skip the rest of the list' })).toBeDisabled()
    rerender(<ScramblePanel {...baseProps} list={null} />)
    expect(screen.queryByTestId('scramble-list')).toBeNull()
  })

  it('ignores a held Enter, an empty box and Escape', () => {
    const onEnter = vi.fn()
    render(<ScramblePanel {...baseProps} onEnter={onEnter} />)
    let box = open()
    fireEvent.change(box, { target: { value: 'R U' } })
    fireEvent.keyDown(box, { key: 'Enter', repeat: true })
    expect(screen.getByRole('textbox')).toBeInTheDocument()
    fireEvent.keyDown(box, { key: 'Escape' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    box = open()
    // A cancelled draft is not kept for the next entry.
    expect(box).toHaveValue('')
    fireEvent.change(box, { target: { value: '   ' } })
    fireEvent.keyDown(box, { key: 'Enter' })
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(onEnter).not.toHaveBeenCalled()
  })

  it('closes when the timer starts or the event changes and stays closed', () => {
    const { rerender } = render(<ScramblePanel {...baseProps} />)
    fireEvent.change(open(), { target: { value: 'R U' } })
    rerender(<ScramblePanel {...baseProps} canEnter={false} />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enter scramble' })).toBeDisabled()
    rerender(<ScramblePanel {...baseProps} />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    open()
    rerender(<ScramblePanel {...baseProps} event="222" />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    rerender(<ScramblePanel {...baseProps} />)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })
})
