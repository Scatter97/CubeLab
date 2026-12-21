import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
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

  it('shows the saved interval, volume and csTimer default beep times', () => {
    render(<MetronomeTool />)
    expect(screen.getByLabelText('Interval (ms)')).toHaveValue(1000)
    expect(screen.getByTestId('metronome-readout')).toHaveTextContent(
      'Every 1.00 s 60 per minute',
    )
    expect(screen.getByLabelText('Volume')).toHaveValue('50')
    expect(screen.getByRole('checkbox', { name: 'Beep during solves' })).not.toBeChecked()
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

    fireEvent.change(screen.getByLabelText('Interval'), { target: { value: '0' } })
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
    fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '80' } })

    expect(stored().volume).toBe(80)
    expect(preview).toHaveBeenCalledWith(80)
    expect(screen.getByText('80%')).toBeInTheDocument()
  })

  it('adds, sorts and removes beep times and persists the switch', () => {
    render(<MetronomeTool />)
    const field = screen.getByLabelText('Beep time in seconds')

    fireEvent.change(field, { target: { value: '25, 7.5' } })
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(getMetronomePrefs().beepTimes).toEqual([5, 7.5, 10, 15, 20, 25])
    expect(field).toHaveValue('')

    fireEvent.click(screen.getByRole('button', { name: 'Remove 10 s' }))
    expect(stored().beepTimes).toEqual([5, 7.5, 15, 20, 25])

    fireEvent.click(screen.getByRole('checkbox', { name: 'Beep during solves' }))
    expect(stored().beepEnabled).toBe(true)
  })

  it('explains a rejected beep time without changing the list', () => {
    render(<MetronomeTool />)
    const field = screen.getByLabelText('Beep time in seconds')
    fireEvent.change(field, { target: { value: 'soon' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))

    expect(screen.getByTestId('metronome-beep-note')).toHaveTextContent('Enter seconds from 0.001 to 3600.')
    expect(getMetronomePrefs().beepTimes).toEqual([5, 10, 15, 20])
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
