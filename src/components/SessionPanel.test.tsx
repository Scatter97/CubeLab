import { pressOutside } from '../test/select'
import { useState } from 'react'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionPanel } from './SessionPanel'
import type { Session } from '../types'

const NOW = new Date(2026, 10, 3, 12).getTime()

function session(id: string, name: string, solves = 0): Session {
  return {
    id,
    name,
    event: '333',
    createdAt: NOW - 10_000,
    updatedAt: NOW,
    solves: Array.from({ length: solves }, (_, index) => ({
      id: `${id}-${index}`,
      event: '333' as const,
      rawMs: 10_000,
      penalty: 'none' as const,
      scramble: 'R U',
      comment: '',
      createdAt: NOW - index,
    })),
  }
}

function Harness({
  initial = [session('a', 'Morning', 3), session('b', 'Evening', 2), session('c', 'Empty')],
  locked = false,
  onSelect,
}: {
  initial?: Session[]
  locked?: boolean
  onSelect?: (id: string) => void
}) {
  const [sessions, setSessions] = useState(initial)
  const [activeId, setActiveId] = useState(initial[0]!.id)
  return (
    <SessionPanel
      sessions={sessions}
      activeSessionId={activeId}
      locked={locked}
      onSelect={(id) => {
        setActiveId(id)
        onSelect?.(id)
      }}
      onOpenSessionSettings={() => undefined}
      onReorder={(id, targetIndex) =>
        setSessions((current) => {
          const index = current.findIndex((entry) => entry.id === id)
          if (index < 0) return current
          const next = [...current]
          const [entry] = next.splice(index, 1)
          if (!entry) return current
          const target = Math.max(0, Math.min(targetIndex, next.length))
          next.splice(target, 0, entry)
          return next
        })
      }
    />
  )
}

const ROW_HEIGHT = 40

function rect(top: number, height = 36): DOMRect {
  return {
    top,
    bottom: top + height,
    height,
    left: 0,
    right: 300,
    width: 300,
    x: 0,
    y: top,
    toJSON: () => ({}),
  }
}

function mockSessionRows() {
  const list = document.querySelector<HTMLElement>('.session-picker-list')
  const panel = document.querySelector<HTMLElement>('.session-picker-panel')
  if (!list) return
  list.getBoundingClientRect = () => rect(0, 120)
  if (panel) {
    panel.getBoundingClientRect = () => rect(0, 200)
    Object.defineProperty(panel, 'scrollHeight', {
      configurable: true,
      value: 400,
    })
    Object.defineProperty(panel, 'clientHeight', {
      configurable: true,
      value: 200,
    })
  }
  document
    .querySelectorAll<HTMLElement>('.session-picker-row')
    .forEach((row, index) => {
      row.getBoundingClientRect = () => rect(index * ROW_HEIGHT)
    })
}

function mockScrollableSessionRows() {
  const panel = document.querySelector<HTMLElement>('.session-picker-panel')
  const list = document.querySelector<HTMLElement>('.session-picker-list')
  if (!panel || !list) throw new Error('Session panel is not open')

  let scrollTop = 0
  Object.defineProperty(panel, 'scrollTop', {
    configurable: true,
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value
    },
  })
  Object.defineProperty(panel, 'scrollHeight', {
    configurable: true,
    value: 1_200,
  })
  Object.defineProperty(panel, 'clientHeight', {
    configurable: true,
    value: 200,
  })
  panel.getBoundingClientRect = () => rect(0, 200)
  list.getBoundingClientRect = () => rect(-scrollTop, 1_200)

  const rows = () =>
    Array.from(document.querySelectorAll<HTMLElement>('.session-picker-row'))
  for (const row of rows()) {
    row.getBoundingClientRect = () => {
      const index = rows().indexOf(row)
      return rect(index * ROW_HEIGHT - scrollTop)
    }
  }

  return {
    panel,
    scrollTop: () => scrollTop,
    setScrollTop: (value: number) => {
      scrollTop = value
    },
  }
}

function dragHandle(handle: HTMLElement, fromY: number, toY: number) {
  fireEvent.pointerDown(handle, {
    pointerId: 1,
    pointerType: 'mouse',
    isPrimary: true,
    button: 0,
    clientX: 10,
    clientY: fromY,
  })
  fireEvent.pointerMove(handle, {
    pointerId: 1,
    isPrimary: true,
    clientX: 10,
    clientY: toY,
  })
  fireEvent.pointerUp(handle, {
    pointerId: 1,
    isPrimary: true,
    clientX: 10,
    clientY: toY,
  })
}

afterEach(cleanup)

describe('SessionPanel selector', () => {
  it('selects a session from the dropdown and restores trigger focus', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('session-select')
    expect(trigger).toHaveTextContent('Morning')
    trigger.focus()
    fireEvent.click(trigger)
    const panel = screen.getByRole('group', { name: 'Session list' })
    expect(within(panel).getByTestId('session-option-a')).toHaveAttribute(
      'aria-current',
      'true',
    )
    fireEvent.click(within(panel).getByTestId('session-option-b'))
    expect(screen.queryByRole('group', { name: 'Session list' })).toBeNull()
    expect(trigger).toHaveTextContent('Evening')
    expect(trigger).toHaveFocus()
  })

  it('reorders from the drag handle without changing the active session and keeps focus', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    const handle = screen.getByTestId('session-drag-handle-b')
    handle.focus()
    fireEvent.keyDown(handle, { key: 'ArrowUp' })
    expect(trigger).toHaveTextContent('Morning')
    expect(screen.getByRole('group', { name: 'Session list' })).toBeInTheDocument()
    const rows = document.querySelectorAll('.session-picker-row')
    expect(rows[0]).toHaveTextContent('Evening')
    expect(rows[1]).toHaveTextContent('Morning')
    expect(handle).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('Evening moved up to position 1 of 3.')
  })

  it('drags a session upward without changing the active session', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    mockSessionRows()

    const handle = screen.getByTestId('session-drag-handle-b')
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      clientX: 10,
      clientY: 58,
    })
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      isPrimary: true,
      clientX: 10,
      clientY: 4,
    })

    expect(
      screen.getByTestId('session-drop-indicator'),
    ).toBeInTheDocument()
    expect(
      document.querySelector('[data-session-id="b"]'),
    ).toHaveClass('is-dragging')
    expect(trigger).toHaveTextContent('Morning')

    fireEvent.pointerUp(handle, {
      pointerId: 1,
      isPrimary: true,
      clientX: 10,
      clientY: 4,
    })

    const rows = document.querySelectorAll('.session-picker-row')
    expect(rows[0]).toHaveTextContent('Evening')
    expect(rows[1]).toHaveTextContent('Morning')
    expect(trigger).toHaveTextContent('Morning')
    expect(screen.getByTestId('session-option-a')).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(handle).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Evening moved to position 1 of 3.',
    )
  })

  it('drags a session downward without selecting it', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    mockSessionRows()

    dragHandle(screen.getByTestId('session-drag-handle-a'), 18, 110)

    const rows = document.querySelectorAll('.session-picker-row')
    expect(rows[0]).toHaveTextContent('Evening')
    expect(rows[1]).toHaveTextContent('Empty')
    expect(rows[2]).toHaveTextContent('Morning')
    expect(trigger).toHaveTextContent('Morning')
    expect(screen.getByTestId('session-option-a')).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(screen.getByRole('group', { name: 'Session list' })).toBeVisible()
  })

  it('does not reorder or select when a drag handle is pressed and released', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    mockSessionRows()

    const handle = screen.getByTestId('session-drag-handle-b')
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      clientX: 10,
      clientY: 58,
    })
    fireEvent.pointerUp(handle, {
      pointerId: 1,
      isPrimary: true,
      clientX: 10,
      clientY: 58,
    })

    const rows = document.querySelectorAll('.session-picker-row')
    expect(rows[0]).toHaveTextContent('Morning')
    expect(rows[1]).toHaveTextContent('Evening')
    expect(trigger).toHaveTextContent('Morning')
    expect(screen.getByRole('group', { name: 'Session list' })).toBeVisible()
  })

  it('reorders from a focused drag handle with arrow keys', () => {
    render(<Harness />)
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)

    const handle = screen.getByTestId('session-drag-handle-b')
    handle.focus()
    fireEvent.keyDown(handle, { key: 'ArrowUp' })

    const rows = document.querySelectorAll('.session-picker-row')
    expect(rows[0]).toHaveTextContent('Evening')
    expect(rows[1]).toHaveTextContent('Morning')
    expect(trigger).toHaveTextContent('Morning')
    expect(handle).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent(
      'Evening moved up to position 1 of 3.',
    )
  })

  it('scrolls a keyboard-moved row into view in a long list', async () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      session(`s${index}`, `Session ${index + 1}`),
    )
    render(<Harness initial={many} />)
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    const mock = mockScrollableSessionRows()
    await waitFor(() =>
      expect(screen.getByTestId('session-option-s0')).toHaveFocus(),
    )

    const handle = screen.getByTestId('session-drag-handle-s0')
    handle.focus()
    for (let index = 0; index < 12; index += 1) {
      fireEvent.keyDown(handle, { key: 'ArrowDown' })
    }
    await waitFor(() => expect(mock.scrollTop()).toBeGreaterThan(0))
    expect(trigger).toHaveTextContent('Session 1')
    expect(handle).toHaveFocus()

    for (let index = 0; index < 12; index += 1) {
      fireEvent.keyDown(handle, { key: 'ArrowUp' })
    }
    await waitFor(() => expect(mock.scrollTop()).toBe(0))
    const rows = document.querySelectorAll('.session-picker-row')
    expect(rows[0]).toHaveTextContent('Session 1')
    expect(trigger).toHaveTextContent('Session 1')
    expect(screen.getByTestId('session-option-s0')).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  it('recalculates the drop position when the list scrolls under a stationary pointer', () => {
    const initial = [
      session('a', 'Morning'),
      session('b', 'Evening'),
      session('c', 'Empty'),
      session('d', 'Night'),
    ]
    render(<Harness initial={initial} />)
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    const mock = mockScrollableSessionRows()

    const handle = screen.getByTestId('session-drag-handle-b')
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      clientX: 10,
      clientY: 100,
    })
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      isPrimary: true,
      clientX: 10,
      clientY: 110,
    })
    expect(screen.getByTestId('session-drop-indicator')).toHaveStyle({
      top: '120px',
    })

    mock.setScrollTop(60)
    fireEvent.scroll(mock.panel)
    expect(screen.getByTestId('session-drop-indicator')).toHaveStyle({
      top: '156px',
    })

    fireEvent.pointerUp(handle, {
      pointerId: 1,
      isPrimary: true,
      clientX: 10,
      clientY: 110,
    })
    const rows = document.querySelectorAll('.session-picker-row')
    expect(rows[0]).toHaveTextContent('Morning')
    expect(rows[1]).toHaveTextContent('Empty')
    expect(rows[2]).toHaveTextContent('Night')
    expect(rows[3]).toHaveTextContent('Evening')
    expect(trigger).toHaveTextContent('Morning')
    expect(screen.getByTestId('session-option-a')).toHaveAttribute(
      'aria-current',
      'true',
    )
  })

  it('refreshes the drop position on release after a manual scroll', () => {
    const initial = [
      session('a', 'Morning'),
      session('b', 'Evening'),
      session('c', 'Empty'),
      session('d', 'Night'),
    ]
    render(<Harness initial={initial} />)
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    const mock = mockScrollableSessionRows()

    const handle = screen.getByTestId('session-drag-handle-b')
    fireEvent.pointerDown(handle, {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      clientX: 10,
      clientY: 100,
    })
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      isPrimary: true,
      clientX: 10,
      clientY: 110,
    })

    // Simulate a scroll that did not dispatch a scroll event before release.
    mock.setScrollTop(60)
    fireEvent.pointerUp(handle, {
      pointerId: 1,
      isPrimary: true,
      clientX: 10,
      clientY: 110,
    })

    const rows = document.querySelectorAll('.session-picker-row')
    expect(rows[0]).toHaveTextContent('Morning')
    expect(rows[1]).toHaveTextContent('Empty')
    expect(rows[2]).toHaveTextContent('Night')
    expect(rows[3]).toHaveTextContent('Evening')
    expect(trigger).toHaveTextContent('Morning')
  })

  it('keeps long session lists scrollable with a handle on every row', () => {
    const many = Array.from({ length: 30 }, (_, index) =>
      session(`s${index}`, `Session ${index + 1}`),
    )
    render(<Harness initial={many} />)
    fireEvent.click(screen.getByTestId('session-select'))

    const panel = screen.getByRole('group', { name: 'Session list' })
    expect(panel).toHaveClass('session-picker-panel')
    expect(panel.style.maxHeight).toContain('430px')
    expect(document.querySelectorAll('.session-drag-handle')).toHaveLength(30)
  })

  it('closes on Escape and outside presses, and stays locked during timing', async () => {
    const { rerender } = render(<Harness />)
    const trigger = screen.getByTestId('session-select')
    trigger.focus()
    fireEvent.click(trigger)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('group', { name: 'Session list' })).toBeNull()
    await waitFor(() => expect(trigger).toHaveFocus())

    fireEvent.click(trigger)
    await pressOutside()
    expect(screen.queryByRole('group', { name: 'Session list' })).toBeNull()

    rerender(<Harness locked />)
    expect(screen.getByTestId('session-select')).toBeDisabled()
    fireEvent.click(screen.getByTestId('session-select'))
    expect(screen.queryByRole('group', { name: 'Session list' })).toBeNull()
  })

  it('keeps long names readable instead of truncating the selector rows', () => {
    render(
      <Harness
        initial={[
          session(
            'a',
            'Very long practice session name that must remain available',
          ),
        ]}
      />,
    )
    fireEvent.click(screen.getByTestId('session-select'))
    expect(
      screen.getByRole('button', {
        name: 'Select session Very long practice session name that must remain available',
      }),
    ).toBeVisible()
  })

  it('supports single-letter, multi-letter, x-for-×, mid-query Space, and repeated-letter cycling without switching immediately', () => {
    const onSelect = vi.fn()
    render(
      <Harness
        initial={[
          session('m', 'Morning'),
          session('3m', '3×3 Main'),
          session('3oh', '3×3 OH'),
          session('p1', 'Pyraminx'),
          session('p2', 'Practice'),
          session('p3', 'PLL'),
        ]}
        onSelect={onSelect}
      />,
    )
    const trigger = screen.getByTestId('session-select')
    fireEvent.click(trigger)
    const panel = screen.getByRole('group', { name: 'Session list' })
    const m = within(panel).getByTestId('session-option-m')
    const threeMain = within(panel).getByTestId('session-option-3m')
    const threeOh = within(panel).getByTestId('session-option-3oh')
    const p1 = within(panel).getByTestId('session-option-p1')
    const p2 = within(panel).getByTestId('session-option-p2')
    const p3 = within(panel).getByTestId('session-option-p3')

    // Multi-character with ASCII x for × and mid-query Space.
    for (const key of ['3', 'x', '3', ' ', 'o']) {
      fireEvent.keyDown(document.activeElement!, { key })
    }
    expect(threeOh).toHaveFocus()
    expect(threeOh).toHaveAttribute('data-keyboard-focus', 'true')
    // Must not switch immediately on typing.
    expect(trigger).toHaveTextContent('Morning')
    expect(onSelect).not.toHaveBeenCalled()

    // Backspace trims query back to "3x3 " matching 3×3 Main.
    fireEvent.keyDown(threeOh, { key: 'Backspace' })
    expect(threeMain).toHaveFocus()

    // Pause resets buffer; pressing p repeatedly cycles through P sessions.
    let fakeNow = Date.now() + 2_000
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => fakeNow)
    try {
      fireEvent.keyDown(threeMain, { key: 'p' })
      expect(p1).toHaveFocus()
      fakeNow += 100
      fireEvent.keyDown(p1, { key: 'p' })
      expect(p2).toHaveFocus()
      fakeNow += 100
      fireEvent.keyDown(p2, { key: 'p' })
      expect(p3).toHaveFocus()
      fakeNow += 100
      fireEvent.keyDown(p3, { key: 'p' })
      expect(p1).toHaveFocus()

      // Typing while focused on a drag handle also navigates to matching option.
      fakeNow += 1_000
      const handle = within(panel).getByTestId('session-drag-handle-m')
      handle.focus()
      fireEvent.keyDown(handle, { key: 'm' })
      expect(m).toHaveFocus()
      // Enter selects the focused session.
      fireEvent.keyDown(threeOh, { key: 'Enter' })
      fireEvent.click(threeOh)
      expect(trigger).toHaveTextContent('3×3 OH')
    } finally {
      nowSpy.mockRestore()
    }
  })
})
