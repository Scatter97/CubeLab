import { HoldPresets } from './HoldPresets'
import { useLayoutEffect, useRef, useState } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { formatSolveCount } from '../lib/format'
import { CUBELAB_VERSION } from '../lib/version'
import { AVERAGE_TRIM_OPTIONS } from '../lib/averageTrimming'
import { createId } from '../lib/id'
import {
  BUILT_IN_STAT_DEFINITIONS,
  MAX_CUSTOM_AVERAGES,
  MAX_CUSTOM_AVERAGE_SIZE,
  MIN_CUSTOM_AVERAGE_SIZE,
  isBuiltInAverageSize,
  nextCustomAverageSize,
} from '../lib/statDefinitions'
import { ChevronRightIcon, CloseIcon } from './Icons'
import { BetaBadge } from './BetaBadge'
import { AppearanceControls } from './AppearanceControls'
import { LegalLinks } from './LegalLinks'
import { Select } from './Select'
import { StorageHealthPanel } from './StorageHealthPanel'
import type { BackupScheduleState } from '../lib/backupSchedule'
import type { CustomAverageSetting, Settings } from '../types'
import type { TrainingData, TrainingSetId } from '../lib/training/types'
import type { TrainingDomainSettings } from '../lib/training/types'
import {
  assertTrainingDomainSettings,
  getTrainingDomainSettings,
} from '../lib/training/settings'
import type { DrawScrambleMode } from '../hooks/useDrawScrambleMode'

const INSPECTION_DIRECTION_OPTIONS = [
  { value: 'down', label: 'Count down' },
  { value: 'up', label: 'Count up' },
] as const

const TIMER_INPUT_OPTIONS = [
  { value: 'keyboard', label: 'Keyboard' },
  { value: 'mouse', label: 'Mouse' },
  { value: 'both', label: 'Both' },
] as const

const TIMER_UPDATE_OPTIONS = [
  { value: 'live', label: 'Live' },
  { value: 'tenths', label: 'Every 0.1 seconds' },
  { value: 'seconds', label: 'Whole seconds' },
] as const

const ALERT_CHANNEL_OPTIONS = [
  { value: 'off', label: 'Off' },
  { value: 'visual', label: 'Visual only' },
  { value: 'sound', label: 'Sound only' },
  { value: 'sound-visual', label: 'Sound + visual' },
  { value: 'haptic', label: 'Haptic' },
  { value: 'sound-haptic', label: 'Sound + haptic' },
] as const

const WARNING_DISPLAY_OPTIONS = [
  { value: 'timer', label: 'Timer surface' },
  { value: 'screen', label: 'Entire screen' },
] as const

const PRECISION_OPTIONS = [
  { value: 'centiseconds', label: 'Hundredths (12.34)' },
  { value: 'tenths', label: 'Tenths (12.3)' },
] as const

const STAT_METRIC_OPTIONS = [
  { key: 'current', label: 'Show Current' },
  { key: 'best', label: 'Show Best' },
  { key: 'target', label: 'Show Target' },
  { key: 'bpa', label: 'Show BPA' },
  { key: 'wpa', label: 'Show WPA' },
] as const

const SCRAMBLE_ALIGNMENT_OPTIONS = [
  { value: 'left', label: 'Left' },
  { value: 'center', label: 'Center' },
  { value: 'right', label: 'Right' },
] as const

const DRAW_SCRAMBLE_OPTIONS = [
  { value: 'net', label: '2D net' },
  { value: '3d', label: '3D puzzle' },
] as const

type SettingsCategory = 'timer' | 'appearance' | 'statistics' | 'training' | 'data' | 'about' | 'stat-panel' | 'trend' | 'scramble'
const CATEGORIES = [
  ['timer', 'Timer'], ['appearance', 'Appearance'], ['statistics', 'Statistics'],
  ['training', 'Training'], ['data', 'Data & backups'], ['about', 'About'],
] as const

const CATEGORY_NAMES = {
  ...Object.fromEntries(CATEGORIES),
  'stat-panel': 'Customize statistics', trend: 'Time Trend', scramble: 'Scramble',
} as Record<SettingsCategory, string>

interface SearchMatch {
  category: SettingsCategory
  label: string
  target: HTMLElement
}

// The dialog keeps pages mounted, so their labels stay in sync with the controls.
function findSettings(body: HTMLElement, query: string): SearchMatch[] {
  const terms = query.trim().toLowerCase().split(/\s+/)
  const matches: SearchMatch[] = []
  for (const target of body.querySelectorAll<HTMLElement>(
    '.settings-field-label, .settings-row-label, .settings-checkbox, .settings-data-title, summary, .button-danger, .settings-about dt, .legal-links a',
  )) {
    const page = target.closest<HTMLElement>('[data-settings-page]')
    const category = page?.dataset.settingsPage as SettingsCategory
    if (!category || target.closest('[hidden].settings-field')) continue
    const label = target.textContent?.trim().replace(/\s+/g, ' ')
    if (!label) continue
    const row = target.closest('.settings-row, .settings-field, .settings-data-button, .appearance-color-row')
    const description = row?.querySelector('.settings-row-description, .settings-data-description')?.textContent ?? ''
    const presets = target.closest('fieldset')?.querySelector('.hold-presets')?.textContent ?? ''
    const text = `${CATEGORY_NAMES[category]} ${label} ${description} ${presets} ${target.dataset.keywords ?? ''}`.toLowerCase()
    if (terms.every(term => text.includes(term))) matches.push({ category, label, target })
  }
  return matches
}

interface SettingsDialogProps {
  onReorderColumns?: () => void
  open: boolean
  settings: Settings
  storageOk: boolean
  sessionCount: number
  solveCount: number
  drawScrambleMode: DrawScrambleMode
  onDrawScrambleModeChange: (mode: DrawScrambleMode) => void
  onChange: (next: Partial<Settings>) => void
  onOpenBackup: () => void
  onOpenDriveBackup: () => void
  onOpenOnboarding: () => void
  onRequestResetAllSolveData: () => void
  /** Why the destructive reset is unavailable, if it is. */
  resetAllDisabledReason?: string | null
  onRequestDeleteAllSessions: () => void
  /** Why deleting every session is unavailable, if it is. */
  deleteAllSessionsDisabledReason?: string | null
  /** Opens the typed-confirmation full local site reset. */
  onRequestResetAllSiteData: () => void
  automaticBackup: BackupScheduleState
  /** Training settings are merged into the main Settings dialog. */
  trainingData?: TrainingData | null
  showUpcomingCase?: boolean
  onShowUpcomingCaseChange?: (value: boolean) => boolean
  onUpdateTrainingSettings?: (
    domain: TrainingDomainSettings,
    renewals: Record<TrainingSetId, { renewalDays: number; renewalAttempts: number }>,
  ) => boolean | Promise<boolean>
  onClose: () => void
}

export function SettingsDialog({
  open,
  onReorderColumns,
  settings,
  storageOk,
  sessionCount,
  solveCount,
  drawScrambleMode,
  onDrawScrambleModeChange,
  onChange,
  onOpenBackup,
  onOpenDriveBackup,
  onOpenOnboarding,
  onRequestResetAllSolveData,
  resetAllDisabledReason,
  onRequestDeleteAllSessions,
  deleteAllSessionsDisabledReason,
  onRequestResetAllSiteData,
  automaticBackup,
  trainingData = null,
  showUpcomingCase = false,
  onShowUpcomingCaseChange,
  onUpdateTrainingSettings,
  onClose,
}: SettingsDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const [lastCategory, setLastCategory] = useState<SettingsCategory>('timer')

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog settings-dialog"
      aria-labelledby="settings-title"
      aria-describedby="settings-description"
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose()
      }}
    >
      {open ? (
        <SettingsContent
          initialCategory={lastCategory}
          onReorderColumns={onReorderColumns && (() => {
            dialogRef.current?.close()
            onReorderColumns()
          })}
          onCategoryChange={setLastCategory}
          settings={settings}
          storageOk={storageOk}
          sessionCount={sessionCount}
          solveCount={solveCount}
          drawScrambleMode={drawScrambleMode}
          onDrawScrambleModeChange={onDrawScrambleModeChange}
          onChange={onChange}
          onOpenBackup={onOpenBackup}
          onOpenDriveBackup={onOpenDriveBackup}
          onOpenOnboarding={onOpenOnboarding}
          onRequestResetAllSolveData={onRequestResetAllSolveData}
          resetAllDisabledReason={resetAllDisabledReason}
          onRequestDeleteAllSessions={onRequestDeleteAllSessions}
          deleteAllSessionsDisabledReason={deleteAllSessionsDisabledReason}
          onRequestResetAllSiteData={onRequestResetAllSiteData}
          automaticBackup={automaticBackup}
          trainingData={trainingData}
          showUpcomingCase={showUpcomingCase}
          onShowUpcomingCaseChange={onShowUpcomingCaseChange}
          onUpdateTrainingSettings={onUpdateTrainingSettings}
          onClose={onClose}
        />
      ) : null}
    </dialog>
  )
}

function SettingsContent({
  initialCategory,
  onReorderColumns,
  onCategoryChange,
  settings,
  storageOk,
  sessionCount,
  solveCount,
  drawScrambleMode,
  onDrawScrambleModeChange,
  onChange,
  onOpenBackup,
  onOpenDriveBackup,
  onOpenOnboarding,
  onRequestResetAllSolveData,
  resetAllDisabledReason,
  onRequestDeleteAllSessions,
  deleteAllSessionsDisabledReason,
  onRequestResetAllSiteData,
  automaticBackup,
  trainingData = null,
  showUpcomingCase = false,
  onShowUpcomingCaseChange,
  onUpdateTrainingSettings,
  onClose,
}: Omit<SettingsDialogProps, 'open'> & { initialCategory: SettingsCategory; onCategoryChange: (category: SettingsCategory) => void }) {
  const [category, setCategory] = useState<SettingsCategory>(initialCategory)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<SearchMatch[]>([])
  const searching = query.trim().length > 0
  const destination = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const target = destination.current
    if (!target || searching) return
    destination.current = null
    const disclosure = target.closest('details')
    if (disclosure && target.tagName !== 'SUMMARY') disclosure.open = true
    const row = target.closest<HTMLElement>('.settings-row, .settings-field, .settings-checkbox, .appearance-color-row, button, fieldset') ?? target
    const control = row.querySelector<HTMLElement>('input:enabled, button:enabled, select:enabled') ?? row
    if (control.tabIndex < 0) control.tabIndex = -1
    control.focus({ preventScroll: true })
    row.scrollIntoView?.({ block: 'center' })
  }, [searching])

  const navigate = (next: SettingsCategory) => {
    setQuery('')
    setMatches([])
    setCategory(next)
    if (CATEGORIES.some(([id]) => id === next)) onCategoryChange(next)
    bodyRef.current?.scrollTo?.(0, 0)
  }
  const selectMatch = (match: SearchMatch) => {
    destination.current = match.target
    navigate(match.category)
  }
  const multipleMetrics = Object.values(settings.statMetricVisibility).filter(Boolean).length >= 2
  const reorderHint = !onReorderColumns
    ? 'Open Settings from the Timer to reorder columns.'
    : !multipleMetrics
      ? 'Show at least two metrics to reorder columns.'
      : 'Drag the column headers in the Statistics panel.'

  const updateCustomAverages = (next: CustomAverageSetting[]): string | null => {
    const sizes = next.map((average) => average.size)
    if (new Set(sizes).size !== sizes.length) {
      return 'Custom averages must use different sizes.'
    }
    onChange({ customAverages: next })
    return null
  }

  const changeCustomAverageSize = (id: string, size: number): string | null => {
    if (
      !Number.isInteger(size) ||
      size < MIN_CUSTOM_AVERAGE_SIZE ||
      size > MAX_CUSTOM_AVERAGE_SIZE
    ) {
      return `Use a whole number from ${MIN_CUSTOM_AVERAGE_SIZE} to ${MAX_CUSTOM_AVERAGE_SIZE}.`
    }
    if (isBuiltInAverageSize(size)) {
      return `ao${size} is already available above.`
    }
    return updateCustomAverages(
      settings.customAverages.map((average) =>
        average.id === id ? { ...average, size } : average,
      ),
    )
  }

  const addCustomAverage = () => {
    if (settings.customAverages.length >= MAX_CUSTOM_AVERAGES) return
    const size = nextCustomAverageSize(
      settings.customAverages.map((average) => average.size),
    )
    updateCustomAverages([
      ...settings.customAverages,
      { id: createId(), size, visible: true },
    ])
  }

  return (
    <div className="dialog-content settings-content">
        <header className="settings-header">
          <div>
            <h2 id="settings-title">Settings</h2>
          </div>
          <input
            type="search"
            className="settings-search"
            aria-label="Search settings"
            placeholder="Search"
            value={query}
            onChange={event => {
              const value = event.target.value
              setQuery(value)
              const body = bodyRef.current
              setMatches(body && value.trim() ? findSettings(body, value) : [])
              body?.scrollTo?.(0, 0)
            }}
            onKeyDown={event => {
              if (event.key === 'Escape' && query) {
                event.preventDefault()
                setQuery('')
                setMatches([])
              } else if (event.key === 'Enter' && matches[0]) {
                event.preventDefault()
                selectMatch(matches[0])
              }
            }}
          />
          <button
            type="button"
            className="icon-button settings-close"
            aria-label="Close settings"
            title="Close settings"
            onClick={onClose}
          >
            <CloseIcon size={16} />
          </button>
        </header>

        <p id="settings-description" className="sr-only">
          Configure CubeLab preferences.
        </p>

        <div className="settings-layout">
          <nav className="settings-navigation" aria-label="Settings categories">
            {CATEGORIES.map(([id, label]) => (
              <button key={id} type="button" className="settings-nav-button"
                data-testid={`settings-category-${id}`}
                aria-current={!searching && category === id ? 'page' : undefined}
                onClick={() => navigate(id)}>{label}</button>
            ))}
          </nav>
          <div className="settings-body" ref={bodyRef}>
            {searching && (
              <div className="settings-results">
                <h3 className="settings-page-title" role="status">
                  {matches.length ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}` : 'No matching settings'}
                </h3>
                {matches.map((match, index) => (
                  <button type="button" className="settings-nav-button" key={index}
                    onClick={() => selectMatch(match)}>
                    {match.label}
                    <small>{CATEGORY_NAMES[match.category]}</small>
                  </button>
                ))}
              </div>
            )}
            <div hidden={searching}>
            <h3 className="settings-page-title">{CATEGORY_NAMES[category]}</h3>
          <section data-settings-page="timer" hidden={category !== 'timer'} className="settings-section">
            <div className="settings-row">
              <div className="settings-row-copy">
                <label className="settings-row-label" htmlFor="inspection-setting">
                  Inspection
                </label>
                <span className="settings-row-description">
                  WCA inspection for sessions without an override.
                </span>
              </div>
              <button
                type="button"
                role="switch"
                id="inspection-setting"
                aria-checked={settings.inspectionEnabled}
                className="settings-switch"
                data-testid="inspection-setting"
                onClick={() => onChange({ inspectionEnabled: !settings.inspectionEnabled })}
              >
                <span className="switch-track" aria-hidden="true">
                  <span className="switch-thumb" />
                </span>
              </button>
            </div>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords={INSPECTION_DIRECTION_OPTIONS.map(option => option.label).join(' ')}>Inspection timer</span>
              <Select
                testId="inspection-direction"
                value={settings.inspectionCountDirection}
                options={INSPECTION_DIRECTION_OPTIONS}
                onChange={(value) =>
                  onChange({
                    inspectionCountDirection:
                      value as Settings['inspectionCountDirection'],
                  })
                }
              />
            </label>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <label className="settings-row-label" htmlFor="fullscreen-timer">
                  Fullscreen timer
                </label>
                <span className="settings-row-description" id="fullscreen-timer-description">
                  Hide the scramble, sidebar and tools during inspection and solving.
                </span>
              </div>
              <input
                id="fullscreen-timer"
                type="checkbox"
                aria-describedby="fullscreen-timer-description"
                checked={settings.fullscreenTimer}
                onChange={(event) => onChange({ fullscreenTimer: event.target.checked })}
              />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <label className="settings-row-label" htmlFor="timer-progress-bars">
                  Timer progress bars
                </label>
                <span className="settings-row-description" id="timer-progress-bars-description">
                  Show bars while holding to start and during inspection.
                </span>
              </div>
              <input
                id="timer-progress-bars"
                type="checkbox"
                aria-describedby="timer-progress-bars-description"
                checked={settings.showTimerProgressBars}
                onChange={(event) => onChange({ showTimerProgressBars: event.target.checked })}
              />
            </div>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords={TIMER_UPDATE_OPTIONS.map(option => option.label).join(' ')}>Running timer display</span>
              <Select
                testId="timer-update-mode"
                value={settings.timerUpdateMode}
                options={TIMER_UPDATE_OPTIONS}
                onChange={(value) =>
                  onChange({
                    timerUpdateMode: value as Settings['timerUpdateMode'],
                  })
                }
              />
            </label>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <label className="settings-row-label" data-keywords="precision centiseconds hundredths thousandths" htmlFor="use-milliseconds">Use milliseconds</label>
                <span className="settings-row-description" id="final-time-description">
                  Show three decimal places for final times in Timer and Training (12.349 instead of 12.34).
                </span>
              </div>
              <input
                id="use-milliseconds"
                type="checkbox"
                aria-describedby="final-time-description"
                checked={settings.useMilliseconds}
                onChange={event => onChange({ useMilliseconds: event.target.checked })}
              />
            </div>

            <label className="settings-field">
              <span className="settings-row-copy">
                <span className="settings-field-label" data-keywords={TIMER_INPUT_OPTIONS.map(option => option.label).join(' ')}>Timer input</span>
                <span className="settings-row-description">Touch works in all modes.</span>
              </span>
              <Select
                ariaLabel="Timer input"
                testId="timer-input-mode"
                value={settings.timerInputMode}
                options={TIMER_INPUT_OPTIONS}
                onChange={(value) => onChange({ timerInputMode: value as Settings['timerInputMode'] })}
              />
            </label>

            <fieldset className="settings-fieldset settings-hold">
              <legend className="settings-field-label" data-keywords="hold time presets">Hold to start</legend>
              <HoldPresets
                name="settings-hold"
                value={settings.holdDurationMs}
                onChange={holdDurationMs => onChange({ holdDurationMs })}
              />
            </fieldset>
            <label className="settings-field">
              <span className="settings-field-label">Hold time (ms)</span>
              <input
                data-testid="hold-duration"
                type="number"
                min={0}
                max={10000}
                step={50}
                value={settings.holdDurationMs}
                onChange={(event) =>
                  onChange({
                    holdDurationMs: Math.max(
                      0,
                      Math.min(10000, Number(event.target.value || 0)),
                    ),
                  })
                }
              />
            </label>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <label
                  className="settings-row-label"
                  htmlFor="stop-with-any-key"
                >
                  Stop with any key
                </label>
                <span className="settings-row-description">
                  {settings.timerInputMode === 'mouse'
                    ? 'Choose Keyboard or Both to use this option.'
                    : 'Any non-modifier key stops a running solve.'}
                </span>
              </div>
              <input
                id="stop-with-any-key"
                data-testid="stop-with-any-key"
                type="checkbox"
                disabled={settings.timerInputMode === 'mouse'}
                checked={settings.stopWithAnyKey}
                onChange={(event) =>
                  onChange({ stopWithAnyKey: event.target.checked })
                }
              />
            </div>
            <details className="settings-disclosure"><summary>Advanced timer display</summary>
            <label className="settings-field" htmlFor="decimal-small">
              <span className="settings-field-label">Small decimal point</span>
              <input
                id="decimal-small"
                type="checkbox"
                checked={settings.showTimerDecimalSmall}
                onChange={(event) => onChange({ showTimerDecimalSmall: event.target.checked })}
              />
            </label>

            </details>
          </section>

          <section data-settings-page="timer" hidden={category !== 'timer'} className="settings-section" aria-labelledby="settings-alerts-title">
            <div className="settings-section-heading">
              <h3 id="settings-alerts-title">Feedback and warnings</h3>
            </div>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords={ALERT_CHANNEL_OPTIONS.map(option => option.label).join(' ')}>Solve feedback</span>
              <Select
                testId="alert-channel"
                value={settings.alertChannel}
                options={ALERT_CHANNEL_OPTIONS}
                onChange={(value) =>
                  onChange({
                    alertChannel: value as Settings['alertChannel'],
                  })
                }
              />
            </label>

            <div hidden={!settings.alertChannel.includes('sound')} className="settings-field">
              <span className="settings-field-label">Alert volume</span>
              <span className="settings-volume">
                <input
                  id="alert-volume"
                  data-testid="alert-volume"
                  type="range"
                  min={50}
                  max={150}
                  step={5}
                  value={settings.alertVolume}
                  aria-label="Alert volume"
                  onChange={(event) =>
                    onChange({ alertVolume: Number(event.target.value) })
                  }
                />
                <output htmlFor="alert-volume">{settings.alertVolume}%</output>
              </span>
            </div>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords={WARNING_DISPLAY_OPTIONS.map(option => option.label).join(' ')}>Inspection warning display</span>
              <Select
                testId="inspection-warning-display"
                value={settings.inspectionWarningVisualScope}
                options={WARNING_DISPLAY_OPTIONS}
                onChange={(value) =>
                  onChange({
                    inspectionWarningVisualScope:
                      value as Settings['inspectionWarningVisualScope'],
                  })
                }
              />
            </label>

            <label className="settings-field">
              <span className="settings-field-label">Inspection warnings</span>
              <Select testId="inspection-warnings"
                value={settings.inspectionWarning8s ? (settings.inspectionWarning12s ? 'both' : '8') : (settings.inspectionWarning12s ? '12' : 'off')}
                options={[
                  { value: 'off', label: 'Off' },
                  { value: '8', label: settings.inspectionCountDirection === 'up' ? '8 seconds elapsed' : '7 seconds remaining' },
                  { value: '12', label: settings.inspectionCountDirection === 'up' ? '12 seconds elapsed' : '3 seconds remaining' },
                  { value: 'both', label: 'Both warnings' },
                ]}
                onChange={value => onChange({ inspectionWarning8s: value === '8' || value === 'both', inspectionWarning12s: value === '12' || value === 'both' })}
              />
            </label>
          </section>

          <section data-settings-page="appearance" hidden={category !== 'appearance'} className="settings-section" aria-labelledby="settings-appearance-title">
            <div className="settings-section-heading">
              <h3 id="settings-appearance-title">Colors and theme</h3>
            </div>

            <AppearanceControls
              settings={settings}
              onChange={onChange}
              testIdPrefix="settings-appearance"
              collapseCustomColors
              themeTestId="theme-setting"
              accentTestId="accent-color"
            />
            <button className="settings-data-button" type="button" onClick={() => navigate('scramble')}>Scramble preferences <ChevronRightIcon size={16}/></button>
          </section>

          <section data-settings-page="appearance" hidden={category !== 'appearance'} className="settings-section" aria-labelledby="settings-display-title">
            <div className="settings-section-heading">
              <h3 id="settings-display-title">Interface and timer footer</h3>
            </div>

            <label className="settings-field">
              <span className="settings-field-label">Interface zoom</span>
              <Select
                testId="ui-zoom"
                value={String(settings.uiZoomPercent)}
                options={[70, 80, 90, 100, 110, 125, 150].map((value) => ({
                  value: String(value),
                  label: `${value}%`,
                }))}
                onChange={(value) =>
                  onChange({ uiZoomPercent: Number(value) })
                }
              />
            </label>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <label
                  className="settings-row-label"
                  htmlFor="session-solve-progress"
                >
                  Session solve progress
                </label>
                <span className="settings-row-description">
                  Shows completed and total solves in the timer footer.
                </span>
              </div>
              <input
                id="session-solve-progress"
                data-testid="session-solve-progress-setting"
                type="checkbox"
                checked={settings.showSessionSolveProgress}
                onChange={(event) =>
                  onChange({ showSessionSolveProgress: event.target.checked })
                }
              />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <label
                  className="settings-row-label"
                  htmlFor="session-total-time"
                >
                  Session total time
                </label>
                <span className="settings-row-description">
                  Shows total solve time in the timer footer.
                </span>
              </div>
              <input
                id="session-total-time"
                data-testid="session-total-time-setting"
                type="checkbox"
                checked={settings.showSessionTotalTime}
                onChange={(event) =>
                  onChange({ showSessionTotalTime: event.target.checked })
                }
              />
            </div>
          </section>

          <section data-settings-page="statistics" hidden={category !== 'statistics'} className="settings-section" aria-labelledby="settings-statistics-title">
            <div className="settings-section-heading">
              <h3 id="settings-statistics-title">Average calculation</h3>
            </div>

            <fieldset className="settings-fieldset" data-testid="average-trimming-settings">
              <legend className="settings-field-label">Average trimming</legend>
              <div className="settings-preset-actions">
                <button type="button" className="button button-secondary" aria-pressed={settings.averageTrimBetter === 'p5' && ['auto', 'p5'].includes(settings.averageTrimWorse)} onClick={() => onChange({ averageTrimBetter: 'p5', averageTrimWorse: 'auto' })}>Standard (5%)</button>
                <button type="button" className="button button-secondary" aria-pressed={settings.averageTrimBetter === '0' && ['auto', '0'].includes(settings.averageTrimWorse)} onClick={() => onChange({ averageTrimBetter: '0', averageTrimWorse: 'auto' })}>Untrimmed</button>
              </div>
              <label className="settings-field">
                <span className="settings-field-label">Better side (fastest)</span>
                <Select
                  testId="average-trim-better"
                  value={settings.averageTrimBetter}
                  options={AVERAGE_TRIM_OPTIONS.map((option) => ({
                    value: option.value,
                    label: option.label,
                  }))}
                  onChange={(value) =>
                    onChange({
                      averageTrimBetter: value as Settings['averageTrimBetter'],
                    })
                  }
                />
              </label>
              <label className="settings-field">
                <span className="settings-field-label">Worse side (slowest)</span>
                <Select
                  testId="average-trim-worse"
                  value={settings.averageTrimWorse}
                  options={[
                    { value: 'auto', label: 'Auto (match better side)' },
                    ...AVERAGE_TRIM_OPTIONS.map((option) => ({
                      value: option.value,
                      label: option.label,
                    })),
                  ]}
                  onChange={(value) =>
                    onChange({
                      averageTrimWorse: value as Settings['averageTrimWorse'],
                    })
                  }
                />
              </label>
              <p className="settings-note">
                Removes the fastest and slowest results before averaging.
              </p>
            </fieldset>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <label className="settings-row-label" htmlFor="cstimer-stats" data-keywords="compact layout BPA WPA target">
                  csTimer statistics table (experimental)
                </label>
                <span className="settings-row-description" id="cstimer-stats-description">
                  Show one row per statistic. Both layouts use the same metrics and averages.
                </span>
              </div>
              <input
                id="cstimer-stats"
                type="checkbox"
                aria-describedby="cstimer-stats-description"
                checked={settings.csTimerStats}
                onChange={event => onChange({ csTimerStats: event.target.checked })}
              />
            </div>

            <button type="button" className="settings-data-button" onClick={() => navigate('stat-panel')}>Customize statistics panel <ChevronRightIcon size={16}/></button>
            <button type="button" className="settings-data-button" onClick={() => navigate('trend')}>Time Trend preferences <ChevronRightIcon size={16}/></button>
            <label className="settings-field">
              <span className="settings-field-label" data-keywords={PRECISION_OPTIONS.map(option => option.label).join(' ')}>Stat precision</span>
              <Select
                testId="stat-precision"
                value={settings.statPrecision}
                options={PRECISION_OPTIONS}
                onChange={(value) =>
                  onChange({
                    statPrecision: value as Settings['statPrecision'],
                  })
                }
              />
            </label>

            <p className="settings-note">
              Display only. Recorded times keep their original precision.
            </p>

          </section>
          <section data-settings-page="stat-panel" hidden={category !== 'stat-panel'} className="settings-section" aria-label="Statistics panel preferences">
            <fieldset className="settings-fieldset">
              <legend className="settings-field-label">Row metrics</legend>
              <div className="settings-checkbox-grid">
                {STAT_METRIC_OPTIONS.map(({ key, label }) => (
                  <label key={key} className="settings-checkbox">
                    <input
                      type="checkbox"
                      data-testid={`stat-metric-${key}`}
                      checked={settings.statMetricVisibility[key]}
                      onChange={(event) =>
                        onChange({
                          statMetricVisibility: {
                            ...settings.statMetricVisibility,
                            [key]: event.target.checked,
                          },
                        })
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {settings.csTimerStats && (
              <button
                type="button"
                className="settings-data-button"
                aria-label="Reorder columns"
                aria-describedby="reorder-hint"
                disabled={!onReorderColumns || !multipleMetrics}
                onClick={onReorderColumns}
              >
                <span className="settings-data-copy">
                  <span className="settings-data-title">Reorder columns</span>
                  <span className="settings-data-description" id="reorder-hint">{reorderHint}</span>
                </span>
                <ChevronRightIcon size={16} />
              </button>
            )}

            <fieldset className="settings-fieldset">
              <legend className="settings-field-label">Visible rows</legend>
              <div className="settings-checkbox-grid">
                {BUILT_IN_STAT_DEFINITIONS.map(({ key, label }) => (
                  <label key={key} className="settings-checkbox">
                    <input
                      type="checkbox"
                      data-testid={`stat-visible-${key}`}
                      checked={settings.statVisibility[key]}
                      onChange={(event) =>
                        onChange({
                          statVisibility: {
                            ...settings.statVisibility,
                            [key]: event.target.checked,
                          },
                        })
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="settings-fieldset">
              <span className="settings-field-label">Custom averages</span>
              <div className="settings-custom-averages">
                {settings.customAverages.map((average, index) => (
                  <CustomAverageRow
                    key={`${average.id}:${average.size}`}
                    average={average}
                    index={index}
                    onCommitSize={changeCustomAverageSize}
                    onVisibleChange={(id, visible) =>
                      updateCustomAverages(
                        settings.customAverages.map((candidate) =>
                          candidate.id === id
                            ? { ...candidate, visible }
                            : candidate,
                        ),
                      )
                    }
                    onRemove={(id) =>
                      updateCustomAverages(
                        settings.customAverages.filter(
                          (candidate) => candidate.id !== id,
                        ),
                      )
                    }
                  />
                ))}
              </div>
              <button
                type="button"
                className="text-button settings-add-average"
                data-testid="add-custom-average"
                disabled={settings.customAverages.length >= MAX_CUSTOM_AVERAGES}
                onClick={addCustomAverage}
              >
                Add custom average
              </button>
              <p className="settings-note settings-custom-note">
                Up to {MAX_CUSTOM_AVERAGES} averages, from ao
                {MIN_CUSTOM_AVERAGE_SIZE} to ao{MAX_CUSTOM_AVERAGE_SIZE}.
                Built-in sizes are already listed above.
              </p>
            </div>

          </section>
          <section data-settings-page="trend" hidden={category !== 'trend'} className="settings-section" aria-label="Time Trend preferences">
            <fieldset className="settings-fieldset" data-testid="time-trend-settings">
              <legend className="settings-field-label">Time Trend</legend>
              <label className="settings-field">
                <span className="settings-field-label">Y scale</span>
                <Select
                  testId="time-trend-scale"
                  value={settings.timeTrendScale}
                  options={[
                    { value: 'auto', label: 'Auto' },
                    { value: 'full', label: 'Full range' },
                  ]}
                  onChange={(value) =>
                    onChange({
                      timeTrendScale: value as Settings['timeTrendScale'],
                    })
                  }
                />
              </label>
              <label className="settings-field">
                <span className="settings-field-label">Auto Y cutoff</span>
                <Select
                  testId="time-trend-cutoff"
                  value={settings.timeTrendCutoff}
                  disabled={settings.timeTrendScale === 'full'}
                  options={[
                    { value: 'gentle', label: 'Gentle' },
                    { value: 'balanced', label: 'Standard' },
                    { value: 'strong', label: 'Strong' },
                  ]}
                  onChange={(value) =>
                    onChange({
                      timeTrendCutoff: value as Settings['timeTrendCutoff'],
                    })
                  }
                />
              </label>
              <p className="settings-note">
                Gentle shows more slow solves. Strong focuses on the main trend.
                Full range shows every result and ignores the cutoff.
              </p>
            </fieldset>
          </section>

          <section data-settings-page="scramble" hidden={category !== 'scramble'} className="settings-section" aria-labelledby="settings-scramble-title">
            <div className="settings-section-heading">
              <h3 id="settings-scramble-title">Scramble presentation</h3>
            </div>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords={SCRAMBLE_ALIGNMENT_OPTIONS.map(option => option.label).join(' ')}>Alignment</span>
              <Select
                testId="scramble-alignment"
                value={settings.scrambleAlignment}
                options={SCRAMBLE_ALIGNMENT_OPTIONS}
                onChange={(value) =>
                  onChange({
                    scrambleAlignment: value as Settings['scrambleAlignment'],
                  })
                }
              />
            </label>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords={DRAW_SCRAMBLE_OPTIONS.map(option => option.label).join(' ')}>Draw Scramble visualization</span>
              <Select
                testId="scramble-draw-mode"
                value={drawScrambleMode}
                options={DRAW_SCRAMBLE_OPTIONS}
                onChange={(value) =>
                  onDrawScrambleModeChange(value as DrawScrambleMode)
                }
              />
            </label>
          </section>

          <section data-settings-page="data" hidden={category !== 'data'} className="settings-section" aria-labelledby="settings-data-title">
            <div className="settings-section-heading">
              <h3 id="settings-data-title">Backup management</h3>
            </div>
            <div className="settings-row">
              <div className="settings-row-copy">
                <span className="settings-row-label">Local storage</span>
                <span className="settings-row-description">
                  {storageOk
                    ? `${formatSolveCount(solveCount)} in ${sessionCount === 1 ? '1 session' : `${sessionCount} sessions`}.`
                    : 'Browser storage is unavailable. Sessions and settings will not survive a refresh.'}
                </span>
              </div>
              <span className={`settings-storage ${storageOk ? 'is-ok' : 'is-error'}`}>
                <span className="status-dot" aria-hidden="true" />
                {storageOk ? 'Saved' : 'Unavailable'}
              </span>
            </div>

            <button
              type="button"
              className="settings-data-button"
              onClick={onOpenDriveBackup}
              data-testid="settings-drive-button"
            >
              <span className="settings-data-copy">
                <span className="settings-data-title settings-data-title-with-badge" data-keywords="automatic schedule">
                  Google Drive backup
                  <BetaBadge />
                </span>
                <span className="settings-data-description">
                  Save or restore a complete backup
                </span>
              </span>
              <ChevronRightIcon size={16} />
            </button>
            <button
              type="button"
              className="settings-data-button"
              onClick={onOpenBackup}
              data-testid="settings-backup-button"
            >
              <span className="settings-data-copy">
                <span className="settings-data-title">Local files</span>
                <span className="settings-data-description">
                  Export, restore or import csTimer data
                </span>
              </span>
              <ChevronRightIcon size={16} />
            </button>
            <details className="settings-disclosure"><summary>Storage health and recovery</summary>{category === 'data' && <StorageHealthPanel storageOk={storageOk} />}</details>
            <p className="settings-note">Automatic backup: {automaticBackup.mode === 'off' ? 'Off' : `Every ${automaticBackup.mode} solves`}. Manage the schedule in Google Drive backup.</p>
          </section>

          <details data-settings-page="data" hidden={category !== 'data'}
            className="settings-section settings-developer"
            data-testid="settings-developer"
          >
            <summary className="settings-developer-summary">
              <span className="settings-developer-title">
                <span className="settings-section-heading">
                  <span className="settings-developer-heading">
                    Advanced data management
                  </span>
                </span>
              </span>
              <ChevronRightIcon
                className="settings-developer-chevron"
                size={16}
              />
            </summary>
            <div className="settings-developer-body">
            <button
              type="button"
              className="settings-data-button"
              onClick={onOpenOnboarding}
              data-testid="settings-onboarding-button"
            >
              <span className="settings-data-copy">
                <span className="settings-data-title">Setup assistant</span>
                <span className="settings-data-description">
                  Reconfigure events, import, or restore data
                </span>
              </span>
              <ChevronRightIcon size={16} />
            </button>

              <h4 className="settings-clear-heading">Clear data</h4>
              <div
                className="settings-danger-zone"
                data-testid="settings-danger-zone"
              >
                <div className="settings-danger-zone-heading">
                  <h4>Danger Zone</h4>
                  <span className="settings-danger-badge">Destructive</span>
                </div>
                <p className="settings-row-description">
                  Removes every solve from every session. Session names, event
                  assignments, preferences, and settings remain.
                  Cannot be undone without a backup.
                </p>
                <button
                  type="button"
                  className="button button-danger"
                  data-testid="settings-reset-all-solves"
                  disabled={solveCount === 0 || Boolean(resetAllDisabledReason)}
                  title={
                    solveCount === 0
                      ? 'There are no solves to reset.'
                      : resetAllDisabledReason ?? undefined
                  }
                  onClick={onRequestResetAllSolveData}
                >
                  Reset All Solve Data
                </button>
                {resetAllDisabledReason ? (
                  <p className="settings-inline-error" role="alert">
                    {resetAllDisabledReason}
                  </p>
                ) : null}
                <p className="settings-note" data-testid="settings-reset-sync-status">
                  Deleted solves stay deleted on this browser. A later restore replaces
                  local history only after you confirm it.
                </p>
              </div>

              <div
                className="settings-danger-zone settings-danger-zone-secondary"
                data-testid="settings-delete-all-sessions-zone"
              >
                <div className="settings-danger-zone-heading">
                  <h4>Delete all sessions</h4>
                  <span className="settings-danger-badge">Destructive</span>
                </div>
                <p className="settings-row-description">
                  Deletes all sessions and solves, then creates one empty{' '}
                  <strong>Session 1</strong>. Settings remain.
                  Google Drive files are left in place. Cannot be undone without a backup.
                </p>
                <button
                  type="button"
                  className="button button-danger"
                  data-testid="settings-delete-all-sessions"
                  disabled={Boolean(deleteAllSessionsDisabledReason)}
                  title={deleteAllSessionsDisabledReason ?? undefined}
                  onClick={onRequestDeleteAllSessions}
                >
                  Delete All Sessions
                </button>
                {deleteAllSessionsDisabledReason ? (
                  <p className="settings-inline-error" role="alert">
                    {deleteAllSessionsDisabledReason}
                  </p>
                ) : null}
              </div>

              <div
                className="settings-danger-zone settings-danger-zone-secondary"
                data-testid="settings-reset-site-zone"
              >
                <div className="settings-danger-zone-heading">
                  <h4>Reset All Site Data</h4>
                </div>
                <p className="settings-row-description">
                  Permanently delete all local CubeLab data, caches, settings,
                  and authentication state. Restart as a new user.
                </p>
                <button
                  type="button"
                  className="button button-danger"
                  data-testid="settings-reset-all-site-data"
                  disabled={Boolean(resetAllDisabledReason)}
                  title={resetAllDisabledReason ?? undefined}
                  onClick={onRequestResetAllSiteData}
                >
                  Reset All Site Data
                </button>
                {resetAllDisabledReason ? (
                  <p className="settings-inline-error" role="alert">
                    {resetAllDisabledReason}
                  </p>
                ) : null}
                <p className="settings-note">
                  Google Drive cloud backups are not deleted.
                </p>
              </div>
            </div>
          </details>

          {category === 'training' && !trainingData ? <p className="settings-note">Training preferences are unavailable until Training storage is ready.</p> : null}
          {trainingData && onUpdateTrainingSettings ? (
            <div data-settings-page="training" hidden={category !== 'training'}>
            <TrainingSettingsSection
              data={trainingData}
              showUpcomingCase={showUpcomingCase}
              onShowUpcomingCaseChange={onShowUpcomingCaseChange}
              onUpdate={onUpdateTrainingSettings}
            />
            </div>
          ) : null}

          <section data-settings-page="about" hidden={category !== 'about'} className="settings-section" aria-labelledby="settings-about-title">
            <div className="settings-section-heading">
              <h3 id="settings-about-title">Version and legal</h3>
            </div>
            <dl className="settings-about">
              <div>
                <dt>Version</dt>
                <dd>{CUBELAB_VERSION}</dd>
              </div>

            </dl>
            <LegalLinks className="settings-legal-links" />
          </section>
            </div>
        </div>
        </div>

        <footer className="settings-footer">
          <button
            type="button"
            className="button button-secondary"
            onClick={onClose}
            data-testid="settings-done"
          >
            Done
          </button>
        </footer>
      </div>
  )
}
interface CustomAverageRowProps {
  average: CustomAverageSetting
  index: number
  onCommitSize: (id: string, size: number) => string | null
  onVisibleChange: (id: string, visible: boolean) => void
  onRemove: (id: string) => void
}

function CustomAverageRow({
  average,
  index,
  onCommitSize,
  onVisibleChange,
  onRemove,
}: CustomAverageRowProps) {
  // Keep a draft string so typing `100` is not clamped to `300` after the
  // first keystroke. Validation happens on blur or Enter.
  const [draft, setDraft] = useState(String(average.size))
  const [error, setError] = useState<string | null>(null)

  const commit = () => {
    const trimmed = draft.trim()
    if (!/^\d+$/.test(trimmed)) {
      setError(
        `Enter a whole number from ${MIN_CUSTOM_AVERAGE_SIZE} to ${MAX_CUSTOM_AVERAGE_SIZE}.`,
      )
      return
    }
    const size = Number(trimmed)
    const message = onCommitSize(average.id, size)
    if (message) {
      setError(message)
      return
    }
    setError(null)
    setDraft(String(size))
  }

  return (
    <div className="settings-custom-average">
      <label className="settings-checkbox">
        <input
          type="checkbox"
          aria-label={`Show custom ao${average.size}`}
          data-testid={`custom-average-visible-${index}`}
          checked={average.visible}
          onChange={(event) =>
            onVisibleChange(average.id, event.target.checked)
          }
        />
        <span>ao</span>
      </label>
      <input
        type="number"
        className="settings-custom-size"
        aria-label={`Custom average size ${index + 1}`}
        aria-invalid={Boolean(error)}
        data-testid={`custom-average-size-${index}`}
        min={MIN_CUSTOM_AVERAGE_SIZE}
        max={MAX_CUSTOM_AVERAGE_SIZE}
        step={1}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value)
          setError(null)
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
            event.currentTarget.blur()
          }
        }}
      />
      <button
        type="button"
        className="text-button danger-text"
        aria-label={`Remove custom ao${average.size}`}
        data-testid={`remove-custom-average-${index}`}
        onClick={() => onRemove(average.id)}
      >
        Remove
      </button>
      {error ? (
        <p className="settings-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

interface TrainingSettingsSectionProps {
  data: TrainingData
  showUpcomingCase: boolean
  onShowUpcomingCaseChange?: (value: boolean) => boolean
  onUpdate: (
    domain: TrainingDomainSettings,
    renewals: Record<TrainingSetId, { renewalDays: number; renewalAttempts: number }>,
  ) => boolean | Promise<boolean>
}

function TrainingSettingsSection({
  data,
  showUpcomingCase,
  onShowUpcomingCaseChange,
  onUpdate,
}: TrainingSettingsSectionProps) {
  const [domain, setDomain] = useState(() =>
    getTrainingDomainSettings(data.preferences),
  )
  const [renewals, setRenewals] = useState(() => ({
    oll: data.preferences.sets.oll.recognition,
    pll: data.preferences.sets.pll.recognition,
  }))
  const [error, setError] = useState('')

  const persist = async (
    nextDomain: TrainingDomainSettings,
    nextRenewals: Record<
      TrainingSetId,
      { renewalDays: number; renewalAttempts: number }
    >,
  ): Promise<boolean> => {
    try {
      assertTrainingDomainSettings(nextDomain)
      for (const renewal of [nextRenewals.oll, nextRenewals.pll]) {
        if (
          !Number.isSafeInteger(renewal.renewalDays) ||
          renewal.renewalDays < 1 ||
          !Number.isSafeInteger(renewal.renewalAttempts) ||
          renewal.renewalAttempts < 1
        ) {
          throw new Error(
            'Recalibration thresholds must be positive whole numbers.',
          )
        }
      }
      const saved = onUpdate(nextDomain, nextRenewals)
      if (typeof saved !== 'boolean') {
        const ok = await saved
        if (!ok) {
          setError('Training settings could not be saved. Check Training storage.')
          return false
        }
        setError('')
        return true
      }
      if (!saved) {
        setError('Training settings could not be saved. Check Training storage.')
        return false
      }
      setError('')
      return true
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Invalid settings.')
      return false
    }
  }

  const changeDomain = (next: TrainingDomainSettings) => {
    setDomain(next)
    persist(next, renewals)
  }

  const changeRenewals = (
    next: Record<
      TrainingSetId,
      { renewalDays: number; renewalAttempts: number }
    >,
  ) => {
    setRenewals(next)
    persist(domain, next)
  }

  return (
    <section className="settings-section" aria-labelledby="settings-training-title">
      <div className="settings-section-heading">
        <h3 id="settings-training-title">Practice preferences</h3>
        <span className="settings-badge">OLL / PLL</span>
      </div>

      {onShowUpcomingCaseChange ? (
        <div className="settings-row">
          <div className="settings-row-copy">
            <span className="settings-row-label">Show upcoming case</span>
            <span className="settings-row-description">
              Shows the case name and diagram before an execution attempt.
            </span>
          </div>
          <input
            type="checkbox"
            checked={showUpcomingCase}
            aria-label="Show upcoming case"
            data-testid="settings-training-upcoming-case"
            onChange={(event) => {
              if (onShowUpcomingCaseChange(event.target.checked)) setError('')
              else setError('Could not save the display preference.')
            }}
          />
        </div>
      ) : null}

      <label className="settings-field">
        <span className="settings-field-label">Inactivity timeout (minutes)</span>
        <input
          type="number"
          min={1}
          value={domain.inactivityMinutes}
          onChange={(event) =>
            changeDomain({
              ...domain,
              inactivityMinutes: Number(event.target.value),
            })
          }
        />
      </label>

      <label className="settings-field">
        <span className="settings-field-label">Historical baseline</span>
        <Select
          testId="settings-training-baseline"
          value={domain.baseline.kind}
          options={[
            { value: 'days', label: 'Previous days' },
            { value: 'attempts', label: 'Previous attempts per case' },
          ]}
          onChange={(value) =>
            changeDomain({
              ...domain,
              baseline: { ...domain.baseline, kind: value as 'days' | 'attempts' },
            })
          }
        />
      </label>

      <label className="settings-field">
        <span className="settings-field-label">Baseline count</span>
        <input
          type="number"
          min={1}
          value={domain.baseline.count}
          onChange={(event) =>
            changeDomain({
              ...domain,
              baseline: { ...domain.baseline, count: Number(event.target.value) },
            })
          }
        />
      </label>

      <details className="settings-disclosure">
        <summary>Advanced statistics and recalibration</summary>
      <label className="settings-field">
        <span className="settings-field-label">Rolling average trim per side (%)</span>
        <input
          type="number"
          min={0}
          max={49.99}
          step={0.1}
          value={domain.trimPercent}
          onChange={(event) =>
            changeDomain({
              ...domain,
              trimPercent: Number(event.target.value),
            })
          }
        />
      </label>

        <table className="training-renewal-table">
          <caption>Recognition recalibration thresholds</caption>
          <thead><tr><th scope="col">Renew after</th><th scope="col">OLL</th><th scope="col">PLL</th></tr></thead>
          <tbody>{([{ key: 'renewalDays', label: 'Days' }, { key: 'renewalAttempts', label: 'Attempts' }] as const).map(({ key, label }) => (
            <tr key={key}><th scope="row">{label}</th>{(['oll', 'pll'] as const).map(setId => (
              <td key={setId}><input type="number" min={1} aria-label={`${setId.toUpperCase()} recalibration after ${label.toLowerCase()}`} value={renewals[setId][key]}
                onChange={event => changeRenewals({ ...renewals, [setId]: { ...renewals[setId], [key]: Number(event.target.value) } })}/></td>
            ))}</tr>
          ))}</tbody>
        </table>
      </details>

      <p className="settings-note">
        Training history is included in complete CubeLab backups. Recalibration is available from the Training workspace.
      </p>
      {error ? <p className="settings-inline-error" role="alert">{error}</p> : null}
    </section>
  )
}
