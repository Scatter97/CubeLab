import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { TimeEntry } from './TimeEntry'
import { TimerStage } from './TimerStage'
import { TIME_ENTRY_HELP } from '../lib/timeEntry'

afterEach(cleanup)

const box = () => screen.getByRole('textbox', { name: 'Solve time' }) as HTMLInputElement
const type = (value: string) => fireEvent.change(box(), { target: { value } })
const enter = (init: KeyboardEventInit = {}) => fireEvent.keyDown(box(), { key: 'Enter', ...init })

describe('typed solve entry', () => {
  it('records one solve per Enter and clears the box', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry onSubmit={onSubmit} />)
    expect(screen.getByRole('status')).toHaveTextContent(TIME_ENTRY_HELP)
    type('1234')
    enter()
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith({ rawMs: 12_340, penalty: 'none' })
    expect(box().value).toBe('')
    type('12.34+')
    enter()
    type('dnf(9.87)')
    enter()
    expect(onSubmit.mock.calls.slice(1)).toEqual([
      [{ rawMs: 10_340, penalty: '+2' }],
      [{ rawMs: 9_870, penalty: 'dnf' }],
    ])
  })

  it('ignores a held Enter and an Enter that confirms an IME composition', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry onSubmit={onSubmit} />)
    type('1234')
    enter({ repeat: true })
    enter({ isComposing: true })
    expect(onSubmit).not.toHaveBeenCalled()
    expect(box().value).toBe('1234')
  })

  it('keeps invalid text, explains it and clears the message on the next edit', () => {
    const onSubmit = vi.fn()
    render(<TimeEntry onSubmit={onSubmit} />)
    type('12 34')
    enter()
    expect(onSubmit).not.toHaveBeenCalled()
    expect(box().value).toBe('12 34')
    expect(box()).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('status')).toHaveTextContent('Not a time')
    type('12.34')
    expect(box()).not.toHaveAttribute('aria-invalid')
    expect(screen.getByRole('status')).toHaveTextContent(TIME_ENTRY_HELP)
    type('0')
    enter()
    expect(screen.getByRole('status')).toHaveTextContent('above zero')
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(box().value).toBe('')
    expect(box()).not.toHaveAttribute('aria-invalid')
  })

  it('uses Enter on an empty box for the next scramble and records nothing', () => {
    const onSubmit = vi.fn()
    const onEmptySubmit = vi.fn()
    render(<TimeEntry onSubmit={onSubmit} onEmptySubmit={onEmptySubmit} />)
    type('   ')
    enter()
    expect(onEmptySubmit).toHaveBeenCalledTimes(1)
    expect(onSubmit).not.toHaveBeenCalled()
    expect(box().value).toBe('')
  })

  it('queues times typed without a scramble and records each once, in order', () => {
    const recorded: number[] = []
    // Like the app: recording uses up the scramble until the next one arrives,
    // unless the next one was already prefetched.
    const Harness = () => {
      const [ready, setReady] = useState(false)
      const [prefetched, setPrefetched] = useState(false)
      return (
        <>
          <button type="button" onClick={() => setReady(true)}>scramble</button>
          <button type="button" onClick={() => setPrefetched(true)}>prefetch</button>
          <TimeEntry
            disabled={!ready} disabledHint="Generating scramble…"
            onSubmit={({ rawMs }) => { recorded.push(rawMs); if (!prefetched) setReady(false) }}
          />
        </>
      )
    }
    render(<Harness />)
    expect(screen.getByRole('status')).toHaveTextContent('Generating scramble…')
    for (const text of ['1111', '2222', '3333']) { type(text); enter() }
    expect(recorded).toEqual([])
    expect(box().value).toBe('')
    expect(screen.getByRole('status')).toHaveTextContent('3 times waiting for the scramble…')

    fireEvent.click(screen.getByRole('button', { name: 'scramble' }))
    expect(recorded).toEqual([11_110])
    expect(screen.getByRole('status')).toHaveTextContent('2 times waiting for the scramble…')

    // A time typed behind the queue keeps its place.
    type('4444')
    enter()
    expect(recorded).toEqual([11_110])
    fireEvent.click(screen.getByRole('button', { name: 'prefetch' }))
    fireEvent.click(screen.getByRole('button', { name: 'scramble' }))
    expect(recorded).toEqual([11_110, 22_220, 33_330, 44_440])
    expect(screen.getByRole('status')).toHaveTextContent(TIME_ENTRY_HELP)
    type('5555')
    enter()
    expect(recorded).toEqual([11_110, 22_220, 33_330, 44_440, 55_550])
  })

  it('drops waiting times on a second Escape or when the session changes', () => {
    const onSubmit = vi.fn()
    const { rerender } = render(<TimeEntry disabled resetKey="a" onSubmit={onSubmit} />)
    type('1234'); enter()
    type('56')
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(box().value).toBe('')
    expect(screen.getByRole('status')).toHaveTextContent('1 time waiting')
    fireEvent.keyDown(box(), { key: 'Escape' })
    expect(screen.getByRole('status')).not.toHaveTextContent('waiting')
    type('1234'); enter()
    type('99')
    rerender(<TimeEntry disabled resetKey="b" onSubmit={onSubmit} />)
    expect(box().value).toBe('')
    rerender(<TimeEntry resetKey="b" onSubmit={onSubmit} />)
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('focuses on request, forwards its ref and is inert in the startup shell', () => {
    const ref = { current: null as HTMLInputElement | null }
    const view = render(<TimeEntry autoFocus inputRef={ref} />)
    expect(box()).toHaveFocus()
    expect(ref.current).toBe(box())
    view.unmount()
    render(<TimeEntry locked autoFocus disabledHint="Loading your solves…" />)
    expect(box()).toBeDisabled()
    expect(box()).not.toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('Loading your solves…')
  })

  it('takes the timer surface\'s place so no gesture reaches the timer', () => {
    const onPress = vi.fn()
    render(
      <TimerStage
        state={{ status: 'idle' }} eventLabel="3×3" inspectionElapsedMs={null} holdProgress={0}
        disabled={false} inspectionEnabled inspectionCountDirection="down"
        onPress={onPress} onRelease={vi.fn()} onCancel={vi.fn()}
        entry={<TimeEntry />}
      />,
    )
    expect(screen.queryByTestId('timer-surface')).toBeNull()
    expect(screen.getByTestId('time-entry-surface')).toBeInTheDocument()
    fireEvent.pointerDown(screen.getByTestId('time-entry-surface'), { pointerId: 1, pointerType: 'touch', button: 0 })
    expect(onPress).not.toHaveBeenCalled()
  })
})
