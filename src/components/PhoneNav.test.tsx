import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhoneNav } from './PhoneNav'

afterEach(cleanup)

const base = { view: 'timer' as const, pane: 'timer' as const, locked: false, rail: false, onNavigate: vi.fn(), onOpenSettings: vi.fn() }

describe('PhoneNav', () => {
  it('marks the Timer or Solves pane current inside the Timer view', () => {
    const { rerender } = render(<PhoneNav {...base} />)
    expect(screen.getByRole('button', { name: 'Timer' })).toHaveAttribute('aria-current', 'page')
    rerender(<PhoneNav {...base} pane="solves" />)
    expect(screen.getByRole('button', { name: 'Solves' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Timer' })).not.toHaveAttribute('aria-current')
    rerender(<PhoneNav {...base} view="analytics" pane="solves" />)
    expect(screen.getByRole('button', { name: 'Analytics' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Solves' })).not.toHaveAttribute('aria-current')
  })

  it('reports the chosen destination with its button as the anchor', () => {
    const onNavigate = vi.fn()
    render(<PhoneNav {...base} onNavigate={onNavigate} />)
    const training = screen.getByRole('button', { name: 'Training' })
    fireEvent.click(training)
    expect(onNavigate).toHaveBeenCalledWith('training', training)
  })

  it('locks every destination while the timer is active', () => {
    const onNavigate = vi.fn()
    render(<PhoneNav {...base} locked rail onNavigate={onNavigate} />)
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled()
    fireEvent.click(screen.getByRole('button', { name: 'Solves' }))
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('adds Blindfolded when that training is on', () => {
    const onNavigate = vi.fn()
    render(<PhoneNav {...base} blindTraining onNavigate={onNavigate} />)
    const blind = screen.getByRole('button', { name: 'Blindfolded' })
    fireEvent.click(blind)
    expect(onNavigate).toHaveBeenCalledWith('blind', blind)
  })

  it('carries Settings only in the landscape rail', () => {
    const onOpenSettings = vi.fn()
    const { rerender } = render(<PhoneNav {...base} onOpenSettings={onOpenSettings} />)
    expect(screen.queryByRole('button', { name: 'Settings' })).toBeNull()
    rerender(<PhoneNav {...base} rail onOpenSettings={onOpenSettings} />)
    fireEvent.click(screen.getByRole('button', { name: 'Settings' }))
    expect(onOpenSettings).toHaveBeenCalledTimes(1)
  })

  it('shows a Bluetooth timer icon beside Settings in the landscape rail only while a timer is connected', () => {
    const onOpenBluetooth = vi.fn()
    const { rerender } = render(<PhoneNav {...base} rail onOpenBluetooth={onOpenBluetooth} />)
    expect(screen.queryByTestId('bluetooth-timer-button')).toBeNull()
    rerender(<PhoneNav {...base} rail bluetooth={{ name: 'GAN-STA90' }} onOpenBluetooth={onOpenBluetooth} />)
    fireEvent.click(screen.getByRole('button', { name: 'GAN-STA90 connected' }))
    expect(onOpenBluetooth).toHaveBeenCalledOnce()
    rerender(<PhoneNav {...base} bluetooth={{ name: 'GAN-STA90' }} onOpenBluetooth={onOpenBluetooth} />)
    expect(screen.queryByTestId('bluetooth-timer-button')).toBeNull()
  })

  it('shows Local match only in the landscape rail when provided', () => {
    const onOpenLocalMatch = vi.fn()
    const { rerender } = render(<PhoneNav {...base} onOpenLocalMatch={onOpenLocalMatch} />)
    expect(screen.queryByTestId('local-match-nav')).toBeNull()
    rerender(<PhoneNav {...base} rail onOpenLocalMatch={onOpenLocalMatch} />)
    fireEvent.click(screen.getByTestId('local-match-nav'))
    expect(onOpenLocalMatch).toHaveBeenCalledOnce()
    rerender(<PhoneNav {...base} rail locked onOpenLocalMatch={onOpenLocalMatch} />)
    expect(screen.getByTestId('local-match-nav')).toBeDisabled()
  })
})
