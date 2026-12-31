import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MetronomeTool } from './MetronomeTool'
import {
  METRONOME_STORAGE_KEY,
  getMetronomePrefs,
  metronome,
  resetMetronomePrefsCache,
} from '../lib/metronome'

function stored() {
  return JSON.parse(localStorage.getItem(METRONOME_STORAGE_KEY) ?? 'null')
}

describe('MetronomeTool', () => {
  beforeEach(() => {
    localStorage.clear()
    resetMetronomePrefsCache()
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
  })

  it('shows the saved interval, volume and csTimer default cue times', () => {
    render(<MetronomeTool />)
    expect(screen.getByLabelText('Interval (ms)')).toHaveValue(1000)
    expect(screen.getByTestId('metronome-readout')).toHaveTextContent(
      'Every 1.00 s 60 per minute',
    )
    expect(screen.getByLabelText('Volume')).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByRole('switch', { name: 'Time cues' })).not.toBeChecked()
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['5 s×', '10 s×', '15 s×', '20 s×'])
  })

  it('applies a typed interval at once and clamps an out-of-range draft on blur', () => {
    const setIntervalMs = vi.spyOn(metronome, 'setIntervalMs')
    render(<MetronomeTool />)
    const input = screen.getByLabelText('Interval (ms)')

    fireEvent.change(input, { target: { value: '5' } })
    expect(input).toHaveValue(5)
    expect(getMetronomePrefs().intervalMs).toBe(1000)

    fireEvent.change(input, { target: { value: '500' } })
    expect(getMetronomePrefs().intervalMs).toBe(500)
    expect(setIntervalMs).toHaveBeenLastCalledWith(500)
    expect(stored().intervalMs).toBe(500)

    fireEvent.change(input, { target: { value: '20' } })
    fireEvent.blur(input)
    expect(input).toHaveValue(100)
    expect(getMetronomePrefs().intervalMs).toBe(100)
  })

  it('moves the interval with the slider while the click track keeps running', () => {
    vi.spyOn(metronome, 'start').mockReturnValue(true)
    const setIntervalMs = vi.spyOn(metronome, 'setIntervalMs')
    render(<MetronomeTool />)

    fireEvent.keyDown(screen.getByLabelText('Interval'), { key: 'Home' })
    expect(screen.getByLabelText('Interval (ms)')).toHaveValue(100)
    expect(setIntervalMs).toHaveBeenLastCalledWith(100)
  })

  it('starts with the saved values and stops when the tool closes', () => {
    const start = vi.spyOn(metronome, 'start').mockReturnValue(true)
    const stop = vi.spyOn(metronome, 'stop')
    const view = render(<MetronomeTool />)

    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(start).toHaveBeenCalledWith(1000, 50)
    expect(screen.queryByRole('alert')).toBeNull()

    view.unmount()
    expect(stop).toHaveBeenCalled()
  })

  it('says so when the browser has no audio output', () => {
    vi.spyOn(metronome, 'start').mockReturnValue(false)
    render(<MetronomeTool />)
    fireEvent.click(screen.getByRole('button', { name: 'Start' }))
    expect(screen.getByRole('alert')).toHaveTextContent('audio output')
  })

  it('sets the interval from tapped tempo', () => {
    vi.spyOn(metronome, 'preview').mockImplementation(() => undefined)
    const now = vi.spyOn(performance, 'now')
    render(<MetronomeTool />)
    const tap = screen.getByRole('button', { name: 'Tap tempo' })

    now.mockReturnValue(10_000)
    fireEvent.click(tap)
    expect(getMetronomePrefs().intervalMs).toBe(1000)
    now.mockReturnValue(10_640)
    fireEvent.click(tap)
    now.mockReturnValue(11_280)
    fireEvent.click(tap)

    expect(getMetronomePrefs().intervalMs).toBe(640)
    expect(screen.getByLabelText('Interval (ms)')).toHaveValue(640)
  })

  it('saves the volume and previews it while stopped', () => {
    const preview = vi.spyOn(metronome, 'preview').mockImplementation(() => undefined)
    vi.spyOn(performance, 'now').mockReturnValue(50_000)
    render(<MetronomeTool />)
    fireEvent.keyDown(screen.getByLabelText('Volume'), { key: 'End' })

    expect(stored().volume).toBe(100)
    expect(preview).toHaveBeenCalledWith(100)
    expect(screen.getByText('100%')).toBeInTheDocument()
  })

  it('adds, sorts and removes cue times and persists the switch', () => {
    render(<MetronomeTool />)
    const field = screen.getByLabelText('Cue time in seconds')

    fireEvent.change(field, { target: { value: '25, 7.5' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(getMetronomePrefs().beepTimes).toEqual([5, 7.5, 10, 15, 20, 25])
    expect(field).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'Remove 10 s' }))
    expect(stored().beepTimes).toEqual([5, 7.5, 15, 20, 25])

    fireEvent.click(screen.getByRole('switch', { name: 'Time cues' }))
    expect(stored().beepEnabled).toBe(true)
    expect(screen.getByRole('switch', { name: 'Time cues' })).toBeChecked()
  })

  it('explains a rejected cue time without changing the list', () => {
    render(<MetronomeTool />)
    const field = screen.getByLabelText('Cue time in seconds')
    fireEvent.change(field, { target: { value: 'soon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByTestId('metronome-cue-note')).toHaveTextContent('Enter seconds from 0.001 to 3600.')
    expect(getMetronomePrefs().beepTimes).toEqual([5, 10, 15, 20])
  })

  it('steps the interval by 10 ms from the buttons', () => {
    const setIntervalMs = vi.spyOn(metronome, 'setIntervalMs')
    render(<MetronomeTool />)

    fireEvent.click(screen.getByRole('button', { name: 'Lengthen interval by 10 ms' }))
    expect(getMetronomePrefs().intervalMs).toBe(1010)
    fireEvent.click(screen.getByRole('button', { name: 'Shorten interval by 10 ms' }))
    fireEvent.click(screen.getByRole('button', { name: 'Shorten interval by 10 ms' }))
    expect(getMetronomePrefs().intervalMs).toBe(990)
    expect(setIntervalMs).toHaveBeenLastCalledWith(990)
    expect(screen.getByLabelText('Interval (ms)')).toHaveValue(990)
  })

  it('repeats a step while its button is held and stops on release', () => {
    vi.useFakeTimers()
    try {
      render(<MetronomeTool />)
      const longer = screen.getByRole('button', { name: 'Lengthen interval by 10 ms' })

      fireEvent.pointerDown(longer, { button: 0 })
      expect(getMetronomePrefs().intervalMs).toBe(1010)
      act(() => vi.advanceTimersByTime(350 + 60 * 3))
      expect(getMetronomePrefs().intervalMs).toBe(1040)

      fireEvent.pointerUp(longer)
      act(() => vi.advanceTimersByTime(1_000))
      expect(getMetronomePrefs().intervalMs).toBe(1040)
    } finally {
      vi.useRealTimers()
    }
  })

  it('edits every cue time from the list popover and returns focus on Escape', () => {
    render(<MetronomeTool />)
    const opener = screen.getByTestId('metronome-cue-count')
    expect(opener).toHaveTextContent('4 times')
    expect(screen.queryByRole('dialog')).toBeNull()

    fireEvent.click(opener)
    const dialog = screen.getByRole('dialog', { name: 'Time cues' })
    expect(dialog).toHaveFocus()
    expect(
      within(dialog).getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['5 s×', '10 s×', '15 s×', '20 s×'])

    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove 15 s' }))
    const field = within(dialog).getByLabelText('Cue time in seconds')
    fireEvent.change(field, { target: { value: '2' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }))
    expect(stored().beepTimes).toEqual([2, 5, 10, 20])
    expect(opener).toHaveTextContent('4 times')

    fireEvent.keyDown(dialog, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(opener).toHaveAttribute('aria-expanded', 'false')
    // jsdom has no layout, so focus falls back from the opener to the switch.
    expect(screen.getByRole('switch', { name: 'Time cues' })).toHaveFocus()
  })

  it('closes the cue list on a press outside it', () => {
    render(<MetronomeTool />)
    fireEvent.click(screen.getByTestId('metronome-cue-count'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    fireEvent.pointerDown(screen.getByRole('dialog'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.pointerDown(document.body)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('follows the engine beat count', () => {
    render(<MetronomeTool />)
    expect(screen.getByTestId('metronome-beats')).toHaveTextContent('0 beats')
    act(() => {
      ;(metronome as unknown as { update(next: unknown): void }).update({
        running: true,
        beats: 1,
      })
    })
    expect(screen.getByTestId('metronome-beats')).toHaveTextContent('1 beat')
    expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    act(() => metronome.stop())
  })
})
