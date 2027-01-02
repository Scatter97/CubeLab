import { Button } from '@/components/ui/elements'
import { useEffect, useRef, useState } from 'react'
import { BluetoothIcon, SettingsIcon, StopwatchIcon, BarChartIcon, CubeIcon, WeekChartIcon } from './Icons'

import { logoHintDurationMs, subscribeLogoHint } from '../lib/cstimerLayout'
import type { AppView } from './AppHeader'

interface CsTimerDockProps {
  logoKey?: string
  allToolsOpen?: boolean
  addToolRef?: React.Ref<HTMLButtonElement>
  toolsDisabled?: boolean
  settingsLocked: boolean
  storageOk: boolean
  backupLabel: string
  /** Last week's recap has not been opened yet. */
  recapReady?: boolean
  /** Set while a Bluetooth timer is connected. */
  bluetooth?: { name: string }
  timerActive: boolean
  view: AppView
  /** The Blindfolded tab is on. */
  blindTraining?: boolean
  onOpenSettings: () => void
  onOpenBackups: () => void
  onOpenRecap: () => void
  onOpenBluetooth?: () => void
  onOpenLocalMatch?: (anchor?: HTMLElement | null) => void
  onOpenAbout: () => void
  onAddToolPanel: () => void
  onNavigate: (view: AppView, anchor: HTMLButtonElement) => void
  /** Drawn in the corner of Tools while time cues are on and the Metronome is closed. */
  timeCuesIndicator?: React.ReactNode
  /** Today's goals, on the pages where they count. */
  goals?: React.ReactNode
}

export function CsTimerDock({
  logoKey,
  allToolsOpen,
  addToolRef,
  toolsDisabled = false,
  settingsLocked,
  storageOk,
  backupLabel,
  recapReady = false,
  bluetooth,
  timerActive,
  view,
  blindTraining = false,
  onOpenSettings,
  onOpenBackups,
  onOpenRecap,
  onOpenBluetooth,
  onOpenLocalMatch,
  onOpenAbout,
  onAddToolPanel,
  onNavigate,
  timeCuesIndicator,
  goals = null,
}: CsTimerDockProps) {
  return (
    <div className={`cstimer-dock${blindTraining ? ' has-blind' : ''}${onOpenLocalMatch ? ' has-multiplayer' : ''}${bluetooth ? ' has-bluetooth' : ''}${goals ? ' has-goals' : ''}`} data-testid="cstimer-dock" aria-label="Workspace controls">
      <button
        type="button"
        className="cstimer-dock-button cstimer-dock-top"
        style={{ gridArea: 'settings' }}
        aria-label={storageOk ? 'Settings' : 'Settings. Storage unavailable.'}
        aria-haspopup="dialog"
        disabled={settingsLocked}
        data-storage={storageOk ? 'ok' : 'error'}
        data-testid="settings-button"
        title={settingsLocked ? 'Finish or reset the current timer before opening settings' : 'Open timer, data, and app settings'}
        onClick={onOpenSettings}
      >
        <SettingsIcon size={18} />
        <span>Settings</span>
        {storageOk ? null : <span className="cstimer-storage-dot" aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="cstimer-dock-button cstimer-dock-top"
        style={{ gridArea: 'backup' }}
        aria-label={`Backup & restore. ${backupLabel}`}
        aria-haspopup="dialog"
        disabled={settingsLocked}
        data-testid="home-backups-button"
        title={`Backup & restore — ${backupLabel}`}
        onClick={onOpenBackups}
      >
        <BackupGlyph />
        <span>Backup</span>
      </button>
      <button
        type="button"
        className="cstimer-dock-button cstimer-dock-top"
        style={{ gridArea: 'recap' }}
        aria-label={recapReady ? 'Weekly recap. A new week is ready.' : 'Weekly recap'}
        aria-haspopup="dialog"
        disabled={settingsLocked}
        data-new={recapReady}
        data-testid="recap-button"
        title={settingsLocked ? 'Finish or reset the current timer before opening the weekly recap' : 'Weekly recap'}
        onClick={onOpenRecap}
      >
        <WeekChartIcon size={18} />
        <span>Recap</span>
      </button>
      {bluetooth && onOpenBluetooth ? (
        <button
          type="button"
          className="cstimer-dock-button cstimer-dock-top bluetooth-shortcut"
          style={{ gridArea: 'bluetooth' }}
          aria-label={`${bluetooth.name || 'Bluetooth timer'} connected`}
          aria-haspopup="dialog"
          disabled={settingsLocked}
          data-testid="bluetooth-timer-button"
          title={settingsLocked ? 'Finish or reset the current timer before opening the Bluetooth timer' : `${bluetooth.name || 'Bluetooth timer'} connected`}
          onClick={onOpenBluetooth}
        >
          <BluetoothIcon size={18} />
        </button>
      ) : null}
      {goals}
      <LogoMessages
        key={logoKey}
        paused={timerActive}
        disabled={settingsLocked}
        onOpenAbout={onOpenAbout}
      />
      {([
        ['timer', 'Timer', StopwatchIcon],
        ['analytics', 'Analytics', BarChartIcon],
        ['training', 'Training', CubeIcon],
        ...(blindTraining ? [['blind', 'Blindfolded', BlindIcon] as const] : []),
      ] as const).map(([page, label, Icon]) => (
        <Button type="button" key={page} style={{ gridArea: page }} className="cstimer-dock-button"
          aria-label={label} data-testid={page + '-nav'} aria-current={page === view ? 'page' : undefined}
          disabled={settingsLocked} onClick={event=>onNavigate(page,event.currentTarget)}>
          <Icon size={19} /><span>{label}</span>
        </Button>
      ))}
      {onOpenLocalMatch ? (
        <Button type="button" style={{ gridArea: 'match' }} className="cstimer-dock-button"
          aria-label="Local match" data-testid="local-match-nav"
          disabled={settingsLocked} onClick={event => onOpenLocalMatch(event.currentTarget)}>
          <MatchIcon size={19} /><span>Match</span>
        </Button>
      ) : null}
      <Button
        type="button"
        className="cstimer-dock-button cstimer-dock-top"
        style={{ gridArea: 'tools' }}
        ref={addToolRef}
        aria-label="Tools — add tool panel"
        disabled={settingsLocked || toolsDisabled || allToolsOpen}
        title={
          settingsLocked
            ? 'Finish or reset the current timer before opening tools'
            : toolsDisabled
              ? 'Tools are available on the Timer tab'
              : allToolsOpen
                ? 'All tools are open'
                : 'Add tool panel'
        }
        data-testid="cstimer-tools-toggle"
        onClick={onAddToolPanel}
      >
        <ToolsGlyph />
        <span>Tools</span>
      </Button>
      {timeCuesIndicator}
    </div>
  )
}

function MatchIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3" />
      <circle cx="17" cy="9" r="2.5" />
      <path d="M3 19a6 6 0 0 1 12 0" />
      <path d="M15 19a4 4 0 0 1 6-3" />
    </svg>
  )
}

function BlindIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
      <path d="M4 4l16 16" />
    </svg>
  )
}

function BackupGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 7h16v13H4zM3 3h18v4H3zM10 11h4" />
    </svg>
  )
}

function ToolsGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.7 6.3a4 4 0 0 0-5.6 5.6L4 17l3 3 5.1-5.1a4 4 0 0 0 5.6-5.6l-2.3 2.3-2.1-2.1z" />
    </svg>
  )
}

function Brand() {
  return (
    <span className="cstimer-logo-brand">
      Cube<span>Lab</span>
    </span>
  )
}

function LogoMessages({
  paused,
  disabled,
  onOpenAbout,
}: {
  paused: boolean
  disabled: boolean
  onOpenAbout: () => void
}) {
  const [queue, setQueue] = useState<{ id: number; message: string }[]>([])
  const [hovered, setHovered] = useState(false)
  const sequence = useRef(0)
  const touchRef = useRef(false)
  const showAbout = hovered && !disabled
  const active = paused || showAbout ? undefined : queue[0]
  const [reduced, setReduced] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(!!media?.matches)
    media?.addEventListener?.('change', update)
    return () => media?.removeEventListener?.('change', update)
  }, [])

  useEffect(() => subscribeLogoHint(message => {
    const item = { id: ++sequence.current, message }
    setQueue(items => [...items, item])
  }), [])

  const duration = active ? logoHintDurationMs(active.message) : 0
  useEffect(() => {
    if (!active || !reduced) return
    const timeout = window.setTimeout(() => setQueue(items => items[0] === active ? items.slice(1) : items), duration)
    return () => window.clearTimeout(timeout)
  }, [active, duration, reduced])

  const handleMouseEnter = () => {
    if (touchRef.current) {
      touchRef.current = false
      return
    }
    if (disabled) return
    if (!paused && queue.length > 0) {
      setQueue(items => items.slice(1))
    }
    setHovered(true)
  }

  const handleMouseLeave = () => {
    setHovered(false)
  }

  const handleClick = () => {
    if (disabled) return
    setHovered(false)
    onOpenAbout()
  }

  return (
    <>
      <button
        type="button"
        className="cstimer-logo"
        style={{ gridArea: 'logo' }}
        aria-label="About CubeLab"
        aria-haspopup="dialog"
        disabled={disabled}
        title={disabled ? 'Finish or reset the current timer before opening About' : undefined}
        data-testid="cstimer-logo"
        onTouchStart={() => { touchRef.current = true }}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onClick={handleClick}
      >
        {showAbout ? (
          <span className="cstimer-logo-about">ABOUT</span>
        ) : !active ? (
          <Brand />
        ) : reduced ? (
          <span className="cstimer-logo-static">{active.message}</span>
        ) : (
          <span
            key={active.id}
            className="cstimer-logo-track"
            aria-hidden="true"
            style={{ animationDuration: duration + 'ms' }}
            onAnimationEnd={event => {
              if (event.target === event.currentTarget) setQueue(items => items[0] === active ? items.slice(1) : items)
            }}
          >
            <Brand />
            <span className="cstimer-logo-message">{active.message}</span>
            <Brand />
          </span>
        )}
      </button>
      <span className="sr-only" role="status" aria-live="polite">{active?.message}</span>
    </>
  )
}
