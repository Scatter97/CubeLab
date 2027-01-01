import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { usePhoneLayout } from '../hooks/usePhoneLayout'
import { useTheme } from '../hooks/useTheme'
import { panelSizeScope } from '../lib/panelSizes'
import { INLINE_SCRAMBLE_HEIGHT, loadCsTimerPanels } from '../lib/cstimerLayout'
import { getEventLabel, isUnscrambledEvent } from '../lib/events'
import type { StartupShellHint } from '../lib/startupShell'
import type { Session } from '../types'
import { initialTimerState } from '../timer/machine'
import { AppHeader } from './AppHeader'
import { AppVersion } from './AppVersion'
import { CsTimerDock } from './CsTimerDock'
import { PhoneNav } from './PhoneNav'
import { SessionPanel } from './SessionPanel'
import { ScrambleHeightHandle } from './ScrambleHeightHandle'
import { ScramblePanel } from './ScramblePanel'
import { DEFAULT_STATS_SPLIT, SidebarSplit } from './SidebarSplit'
import { GoalsPlaceholder } from './practice/GoalBars'
import { TimeEntry } from './TimeEntry'
import { TimerAverages, type TimerAverage } from './TimerAverages'
import { PhaseStrip } from './PhaseStrip'
import { TimerStage } from './TimerStage'
import { TimesWidthHandle } from './TimesWidthHandle'

const noop = () => {}
const LOADING = 'Loading your solves…'

function Block({ style }: { style: CSSProperties }) {
  return <span className="skeleton-block" style={style} />
}

function HistorySkeleton() {
  return (
    <section className="panel history-panel" data-compact="false">
      <div className="panel-heading history-heading">
        <h2>Solves</h2>
      </div>
      <div className="history-scroll solves-scroll">
        <div style={{ display: 'grid', gap: 10, padding: '6px 13px' }}>
          {Array.from({ length: 10 }, (_, index) => (
            <Block key={index} style={{ height: 34, width: `${100 - (index % 3) * 8}%` }} />
          ))}
        </div>
      </div>
    </section>
  )
}

function StatisticsSkeleton({ style }: { style?: CSSProperties }) {
  return (
    <section className="panel stats-panel" style={style}>
      <div className="stats-scroll">
        <div className="panel-heading"><h2>Statistics</h2></div>
        <div style={{ display: 'grid', gap: 14, paddingTop: 6 }}>
          {[0, 1, 2, 3].map(index => <Block key={index} style={{ height: 24, width: `${100 - index * 6}%` }} />)}
        </div>
      </div>
    </section>
  )
}

/** Phone Timer pane: the latest-solve actions and recent times row. */
const phoneStripSkeleton = (
  <section className="phone-strip">
    <div className="phone-strip-actions">
      <button type="button" className="phone-strip-action is-plus2" tabIndex={-1}>+2</button>
      <button type="button" className="phone-strip-action is-dnf" tabIndex={-1}>DNF</button>
      <button type="button" className="phone-strip-action" tabIndex={-1}>Note</button>
    </div>
    <ol className="phone-strip-recent">
      {[0, 1, 2, 3, 4].map(index => (
        <li key={index}><button type="button" className="phone-strip-time" tabIndex={-1}>&nbsp;</button></li>
      ))}
    </ol>
  </section>
)

const phoneLandscapeSkeleton = (
  <section className="phone-landscape-panel">
    <div className="phone-landscape-cards">
      {['Single', 'mo3', 'ao5', 'ao12'].map(label => (
        <div key={label} className="phone-landscape-card">
          <span className="phone-landscape-card-label">{label}</span>
          <strong>–</strong>
          <span className="phone-landscape-card-best">best –</span>
        </div>
      ))}
    </div>
    <div className="phone-landscape-recent">
      <span className="phone-landscape-recent-title">Recent</span>
    </div>
  </section>
)

/**
 * A locked copy of the Timer view drawn while startup reads and checks saved
 * data, so a reload looks like csTimer's instead of a loading card. It mirrors
 * the layout from App's timer workspace and reuses its presentational
 * components with their idle look; the whole copy is inert, so nothing in it
 * can be focused or pressed. Data panels are placeholders. Keep it in step
 * with App.tsx.
 *
 * Descendant test IDs and element IDs are removed before paint: tests and
 * scripts must keep waiting for the real application, never for this copy.
 * Only the root keeps `data-testid="startup-shell"`.
 */
export function StartupShell({ hint }: { hint: StartupShellHint }) {
  const { settings, event } = hint
  const { phone, landscape: phoneLandscape } = usePhoneLayout()
  const resolvedTheme = useTheme(settings.theme, settings.appearance, settings.accentColor)
  const [cstimerPanels] = useState(loadCsTimerPanels)
  const root = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    for (const element of root.current?.querySelectorAll('[data-testid], [id]') ?? []) {
      element.removeAttribute('data-testid')
      element.removeAttribute('id')
    }
  })

  const [session] = useState<Session>(() => ({ id: 'startup-shell', name: hint.sessionName, event, createdAt: 1, updatedAt: 1, solves: [] }))
  const cstimerLayout = settings.timerLayout === 'cstimer' && !phone
  const panelScope = panelSizeScope(settings.timerLayout, hint.sessionId ?? '')
  const phoneSessionInHeader = phone && !phoneLandscape
  const timerAverages: TimerAverage[] = [
    ...(settings.showTimerAo5 ? [{ label: 'ao5' as const, value: '–' }] : []),
    ...(settings.showTimerAo12 ? [{ label: 'ao12' as const, value: '–' }] : []),
  ]
  const stageAverages = cstimerLayout ? undefined : timerAverages
  const panelButton = (key: 'scramble' | 'times') => {
    const open = cstimerPanels[key]
    return (
      <button type="button" className={open ? 'icon-button cl-close' : 'cl-restore restore-' + key} tabIndex={-1}>
        {open ? '×' : key === 'times' ? '› Times' : '⌄ Scramble'}
      </button>
    )
  }

  const sessionPanel = (
    <SessionPanel
      closeButton={cstimerLayout && cstimerPanels.times ? panelButton('times') : null}
      sessions={[session]}
      activeSessionId={session.id}
      locked={false}
      onSelect={noop}
      onOpenSessionSettings={noop}
      onReorder={noop}
    />
  )

  const pinnedGoal = settings.practiceGoals.find((goal) => goal.pinned)
  const goals = pinnedGoal ? <GoalsPlaceholder goal={pinnedGoal} dock={cstimerLayout} /> : null

  const workspace = (
    <main
      className={phone ? 'workspace is-phone' : settings.timerLayout === 'merged' ? 'workspace is-merged' : settings.timerLayout === 'cstimer' ? 'workspace is-cstimer' : 'workspace'}
      data-phone-pane={phone ? 'timer' : undefined}
      data-layout={phone ? 'separate' : settings.timerLayout}
      data-scramble={cstimerPanels.scramble ? 'open' : 'closed'}
      data-times={cstimerPanels.times ? 'open' : 'closed'}
      data-averages={settings.timerAverageStyle === 'inline' ? Math.min(timerAverages.length, 1) : timerAverages.length}
      data-average-style={settings.timerAverageStyle}
      data-footer={settings.showTimerFooter ? undefined : 'hidden'}
    >
      {cstimerLayout && !cstimerPanels.times && panelButton('times')}
      {cstimerLayout && !cstimerPanels.scramble && panelButton('scramble')}
      <div className="primary-column">
        <ScramblePanel
          closeButton={cstimerLayout && cstimerPanels.scramble ? panelButton('scramble') : null}
          resizeHandle={phone || (cstimerLayout && !cstimerPanels.scramble) ? null
            : <ScrambleHeightHandle locked scope={panelScope} {...(cstimerLayout ? {} : INLINE_SCRAMBLE_HEIGHT)} />}
          event={event}
          scramble={null}
          isLoading
          error={null}
          canNavigate={false}
          onNext={noop}
          onRetry={noop}
          onNotify={noop}
          hasPrevious={false}
          onPrevious={noop}
          canEnter={false}
          onEnter={noop}
          alignment={hint.scrambleAlignment}
          placeholder={isUnscrambledEvent(event)}
          onAddToolPanel={noop}
        />
        <TimerStage
          timerFont={settings.timerFont}
          state={initialTimerState}
          eventLabel={getEventLabel(event)}
          useMilliseconds={settings.useMilliseconds}
          timerInputMode={settings.timerInputMode}
          showHoldProgressBar={settings.showHoldProgressBar}
          showInspectionProgressBar={settings.showInspectionProgressBar}
          inspectionElapsedMs={null}
          holdProgress={0}
          averages={stageAverages}
          disabled
          disabledHint={LOADING}
          showTimerDecimalSmall={hint.showTimerDecimalSmall}
          inspectionEnabled={hint.inspectionEnabled}
          inspectionCountDirection={settings.inspectionCountDirection}
          phaseStrip={hint.phases ? (
            <PhaseStrip phases={hint.phases} state={initialTimerState} solves={[]} useMilliseconds={false} hideRunningTimes={false} />
          ) : undefined}
          entry={settings.solveEntryMode === 'typing' && !hint.phases
            ? <TimeEntry averages={stageAverages} timerFont={settings.timerFont} showHoldProgressBar={settings.showHoldProgressBar} locked disabledHint={LOADING} />
            : undefined}
          onPress={noop}
          onRelease={noop}
          onCancel={noop}
        />
        {cstimerLayout || settings.showTimerFooter ? (
          <div className="session-caption">
            {cstimerLayout ? <TimerAverages averages={timerAverages} /> : null}
            {settings.showTimerFooter ? <AppVersion /> : null}
          </div>
        ) : null}
        {phone ? phoneStripSkeleton : null}
      </div>

      {phone || (cstimerLayout && !cstimerPanels.times) ? null
        : <TimesWidthHandle locked scope={panelScope} grid={!cstimerLayout} />}
      <aside className="side-column">
        {phoneSessionInHeader ? null : sessionPanel}
        {phoneLandscape ? phoneLandscapeSkeleton : (
          <SidebarSplit
            historyLabel="Solves"
            percent={settings.statsPanelHeightPercent ?? DEFAULT_STATS_SPLIT}
            onPercentChange={noop}
            statistics={({ style }) => <StatisticsSkeleton style={style} />}
          >
            <HistorySkeleton />
          </SidebarSplit>
        )}
      </aside>
    </main>
  )

  return (
    <>
      <div
        ref={root}
        className={['app-shell', phone && 'is-phone', phoneLandscape && 'is-phone-landscape', settings.showTimerDecimalSmall && 'is-decimal-small'].filter(Boolean).join(' ')}
        data-accent={settings.appearance.accent ? 'custom' : settings.accentColor}
        data-theme={resolvedTheme}
        data-ui-zoom={settings.uiZoomPercent}
        data-phone-pane={phone ? 'timer' : undefined}
        data-testid="startup-shell"
        style={{ '--ui-scale': `${settings.uiZoomPercent / 100}` } as CSSProperties}
        aria-hidden="true"
        inert
      >
        {cstimerLayout || phoneLandscape ? null : (
          <AppHeader
            phone={phone}
            sessionSlot={phoneSessionInHeader ? sessionPanel : null}
            inspectionEnabled={hint.inspectionEnabled}
            onOpenSettings={noop}
            onOpenAbout={noop}
            onOpenBackups={noop}
            onOpenRecap={noop}
            backupState={{ connected: false, backingUp: false, error: false, lastBackupAt: null }}
            settingsLocked={false}
            storageOk
            view="timer"
            onNavigate={noop}
            goals={goals}
          />
        )}
        {cstimerLayout ? (
          <div className="cstimer-shell" data-view="timer">
            <CsTimerDock
              settingsLocked={false}
              storageOk
              backupLabel="Google Drive"
              timerActive={false}
              view="timer"
              onOpenSettings={noop}
              onOpenBackups={noop}
              onOpenRecap={noop}
              onOpenAbout={noop}
              onAddToolPanel={noop}
              onNavigate={noop}
              goals={goals}
            />
            {workspace}
          </div>
        ) : workspace}
        {phone ? (
          <PhoneNav view="timer" pane="timer" rail={phoneLandscape} locked={false} onNavigate={noop} onOpenSettings={noop} />
        ) : null}
      </div>
      <p className="sr-only" role="status">
        {LOADING}
      </p>
    </>
  )
}
