import type {
  AppearanceColors,
  CubeColors,
  CustomAverageSetting,
  PersonalBestChoice,
  Settings,
  StatMetricVisibility,
  StatTargetsMs,
  StatVisibility,
  TimerLayout,
} from '../types'
import { createDefaultAnalyticsSettings, parseAnalyticsSettings } from './analyticsSettings'
import { DEFAULT_AVERAGE_TRIMMING, isAverageTrimRule } from './averageTrimming'
import { parseBlindSetup } from './blind/setup'
import {
  BUILT_IN_STAT_DEFINITIONS,
  MAX_CUSTOM_AVERAGES,
  isValidCustomAverageSize,
} from './statDefinitions'
import { parsePracticeGoals } from './practiceGoal'
import { DEFAULT_MULTIPLAYER_START_KEYS, parseMultiplayerStartKeys } from './multiplayer/keyboard'
import { isUiLanguage } from './i18n/languages'
import {
  isValidStatTargetKey,
  MAX_STAT_TARGET_MS,
  MIN_STAT_TARGET_MS,
} from './statTargets'

/** Any saved settings object: this version's, an older version's, or a damaged one. */
type SavedSettings = Record<string, unknown>

interface SettingDefinition<T> {
  default: T
  /**
   * Reads the setting from `value`, or from an older field in `saved` when this
   * one is absent. Must return a usable value for any input.
   */
  parse: (value: unknown, saved: SavedSettings) => T
}

type SettingDefinitions = { [K in keyof Settings]: SettingDefinition<Settings[K]> }

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** An on/off setting. `older` reads the value an earlier version stored elsewhere. */
function toggle(
  fallback: boolean,
  older: (saved: SavedSettings) => boolean = () => fallback,
): SettingDefinition<boolean> {
  return {
    default: fallback,
    parse: (value, saved) => (typeof value === 'boolean' ? value : older(saved)),
  }
}

/** One of a fixed list of values. `older` stands in when a saved record has no usable value. */
function choice<T extends string>(fallback: T, options: readonly T[], older: T = fallback): SettingDefinition<T> {
  return {
    default: fallback,
    parse: (value) => options.find((option) => option === value) ?? older,
  }
}

/** A number inside an inclusive range. */
function numberBetween(fallback: number, min: number, max: number): SettingDefinition<number> {
  return {
    default: fallback,
    parse: (value) =>
      typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
        ? value
        : fallback,
  }
}

/** The rows of a saved record that does not say. New installs start with more. */
const EARLIER_STAT_VISIBILITY: StatVisibility = {
  single: true,
  mo3: true,
  ao5: true,
  ao12: true,
  ao25: false,
  ao100: false,
  ao200: false,
  ao500: false,
  ao1000: false,
  ao5000: false,
  ao10000: false,
}

const DEFAULT_STAT_VISIBILITY: StatVisibility = {
  ...EARLIER_STAT_VISIBILITY,
  ao25: true,
  ao100: true,
  ao1000: true,
  ao5000: true,
}

/** The columns of a saved record that does not say. New installs start with all. */
const EARLIER_STAT_METRIC_VISIBILITY: StatMetricVisibility = {
  current: true,
  best: true,
  target: false,
  bpa: false,
  wpa: false,
}

const DEFAULT_STAT_METRIC_VISIBILITY: StatMetricVisibility = {
  current: true,
  best: true,
  target: true,
  bpa: true,
  wpa: true,
}

function readTimerLayout(value: Record<string, unknown>): TimerLayout {
  if (
    value.timerLayout === 'separate' ||
    value.timerLayout === 'merged' ||
    value.timerLayout === 'cstimer'
  ) {
    return value.timerLayout
  }
  return value.mergedWorkspace === true ? 'merged' : 'separate'
}

function parseStatVisibility(value: unknown): StatVisibility {
  const visibility: StatVisibility = { ...EARLIER_STAT_VISIBILITY }
  if (!isRecord(value)) return visibility

  for (const { key } of BUILT_IN_STAT_DEFINITIONS) {
    if (typeof value[key] === 'boolean') visibility[key] = value[key]
  }
  return visibility
}

function parseStatMetricVisibility(value: unknown): StatMetricVisibility {
  const fallback = EARLIER_STAT_METRIC_VISIBILITY
  if (!isRecord(value)) return { ...fallback }
  return {
    current:
      typeof value.current === 'boolean' ? value.current : fallback.current,
    best: typeof value.best === 'boolean' ? value.best : fallback.best,
    target: typeof value.target === 'boolean' ? value.target : fallback.target,
    bpa: typeof value.bpa === 'boolean' ? value.bpa : fallback.bpa,
    wpa: typeof value.wpa === 'boolean' ? value.wpa : fallback.wpa,
  }
}

function parseCustomAverages(value: unknown): CustomAverageSetting[] {
  if (!Array.isArray(value)) return []

  const averages: CustomAverageSetting[] = []
  const usedIds = new Set<string>()
  const usedSizes = new Set<number>()

  for (const candidate of value) {
    if (averages.length >= MAX_CUSTOM_AVERAGES) break
    if (!isRecord(candidate)) continue
    if (typeof candidate.id !== 'string' || candidate.id.length === 0) continue
    if (usedIds.has(candidate.id)) continue
    if (
      typeof candidate.size !== 'number' ||
      !isValidCustomAverageSize(candidate.size) ||
      usedSizes.has(candidate.size)
    ) {
      continue
    }

    averages.push({
      id: candidate.id,
      size: candidate.size,
      visible:
        typeof candidate.visible === 'boolean' ? candidate.visible : true,
    })
    usedIds.add(candidate.id)
    usedSizes.add(candidate.size)
  }

  return averages
}

function parseStatTargets(value: unknown): StatTargetsMs {
  if (!isRecord(value)) return {}
  const targets: StatTargetsMs = {}
  for (const [event, entries] of Object.entries(value)) {
    if (typeof event !== 'string' || event.length === 0 || !isRecord(entries)) {
      continue
    }
    const eventTargets: Record<string, number> = {}
    for (const [key, target] of Object.entries(entries)) {
      if (
        !isValidStatTargetKey(key) ||
        typeof target !== 'number' ||
        !Number.isFinite(target) ||
        target < MIN_STAT_TARGET_MS ||
        target > MAX_STAT_TARGET_MS
      ) {
        continue
      }
      eventTargets[key] = Math.round(target / 10) * 10
    }
    if (Object.keys(eventTargets).length > 0) targets[event] = eventTargets
  }
  return targets
}

function parseColor(color: unknown): string | null {
  return typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color)
    ? color.toLocaleLowerCase()
    : null
}

function parseAppearance(value: unknown): AppearanceColors {
  const colors = isRecord(value) ? value : {}
  return {
    accent: parseColor(colors.accent),
    background: parseColor(colors.background),
    timerBackground: parseColor(colors.timerBackground),
    timerText: parseColor(colors.timerText),
  }
}

function parseCubeColors(value: unknown): CubeColors {
  const colors = isRecord(value) ? value : {}
  return {
    U: parseColor(colors.U),
    D: parseColor(colors.D),
    F: parseColor(colors.F),
    B: parseColor(colors.B),
    R: parseColor(colors.R),
    L: parseColor(colors.L),
  }
}

function parsePersonalBestChoice(value: unknown): PersonalBestChoice {
  const saved = isRecord(value) ? value : {}
  return {
    enabled: saved.enabled !== false,
    single: saved.single !== false,
    ao5: saved.ao5 !== false,
    ao12: saved.ao12 !== false,
  }
}

/**
 * Every saved setting: its default and how it is read back. The defaults, the
 * list of keys, the parser and the backup check all come from this table, so a
 * new setting needs its type in `Settings` and one line here. Changing what is
 * saved still needs a new settings version and a frozen fixture (AGENTS.md).
 */
const SETTING_DEFINITIONS: SettingDefinitions = {
  inspectionEnabled: toggle(true),
  inspectionCountDirection: choice('down', ['down', 'up']),
  fullscreenTimer: toggle(true),
  csTimerInspectionColors: toggle(false),
  csTimerInspectionCues: toggle(false),
  // v15–22 had a single switch. Preserve its value independently for both bars.
  showHoldProgressBar: toggle(true, (saved) => saved.showTimerProgressBars !== false),
  showInspectionProgressBar: toggle(true, (saved) => saved.showTimerProgressBars !== false),
  timerFont: choice('cubelab', ['cubelab', 'segmented', 'sans', 'serif']),
  // v1–23 showed it only in the csTimer layout. Absent means on in every layout.
  showSolveDelta: toggle(true),
  // v1–24 hid the readout below the timer with the Statistics ao5/ao12 rows.
  // Absent switches inherit those rows so nobody's Timer view changes.
  showTimerAo5: toggle(true, (saved) => parseStatVisibility(saved.statVisibility).ao5),
  showTimerAo12: toggle(true, (saved) => parseStatVisibility(saved.statVisibility).ao12),
  // v1–28 stacked them only in the csTimer layout. Absent means stacked everywhere.
  timerAverageStyle: choice('stacked', ['stacked', 'inline']),
  // v1–29 always showed the footer.
  showTimerFooter: toggle(true),
  // v1–40 had no choice. Absent keeps tool panels apart.
  toolPanelOverlap: toggle(false),
  useMilliseconds: toggle(false),
  timerInputMode: choice('keyboard', ['keyboard', 'mouse', 'both']),
  // v1–25 always added solves with the timer.
  solveEntryMode: choice('timer', ['timer', 'typing']),
  // v1–39 always used English.
  uiLanguage: {
    default: 'system',
    parse: (value) => typeof value === 'string' && isUiLanguage(value) ? value : 'system',
  },
  // v1–27 always showed the running time; v28 adds none.
  timerUpdateMode: choice('live', ['live', 'tenths', 'seconds', 'none']),
  holdDurationMs: numberBetween(300, 0, 10000),
  stopWithAnyKey: toggle(false),
  // v1–30 did not open a floating comment modal when typing on the Timer page.
  timerTypeToComment: toggle(false),
  // Not used since the Add Comment tool replaced Confirm Time's box. It stays so the record and backups keep their format.
  showConfirmTimeComment: toggle(true),
  // v1–33 had no shortcuts. Absent means on, as nothing else used these keys.
  keyboardShortcuts: toggle(true),
  // v1–33 never spoke during inspection.
  inspectionVoice: toggle(false),
  // v1–33 used the session or global inspection choice for every event.
  skipBlindInspection: toggle(false),
  // Not used since these controls became the only ones. It stays so the record and backups keep their format.
  experimentalUiComponents: toggle(false),
  // v1–43 had no toggle. Off restores replace-only and hides backup merging.
  experimentalBackupMerge: toggle(false),
  showTimerDecimalSmall: toggle(false),
  hideEvenTimerSeconds: toggle(false),
  uiZoomPercent: numberBetween(100, 70, 150),
  timerLayout: { default: 'separate', parse: (_value, saved) => readTimerLayout(saved) },
  logoSessionSingle: toggle(true),
  logoSinglePB: toggle(true),
  logoSessionAverage: toggle(true),
  logoAveragePB: toggle(true),
  logoScrambleCopied: toggle(true),
  statsPanelHeightPercent: numberBetween(36, 5, 95),
  scrambleAlignment: choice('center', ['left', 'center', 'right']),
  scrambleLimitHeight: toggle(false),
  scrambleAction: choice('copy', ['none', 'copy', 'next']),
  alertChannel: choice('off', ['off', 'visual', 'sound', 'sound-visual', 'haptic', 'sound-haptic']),
  alertVolume: {
    default: 70,
    parse: (value, saved) => Math.round(numberBetween(70, 50, 150).parse(value, saved)),
  },
  // Earlier versions had one warning setting with the value 8s or 12s.
  inspectionWarning8s: toggle(false, (saved) => saved.inspectionWarning === '8s'),
  inspectionWarning12s: toggle(false, (saved) => saved.inspectionWarning === '12s'),
  inspectionWarningVisualScope: choice('timer', ['timer', 'screen']),
  accentColor: choice('green', ['green', 'blue', 'violet', 'amber']),
  theme: choice('light', ['light', 'dark', 'system']),
  appearance: { default: parseAppearance(null), parse: parseAppearance },
  // v1–34 always drew the standard colors.
  cubeColors: { default: parseCubeColors(null), parse: parseCubeColors },
  // v1–35 had no blindfolded tools. Absent means they ask first.
  blind: { default: null, parse: parseBlindSetup },
  // v1–38 always offered the trainer from the Training Hub. Absent keeps it on.
  // New installs start off until the person turns it on.
  blindTraining: {
    default: false,
    parse: (value, saved) => (typeof value === 'boolean' ? value : !('blindTraining' in saved)),
  },
  averageTrimBetter: {
    default: DEFAULT_AVERAGE_TRIMMING.better,
    parse: (value) => (isAverageTrimRule(value) ? value : DEFAULT_AVERAGE_TRIMMING.better),
  },
  averageTrimWorse: {
    default: DEFAULT_AVERAGE_TRIMMING.worse,
    parse: (value) =>
      value === 'auto' || isAverageTrimRule(value) ? value : DEFAULT_AVERAGE_TRIMMING.worse,
  },
  showSessionSolveProgress: toggle(true),
  // This and the Statistics and Solves panel choices below start differently in new
  // installs since 2026-12-30. Absent keeps what earlier versions showed.
  showSessionTotalTime: toggle(true, () => false),
  statVisibility: { default: DEFAULT_STAT_VISIBILITY, parse: parseStatVisibility },
  customAverages: { default: [], parse: parseCustomAverages },
  csTimerStats: toggle(true, () => false),
  // v1–26 had only the detailed list and the csTimer table.
  solvesView: choice('averages', ['list', 'averages', 'pace'], 'list'),
  csTimerSolves: toggle(false),
  csTimerSolveMenu: toggle(false),
  solvesAo5: toggle(true),
  solvesAo12: toggle(true),
  statMetricVisibility: { default: DEFAULT_STAT_METRIC_VISIBILITY, parse: parseStatMetricVisibility },
  statTargetsMs: { default: {}, parse: parseStatTargets },
  statPrecision: choice('centiseconds', ['centiseconds', 'tenths']),
  timeTrendScale: choice('full', ['auto', 'full']),
  timeTrendCutoff: choice('balanced', ['gentle', 'balanced', 'strong']),
  analytics: { default: createDefaultAnalyticsSettings(), parse: parseAnalyticsSettings },
  // v37–41 had a single goal in `practiceGoal`.
  practiceGoals: { default: [], parse: (value, saved) => parsePracticeGoals(value, saved.practiceGoal) },
  // pbCard is not used since Share took the place of its message. It stays so the record and backups keep their format.
  pbCard: { default: parsePersonalBestChoice(null), parse: parsePersonalBestChoice },
  pbCelebration: { default: parsePersonalBestChoice(null), parse: parsePersonalBestChoice },
  // v1–42 had no local multiplayer start-key pair. Absent defaults to Left Ctrl and Right Ctrl.
  multiplayerStartKeys: {
    default: { ...DEFAULT_MULTIPLAYER_START_KEYS },
    parse: parseMultiplayerStartKeys,
  },
}

/** Every persisted settings field. Cross-tab adoption compares these one by one. */
export const SETTINGS_FIELD_KEYS = Object.keys(SETTING_DEFINITIONS) as (keyof Settings)[]

function definitionOf<K extends keyof Settings>(key: K): SettingDefinition<Settings[K]> {
  return SETTING_DEFINITIONS[key]
}

function buildSettings(read: <K extends keyof Settings>(key: K) => Settings[K]): Settings {
  return Object.fromEntries(SETTINGS_FIELD_KEYS.map((key) => [key, read(key)])) as unknown as Settings
}

export const DEFAULT_SETTINGS: Settings = buildSettings((key) => definitionOf(key).default)

/** A separate copy of the defaults, so a caller can change nested values. */
export function cloneDefaultSettings(): Settings {
  return structuredClone(DEFAULT_SETTINGS)
}

/** Reads one setting from a saved settings object of any version. */
export function parseSetting<K extends keyof Settings>(key: K, saved: SavedSettings): Settings[K] {
  return definitionOf(key).parse(saved[key], saved)
}

/** Reads saved settings of any version, or null when they are not settings at all. */
export function parseSettingsData(value: unknown): Settings | null {
  if (!isRecord(value) || typeof value.inspectionEnabled !== 'boolean') return null
  return buildSettings((key) => parseSetting(key, value))
}
