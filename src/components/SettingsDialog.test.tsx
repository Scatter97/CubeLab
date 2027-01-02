import { chooseOption } from '../test/select'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SettingsDialog } from './SettingsDialog'
import { PHONE_QUERY } from '../hooks/usePhoneLayout'
import { DEFAULT_SETTINGS } from '../lib/storage'
import type { Settings } from '../types'
import { createEmptyTrainingData } from '../lib/training/storage'
import type { TrainingRenewals } from '../lib/training/controller'
import type { TrainingDomainSettings } from '../lib/training/types'

beforeEach(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = true
    }),
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: vi.fn(function (this: HTMLDialogElement) {
      this.open = false
    }),
  })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderSettings(overrides: {
  onReorderColumns?: () => void
  settings?: Settings
  backupBusy?: boolean
  solveCount?: number
  resetAllDisabledReason?: string | null
  deleteAllSessionsDisabledReason?: string | null
  onRequestResetAllSolveData?: () => void
  onRequestDeleteAllSessions?: () => void
  onRequestResetAllSiteData?: () => void
  onOpenOnboarding?: () => void
  onChange?: (next: Partial<Settings>) => void
  trainingData?: ReturnType<typeof createEmptyTrainingData> | null
  onUpdateTrainingSettings?: (
    domain: TrainingDomainSettings,
    renewals: TrainingRenewals,
  ) => boolean
} = {}) {
  return render(
    <SettingsDialog
      open
      onReorderColumns={overrides.onReorderColumns}
      settings={overrides.settings ?? DEFAULT_SETTINGS}
      storageOk
      sessionCount={2}
      solveCount={overrides.solveCount ?? 4}
      drawScrambleMode="net"
      onDrawScrambleModeChange={vi.fn()}
      drawScrambleRotate={false}
      onDrawScrambleRotateChange={vi.fn()}
      onChange={overrides.onChange ?? vi.fn()}
      backupContent={<div>File and Drive actions</div>}
      backupBusy={overrides.backupBusy}
      onOpenOnboarding={overrides.onOpenOnboarding ?? vi.fn()}
      onRequestResetAllSolveData={
        overrides.onRequestResetAllSolveData ?? vi.fn()
      }
      resetAllDisabledReason={overrides.resetAllDisabledReason ?? null}
      onRequestDeleteAllSessions={
        overrides.onRequestDeleteAllSessions ?? vi.fn()
      }
      deleteAllSessionsDisabledReason={
        overrides.deleteAllSessionsDisabledReason ?? null
      }
      onRequestResetAllSiteData={
        overrides.onRequestResetAllSiteData ?? vi.fn()
      }
      trainingData={overrides.trainingData ?? null}
      onUpdateTrainingSettings={overrides.onUpdateTrainingSettings}
      onClose={vi.fn()}
    />,
  )
}

function openDeveloper() {
  fireEvent.click(screen.getByTestId('settings-category-data'))
}

function openDangerZone() {
  openDeveloper()
  fireEvent.click(screen.getByText('Danger Zone'))
}


describe('Training settings', () => {
  it('saves training changes automatically without a Save button', () => {
    const onUpdateTrainingSettings = vi.fn(
      (
        _domain: TrainingDomainSettings,
        _renewals: TrainingRenewals,
      ) => true,
    )
    renderSettings({
      trainingData: createEmptyTrainingData(),
      onUpdateTrainingSettings,
    })
    fireEvent.click(screen.getByTestId('settings-category-training'))
    expect(
      screen.queryByRole('button', { name: 'Save Training settings' }),
    ).toBeNull()
    fireEvent.change(
      screen.getByLabelText('Inactivity timeout (minutes)'),
      { target: { value: '22' } },
    )
    expect(onUpdateTrainingSettings).toHaveBeenCalled()
    const [domain] = onUpdateTrainingSettings.mock.calls.at(-1)!
    expect(domain.inactivityMinutes).toBe(22)
  })
})

describe('Developer settings', () => {
  it('keeps data management and storage recovery inline', () => {
    renderSettings()
    openDeveloper()
    expect(screen.getByTestId('storage-health')).toBeVisible()
    expect(screen.getByTestId('settings-developer').closest('details')).toBeNull()
    expect(screen.getByTestId('settings-reset-sync-status')).toHaveTextContent(
      'Deleted solves stay deleted on this browser',
    )
  })

  it('keeps the destructive actions collapsed until Danger Zone is opened', () => {
    renderSettings()
    openDeveloper()
    const actions = [
      'settings-reset-all-solves',
      'settings-delete-all-sessions',
      'settings-reset-all-site-data',
    ]
    expect(screen.getByText('Danger Zone')).toBeVisible()
    expect(screen.getByTestId('settings-onboarding-button')).toBeVisible()
    for (const id of actions) expect(screen.getByTestId(id)).not.toBeVisible()
    fireEvent.click(screen.getByText('Danger Zone'))
    for (const id of actions) expect(screen.getByTestId(id)).toBeVisible()
    fireEvent.click(screen.getByText('Danger Zone'))
    for (const id of actions) expect(screen.getByTestId(id)).not.toBeVisible()
  })

  it('opens Danger Zone when a search result inside it is chosen', () => {
    renderSettings()
    const search = screen.getByRole('searchbox')
    fireEvent.change(search, { target: { value: 'reset all site data' } })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(screen.getByTestId('settings-reset-all-site-data')).toBeVisible()
    expect(screen.getByTestId('settings-reset-all-site-data')).toHaveFocus()

    cleanup()
    renderSettings()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'danger zone' } })
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' })
    expect(screen.getByTestId('settings-danger-details')).toHaveAttribute('open')
    expect(screen.getByText('Danger Zone').closest('summary')).toHaveFocus()
  })

  it('keeps the existing reset action and hold-to-confirm handoff intact', () => {
    const onReset = vi.fn()
    renderSettings({ onRequestResetAllSolveData: onReset })
    openDangerZone()
    fireEvent.click(screen.getByTestId('settings-reset-all-solves'))
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('disables the reset action when there are no solves or reset is unsafe', () => {
    const { rerender } = renderSettings({ solveCount: 0 })
    openDangerZone()
    expect(screen.getByTestId('settings-reset-all-solves')).toBeDisabled()

    rerender(
      <SettingsDialog
        open
        settings={DEFAULT_SETTINGS}
        storageOk={false}
        sessionCount={2}
        solveCount={4}
        drawScrambleMode="net"
        onDrawScrambleModeChange={vi.fn()}
        drawScrambleRotate={false}
        onDrawScrambleRotateChange={vi.fn()}
        onChange={vi.fn()}
        backupContent={<div>File and Drive actions</div>}
        onOpenOnboarding={vi.fn()}
        onRequestResetAllSolveData={vi.fn()}
        resetAllDisabledReason="Reset is blocked because browser storage is unavailable."
        onRequestDeleteAllSessions={vi.fn()}
        onRequestResetAllSiteData={vi.fn()}
        onClose={vi.fn()}
      />,
    )
    expect(screen.getByTestId('settings-reset-all-solves')).toBeDisabled()
    expect(screen.getByTestId('settings-reset-all-site-data')).toBeDisabled()
    expect(
      within(screen.getByTestId('settings-danger-zone')).getByRole('alert'),
    ).toHaveTextContent(
      'Reset is blocked because browser storage is unavailable.',
    )
  })

  it('offers the full site reset separately from solve-data deletion', () => {
    const onResetSite = vi.fn()
    renderSettings({ onRequestResetAllSiteData: onResetSite })
    openDangerZone()
    const button = screen.getByTestId('settings-reset-all-site-data')
    expect(button).toHaveTextContent('Reset All Site Data')
    expect(screen.getByTestId('settings-reset-site-zone')).toHaveTextContent(
      'Permanently delete all local CubeLab data, caches, settings, and authentication state. Restart as a new user.',
    )
    fireEvent.click(button)
    expect(onResetSite).toHaveBeenCalledOnce()
  })

  it('offers delete-all-sessions and explains its guards', () => {
    const onDeleteAll = vi.fn()
    renderSettings({
      onRequestDeleteAllSessions: onDeleteAll,
      deleteAllSessionsDisabledReason:
        'Deleting all sessions is blocked while the timer is active.',
    })
    openDangerZone()
    const button = screen.getByTestId('settings-delete-all-sessions')
    expect(button).toBeDisabled()
    expect(screen.getByText('Delete all sessions')).toBeVisible()
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Deleting all sessions is blocked while the timer is active.',
    )

    cleanup()
    renderSettings({ onRequestDeleteAllSessions: onDeleteAll })
    openDangerZone()
    fireEvent.click(screen.getByTestId('settings-delete-all-sessions'))
    expect(onDeleteAll).toHaveBeenCalledOnce()
  })
})

describe('About settings', () => {
  it('shows the release version', () => {
    renderSettings()
    fireEvent.click(screen.getByTestId('settings-category-about'))
    expect(screen.getByRole('heading', { name: 'About' })).toBeInTheDocument()
    expect(screen.getByText(/^\d+\.\d{2}\.\d{6}:\d+$/)).toBeInTheDocument()
  })

  it('places legal links at the bottom of About with safe new-tab URLs', () => {
    renderSettings()
    fireEvent.click(screen.getByTestId('settings-category-about'))
    const about = screen
      .getByRole('heading', { name: 'Version and legal' })
      .closest('section')
    expect(about).not.toBeNull()
    const legal = within(about!).getByRole('navigation', { name: 'Legal' })
    expect(about!.lastElementChild).toBe(legal)

    const privacy = within(legal).getByRole('link', { name: 'Privacy Policy' })
    const terms = within(legal).getByRole('link', { name: 'Terms of Service' })
    for (const [link, href] of [
      [privacy, '/privacy'],
      [terms, '/terms'],
    ] as const) {
      expect(link).toHaveAttribute('href', href)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      expect(link).not.toHaveAttribute('tabindex', '-1')
    }
  })
})

describe('Data settings', () => {
  it('opens the setup assistant from the Data section', () => {
    const onOpenOnboarding = vi.fn()
    renderSettings({ onOpenOnboarding })
    openDeveloper()
    fireEvent.click(screen.getByTestId('settings-onboarding-button'))
    expect(onOpenOnboarding).toHaveBeenCalledOnce()
  })

  it('renders file and cloud controls directly in Settings', () => {
    renderSettings()
    expect(screen.getByText('File and Drive actions')).toBeVisible()
    expect(screen.queryByTestId('settings-drive-button')).toBeNull()
    expect(screen.queryByTestId('settings-backup-button')).toBeNull()
  })
})

describe('timer layout setting', () => {
  it.each(['separate', 'merged', 'cstimer'] as const)('gates logo messages in %s', timerLayout => {
    const onChange = vi.fn()
    renderSettings({ settings: { ...DEFAULT_SETTINGS, timerLayout }, onChange })
    fireEvent.click(screen.getByTestId('settings-category-appearance'))
    for (const key of ['logoSessionSingle', 'logoSessionAverage', 'logoSinglePB', 'logoAveragePB', 'logoScrambleCopied']) {
      const input = screen.getByTestId(key)
      if (timerLayout === 'cstimer') {
        expect(input).toBeChecked()
        fireEvent.click(input)
        expect(onChange).toHaveBeenCalledWith({ [key]: false })
      } else {
        expect(input).toBeDisabled()
      }
    }
  })

  it('selects the csTimer layout from Appearance', () => {
    const onChange = vi.fn()
    renderSettings({ onChange })
    fireEvent.click(screen.getByTestId('settings-category-appearance'))
    fireEvent.click(screen.getByTestId('timer-layout'))
    fireEvent.click(screen.getByTestId('timer-layout-option-cstimer'))
    expect(onChange).toHaveBeenCalledWith({ timerLayout: 'cstimer' })
  })
})

describe('session summary settings', () => {
  it('allows independent progress and total-time choices', () => {
    const onChange = vi.fn()
    renderSettings({ onChange })
    expect(screen.queryByLabelText('Hold to preview timer colors')).toBeNull()
    expect(screen.getByTestId('session-solve-progress-setting')).toBeChecked()
    fireEvent.click(screen.getByTestId('session-solve-progress-setting'))
    expect(onChange).toHaveBeenCalledWith({ showSessionSolveProgress: false })
    fireEvent.click(screen.getByTestId('session-total-time-setting'))
    expect(onChange).toHaveBeenCalledWith({ showSessionTotalTime: false })
  })
})

describe('statistics settings', () => {
  it('exposes Time Trend Y scale and cutoff controls under Statistics', () => {
    const onChange = vi.fn()
    renderSettings({ onChange })
    fireEvent.click(screen.getByTestId('settings-category-statistics'))
    expect(screen.getByTestId('time-trend-scale')).toHaveTextContent('Full range')
    fireEvent.click(screen.getByTestId('time-trend-scale'))
    fireEvent.click(screen.getByRole('option', { name: 'Auto' }))
    expect(onChange).toHaveBeenLastCalledWith({ timeTrendScale: 'auto' })
    cleanup()
    renderSettings({ onChange, settings: { ...DEFAULT_SETTINGS, timeTrendScale: 'auto' } })
    expect(screen.getByTestId('time-trend-scale')).toHaveTextContent('Auto')
    expect(screen.getByTestId('time-trend-cutoff')).toHaveTextContent('Standard')
    fireEvent.click(screen.getByTestId('time-trend-scale'))
    fireEvent.click(screen.getByRole('option', { name: 'Full range' }))
    expect(onChange).toHaveBeenLastCalledWith({ timeTrendScale: 'full' })
    fireEvent.click(screen.getByTestId('time-trend-cutoff'))
    fireEvent.click(screen.getByRole('option', { name: 'Gentle' }))
    expect(onChange).toHaveBeenLastCalledWith({ timeTrendCutoff: 'gentle' })
  })

  it('disables the Auto cutoff when Full range is selected', () => {
    renderSettings({ settings: { ...DEFAULT_SETTINGS, timeTrendScale: 'full' } })
    fireEvent.click(screen.getByTestId('settings-category-statistics'))
    expect(screen.getByTestId('time-trend-cutoff')).toBeDisabled()
    cleanup()
    renderSettings({ settings: { ...DEFAULT_SETTINGS, timeTrendScale: 'auto' } })
    expect(screen.getByTestId('time-trend-cutoff')).toBeEnabled()
  })

  it('exposes independent row metric visibility switches', () => {
    const onChange = vi.fn()
    renderSettings({ onChange })
    fireEvent.click(screen.getByTestId('settings-category-statistics'))
    const defaults = DEFAULT_SETTINGS.statMetricVisibility
    for (const key of ['current', 'best', 'target', 'bpa', 'wpa'] as const) {
      const checkbox = screen.getByTestId(`stat-metric-${key}`)
      expect(checkbox).toHaveAttribute('aria-checked', String(defaults[key]))
      fireEvent.click(checkbox)
      expect(onChange).toHaveBeenLastCalledWith({
        statMetricVisibility: {
          ...defaults,
          [key]: !defaults[key],
        },
      })
    }
  })
})

it('shows inline Appearance preferences alongside the other settings', () => {
  renderSettings()
  fireEvent.click(screen.getByTestId('settings-category-timer'))
  expect(screen.queryByRole('heading', { name: 'Timing and inspection' })).toBeNull()
  expect(screen.queryByText('WCA', { selector: '.settings-badge' })).toBeNull()
  expect(screen.getByTestId('inspection-setting')).toBeVisible()
  expect(screen.getByText('File and Drive actions')).toBeVisible()
  fireEvent.click(screen.getByTestId('settings-category-appearance'))
  expect(screen.getByTestId('theme-setting')).toBeVisible()
  expect(screen.getByTestId('inspection-setting')).toBeVisible()
  const appearance = within(screen.getByRole('region', { name: 'Appearance' }))
  for (const name of ['Customize colors', 'Scramble preferences']) {
    expect(appearance.getByRole('heading', { name, level: 4 })).toBeVisible()
    expect(appearance.queryByRole('button', { name })).toBeNull()
  }
  expect(appearance.getByLabelText('Custom accent hex value')).toBeVisible()
  expect(appearance.getByTestId('scramble-alignment')).toBeVisible()
  expect(appearance.getByTestId('scramble-draw-mode')).toBeVisible()
  expect(appearance.getByTestId('scramble-draw-rotate')).toBeVisible()
  expect(appearance.getByTestId('scramble-draw-rotate')).not.toBeChecked()
  expect(screen.queryByTestId('hide-even-seconds')).toBeNull()
  expect(screen.queryByTestId('scramble-action')).toBeNull()
})

it('enables the fullscreen timer by default and offers the original layout', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  const toggle = screen.getByRole('switch', { name: 'Fullscreen timer' })
  expect(toggle).toBeChecked()
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith({ fullscreenTimer: false })
  expect(screen.getByTestId('timer-input-mode')).toHaveTextContent('Keyboard')
  expect(screen.getByTestId('stop-with-any-key')).toBeEnabled()
  const bars = screen.getByRole('switch', { name: 'Hold progress bar' })
  expect(bars).toBeChecked()
  fireEvent.click(bars)
  expect(onChange).toHaveBeenCalledWith({ showHoldProgressBar: false })
  fireEvent.click(screen.getByRole('switch', { name: 'Inspection progress bar' }))
  expect(onChange).toHaveBeenCalledWith({ showInspectionProgressBar: false })
})

it('consolidates warnings without changing their persisted independent flags', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  fireEvent.click(screen.getByTestId('settings-category-timer'))
  fireEvent.click(screen.getByTestId('inspection-warnings'))
  fireEvent.click(screen.getByRole('option', { name: 'Both warnings' }))
  expect(onChange).toHaveBeenCalledWith({ inspectionWarning8s: true, inspectionWarning12s: true })
})

it('shows all statistics preferences inline without changing preferences', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  fireEvent.click(screen.getByTestId('settings-category-statistics'))
  expect(screen.getByTestId('stat-visible-ao5')).toBeVisible()
  expect(screen.getByTestId('average-trim-better')).toBeVisible()
  const stats = within(screen.getByRole('region', { name: 'Statistics' }))
  expect(stats.getByRole('heading', { name: 'Customize statistics panel', level: 4 })).toBeVisible()
  expect(stats.getByRole('heading', { name: 'Time Trend preferences', level: 4 })).toBeVisible()
  expect(stats.getByTestId('time-trend-scale')).toBeVisible()
  expect(onChange).not.toHaveBeenCalled()
})

it('edits dropdowns, switches and checkboxes in results without leaving search', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  const search = screen.getByRole('searchbox', { name: 'Search settings' })
  const find = (value: string) => fireEvent.change(search, { target: { value } })
  find('unknownxyz')
  expect(screen.getByText('No matching settings')).toBeTruthy()
  find('stat PREC')
  const precision = screen.getByTestId('stat-precision')
  expect(precision.closest('[data-search-control]')).toBeTruthy()
  chooseOption(precision, 'Tenths (12.3)')
  expect(onChange).toHaveBeenCalledWith({ statPrecision: 'tenths' })
  expect(search).toHaveValue('stat PREC')
  find('milliseconds')
  expect(screen.queryByRole('button', { name: /Use milliseconds/ })).toBeNull()
  fireEvent.click(screen.getByRole('switch', { name: 'Use milliseconds' }))
  expect(onChange).toHaveBeenCalledWith({ useMilliseconds: true })
  expect(search).toHaveValue('milliseconds')
  find('inspection')
  const inspection = screen.getByTestId('inspection-setting')
  expect(inspection.closest('[data-search-control]')).toBeTruthy()
  fireEvent.click(inspection)
  expect(onChange).toHaveBeenCalledWith({ inspectionEnabled: !DEFAULT_SETTINGS.inspectionEnabled })
  find('show wpa')
  expect(screen.getByTestId('stat-metric-wpa').closest('[data-search-control]')).toBeTruthy()
})

it('searches unselected options and focuses a result without toggling it on Enter', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: 'Mouse' } })
  expect(screen.getByTestId('timer-input-mode').closest('[data-search-control]')).toBeTruthy()
  fireEvent.keyDown(search, { key: 'Escape' })
  expect(search).toHaveValue('')
  fireEvent.change(search, { target: { value: 'small decimal' } })
  fireEvent.keyDown(search, { key: 'Enter' })
  expect(screen.getByRole('switch', { name: 'Small decimal point' })).toHaveFocus()
  expect(search).toHaveValue('small decimal')
  expect(onChange).not.toHaveBeenCalled()
})

it('focuses search and keeps the typed character from the rest of Settings', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  const search = screen.getByRole('searchbox', { name: 'Search settings' })
  const dialog = screen.getByRole('dialog', { name: 'Settings' })
  fireEvent.keyDown(dialog, { key: 'q' })
  expect(search).toHaveFocus()
  expect(search).toHaveValue('q')
  expect(screen.getByRole('button', { name: /Hold to start/ })).toBeTruthy()

  fireEvent.keyDown(screen.getByTestId('settings-category-data'), { key: 'u' })
  expect(search).toHaveValue('qu')
  expect(search).toHaveFocus()

  const hold = screen.getByTestId('hold-duration')
  hold.focus()
  fireEvent.keyDown(hold, { key: '4' })
  expect(hold).toHaveFocus()
  expect(search).toHaveValue('qu')

  const inspection = screen.getByTestId('inspection-setting')
  inspection.focus()
  fireEvent.keyDown(inspection, { key: ' ' })
  expect(inspection).toHaveFocus()
  expect(search).toHaveValue('qu')
  expect(onChange).not.toHaveBeenCalled()

  const mode = screen.getByTestId('timer-input-mode')
  fireEvent.keyDown(mode, { key: 'm' })
  expect(search).toHaveValue('qu')
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ timerInputMode: 'mouse' })
})

it('jumps to and highlights the whole Visible rows group without changing a setting', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  const search = screen.getByRole('searchbox')
  fireEvent.change(search, { target: { value: 'visible rows' } })
  fireEvent.click(screen.getByRole('button', { name: /Visible rows/ }))
  expect(search).toHaveValue('')
  const group = screen.getByRole('group', { name: 'Visible rows' })
  expect(group).toHaveAttribute('data-search-highlight')
  expect(within(group).getAllByRole('checkbox')[0]).toHaveFocus()
  expect(screen.getByTestId('settings-category-statistics')).toHaveAttribute('aria-current', 'location')
  expect(onChange).not.toHaveBeenCalled()
  fireEvent.change(search, { target: { value: 'delete all sessions' } })
  expect(group).not.toHaveAttribute('data-search-highlight')
  expect(screen.getByRole('button', { name: /Delete All Sessions.*Data/ })).toBeTruthy()
})

it('offers the welcome hold presets and leaves custom values unselected', () => {
  const onChange = vi.fn()
  renderSettings({ settings: { ...DEFAULT_SETTINGS, holdDurationMs: 425 }, onChange })
  for (const [name, ms] of [['Quick · 0.15 s', 150], ['Standard · 0.30 s', 300], ['Deliberate · 0.50 s', 500]] as const) {
    const radio = screen.getByRole('radio', { name })
    expect(radio).not.toBeChecked()
    fireEvent.click(radio)
    expect(onChange).toHaveBeenLastCalledWith({ holdDurationMs: ms })
  }
})


it('only enables column editing with multiple visible metrics in the table', () => {
  const onReorderColumns = vi.fn()
  for (const best of [false, true]) {
    const view = renderSettings({ onReorderColumns, settings: {
      ...DEFAULT_SETTINGS, csTimerStats: true,
      statMetricVisibility: { current: true, best, bpa: false, wpa: false, target: false },
    } })
    fireEvent.click(screen.getByTestId('settings-category-statistics'))
    const reorder = screen.getByRole('button', { name: 'Reorder columns' })
    expect(reorder).toHaveProperty('disabled', !best)
    fireEvent.click(reorder)
    view.unmount()
  }
  expect(onReorderColumns).toHaveBeenCalledOnce()
})

it('hides column editing on phones, which never show the table', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === PHONE_QUERY, addEventListener: () => {}, removeEventListener: () => {},
  }))
  try {
    renderSettings({ onReorderColumns: vi.fn(), settings: { ...DEFAULT_SETTINGS, csTimerStats: true } })
    fireEvent.click(screen.getByTestId('settings-category-statistics'))
    expect(screen.queryByRole('button', { name: 'Reorder columns' })).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('lists the keyboard shortcuts and turns them off', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  expect(screen.getByTestId('shortcut-list')).toHaveTextContent('Ctrl+Shift+3Set the last solve to DNF')
  const toggle = screen.getByTestId('keyboard-shortcuts')
  expect(toggle).toBeChecked()
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith({ keyboardShortcuts: false })
})

it('turns the Blindfolded tab on', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  const toggle = screen.getByTestId('blind-training')
  expect(toggle).not.toBeChecked()
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith({ blindTraining: true })
})

it('turns inspection off for blindfolded events', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  const toggle = screen.getByTestId('skip-blind-inspection')
  expect(toggle).not.toBeChecked()
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith({ skipBlindInspection: true })
})

it('turns on the spoken inspection calls', () => {
  const onChange = vi.fn()
  renderSettings({ onChange })
  const toggle = screen.getByTestId('inspection-voice')
  expect(toggle).not.toBeChecked()
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith({ inspectionVoice: true })
})

it('toggles Type to comment and disables it while Add solves by is Typing', () => {
  const onChange = vi.fn()
  const view = renderSettings({ onChange })
  const toggle = screen.getByTestId('timer-type-to-comment')
  expect(toggle).not.toBeChecked()
  expect(toggle).toBeEnabled()
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith({ timerTypeToComment: true })
  view.unmount()

  renderSettings({
    settings: { ...DEFAULT_SETTINGS, solveEntryMode: 'typing', timerTypeToComment: true },
  })
  expect(screen.getByTestId('timer-type-to-comment')).toBeDisabled()
  expect(screen.getByText('Unavailable while Add solves by is set to Typing.')).toBeVisible()
})

it('toggles experimental backup merge in Data & backups, disables while busy, and matches search', () => {
  const onChange = vi.fn()
  const view = renderSettings({ onChange })
  const toggle = screen.getByTestId('experimental-backup-merge')
  expect(toggle).not.toBeChecked()
  expect(toggle).toBeEnabled()
  fireEvent.click(toggle)
  expect(onChange).toHaveBeenCalledWith({ experimentalBackupMerge: true })

  const search = screen.getByRole('searchbox', { name: 'Search settings' })
  fireEvent.change(search, { target: { value: 'experimental' } })
  expect(screen.getByTestId('experimental-backup-merge').closest('[data-search-control]')).not.toBeNull()
  fireEvent.change(search, { target: { value: 'merge' } })
  expect(screen.getByTestId('experimental-backup-merge').closest('[data-search-control]')).not.toBeNull()
  view.unmount()

  renderSettings({ backupBusy: true })
  expect(screen.getByTestId('experimental-backup-merge')).toBeDisabled()
})
