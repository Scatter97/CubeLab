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
  activeTool: 'drawScramble' as const,
  toolPanelOpen: false,
  onToggleToolPanel: vi.fn(),
}

describe('ScramblePanel current tool', () => {
  afterEach(cleanup)

  it('uses the standard scramble-toolbar icon button', () => {
    render(<ScramblePanel {...baseProps} />)
    const button = screen.getByTestId('current-tool-button')
    expect(button).toHaveAccessibleName(
      'Show current tool panel: Draw Scramble',
    )
    expect(button).toHaveClass('icon-button')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    // The toolbar button is an icon only: no "Current tool" text, no caret.
    expect(button).toHaveTextContent('')
    expect(button.querySelector('svg')).not.toBeNull()
    expect(button.querySelector('.scramble-tool-caret')).toBeNull()
    expect(screen.queryByTestId('tool-select-menu')).not.toBeInTheDocument()
  })

  it('toggles the panel without opening a tool dropdown', () => {
    const onToggleToolPanel = vi.fn()
    render(
      <ScramblePanel
        {...baseProps}
        onToggleToolPanel={onToggleToolPanel}
      />,
    )

    fireEvent.click(screen.getByTestId('current-tool-button'))
    expect(onToggleToolPanel).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('shows the open state when the panel is visible', () => {
    render(<ScramblePanel {...baseProps} toolPanelOpen />)
    const button = screen.getByTestId('current-tool-button')
    expect(button).toHaveAccessibleName(
      'Hide current tool panel: Draw Scramble',
    )
    expect(button).toHaveAttribute('aria-expanded', 'true')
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
    expect(onEnter).toHaveBeenCalledExactlyOnceWith("R U R' U'")
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enter scramble' })).toHaveFocus()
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
