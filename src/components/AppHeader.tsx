import { useEffect, useState } from 'react'
import { BetaBadge } from './BetaBadge'
import { CubeMark, SettingsIcon } from './Icons'
import { getEventLabel } from '../lib/events'

import type { PuzzleEvent } from '../types'

export type AppView = 'timer' | 'analytics' | 'training'

interface AppHeaderProps {
  sessionName: string
  event?: PuzzleEvent
  inspectionEnabled: boolean
  onOpenSettings: () => void
  onOpenBackups?: () => void
  backupState?: { connected: boolean; backingUp: boolean; reconnecting?: boolean; error: boolean; lastBackupAt: number | string | null }
  settingsLocked: boolean
  storageOk: boolean
  view: AppView
  onNavigate: (view: AppView, anchor: HTMLButtonElement) => void
}

export function AppHeader({
  sessionName,
  event = '333',
  inspectionEnabled,
  onOpenSettings,
  onOpenBackups,
  backupState,
  settingsLocked,
  storageOk,
  view,
  onNavigate,
}: AppHeaderProps) {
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
  const backupLabel = { backing: backupState?.reconnecting ? 'Reconnecting Google Drive' : 'Backup in progress', error: 'Backup needs attention', success: 'Backup saved', connected: 'Google Drive connected', offline: 'Google Drive not connected' }[backupIndicator]
  const inspectionLabel = inspectionEnabled ? 'on' : 'off'

  return (
    <header className="app-header" data-view={view}>
      <div className="brand">
        <span className="brand-mark">
          <CubeMark size={40} />
        </span>
        <span className="brand-copy">
          <span className="brand-name">
            Cube<span>Lab</span>
            <BetaBadge className="brand-beta" />
          </span>

        </span>
      </div>

      <nav className="app-nav" aria-label="Main views">
        <button
          type="button"
          className="app-nav-button"
          aria-current={view === 'timer' ? 'page' : undefined}
          disabled={settingsLocked}
          onClick={event => onNavigate('timer', event.currentTarget)}
        >
          Timer
        </button>
        <button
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
          Analytics
        </button>
        <button type="button" className="app-nav-button" aria-current={view === 'training' ? 'page' : undefined}
          disabled={settingsLocked} onClick={event => onNavigate('training', event.currentTarget)} data-testid="training-nav">Training</button>
      </nav>

      {view !== 'training' ? <div className="header-context" aria-hidden="true">
        <span className="context-divider" />
        <span className="context-label" title={sessionName}>
          {sessionName}
        </span>
        <span className="context-dot" />
        <span className="context-meta">
          {`${getEventLabel(event)} · Inspection ${inspectionLabel}`}
        </span>
      </div> : null}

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

        {view === 'timer' && onOpenBackups ? <button type="button" className="settings-button backup-shortcut" aria-label="Backup & restore" aria-haspopup="dialog" title={`Backup & restore — ${backupLabel}`} aria-description={backupLabel} data-backup-state={backupIndicator} disabled={settingsLocked} onClick={onOpenBackups} data-testid="home-backups-button">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 7h16v13H4zM3 3h18v4H3zM10 11h4"/></svg>
          <span className="backup-shortcut-indicator" aria-hidden="true">{backupIndicator === 'success' ? '✓' : backupIndicator === 'error' ? '!' : null}</span>
        </button> : null}
        <button
          type="button"
          className="settings-button"
          aria-label={view === 'training' ? 'Settings' : `Settings. Inspection ${inspectionLabel}.`}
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
