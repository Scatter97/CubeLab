import { Button } from '@/components/ui/elements'
import { useEffect, useState, type ReactNode } from 'react'
import { backupProgressLabel } from '../lib/transferProgress'
import { BluetoothIcon, CubeMark, SettingsIcon, WeekChartIcon } from './Icons'
import { useI18n } from '../hooks/useI18n'
export type AppView = 'timer' | 'analytics' | 'training' | 'blind'

interface AppHeaderProps {
  inspectionEnabled: boolean
  onOpenSettings: () => void
  onOpenAbout: () => void
  onOpenBackups?: () => void
  onOpenRecap?: () => void
  onOpenBluetooth?: () => void
  onOpenLocalMatch?: (anchor?: HTMLElement | null) => void
  /** Last week's recap has not been opened yet. */
  recapReady?: boolean
  /** Set while a Bluetooth timer is connected. */
  bluetooth?: { name: string }
  backupState?: { connected: boolean; backingUp: boolean; reconnecting?: boolean; percent?: number | null; error: boolean; lastBackupAt: number | string | null }
  settingsLocked: boolean
  storageOk: boolean
  view: AppView
  onNavigate: (view: AppView, anchor: HTMLButtonElement) => void
  /** Phone layout: the bottom bar navigates, so the header drops its tabs. */
  phone?: boolean
  /** Phone Timer view: the session picker replaces the brand. */
  sessionSlot?: ReactNode
  /** The Blindfolded tab is on. */
  blindTraining?: boolean
  /** Today's goals, on the pages where they count. */
  goals?: ReactNode
}

export function AppHeader({
  inspectionEnabled,
  onOpenSettings,
  onOpenAbout,
  onOpenBackups,
  onOpenRecap,
  onOpenBluetooth,
  onOpenLocalMatch,
  recapReady = false,
  bluetooth,
  backupState,
  settingsLocked,
  storageOk,
  view,
  onNavigate,
  phone = false,
  sessionSlot = null,
  blindTraining = false,
  goals = null,
}: AppHeaderProps) {
  const { t } = useI18n()
  const [recentSuccess, setRecentSuccess] = useState(false)
  const lastBackup = backupState?.lastBackupAt
  const backingUp = backupState?.backingUp || backupState?.reconnecting
  useEffect(() => {
    if (!lastBackup || backingUp || Date.now() - new Date(lastBackup).getTime() > 4000) {
      setRecentSuccess(false)
      return
    }
    setRecentSuccess(true)
    const timeout = window.setTimeout(() => setRecentSuccess(false), 4000)
    return () => window.clearTimeout(timeout)
  }, [lastBackup, backingUp])
  const backupIndicator = backingUp ? 'backing' : backupState?.error ? 'error' : backupState?.connected ? recentSuccess ? 'success' : 'connected' : 'offline'
  const backupLabel = { backing: backupState?.reconnecting ? 'Reconnecting Google Drive' : backupProgressLabel(backupState?.percent), error: 'Backup needs attention', success: 'Backup saved', connected: 'Google Drive connected', offline: 'Google Drive not connected' }[backupIndicator]
  const inspectionLabel = inspectionEnabled ? 'on' : 'off'

  return (
    <header className={`app-header${phone ? ' is-phone' : ''}`} data-view={view}>
      {sessionSlot ? <div className="header-session">{sessionSlot}</div> : <button
        type="button"
        className="brand"
        aria-label="About CubeLab"
        aria-haspopup="dialog"
        disabled={settingsLocked}
        title={settingsLocked ? 'Finish or reset the current timer before opening About' : undefined}
        onClick={onOpenAbout}
        data-testid="brand-about"
      >
        <span className="brand-mark">
          <CubeMark size={40} />
        </span>
        <span className="brand-copy">
          <span className="brand-name">
            Cube<span>Lab</span>
          </span>
          <span className="brand-about" aria-hidden="true">ABOUT</span>
        </span>
      </button>}

      {phone ? null : <nav className="app-nav" aria-label="Main views">
        <Button
          type="button"
          className="app-nav-button"
          aria-current={view === 'timer' ? 'page' : undefined}
          disabled={settingsLocked}
          onClick={event => onNavigate('timer', event.currentTarget)}
        >
          {t('timer')}
        </Button>
        <Button
          type="button"
          className="app-nav-button"
          aria-current={view === 'analytics' ? 'page' : undefined}
          disabled={settingsLocked}
          title={
            settingsLocked
              ? 'Finish or reset the current timer before opening Analytics'
              : 'Open solve analytics'
          }
          onClick={event => onNavigate('analytics', event.currentTarget)}
          data-testid="analytics-nav"
        >
          {t('analytics')}
        </Button>
        <Button type="button" className="app-nav-button" aria-current={view === 'training' ? 'page' : undefined}
          disabled={settingsLocked} onClick={event => onNavigate('training', event.currentTarget)} data-testid="training-nav">{t('training')}</Button>
        {blindTraining ? <Button type="button" className="app-nav-button" aria-current={view === 'blind' ? 'page' : undefined}
          disabled={settingsLocked} onClick={event => onNavigate('blind', event.currentTarget)} data-testid="blind-nav">{t('blindfolded')}</Button> : null}
        {onOpenLocalMatch ? <Button type="button" className="app-nav-button"
          disabled={settingsLocked}
          title={settingsLocked ? 'Finish or reset the current timer before opening Local match' : 'Two players on one device'}
          onClick={event => onOpenLocalMatch(event.currentTarget)}
          data-testid="local-match-nav">{t('localMatch')}</Button> : null}
      </nav>}

      <div className="header-actions">
        {!storageOk ? (
          <span
            className="storage-state is-error"
            title="Browser storage is unavailable. Sessions and solves will not survive a refresh."
          >
            <span className="status-dot" aria-hidden="true" />
            Storage unavailable
          </span>
        ) : null}

        {goals}
        {view === 'timer' && onOpenRecap ? <button type="button" className="settings-button recap-shortcut" aria-label={recapReady ? 'Weekly recap. A new week is ready.' : 'Weekly recap'}
          aria-haspopup="dialog" title={settingsLocked ? 'Finish or reset the current timer before opening the weekly recap' : 'Weekly recap'} data-new={recapReady}
          disabled={settingsLocked} onClick={onOpenRecap} data-testid="recap-button">
          <WeekChartIcon size={17} />
          {recapReady ? <span className="recap-shortcut-label">Weekly recap</span> : null}
        </button> : null}
        {view === 'timer' && onOpenBackups ? <button type="button" className="settings-button backup-shortcut" aria-label="Backup & restore" aria-haspopup="dialog" title={`Backup & restore — ${backupLabel}`} aria-description={backupLabel} data-backup-state={backupIndicator} disabled={settingsLocked} onClick={onOpenBackups} data-testid="home-backups-button">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16v13H4zM3 3h18v4H3zM10 11h4"/></svg>
          <span className="backup-shortcut-indicator" aria-hidden="true">{backupIndicator === 'success' ? '✓' : backupIndicator === 'error' ? '!' : null}</span>
          {backupIndicator === 'backing' && backupState?.percent != null ? <span className="backup-shortcut-percent" aria-hidden="true">{backupState.percent}%</span> : null}
        </button> : null}
        {phone && onOpenLocalMatch ? (
          <button
            type="button"
            className="settings-button"
            aria-label={t('localMatch')}
            disabled={settingsLocked}
            onClick={event => onOpenLocalMatch(event.currentTarget)}
            data-testid="local-match-nav"
            title="Two players on one device"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="9" cy="8" r="3" />
              <circle cx="17" cy="9" r="2.5" />
              <path d="M3 19a6 6 0 0 1 12 0" />
              <path d="M15 19a4 4 0 0 1 6-3" />
            </svg>
          </button>
        ) : null}
        {bluetooth && onOpenBluetooth ? <button type="button" className="settings-button bluetooth-shortcut" aria-label={`${bluetooth.name || 'Bluetooth timer'} connected`}
          aria-haspopup="dialog" title={settingsLocked ? 'Finish or reset the current timer before opening the Bluetooth timer' : `${bluetooth.name || 'Bluetooth timer'} connected`}
          disabled={settingsLocked} onClick={onOpenBluetooth} data-testid="bluetooth-timer-button">
          <BluetoothIcon size={17} />
        </button> : null}
        <button
          type="button"
          className="settings-button"
          aria-label={view === 'training' || view === 'blind' ? 'Settings' : `Settings. Inspection ${inspectionLabel}.`}
          aria-haspopup="dialog"
          disabled={settingsLocked}
          onClick={onOpenSettings}
          data-testid="settings-button"
          title={
            settingsLocked
              ? 'Finish or reset the current timer before opening settings'
              : 'Open timer, data, and app settings'
          }
        >
          <span className="settings-button-icon">
            <SettingsIcon size={17} />
          </span>
        </button>
      </div>
    </header>
  )
}
