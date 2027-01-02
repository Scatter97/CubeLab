import { cleanup, fireEvent, render, screen, act } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppHeader } from './AppHeader'

afterEach(() => { cleanup(); vi.useRealTimers() })

function renderHeader() {
  return render(
    <AppHeader
      inspectionEnabled={false}
      onOpenSettings={vi.fn()}
      onOpenAbout={vi.fn()}
      settingsLocked={false}
      storageOk
      view="timer"
      onNavigate={vi.fn()}
    />,
  )
}

describe('AppHeader', () => {
  it('names CubeLab without a beta mark', () => {
    const { container } = renderHeader()
    expect(container.querySelector('.brand-name')).toHaveTextContent(/^CubeLab$/)
    expect(screen.getByRole('button', { name: 'About CubeLab' })).toBeEnabled()
    expect(screen.queryByText(/beta/i)).toBeNull()
    expect(screen.getByRole('button', { name: 'Timer' })).toBeEnabled()
  })
})

it('shows actual Drive connection, backup activity, success, and error without locking the timer controls', () => {
  vi.useFakeTimers()
  const props = { inspectionEnabled: false, onOpenSettings: vi.fn(), onOpenAbout: vi.fn(), onOpenBackups: vi.fn(), settingsLocked: false, storageOk: true, view: 'timer' as const, onNavigate: vi.fn() }
  const state = { connected: false, backingUp: false, error: false, lastBackupAt: null as number | null }
  const { rerender } = render(<AppHeader {...props} backupState={state}/>)
  const button = screen.getByTestId('home-backups-button')
  expect(button).toHaveAttribute('data-backup-state', 'offline')
  rerender(<AppHeader {...props} backupState={{...state, connected: true}}/>)
  expect(button).toHaveAttribute('data-backup-state', 'connected')
  rerender(<AppHeader {...props} backupState={{...state, connected: true, backingUp: true}}/>)
  expect(button).toHaveAttribute('data-backup-state', 'backing')
  expect(button).toBeEnabled()
  const saved = {...state, connected: true, lastBackupAt: Date.now()}
  rerender(<AppHeader {...props} backupState={saved}/>)
  expect(button).toHaveAttribute('data-backup-state', 'success')
  act(() => vi.advanceTimersByTime(4000))
  expect(button).toHaveAttribute('data-backup-state', 'connected')
  rerender(<AppHeader {...props} backupState={{...saved, error: true}}/>)
  expect(button).toHaveAttribute('data-backup-state', 'error')
})

it('drops the tabs and swaps the brand for the session picker in the phone layout', () => {
  const props = { inspectionEnabled: false, onOpenSettings: vi.fn(), onOpenAbout: vi.fn(), settingsLocked: false, storageOk: true, view: 'timer' as const, onNavigate: vi.fn() }
  const { container, rerender } = render(<AppHeader {...props} phone sessionSlot={<button type="button">Main 3x3</button>} />)
  expect(screen.queryByRole('navigation', { name: 'Main views' })).toBeNull()
  expect(container.querySelector('.brand')).toBeNull()
  expect(screen.getByRole('button', { name: 'Main 3x3' })).toBeVisible()
  expect(screen.getByTestId('settings-button')).toBeEnabled()
  rerender(<AppHeader {...props} view="analytics" phone />)
  expect(container.querySelector('.brand')).not.toBeNull()
  expect(screen.queryByRole('navigation', { name: 'Main views' })).toBeNull()
})

it('shows the Blindfolded tab only when that training is on', () => {
  const props = { inspectionEnabled: false, onOpenSettings: vi.fn(), onOpenAbout: vi.fn(), settingsLocked: false, storageOk: true, view: 'timer' as const, onNavigate: vi.fn() }
  const { rerender } = render(<AppHeader {...props} />)
  expect(screen.queryByTestId('blind-nav')).toBeNull()
  rerender(<AppHeader {...props} blindTraining />)
  fireEvent.click(screen.getByTestId('blind-nav'))
  expect(props.onNavigate).toHaveBeenCalledWith('blind', screen.getByTestId('blind-nav'))
})

it('opens About from the brand unless the timer locks it', () => {
  const props = { inspectionEnabled: false, onOpenSettings: vi.fn(), onOpenAbout: vi.fn(), settingsLocked: false, storageOk: true, view: 'timer' as const, onNavigate: vi.fn() }
  const { rerender } = render(<AppHeader {...props} />)
  const brand = screen.getByRole('button', { name: 'About CubeLab' })
  fireEvent.click(brand)
  expect(props.onOpenAbout).toHaveBeenCalledOnce()
  rerender(<AppHeader {...props} settingsLocked />)
  expect(brand).toBeDisabled()
})

it('shows the name of the recap button only for a new week, on the Timer page', () => {
  const props = { inspectionEnabled: false, onOpenSettings: vi.fn(), onOpenAbout: vi.fn(), onOpenRecap: vi.fn(), settingsLocked: false, storageOk: true, view: 'timer' as const, onNavigate: vi.fn() }
  const { rerender } = render(<AppHeader {...props} recapReady />)
  const button = screen.getByRole('button', { name: 'Weekly recap. A new week is ready.' })
  expect(button).toHaveTextContent('Weekly recap')
  fireEvent.click(button)
  expect(props.onOpenRecap).toHaveBeenCalledOnce()
  rerender(<AppHeader {...props} />)
  // The same button, so the focus comes back to it when the recap closes.
  expect(screen.getByRole('button', { name: 'Weekly recap' })).toBe(button)
  expect(button.textContent).toBe('')
  rerender(<AppHeader {...props} settingsLocked />)
  expect(button).toBeDisabled()
  rerender(<AppHeader {...props} view="analytics" />)
  expect(screen.queryByTestId('recap-button')).toBeNull()
})

it('shows a Bluetooth timer icon beside Backup and Settings only while a timer is connected', () => {
  const onOpenBluetooth = vi.fn()
  const props = {
    inspectionEnabled: false, onOpenSettings: vi.fn(), onOpenAbout: vi.fn(), onOpenBackups: vi.fn(),
    onOpenRecap: vi.fn(), onOpenBluetooth, settingsLocked: false, storageOk: true, view: 'timer' as const, onNavigate: vi.fn(),
  }
  const { rerender } = render(<AppHeader {...props} />)
  expect(screen.queryByTestId('bluetooth-timer-button')).toBeNull()
  rerender(<AppHeader {...props} bluetooth={{ name: 'GAN-STA90' }} />)
  const button = screen.getByRole('button', { name: 'GAN-STA90 connected' })
  expect(button).toBe(screen.getByTestId('bluetooth-timer-button'))
  const actions = button.parentElement!
  expect([...actions.querySelectorAll('button')].map((node) => node.getAttribute('data-testid'))).toEqual([
    'recap-button', 'home-backups-button', 'bluetooth-timer-button', 'settings-button',
  ])
  fireEvent.click(button)
  expect(onOpenBluetooth).toHaveBeenCalledOnce()
  rerender(<AppHeader {...props} bluetooth={{ name: 'GAN-STA90' }} settingsLocked />)
  expect(button).toBeDisabled()
  rerender(<AppHeader {...props} bluetooth={{ name: 'GAN-STA90' }} view="analytics" />)
  expect(screen.getByTestId('bluetooth-timer-button')).toBeEnabled()
  expect(screen.queryByTestId('recap-button')).toBeNull()
})

it('shows Local match in desktop navigation and phone header actions without altering existing action order', () => {
  const onOpenLocalMatch = vi.fn()
  const props = {
    inspectionEnabled: false, onOpenSettings: vi.fn(), onOpenAbout: vi.fn(), onOpenBackups: vi.fn(),
    onOpenRecap: vi.fn(), onOpenBluetooth: vi.fn(), onOpenLocalMatch, settingsLocked: false, storageOk: true,
    view: 'timer' as const, onNavigate: vi.fn(), bluetooth: { name: 'GAN-STA90' },
  }
  const { rerender } = render(<AppHeader {...props} />)
  const navButton = screen.getByTestId('local-match-nav')
  expect(navButton.closest('nav')).not.toBeNull()
  const actions = screen.getByTestId('settings-button').parentElement!
  expect([...actions.querySelectorAll('button')].map((node) => node.getAttribute('data-testid'))).toEqual([
    'recap-button', 'home-backups-button', 'bluetooth-timer-button', 'settings-button',
  ])
  fireEvent.click(navButton)
  expect(onOpenLocalMatch).toHaveBeenCalledOnce()
  rerender(<AppHeader {...props} settingsLocked />)
  expect(screen.getByTestId('local-match-nav')).toBeDisabled()
  rerender(<AppHeader {...props} phone settingsLocked={false} />)
  expect(screen.getByTestId('local-match-nav')).toBeEnabled()
})
