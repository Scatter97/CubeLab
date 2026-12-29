import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetMetronomePrefsCache, setMetronomePrefs } from '../lib/metronome'
import { TimeCuesIndicator } from './TimeCuesIndicator'

describe('TimeCuesIndicator', () => {
  beforeEach(() => {
    localStorage.clear()
    resetMetronomePrefsCache()
  })
  afterEach(() => {
    cleanup()
    localStorage.clear()
    resetMetronomePrefsCache()
  })

  it('follows the switch, the times and the panel', () => {
    const onOpen = vi.fn()
    const props = { className: 'icon-button', disabled: false, onOpen }
    const { rerender } = render(<TimeCuesIndicator {...props} panelOpen={false} />)
    const shown = () => screen.queryByRole('button', { name: 'Time cues are on. Open Metronome' })
    expect(shown()).toBeNull()
    act(() => setMetronomePrefs({ beepEnabled: true, beepTimes: [5, 10] }))
    expect(shown()).toHaveAttribute('title', 'Time cues are on: 5, 10 s')
    fireEvent.click(shown()!)
    expect(onOpen).toHaveBeenCalledOnce()
    act(() => setMetronomePrefs({ beepTimes: [] }))
    expect(shown()).toBeNull()
    act(() => setMetronomePrefs({ beepTimes: [5] }))
    rerender(<TimeCuesIndicator {...props} panelOpen />)
    expect(shown()).toBeNull()
  })
})
