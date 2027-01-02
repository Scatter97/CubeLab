import { Button } from '@/components/ui/elements'
import type { ReactNode } from 'react'
import type { AppView } from './AppHeader'
import { BluetoothIcon, SettingsIcon } from './Icons'

export type PhonePane = 'timer' | 'solves'
export type PhoneDestination = 'timer' | 'solves' | 'analytics' | 'training' | 'blind'

interface Props {
  view: AppView
  pane: PhonePane
  /** Navigation is locked while the timer is active or a report is required. */
  locked: boolean
  /** The landscape rail also carries Settings, since the header is hidden. */
  rail: boolean
  /** The Blindfolded tab is on. */
  blindTraining?: boolean
  /** Set while a Bluetooth timer is connected. */
  bluetooth?: { name: string }
  onNavigate: (destination: PhoneDestination, anchor: HTMLButtonElement) => void
  onOpenSettings: () => void
  onOpenBluetooth?: () => void
  onOpenLocalMatch?: (anchor?: HTMLElement | null) => void
}

const icon = (path: ReactNode) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path}</svg>
)

const DESTINATIONS: readonly { id: PhoneDestination; label: string; testId: string; icon: ReactNode }[] = [
  { id: 'timer', label: 'Timer', testId: 'phone-nav-timer', icon: icon(<path d="M4 13a8 8 0 1 0 16 0 8 8 0 1 0-16 0M12 9v4l2.5 2.5M9 2h6" />) },
  { id: 'solves', label: 'Solves', testId: 'phone-nav-solves', icon: icon(<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01" />) },
  { id: 'analytics', label: 'Analytics', testId: 'analytics-nav', icon: icon(<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8" />) },
  { id: 'training', label: 'Training', testId: 'training-nav', icon: icon(<path d="M12 2.5l8.5 4.75v9.5L12 21.5l-8.5-4.75v-9.5zM3.5 7.25L12 12l8.5-4.75M12 12v9.5" />) },
]

const BLIND_DESTINATION = {
  id: 'blind' as const,
  label: 'Blind',
  testId: 'blind-nav',
  icon: icon(<><circle cx="12" cy="12" r="3" /><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" /><path d="M4 4l16 16" /></>),
}

/**
 * Phone navigation: a bottom bar in portrait and a side rail in landscape.
 * Timer and Solves are two panes of the Timer view.
 */
export function PhoneNav({ view, pane, locked, rail, blindTraining = false, bluetooth, onNavigate, onOpenSettings, onOpenBluetooth, onOpenLocalMatch }: Props) {
  const current: PhoneDestination = view === 'timer' ? pane : view
  const destinations = blindTraining ? [...DESTINATIONS, BLIND_DESTINATION] : DESTINATIONS
  return (
    <nav className={`phone-nav${rail ? ' is-rail' : ''}${blindTraining ? ' has-blind' : ''}`} aria-label="Main views" data-testid="phone-nav">
      {destinations.map(destination => (
        <Button
          key={destination.id}
          type="button"
          className="phone-nav-button"
          aria-current={current === destination.id ? 'page' : undefined}
          disabled={locked}
          data-testid={destination.testId}
          aria-label={destination.id === 'blind' ? 'Blindfolded' : undefined}
          onClick={event => onNavigate(destination.id, event.currentTarget)}
        >
          <span className="phone-nav-icon">{destination.icon}</span>
          {destination.label}
        </Button>
      ))}
      {rail && onOpenLocalMatch ? (
        <button
          type="button"
          className="phone-nav-settings"
          aria-label="Local match"
          disabled={locked}
          data-testid="local-match-nav"
          title="Two players on one device"
          onClick={event => onOpenLocalMatch(event.currentTarget)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="9" cy="8" r="3" />
            <circle cx="17" cy="9" r="2.5" />
            <path d="M3 19a6 6 0 0 1 12 0" />
            <path d="M15 19a4 4 0 0 1 6-3" />
          </svg>
        </button>
      ) : null}
      {rail && bluetooth && onOpenBluetooth ? (
        <button
          type="button"
          className="phone-nav-settings bluetooth-shortcut"
          aria-label={`${bluetooth.name || 'Bluetooth timer'} connected`}
          aria-haspopup="dialog"
          disabled={locked}
          data-testid="bluetooth-timer-button"
          title={`${bluetooth.name || 'Bluetooth timer'} connected`}
          onClick={onOpenBluetooth}
        >
          <BluetoothIcon size={20} />
        </button>
      ) : null}
      {rail ? (
        <button
          type="button"
          className="phone-nav-settings"
          aria-label="Settings"
          aria-haspopup="dialog"
          disabled={locked}
          data-testid="settings-button"
          onClick={onOpenSettings}
        >
          <SettingsIcon size={20} />
        </button>
      ) : null}
    </nav>
  )
}
