import { Checkbox, Slider, SwitchControl, Toggle } from '@/components/ui/controls'
import { Alert, Button, ButtonGroup, Input, Label, Table } from '@/components/ui/elements'
import { HoldPresets } from './HoldPresets'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react'
import { usePhoneLayout } from '../hooks/usePhoneLayout'
import { useModalDialog } from '../hooks/useModalDialog'
import { formatSolveCount } from '../lib/format'
import { AboutInfo } from './AboutDialog'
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
import {
  BarChartIcon,
  CloseIcon,
  CubeIcon,
  DatabaseIcon,
  InfoIcon,
  PaletteIcon,
  StopwatchIcon,
} from './Icons'
import { AppearanceControls } from './AppearanceControls'
import { BetaBadge } from './BetaBadge'
import { Select } from './Select'
import { InspectionVoiceSetting } from './InspectionVoiceSetting'
import { ShortcutSettings } from './ShortcutSettings'
import { StorageHealthPanel } from './StorageHealthPanel'
import type { CustomAverageSetting, Settings } from '../types'
import type { TrainingData, TrainingSetId } from '../lib/training/types'
import type { TrainingDomainSettings } from '../lib/training/types'
import {
  assertTrainingDomainSettings,
  getTrainingDomainSettings,
} from '../lib/training/settings'
import type { DrawScrambleMode } from '../hooks/useDrawScrambleMode'

const LOGO_MESSAGES = [
  ['logoSessionSingle', 'Session best single', 'A faster single in the current session.'],
  ['logoSessionAverage', 'Session best averages', 'A faster mo3 or enabled average in the current session.'],
  ['logoSinglePB', 'Personal best single', 'A faster single across all sessions for this event.'],
  ['logoAveragePB', 'Personal best averages', 'A faster mo3 or enabled average across all sessions for this event.'],
  ['logoScrambleCopied', 'Scramble copied', 'Show successful scramble copies in the logo instead of a pop-up.'],
] as const

const INSPECTION_DIRECTION_OPTIONS = [
  { value: 'down', label: 'Count down' },
  { value: 'up', label: 'Count up' },
] as const

const SOLVES_VIEW_HELP = {
  list: 'Each solve with its scramble, age and penalty buttons.',
  averages: 'One line per solve with its ao5 and ao12. Click a solve for its scramble and actions.',
  pace: 'One line per solve with a bar showing how far it was from the session mean.',
  cstimer: 'Experimental. Search and sort a compact table. Select an average to see its solves.',
}

const SOLVE_ENTRY_OPTIONS = [
  { value: 'timer', label: 'Timer' },
  { value: 'typing', label: 'Typing' },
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
  { value: 'none', label: 'None' },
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

const CATEGORIES = [
  ['timer', 'Timer'], ['appearance', 'Appearance'], ['statistics', 'Statistics'],
  ['training', 'Training'], ['data', 'Data & backups'], ['about', 'About'],
] as const

type SettingsCategory = (typeof CATEGORIES)[number][0]
type SettingsTypeToSearch = (event: ReactKeyboardEvent<HTMLElement>) => void
const CATEGORY_NAMES = Object.fromEntries(CATEGORIES) as Record<SettingsCategory, string>

const TEXT_ENTRY_TYPES = new Set([
  'text', 'search', 'email', 'url', 'tel', 'password', 'number',
  'date', 'datetime-local', 'month', 'time', 'week',
])

// Letters in a field or a native select belong to that control. Checkboxes,
// radios and buttons are not text entry: typing those starts a search.
function isSettingsTextEntry(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const field = target.closest('textarea, select, input')
  if (field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement) return true
  return field instanceof HTMLInputElement && TEXT_ENTRY_TYPES.has(field.type)
}

function keepsSettingsSpace(target: EventTarget | null) {
  return target instanceof Element && Boolean(target.closest(
    'a, button, input, select, summary, textarea, [role="button"], [role="checkbox"], [role="combobox"], [role="listbox"], [role="menuitem"], [role="option"], [role="radio"], [role="slider"], [role="switch"], [role="tab"]',
  ))
}

function isSettingsTypingKey(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return false
  if (event.key === 'Dead' || event.key === 'Process' || event.key === 'Unidentified') return false
  return event.key.length === 1
}
const CATEGORY_ICONS = {
  timer: StopwatchIcon,
  appearance: PaletteIcon,
  statistics: BarChartIcon,
  training: CubeIcon,
  data: DatabaseIcon,
  about: InfoIcon,
}

function SettingsGroup({ id, children }: { id: SettingsCategory; children: ReactNode }) {
  const Icon = CATEGORY_ICONS[id]
  return (
    <section data-settings-group={id} aria-labelledby={`settings-${id}-heading`}>
      <h3 className="settings-group-title" id={`settings-${id}-heading`} tabIndex={-1}>
        <Icon size={18} />
        {CATEGORY_NAMES[id]}
      </h3>
      {children}
    </section>
  )
}

function groupHeading(root: HTMLElement, id: SettingsCategory) {
  return root.querySelector<HTMLElement>(`#settings-${id}-heading`)
}

interface SearchMatch {
  category: SettingsCategory
  label: string
  target: HTMLElement
  inlineRow: HTMLElement | null
}

function inlineSetting(target: HTMLElement) {
  const row = target.closest<HTMLElement>('.settings-row, .settings-field, .settings-checkbox')
  if (!row || row.closest('.settings-custom-average')) return null
  const controls = row.querySelectorAll('input, button, select')
  return controls.length === 1 && controls[0]?.matches(
    'input[type="checkbox"], [role="checkbox"], [role="switch"], [role="combobox"], select',
  ) ? row : null
}

// Use the actual labels and subheadings so results follow conditional settings.
function findSettings(body: HTMLElement, query: string): SearchMatch[] {
  const terms = query.trim().toLowerCase().split(/\s+/)
  const matches: SearchMatch[] = []
  for (const target of body.querySelectorAll<HTMLElement>(
    'h4.settings-subheading, .settings-field-label, .settings-row-label, .settings-checkbox, .settings-data-title, [data-search-action], .button-danger, .settings-about dt, .legal-links a',
  )) {
    const group = target.closest<HTMLElement>('[data-settings-group]')
    const category = group?.dataset.settingsGroup as SettingsCategory
    if (!category || target.closest('[hidden].settings-field')) continue
    const label = target.closest('.settings-custom-average')?.querySelector('input[type="checkbox"], [role="checkbox"]')?.getAttribute('aria-label')
      ?? target.textContent?.trim().replace(/\s+/g, ' ')
    if (!label) continue
    const row = target.closest('.settings-row, .settings-field, .settings-data-button, .appearance-color-row')
    const description = row?.querySelector('.settings-row-description, .settings-data-description')?.textContent ?? ''
    const presets = target.closest('fieldset')?.querySelector('.hold-presets')?.textContent ?? ''
    const section = target.closest('.settings-section')?.querySelector('h4')?.textContent ?? ''
    const text = `${CATEGORY_NAMES[category]} ${section} ${label} ${description} ${presets} ${target.dataset.keywords ?? ''}`.toLowerCase()
    if (terms.every(term => text.includes(term))) {
      matches.push({ category, label, target, inlineRow: inlineSetting(target) })
    }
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
  backupContent: ReactNode
  backupBusy?: boolean
  /** False lets this window close although a backup is running. */
  closeLocked?: boolean
  onOpenOnboarding: () => void
  onRequestResetAllSolveData: () => void
  /** Why the destructive reset is unavailable, if it is. */
  resetAllDisabledReason?: string | null
  onRequestDeleteAllSessions: () => void
  /** Why deleting every session is unavailable, if it is. */
  deleteAllSessionsDisabledReason?: string | null
  /** Opens the hold-to-confirm full local site reset. */
  onRequestResetAllSiteData: () => void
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
  backupContent,
  backupBusy = false,
  closeLocked = backupBusy,
  onOpenOnboarding,
  onRequestResetAllSolveData,
  resetAllDisabledReason,
  onRequestDeleteAllSessions,
  deleteAllSessionsDisabledReason,
  onRequestResetAllSiteData,
  trainingData = null,
  showUpcomingCase = false,
  onShowUpcomingCaseChange,
  onUpdateTrainingSettings,
  onClose,
}: SettingsDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const typeToSearchRef = useRef<SettingsTypeToSearch>(() => {})
  const [category, setCategory] = useState<SettingsCategory>('timer')

  // The native dialog must be open before its scroll container has a layout.
  const restoreCategory = useEffectEvent(() => {
    if (dialogRef.current) {
      groupHeading(dialogRef.current, category)?.scrollIntoView?.({ block: 'start' })
    }
  })
  useEffect(() => {
    if (open) restoreCategory()
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog settings-dialog"
      aria-labelledby="settings-title"
      aria-describedby="settings-description"
      onKeyDown={(event) => {
        handleKeyDown(event)
        if (!open || event.defaultPrevented) return
        typeToSearchRef.current(event)
      }}
      onCancel={(event) => {
        event.preventDefault()
        if (!closeLocked) onClose()
      }}
      onClick={(event) => {
        if (!closeLocked && event.target === dialogRef.current) onClose()
      }}
    >
      {open ? (
        <SettingsContent
          typeToSearchRef={typeToSearchRef}
          category={category}
          onReorderColumns={!backupBusy && onReorderColumns ? (() => {
            dialogRef.current?.close()
            onReorderColumns()
          }) : undefined}
          onCategoryChange={setCategory}
          settings={settings}
          storageOk={storageOk}
          sessionCount={sessionCount}
          solveCount={solveCount}
          drawScrambleMode={drawScrambleMode}
          onDrawScrambleModeChange={onDrawScrambleModeChange}
          onChange={onChange}
          backupContent={backupContent}
          backupBusy={backupBusy}
          closeLocked={closeLocked}
          onOpenOnboarding={onOpenOnboarding}
          onRequestResetAllSolveData={onRequestResetAllSolveData}
          resetAllDisabledReason={resetAllDisabledReason}
          onRequestDeleteAllSessions={onRequestDeleteAllSessions}
          deleteAllSessionsDisabledReason={deleteAllSessionsDisabledReason}
          onRequestResetAllSiteData={onRequestResetAllSiteData}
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
  typeToSearchRef,
  category,
  onReorderColumns,
  onCategoryChange,
  settings,
  storageOk,
  sessionCount,
  solveCount,
  drawScrambleMode,
  onDrawScrambleModeChange,
  onChange,
  backupContent,
  backupBusy = false,
  closeLocked = backupBusy,
  onOpenOnboarding,
  onRequestResetAllSolveData,
  resetAllDisabledReason,
  onRequestDeleteAllSessions,
  deleteAllSessionsDisabledReason,
  onRequestResetAllSiteData,
  trainingData = null,
  showUpcomingCase = false,
  onShowUpcomingCaseChange,
  onUpdateTrainingSettings,
  onClose,
}: Omit<SettingsDialogProps, 'open'> & {
  typeToSearchRef: RefObject<SettingsTypeToSearch>
  category: SettingsCategory
  onCategoryChange: (category: SettingsCategory) => void
}) {
  const solvesView = settings.csTimerSolves ? 'cstimer' : settings.solvesView
  const bodyRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<SearchMatch[]>([])
  const searching = query.trim().length > 0
  const destination = useRef<HTMLElement | null>(null)
  const previousScroll = useRef(0)
  const caretRef = useRef<number | null>(null)

  const commitQuery = (value: string) => {
    setQuery(value)
    const body = bodyRef.current
    if (!value.trim()) setMatches([])
    if (body && value.trim()) {
      if (!searching) previousScroll.current = body.scrollTop
      body.scrollTop = 0
    }
  }

  // Printable keys focus search unless a text field already owns them, or
  // Space is operating a control. Dropdown typeahead stops the event first.
  const typeToSearch = useEffectEvent((event: ReactKeyboardEvent<HTMLElement>) => {
    if (!isSettingsTypingKey(event) || isSettingsTextEntry(event.target)) return
    if (event.key === ' ' && keepsSettingsSpace(event.target)) return
    event.preventDefault()
    const next = `${query}${event.key}`
    caretRef.current = next.length
    searchRef.current?.focus({ preventScroll: true })
    commitQuery(next)
  })

  useEffect(() => {
    typeToSearchRef.current = typeToSearch
    return () => {
      typeToSearchRef.current = () => {}
    }
  }, [typeToSearchRef])

  useLayoutEffect(() => {
    const field = searchRef.current
    const caret = caretRef.current
    if (!field || caret == null) return
    caretRef.current = null
    if (document.activeElement !== field) return
    field.setSelectionRange(caret, caret)
  }, [query])

  // Filter the mounted rows in place. Their labels, IDs, disabled states and
  // save handlers stay identical to those in the unfiltered settings list.
  useLayoutEffect(() => {
    const list = bodyRef.current?.querySelector<HTMLElement>('.settings-list')
    if (!list || !query.trim()) return
    const results = findSettings(list, query)
    setMatches(results)
    list.dataset.searchPath = ''
    for (const { inlineRow } of results) {
      if (!inlineRow) continue
      inlineRow.dataset.searchControl = ''
      for (let node = inlineRow.parentElement; node && node !== list; node = node.parentElement) {
        node.dataset.searchPath = ''
      }
    }
    return () => {
      delete list.dataset.searchPath
      for (const node of list.querySelectorAll<HTMLElement>('[data-search-path], [data-search-control]')) {
        delete node.dataset.searchPath
        delete node.dataset.searchControl
      }
    }
  }, [query, settings, trainingData, backupContent])

  const trackScroll = () => {
    const body = bodyRef.current
    if (!body || searching) return
    const atEnd = body.scrollTop + body.clientHeight >= body.scrollHeight - 1
    // Track the upper fifth of the pane. The short About section cannot reach the top.
    const threshold = body.scrollTop + body.clientHeight * 0.2
    const current = CATEGORIES.findLast(([id]) =>
      (groupHeading(body, id)?.offsetTop ?? Infinity) <= threshold,
    )
    const next = atEnd ? 'about' : current?.[0] ?? 'timer'
    if (category !== next) onCategoryChange(next)
  }

  useLayoutEffect(() => {
    const body = bodyRef.current
    if (!body || searching) return
    const target = destination.current
    if (!target) {
      body.scrollTop = previousScroll.current
      return
    }
    destination.current = null
    // A collapsed result cannot be focused or scrolled into view.
    const details = target.closest('details')
    if (details) details.open = true
    const row = target.closest<HTMLElement>('.settings-row, .settings-field, .settings-custom-average, .settings-fieldset, .appearance-color-row, button, summary, fieldset') ?? target
    const control = row.querySelector<HTMLElement>('input:enabled, button:enabled, select:enabled') ?? row
    if (control.tabIndex < 0) control.tabIndex = -1
    control.focus({ preventScroll: true })
    if (target.matches('h3, h4')) {
      target.scrollIntoView?.({ block: 'start' })
    } else if (row.matches('.settings-fieldset')) {
      row.scrollIntoView?.({ block: 'center' })
    } else {
      // Show the category for nearby matches, then reveal deeper rows as needed.
      target.closest('[data-settings-group]')?.querySelector('h3')?.scrollIntoView?.({ block: 'start' })
      row.scrollIntoView?.({ block: 'nearest' })
    }
    if (target.matches('h3')) return
    row.dataset.searchHighlight = ''
    const clear = () => { delete row.dataset.searchHighlight }
    const timeout = window.setTimeout(clear, 2400)
    return () => {
      window.clearTimeout(timeout)
      clear()
    }
  }, [searching])

  const navigate = (next: SettingsCategory, target?: HTMLElement) => {
    const body = bodyRef.current
    if (!body) return
    onCategoryChange(next)
    const heading = groupHeading(body, next)
    if (searching) {
      destination.current = target ?? heading
      setQuery('')
      setMatches([])
    } else {
      heading?.focus({ preventScroll: true })
      heading?.scrollIntoView?.({ block: 'start' })
    }
  }
  const jumps = matches.filter(match => !match.inlineRow)
  const firstControl = matches.find(match => match.inlineRow)
  const exactGroup = jumps.find(match => match.label.toLowerCase() === query.trim().toLowerCase())
  const firstMatch = exactGroup ?? firstControl ?? jumps[0]
  const orderedJumps = exactGroup ? [exactGroup, ...jumps.filter(match => match !== exactGroup)] : jumps
  const jumpResults = (
    <div className="settings-results">
      {orderedJumps.map((match, index) => (
        <Button type="button" className="settings-nav-button" key={index}
          onClick={() => navigate(match.category, match.target)}>
          {match.label}
          <small>{CATEGORY_NAMES[match.category]} <span aria-hidden="true">↗</span></small>
        </Button>
      ))}
    </div>
  )
  // Phones never show the statistics table, so they have no columns to reorder.
  const { phone } = usePhoneLayout()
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

  const preferences = (
      <div className="settings-list">
        <SettingsGroup id="timer">
          <section className="settings-section" aria-labelledby="settings-inspection-title">
            <h4 className="settings-subheading" id="settings-inspection-title">Inspection and display</h4>
            <div className="settings-row">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="inspection-setting">
                  Inspection
                </Label>
                <span className="settings-row-description">
                  WCA inspection for sessions without an override.
                </span>
              </div>
              <SwitchControl
                id="inspection-setting"
                checked={settings.inspectionEnabled}
                className="settings-switch"
                data-testid="inspection-setting"
                onCheckedChange={() => onChange({ inspectionEnabled: !settings.inspectionEnabled })} />
            </div>

            <div className="settings-row">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="skip-blind-inspection" data-keywords="blind bld mbld multi-blind">
                  No inspection for blindfolded events
                </Label>
                <span className="settings-row-description" id="skip-blind-inspection-help">
                  Applies to 3×3, 4×4, 5×5 and multi blindfolded, even in sessions with inspection on.
                </span>
              </div>
              <SwitchControl
                id="skip-blind-inspection"
                checked={settings.skipBlindInspection}
                className="settings-switch"
                aria-describedby="skip-blind-inspection-help"
                data-testid="skip-blind-inspection"
                onCheckedChange={() => onChange({ skipBlindInspection: !settings.skipBlindInspection })} />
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
                <Label className="settings-row-label" htmlFor="fullscreen-timer">
                  Fullscreen timer
                </Label>
                <span className="settings-row-description" id="fullscreen-timer-description">
                  Hide the scramble, sidebar and tools during inspection and solving.
                </span>
              </div>
              <Checkbox
                id="fullscreen-timer" switchStyle
                aria-describedby="fullscreen-timer-description"
                checked={settings.fullscreenTimer}
                onCheckedChange={next => onChange({ fullscreenTimer: next })}
              />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="inspection-colors">csTimer inspection colors</Label>
                <span className="settings-row-description" id="inspection-colors-help">
                  Red while inspecting, yellow while holding and green when ready. Works in both count directions.
                </span>
              </div>
              <Checkbox id="inspection-colors" switchStyle aria-describedby="inspection-colors-help"
                checked={settings.csTimerInspectionColors}
                onCheckedChange={next => onChange({ csTimerInspectionColors: next })} />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="inspection-cues">csTimer inspection cues</Label>
                <span className="settings-row-description" id="inspection-cues-help">
                  Show 8s! on the right after 8 seconds and Go! after 12 seconds.
                </span>
              </div>
              <Checkbox id="inspection-cues" switchStyle aria-describedby="inspection-cues-help"
                checked={settings.csTimerInspectionCues}
                onCheckedChange={next => onChange({ csTimerInspectionCues: next })} />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="hold-progress-bar">Hold progress bar</Label>
                <span className="settings-row-description" id="hold-progress-help">
                  Show how long to hold before releasing to start.
                </span>
              </div>
              <Checkbox id="hold-progress-bar" switchStyle aria-describedby="hold-progress-help"
                checked={settings.showHoldProgressBar}
                onCheckedChange={next => onChange({ showHoldProgressBar: next })} />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="inspection-progress-bar">Inspection progress bar</Label>
                <span className="settings-row-description" id="inspection-progress-help">
                  Show the bar and the 15s and 17s markers during inspection.
                </span>
              </div>
              <Checkbox id="inspection-progress-bar" switchStyle aria-describedby="inspection-progress-help"
                checked={settings.showInspectionProgressBar}
                onCheckedChange={next => onChange({ showInspectionProgressBar: next })} />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="solve-delta"
                  data-keywords="delta compare faster slower change last previous solve">Difference from previous solve</Label>
                <span className="settings-row-description" id="solve-delta-help">
                  After a solve, show how much faster (green) or slower (red) it was than the one before, beside the time. Applies to every layout.
                </span>
              </div>
              <Checkbox id="solve-delta" switchStyle aria-describedby="solve-delta-help"
                checked={settings.showSolveDelta}
                onCheckedChange={next => onChange({ showSolveDelta: next })} />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="timer-ao5"
                  data-keywords="ao5 average of 5 under below time readout current">ao5 below the timer</Label>
                <span className="settings-row-description" id="timer-ao5-help">
                  Show the current average of 5 below the time. A dash holds its place until you have 5 solves.
                </span>
              </div>
              <Checkbox id="timer-ao5" switchStyle aria-describedby="timer-ao5-help"
                checked={settings.showTimerAo5}
                onCheckedChange={next => onChange({ showTimerAo5: next })} />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="timer-ao12"
                  data-keywords="ao12 average of 12 under below time readout current">ao12 below the timer</Label>
                <span className="settings-row-description" id="timer-ao12-help">
                  Show the current average of 12 below the time. A dash holds its place until you have 12 solves.
                </span>
              </div>
              <Checkbox id="timer-ao12" switchStyle aria-describedby="timer-ao12-help"
                checked={settings.showTimerAo12}
                onCheckedChange={next => onChange({ showTimerAo12: next })} />
            </div>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords="ao5 ao12 averages below timer style layout csTimer stacked rows one line small">ao5/ao12 style</span>
              <Select testId="timer-average-style" ariaLabel="ao5/ao12 style" value={settings.timerAverageStyle}
                options={[
                  { value: 'stacked', label: 'csTimer (two large rows)' },
                  { value: 'inline', label: 'CubeLab (one small line)' },
                ]}
                onChange={value => onChange({ timerAverageStyle: value as Settings['timerAverageStyle'] })} />
            </label>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords="time font digits JetBrains Mono csTimer seven segment digital sans serif">Timer font</span>
              <Select testId="timer-font" ariaLabel="Timer font" value={settings.timerFont}
                options={[
                  { value: 'cubelab', label: 'CubeLab (JetBrains Mono)' },
                  { value: 'segmented', label: 'csTimer (seven-segment)' },
                  { value: 'sans', label: 'System sans' },
                  { value: 'serif', label: 'Serif' },
                ]}
                onChange={value => onChange({ timerFont: value as Settings['timerFont'] })} />
            </label>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords={`running timer display hide hidden time ${TIMER_UPDATE_OPTIONS.map(option => option.label).join(' ')}`}>Timer update is:</span>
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
                <Label className="settings-row-label" data-keywords="precision centiseconds hundredths thousandths" htmlFor="use-milliseconds">Use milliseconds</Label>
                <span className="settings-row-description" id="final-time-description">
                  Show three decimal places for final times in Timer and Training (12.349 instead of 12.34).
                </span>
              </div>
              <Checkbox
                id="use-milliseconds" switchStyle
                aria-describedby="final-time-description"
                checked={settings.useMilliseconds}
                onCheckedChange={next => onChange({ useMilliseconds: next })}
              />
            </div>

            <label className="settings-field" htmlFor="decimal-small">
              <span className="settings-field-label">Small decimal point</span>
              <Checkbox
                id="decimal-small" switchStyle
                checked={settings.showTimerDecimalSmall}
                onCheckedChange={next => onChange({ showTimerDecimalSmall: next })}
              />
            </label>
          </section>

          <section className="settings-section" aria-labelledby="settings-controls-title">
            <h4 className="settings-subheading" id="settings-controls-title">Timer controls</h4>
            <label className="settings-field">
              <span className="settings-row-copy">
                <span className="settings-field-label" data-keywords="timer typing typed type input inputted inputed manual enter entering times text box keyboard csTimer">Add solves by</span>
                <span className="settings-row-description">
                  Typing swaps the timer for a text box: type a time and press Enter. Training always uses the timer.
                </span>
              </span>
              <Select
                ariaLabel="Add solves by"
                testId="solve-entry-mode"
                value={settings.solveEntryMode}
                options={SOLVE_ENTRY_OPTIONS}
                onChange={(value) => onChange({ solveEntryMode: value as Settings['solveEntryMode'] })}
              />
            </label>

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
              <Input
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
                <Label
                  className="settings-row-label"
                  htmlFor="stop-with-any-key"
                >
                  Stop with any key
                </Label>
                <span className="settings-row-description">
                  {settings.timerInputMode === 'mouse'
                    ? 'Choose Keyboard or Both to use this option.'
                    : 'Any non-modifier key stops a running solve.'}
                </span>
              </div>
              <Checkbox
                id="stop-with-any-key"
                data-testid="stop-with-any-key" switchStyle
                disabled={settings.timerInputMode === 'mouse'}
                checked={settings.stopWithAnyKey}
                onCheckedChange={next =>
                  onChange({ stopWithAnyKey: next })
                }
              />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label
                  className="settings-row-label"
                  htmlFor="show-confirm-time-comment"
                  data-keywords="confirm time comment box note latest solve hide remove"
                >
                  Confirm Time comment box
                </Label>
                <span className="settings-row-description" id="show-confirm-time-comment-help">
                  Shows a comment box for the latest solve in the Confirm Time tool. Turn it off to leave only OK, +2 and DNF.
                </span>
              </div>
              <Checkbox
                id="show-confirm-time-comment"
                data-testid="show-confirm-time-comment" switchStyle
                aria-describedby="show-confirm-time-comment-help"
                checked={settings.showConfirmTimeComment}
                onCheckedChange={next =>
                  onChange({ showConfirmTimeComment: next })
                }
              />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label
                  className="settings-row-label"
                  htmlFor="timer-type-to-comment"
                  data-keywords="type typing comment note modal popup floating quick latest solve timer"
                >
                  Type to comment
                </Label>
                <span className="settings-row-description" id="timer-type-to-comment-help">
                  {settings.solveEntryMode === 'typing'
                    ? 'Unavailable while Add solves by is set to Typing.'
                    : 'Typing on the Timer page opens a floating comment modal for the latest solve. Press Enter to save and close, or click outside to dismiss.'}
                </span>
              </div>
              <Checkbox
                id="timer-type-to-comment"
                data-testid="timer-type-to-comment" switchStyle
                aria-describedby="timer-type-to-comment-help"
                disabled={settings.solveEntryMode === 'typing'}
                checked={settings.timerTypeToComment}
                onCheckedChange={next =>
                  onChange({ timerTypeToComment: next })
                }
              />
            </div>
          </section>

          {phone ? null : (
            <ShortcutSettings
              enabled={settings.keyboardShortcuts}
              onChange={next => onChange({ keyboardShortcuts: next })}
            />
          )}

          <section className="settings-section" aria-labelledby="settings-alerts-title">
            <h4 className="settings-subheading" id="settings-alerts-title">Feedback and warnings</h4>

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

            <div hidden={!settings.alertChannel.includes('sound') && !settings.inspectionVoice} className="settings-field">
              <span className="settings-field-label">Alert volume</span>
              <span className="settings-volume">
                <Slider
                  id="alert-volume"
                  data-testid="alert-volume"
                  min={50}
                  max={150}
                  step={5}
                  value={settings.alertVolume}
                  aria-label="Alert volume"
                  onValueChange={next =>
                    onChange({ alertVolume: next })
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

            <InspectionVoiceSetting
              enabled={settings.inspectionVoice}
              volume={settings.alertVolume}
              onChange={next => onChange({ inspectionVoice: next })}
            />
          </section>
        </SettingsGroup>

        <SettingsGroup id="appearance">
          <section className="settings-section" aria-labelledby="settings-appearance-title">
            <h4 className="settings-subheading" id="settings-appearance-title">Colors and theme</h4>

            <AppearanceControls
              settings={settings}
              onChange={onChange}
              testIdPrefix="settings-appearance"
              inSettings
              themeTestId="theme-setting"
              accentTestId="accent-color"
            />
          </section>

          <section className="settings-section" aria-labelledby="settings-scramble-title">
            <h4 className="settings-subheading" id="settings-scramble-title">Scramble preferences</h4>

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

          <section className="settings-section" aria-labelledby="settings-display-title">
            <h4 className="settings-subheading" id="settings-display-title">Interface and timer footer</h4>

            <label className="settings-field">
              <span className="settings-field-label" data-keywords="layout panels merged cstimer experimental overlay">Timer layout</span>
              <Select
                testId="timer-layout"
                ariaLabel="Timer layout"
                value={settings.timerLayout}
                options={[
                  { value: 'separate', label: 'Separate panels' },
                  { value: 'merged', label: 'Merged workspace (experimental)' },
                  { value: 'cstimer', label: 'csTimer layout (experimental)' },
                ]}
                onChange={(value) =>
                  onChange({
                    timerLayout: value as Settings['timerLayout'],
                  })
                }
              />
            </label>
            <div className="settings-row-description" id="timer-layout-description">
              Separate panels is the original Timer. Merged workspace draws the scramble, timer, session, statistics, and solve list as one panel. csTimer layout puts the clock behind those panels and uses a button square instead of the header. Desktop only; phones always use the phone layout.
            </div>

            <div className="logo-message-options" role="group" aria-labelledby="logo-options-title">
              <h4 id="logo-options-title" className="settings-subheading">CubeLab logo messages</h4>
              {settings.timerLayout !== 'cstimer' && (
                <div className="settings-row-description">Select the csTimer layout to use logo messages.</div>
              )}
              {LOGO_MESSAGES.map(([field, label, description]) => (
                <div key={field} className="settings-row">
                  <div className="settings-row-copy">
                    <Label className="settings-row-label" htmlFor={field} data-keywords="cstimer logo messages personal best">
                      {label}
                    </Label>
                    <span className="settings-row-description" id={field + '-help'}>{description}</span>
                  </div>
                  <Checkbox switchStyle
                    id={field}
                    data-testid={field}
                    aria-describedby={field + '-help'}
                    disabled={settings.timerLayout !== 'cstimer'}
                    checked={settings.timerLayout === 'cstimer' && settings[field]}
                    onCheckedChange={next => onChange({ [field]: next })}
                  />
                </div>
              ))}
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
                <Label className="settings-row-label" htmlFor="show-timer-footer" data-keywords="hide bottom bar version expand larger timer area">
                  Show timer footer
                </Label>
                <span className="settings-row-description" id="show-timer-footer-help">
                  Shows the version footer at the bottom of Timer, Analytics, and Training. Turn it off to hide it everywhere and give the timer that space. The version stays in About.
                </span>
              </div>
              <Checkbox
                id="show-timer-footer"
                data-testid="show-timer-footer-setting" switchStyle
                aria-describedby="show-timer-footer-help"
                checked={settings.showTimerFooter}
                onCheckedChange={next => onChange({ showTimerFooter: next })}
              />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label
                  className="settings-row-label"
                  htmlFor="session-solve-progress"
                >
                  Session solve progress
                </Label>
                <span className="settings-row-description">
                  Shows completed and total solves in the Solves heading.
                </span>
              </div>
              <Checkbox
                id="session-solve-progress"
                data-testid="session-solve-progress-setting" switchStyle
                checked={settings.showSessionSolveProgress}
                onCheckedChange={next =>
                  onChange({ showSessionSolveProgress: next })
                }
              />
            </div>

            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label
                  className="settings-row-label"
                  htmlFor="session-total-time"
                >
                  Session total time
                </Label>
                <span className="settings-row-description">
                  Shows total solve time in the Statistics heading.
                </span>
              </div>
              <Checkbox
                id="session-total-time"
                data-testid="session-total-time-setting" switchStyle
                checked={settings.showSessionTotalTime}
                onCheckedChange={next =>
                  onChange({ showSessionTotalTime: next })
                }
              />
            </div>
          </section>

          <section className="settings-section" aria-labelledby="settings-experimental-title">
            <div className="settings-section-heading">
              <h4 className="settings-subheading" id="settings-experimental-title">Experimental</h4>
              <BetaBadge />
            </div>

            <div className="settings-row">
              <div className="settings-row-copy">
                <Label
                  className="settings-row-label"
                  htmlFor="experimental-ui-components"
                  data-keywords="shadcn ui components preview dropdown menu select combobox popover"
                >
                  Experimental UI components
                </Label>
                <span className="settings-row-description" id="experimental-ui-components-help">
                  Try shadcn controls across CubeLab, including switches, checkboxes, sliders, buttons, searchable event pickers and menus.
                </span>
              </div>
              <input
                id="experimental-ui-components"
                data-testid="experimental-ui-components"
                type="checkbox"
                aria-describedby="experimental-ui-components-help"
                checked={settings.experimentalUiComponents}
                onChange={(event) =>
                  onChange({ experimentalUiComponents: event.target.checked })
                }
              />
            </div>
          </section>
        </SettingsGroup>

        <SettingsGroup id="statistics">
          <section className="settings-section" aria-labelledby="settings-statistics-title">
            <h4 className="settings-subheading" id="settings-statistics-title">Average calculation</h4>

            <fieldset className="settings-fieldset" data-testid="average-trimming-settings">
              <legend className="settings-field-label">Average trimming</legend>
              <ButtonGroup className="settings-preset-actions">
                <Toggle type="button" className="button button-secondary" aria-pressed={settings.averageTrimBetter === 'p5' && ['auto', 'p5'].includes(settings.averageTrimWorse)} onClick={() => onChange({ averageTrimBetter: 'p5', averageTrimWorse: 'auto' })}>Standard (5%)</Toggle>
                <Toggle type="button" className="button button-secondary" aria-pressed={settings.averageTrimBetter === '0' && ['auto', '0'].includes(settings.averageTrimWorse)} onClick={() => onChange({ averageTrimBetter: '0', averageTrimWorse: 'auto' })}>Untrimmed</Toggle>
              </ButtonGroup>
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

          <section className="settings-section" aria-labelledby="settings-panel-title">
            <h4 className="settings-subheading" id="settings-panel-title">Customize statistics panel</h4>
            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="cstimer-stats" data-keywords="compact layout BPA WPA target">
                  csTimer statistics table (experimental)
                </Label>
                <span className="settings-row-description" id="cstimer-stats-description">
                  Show one row per statistic. Both layouts use the same metrics and averages. Desktop only; phones use the standard cards.
                </span>
              </div>
              <Checkbox
                id="cstimer-stats" switchStyle
                aria-describedby="cstimer-stats-description"
                checked={settings.csTimerStats}
                onCheckedChange={next => onChange({ csTimerStats: next })}
              />
            </div>
            <fieldset className="settings-fieldset">
              <legend className="settings-field-label">Row metrics</legend>
              <div className="settings-checkbox-grid">
                {STAT_METRIC_OPTIONS.map(({ key, label }) => (
                  <label key={key} className="settings-checkbox">
                    <Checkbox
                      data-testid={`stat-metric-${key}`}
                      checked={settings.statMetricVisibility[key]}
                      onCheckedChange={next =>
                        onChange({
                          statMetricVisibility: {
                            ...settings.statMetricVisibility,
                            [key]: next,
                          },
                        })
                      }
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {settings.csTimerStats && !phone && (
              <Button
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
                <span className="settings-action" aria-hidden="true">Edit</span>
              </Button>
            )}

            <fieldset className="settings-fieldset">
              <legend className="settings-field-label">Visible rows</legend>
              <div className="settings-checkbox-grid">
                {BUILT_IN_STAT_DEFINITIONS.map(({ key, label }) => (
                  <label key={key} className="settings-checkbox">
                    <Checkbox
                      data-testid={`stat-visible-${key}`}
                      checked={settings.statVisibility[key]}
                      onCheckedChange={next =>
                        onChange({
                          statVisibility: {
                            ...settings.statVisibility,
                            [key]: next,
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
              <Button
                type="button"
                className="text-button settings-add-average"
                data-testid="add-custom-average"
                disabled={settings.customAverages.length >= MAX_CUSTOM_AVERAGES}
                onClick={addCustomAverage}
              >
                Add custom average
              </Button>
              <p className="settings-note settings-custom-note">
                Up to {MAX_CUSTOM_AVERAGES} averages, from ao
                {MIN_CUSTOM_AVERAGE_SIZE} to ao{MAX_CUSTOM_AVERAGE_SIZE}.
                Built-in sizes are already listed above.
              </p>
            </div>
          </section>

          <section className="settings-section" aria-labelledby="settings-solves-title">
            <h4 className="settings-subheading" id="settings-solves-title">Solves panel</h4>
            <label className="settings-field">
              <span className="settings-row-copy">
                <span className="settings-field-label" data-keywords="history solves panel view compact table ao5 ao12 averages pace mean faster slower bars csTimer list">Panel style</span>
                <span className="settings-row-description" id="solves-view-help">
                  {SOLVES_VIEW_HELP[solvesView]} Desktop only; phones use the detailed list.
                </span>
              </span>
              <Select testId="solves-view" ariaLabel="Solves panel style" ariaDescribedBy="solves-view-help" value={solvesView}
                options={[
                  { value: 'list', label: 'Detailed list' },
                  { value: 'averages', label: 'Averages' },
                  { value: 'pace', label: 'Pace' },
                  { value: 'cstimer', label: 'csTimer table' },
                ]}
                onChange={value => onChange(value === 'cstimer' ? { csTimerSolves: true }
                  : { csTimerSolves: false, solvesView: value as Settings['solvesView'] })} />
            </label>
            {(solvesView === 'averages' || solvesView === 'cstimer') && (
              <fieldset className="settings-fieldset">
                <legend className="settings-field-label">Solves columns</legend>
                <div className="settings-checkbox-grid">
                  {(['solvesAo5', 'solvesAo12'] as const).map(key => (
                    <label key={key} className="settings-checkbox">
                      <Checkbox checked={settings[key]} data-testid={key}
                        onCheckedChange={next => onChange({ [key]: next })} />
                      <span>{key === 'solvesAo5' ? 'ao5' : 'ao12'} column</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <div className="settings-row settings-row-spaced">
              <div className="settings-row-copy">
                <Label className="settings-row-label" htmlFor="cstimer-solve-menu" data-keywords="history click dialog penalty comment">
                  csTimer solve menu (experimental)
                </Label>
                <span className="settings-row-description" id="cstimer-solve-menu-help">
                  Open the csTimer dialog when you click a solve in any panel style. Turn this off to use CubeLab’s usual menu. Desktop only.
                </span>
              </div>
              <Checkbox id="cstimer-solve-menu" switchStyle aria-describedby="cstimer-solve-menu-help"
                checked={settings.csTimerSolveMenu} onCheckedChange={next => onChange({ csTimerSolveMenu: next })} />
            </div>
          </section>

          <section className="settings-section" aria-labelledby="settings-trend-title">
            <h4 className="settings-subheading" id="settings-trend-title">Time Trend preferences</h4>
            <fieldset className="settings-fieldset" data-testid="time-trend-settings">
              <legend className="sr-only">Time Trend</legend>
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
        </SettingsGroup>

        <SettingsGroup id="training">
          {trainingData && onUpdateTrainingSettings ? (
            <TrainingSettingsSection
              data={trainingData}
              showUpcomingCase={showUpcomingCase}
              onShowUpcomingCaseChange={onShowUpcomingCaseChange}
              onUpdate={onUpdateTrainingSettings}
            />
          ) : (
            <p className="settings-note">Training preferences are unavailable until Training storage is ready.</p>
          )}
        </SettingsGroup>

        <SettingsGroup id="data">
          <section className="settings-section settings-backups" aria-label="Backup management">
            <div className="settings-row">
              <div className="settings-row-copy">
                <span className="settings-row-label">Local storage</span>
                <span className="settings-row-description" data-testid="local-storage-summary">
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

            {backupContent}
            <h4 className="settings-subheading">Storage health and recovery</h4>
            <StorageHealthPanel storageOk={storageOk} />
          </section>

          <section aria-label="Advanced data management" data-testid="settings-developer">
            <div className="settings-developer-body">
              <Button
                type="button"
                className="settings-data-button"
                disabled={backupBusy}
                onClick={onOpenOnboarding}
                data-testid="settings-onboarding-button"
              >
                <span className="settings-data-copy">
                  <span className="settings-data-title">Setup assistant</span>
                  <span className="settings-data-description">
                    Reconfigure events, import, or restore data
                  </span>
                </span>
                <span className="settings-action" aria-hidden="true">Run setup</span>
              </Button>

              <details className="settings-danger-details" data-testid="settings-danger-details">
                <summary>
                  <span data-search-action>Danger Zone</span>
                </summary>
                <div
                  className="settings-danger-zone"
                  data-testid="settings-danger-zone"
                >
                  <div className="settings-danger-zone-heading">
                    <h4>Reset all solve data</h4>
                    <span className="settings-danger-badge">Destructive</span>
                  </div>
                  <p className="settings-row-description">
                    Removes every solve from every session. Session names, event
                    assignments, preferences, and settings remain.
                    Cannot be undone without a backup.
                  </p>
                  <Button
                    type="button"
                    className="button button-danger"
                    data-testid="settings-reset-all-solves"
                    disabled={backupBusy || solveCount === 0 || Boolean(resetAllDisabledReason)}
                    title={
                      solveCount === 0
                        ? 'There are no solves to reset.'
                        : resetAllDisabledReason ?? undefined
                    }
                    onClick={onRequestResetAllSolveData}
                  >
                    Reset All Solve Data
                  </Button>
                  {resetAllDisabledReason ? (
                    <Alert className="settings-inline-error" role="alert">
                      {resetAllDisabledReason}
                    </Alert>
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
                  <Button
                    type="button"
                    className="button button-danger"
                    data-testid="settings-delete-all-sessions"
                    disabled={backupBusy || Boolean(deleteAllSessionsDisabledReason)}
                    title={deleteAllSessionsDisabledReason ?? undefined}
                    onClick={onRequestDeleteAllSessions}
                  >
                    Delete All Sessions
                  </Button>
                  {deleteAllSessionsDisabledReason ? (
                    <Alert className="settings-inline-error" role="alert">
                      {deleteAllSessionsDisabledReason}
                    </Alert>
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
                  <Button
                    type="button"
                    className="button button-danger"
                    data-testid="settings-reset-all-site-data"
                    disabled={backupBusy || Boolean(resetAllDisabledReason)}
                    title={resetAllDisabledReason ?? undefined}
                    onClick={onRequestResetAllSiteData}
                  >
                    Reset All Site Data
                  </Button>
                  {resetAllDisabledReason ? (
                    <Alert className="settings-inline-error" role="alert">
                      {resetAllDisabledReason}
                    </Alert>
                  ) : null}
                  <p className="settings-note">
                    Google Drive cloud backups are not deleted.
                  </p>
                </div>
              </details>
            </div>
          </section>
        </SettingsGroup>

        <SettingsGroup id="about">
          <AboutInfo headingId="settings-about-title" />
        </SettingsGroup>
      </div>
  )

  return (
      <div className="dialog-content settings-content">
        <header className="settings-header">
          <div>
            <h2 id="settings-title">Settings</h2>
          </div>
          <Input
            ref={searchRef}
            type="search"
            className="settings-search"
            aria-label="Search settings"
            placeholder="Search"
            value={query}
            onChange={event => commitQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape' && query) {
                event.preventDefault()
                setQuery('')
                setMatches([])
              } else if (event.key === 'Enter' && firstMatch) {
                event.preventDefault()
                if (firstMatch.inlineRow) {
                  firstMatch.inlineRow.querySelector<HTMLElement>('input, button, select')?.focus()
                } else {
                  navigate(firstMatch.category, firstMatch.target)
                }
              }
            }}
          />
          <Button
            type="button"
            className="icon-button settings-close"
            aria-label="Close settings"
            title="Close settings"
            disabled={closeLocked}
            onClick={onClose}
          >
            <CloseIcon size={16} />
          </Button>
        </header>

        <p id="settings-description" className="sr-only">
          Configure CubeLab preferences.
        </p>

        <div className="settings-layout">
          <nav className="settings-navigation" aria-label="Settings categories">
            {CATEGORIES.map(([id, label]) => {
              const Icon = CATEGORY_ICONS[id]
              return (
                <Button
                  key={id}
                  type="button"
                  className="settings-nav-button"
                  data-testid={`settings-category-${id}`}
                  aria-current={!searching && category === id ? 'location' : undefined}
                  onClick={() => navigate(id)}
                >
                  <Icon size={18} />
                  {label}
                </Button>
              )
            })}
          </nav>
          <div
            className="settings-body"
            ref={bodyRef}
            onScroll={trackScroll}
            onKeyDown={event => {
              if (searching && event.key === 'Escape' && !event.defaultPrevented) {
                event.preventDefault()
                setQuery('')
                setMatches([])
                searchRef.current?.focus()
              }
            }}
          >
            {searching && (
              <h3 className="settings-page-title" role="status">
                {matches.length ? `${matches.length} ${matches.length === 1 ? 'result' : 'results'}` : 'No matching settings'}
              </h3>
            )}
            {searching && exactGroup && jumpResults}
            {preferences}
            {searching && !exactGroup && jumpResults}
          </div>
        </div>

        <footer className="settings-footer">
          <Button
            type="button"
            className="button button-secondary"
            disabled={closeLocked}
            onClick={onClose}
            data-testid="settings-done"
          >
            Done
          </Button>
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
        <Checkbox
          aria-label={`Show custom ao${average.size}`}
          data-testid={`custom-average-visible-${index}`}
          checked={average.visible}
          onCheckedChange={next =>
            onVisibleChange(average.id, next)
          }
        />
        <span>ao</span>
      </label>
      <Input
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
      <Button
        type="button"
        className="text-button danger-text"
        aria-label={`Remove custom ao${average.size}`}
        data-testid={`remove-custom-average-${index}`}
        onClick={() => onRemove(average.id)}
      >
        Remove
      </Button>
      {error ? (
        <Alert className="settings-error" role="alert">
          {error}
        </Alert>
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
        <h4 className="settings-subheading" id="settings-training-title">Practice preferences</h4>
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
          <Checkbox switchStyle
            checked={showUpcomingCase}
            aria-label="Show upcoming case"
            data-testid="settings-training-upcoming-case"
            onCheckedChange={next => {
              if (onShowUpcomingCaseChange(next)) setError('')
              else setError('Could not save the display preference.')
            }}
          />
        </div>
      ) : null}

      <label className="settings-field">
        <span className="settings-field-label">Inactivity timeout (minutes)</span>
        <Input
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
        <Input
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

      <h4 className="settings-subheading">Advanced statistics and recalibration</h4>
      <label className="settings-field">
        <span className="settings-field-label">Rolling average trim per side (%)</span>
        <Input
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

      <Table className="training-renewal-table">
        <caption>Recognition recalibration thresholds</caption>
        <thead><tr><th scope="col">Renew after</th><th scope="col">OLL</th><th scope="col">PLL</th></tr></thead>
        <tbody>{([{ key: 'renewalDays', label: 'Days' }, { key: 'renewalAttempts', label: 'Attempts' }] as const).map(({ key, label }) => (
          <tr key={key}><th scope="row">{label}</th>{(['oll', 'pll'] as const).map(setId => (
            <td key={setId}><Input type="number" min={1} aria-label={`${setId.toUpperCase()} recalibration after ${label.toLowerCase()}`} value={renewals[setId][key]}
              onChange={event => changeRenewals({ ...renewals, [setId]: { ...renewals[setId], [key]: Number(event.target.value) } })}/></td>
          ))}</tr>
        ))}</tbody>
      </Table>

      <p className="settings-note">
        Training history is included in complete CubeLab backups. Recalibration is available from the Training workspace.
      </p>
      {error ? <Alert className="settings-inline-error" role="alert">{error}</Alert> : null}
    </section>
  )
}
