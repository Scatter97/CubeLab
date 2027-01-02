import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CsTimerDock } from './CsTimerDock'
import { publishLogoHint } from '../lib/cstimerLayout'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function renderDock(overrides: Partial<React.ComponentProps<typeof CsTimerDock>> = {}) {
  const onNavigate = vi.fn()
  const onAddToolPanel = vi.fn()
  const onOpenAbout = vi.fn()
  render(
    <CsTimerDock
      settingsLocked={false}
      storageOk
      backupLabel="Google Drive not connected"
      timerActive={false}
      view="timer"
      onOpenSettings={vi.fn()}
      onOpenBackups={vi.fn()}
      onOpenRecap={vi.fn()}
      onOpenAbout={onOpenAbout}
      onAddToolPanel={onAddToolPanel}
      onNavigate={onNavigate}
      {...overrides}
    />,
  )
  return { onNavigate, onAddToolPanel, onOpenAbout }
}

describe('csTimer dock', () => {
  it('adds a panel on every press while a tool is available', () => {
    const { onAddToolPanel } = renderDock()
    const button = screen.getByTestId('cstimer-tools-toggle')
    expect(button).toHaveAttribute('title', 'Add tool panel')
    fireEvent.click(button)
    fireEvent.click(button)
    expect(onAddToolPanel).toHaveBeenCalledTimes(2)
  })

  it('opens the weekly recap and says when a new week is ready', () => {
    const onOpenRecap = vi.fn()
    renderDock({ onOpenRecap, recapReady: true })
    fireEvent.click(screen.getByRole('button', { name: 'Weekly recap. A new week is ready.' }))
    expect(onOpenRecap).toHaveBeenCalledOnce()
    cleanup()
    renderDock({ settingsLocked: true })
    expect(screen.getByRole('button', { name: 'Weekly recap' })).toBeDisabled()
  })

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
    expect(screen.queryByTestId('blind-nav')).toBeNull()
    cleanup()
    const again = renderDock({ blindTraining: true })
    fireEvent.click(screen.getByTestId('blind-nav'))
    expect(again.onNavigate).toHaveBeenCalledWith('blind', expect.any(HTMLButtonElement))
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

  it.each(['analytics', 'training'] as const)('keeps all seven buttons and the logo intact on %s with Tools disabled', view => {
    const { onNavigate, onAddToolPanel } = renderDock({ view, toolsDisabled: true })
    expect(screen.getByTestId('cstimer-logo')).toHaveTextContent('CubeLab')
    expect(screen.getByTestId('settings-button')).toBeEnabled()
    expect(screen.getByTestId('home-backups-button')).toBeEnabled()
    expect(screen.getByTestId('recap-button')).toBeEnabled()
    expect(screen.getByTestId('cstimer-tools-toggle')).toBeDisabled()
    expect(screen.getByTestId('cstimer-tools-toggle')).not.toHaveAttribute('aria-pressed')
    expect(screen.getByTestId(`${view}-nav`)).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('timer-nav')).not.toHaveAttribute('aria-current')
    fireEvent.click(screen.getByTestId('cstimer-tools-toggle'))
    expect(onAddToolPanel).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('timer-nav'))
    expect(onNavigate).toHaveBeenCalledWith('timer', expect.any(HTMLButtonElement))
  })

  it('shows a Bluetooth timer icon beside Recap, Backup and Settings only while a timer is connected', () => {
    const onOpenBluetooth = vi.fn()
    renderDock({ onOpenBluetooth })
    expect(screen.queryByTestId('bluetooth-timer-button')).toBeNull()
    cleanup()
    renderDock({ bluetooth: { name: 'GAN-STA90' }, onOpenBluetooth })
    const button = screen.getByRole('button', { name: 'GAN-STA90 connected' })
    expect(button.querySelector('svg')).not.toBeNull()
    fireEvent.click(button)
    expect(onOpenBluetooth).toHaveBeenCalledOnce()
    expect(screen.getByTestId('cstimer-dock')).toHaveClass('has-bluetooth')
    cleanup()
    renderDock({ bluetooth: { name: 'GAN-STA90' }, settingsLocked: true, onOpenBluetooth })
    expect(screen.getByTestId('bluetooth-timer-button')).toBeDisabled()
  })

  it('shows Local match tile when provided and respects timer lock', () => {
    const onOpenLocalMatch = vi.fn()
    renderDock()
    expect(screen.queryByTestId('local-match-nav')).toBeNull()
    cleanup()
    renderDock({ onOpenLocalMatch, blindTraining: true })
    expect(screen.getByTestId('cstimer-dock')).toHaveClass('has-blind', 'has-multiplayer')
    const button = screen.getByTestId('local-match-nav')
    fireEvent.click(button)
    expect(onOpenLocalMatch).toHaveBeenCalledOnce()
    cleanup()
    renderDock({ onOpenLocalMatch, settingsLocked: true })
    expect(screen.getByTestId('local-match-nav')).toBeDisabled()
  })

  it('swaps the logo to ABOUT on hover, cancels active hints, and opens About on click', () => {
    const { onOpenAbout } = renderDock()
    const logo = screen.getByTestId('cstimer-logo')
    expect(logo.tagName).toBe('BUTTON')
    expect(logo).toHaveAccessibleName('About CubeLab')
    expect(logo).toHaveTextContent('CubeLab')

    fireEvent.mouseEnter(logo)
    expect(logo).toHaveTextContent('ABOUT')
    expect(logo.querySelector('.cstimer-logo-about')).not.toBeNull()

    fireEvent.mouseLeave(logo)
    expect(logo).toHaveTextContent('CubeLab')
    expect(logo.querySelector('.cstimer-logo-about')).toBeNull()

    // Hovering cancels an active hint like csTimer and holds subsequent queued hints until unhover
    act(() => {
      publishLogoHint('Scramble copied')
      publishLogoHint('Personal best single!')
    })
    expect(document.querySelector('.cstimer-logo-message')).toHaveTextContent('Scramble copied')
    fireEvent.mouseEnter(logo)
    expect(logo).toHaveTextContent('ABOUT')
    expect(document.querySelector('.cstimer-logo-message')).toBeNull()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()

    fireEvent.mouseLeave(logo)
    expect(document.querySelector('.cstimer-logo-message')).toHaveTextContent('Personal best single!')

    // Clicking opens About and immediately restores CubeLab behind the dialog
    fireEvent.mouseEnter(logo)
    expect(logo).toHaveTextContent('ABOUT')
    fireEvent.click(logo)
    expect(onOpenAbout).toHaveBeenCalledOnce()
    expect(logo).toHaveTextContent('CubeLab')
  })

  it('locks the About logo button while timing and avoids sticky hover on touch', () => {
    const { onOpenAbout } = renderDock({ settingsLocked: true })
    const logo = screen.getByTestId('cstimer-logo')
    expect(logo).toBeDisabled()
    fireEvent.mouseEnter(logo)
    expect(logo).toHaveTextContent('CubeLab')
    fireEvent.click(logo)
    expect(onOpenAbout).not.toHaveBeenCalled()

    cleanup()
    const unlocked = renderDock()
    const touchLogo = screen.getByTestId('cstimer-logo')
    fireEvent.touchStart(touchLogo)
    fireEvent.mouseEnter(touchLogo)
    expect(touchLogo).toHaveTextContent('CubeLab')
    fireEvent.click(touchLogo)
    expect(unlocked.onOpenAbout).toHaveBeenCalledOnce()
  })
})
