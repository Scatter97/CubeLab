import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CsTimerDock } from './CsTimerDock'
import { publishLogoHint } from '../lib/cstimerLayout'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function renderDock() {
  const onNavigate = vi.fn()
  render(
    <CsTimerDock
      toolsOpen={false}
      settingsLocked={false}
      storageOk
      backupLabel="Google Drive not connected"
      timerActive={false}
      view="timer"
      onOpenSettings={vi.fn()}
      onOpenBackups={vi.fn()}
      onToggleTools={vi.fn()}
      onNavigate={onNavigate}
    />,
  )
  return { onNavigate }
}

describe('csTimer dock', () => {
  it('scrolls a status message through the brand badge and offers the other views', () => {
    vi.useFakeTimers()
    const { onNavigate } = renderDock()
    expect(screen.getByTestId('cstimer-logo')).toHaveTextContent('CubeLab')
    act(() => {
      expect(publishLogoHint('Scramble copied')).toBe(true)
    })
    expect(screen.getByTestId('cstimer-logo')).toHaveTextContent('Scramble copied')
    expect(document.querySelector('.cstimer-logo-message')).toHaveTextContent('Scramble copied')
    expect(screen.queryByTestId('cstimer-views')).toBeNull()
    fireEvent.click(screen.getByTestId('analytics-nav'))
    expect(onNavigate).toHaveBeenCalledWith('analytics', expect.any(HTMLButtonElement))
    fireEvent.click(screen.getByTestId('training-nav'))
    expect(onNavigate).toHaveBeenCalledWith('training', expect.any(HTMLButtonElement))
  })

  it('shows a static hint for the same duration with reduced motion', () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    renderDock()
    act(() => { publishLogoHint('Scramble copied') })
    expect(document.querySelector('.cstimer-logo-track')).toBeNull()
    act(() => { vi.advanceTimersByTime(2999) })
    expect(document.querySelector('.cstimer-logo-static')).toHaveTextContent('Scramble copied')
    act(() => { vi.advanceTimersByTime(1) })
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})
