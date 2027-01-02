/** The official puzzles CubeLab ships with. */
export type WcaEvent =
  | '333'
  | '222'
  | '444'
  | '333oh'
  | '555'
  | '666'
  | '777'
  | 'pyram'
  | 'skewb'
  | 'sq1'
  | 'clock'
  | 'minx'
  | 'fto'
  | '333bf'
  | '333fm'
  | '444bf'
  | '555bf'
  | '333mbf'

export type BuiltInPuzzleEvent = WcaEvent | import('./lib/events').PracticeEvent
  /** Catch-all for unsupported puzzle types. It has no scramble generator. */
  | 'misc'

/**
 * A puzzle event ID. Built-in events are the literal union above; custom
 * events use a stable `custom:` ID. The `string & {}` form keeps literal
 * autocomplete while allowing persisted custom IDs.
 */
export type PuzzleEvent = BuiltInPuzzleEvent | (string & {})

/** A WCA penalty. Penalties are mutually exclusive. */
export type Penalty = 'none' | '+2' | 'dnf'

/** A penalty applied automatically for exceeding the WCA inspection limit. */
export type InspectionPenalty = '+2' | 'dnf'

export interface FieldUpdate {
  updatedAt: number
  editorId: string
}

/**
 * How a csTimer scramble type was obtained. `default` means valid session
 * metadata omitted `opt.scrType`, so csTimer itself used `333`. `explicit`
 * means the source supplied a string (including an unsupported or empty one).
 * `unavailable` means the metadata was missing or malformed and no default was
 * applied.
 */
export type CsTimerScrTypeSource = 'explicit' | 'default' | 'unavailable'

/** Provenance retained for solves created by the additive csTimer import. */
export interface CsTimerSolveSource {
  provider: 'cstimer'
  /**
   * Original csTimer `opt.scrType`, or `333` when a valid session omitted it.
   * Empty when no usable source identifier was available.
   */
  scrType: string
  /**
   * Optional for imports made before this provenance was recorded. Older
   * records remain valid and are never reinterpreted as an explicit default.
   */
  scrTypeSource?: CsTimerScrTypeSource
  sessionNumber: number
  solveIndex: number
}

/**
 * A user-created event that records solves without an official scramble
 * generator or 3D visualization.
 */
export interface CustomEventDefinition {
  /** Stable `custom:` ID. csTimer-created events derive it from the type. */
  id: string
  name: string
  /** Optional text shown instead of a generated scramble. Empty means default. */
  placeholder: string
  createdAt: number
  updatedAt: number
  /** Field-level edit metadata used during synchronization. */
  fieldUpdates?: Partial<{
    name: FieldUpdate
    placeholder: FieldUpdate
  }>
  /** Original source identifiers. Repeated imports reuse the same definition. */
  source?: {
    provider: 'cstimer'
    identifiers: string[]
  }
}

export type CompetitionFormatType = 'ao' | 'mo' | 'bo'
export type CompetitionFormatSize = 3 | 5 | 12 | 50

/** An immutable WCA-style round format for a competition session. */
export interface CompetitionFormat {
  type: CompetitionFormatType
  size: CompetitionFormatSize
}

export type CompetitionFormatId = 'ao5' | 'ao12' | 'ao50' | 'mo3' | 'bo3'

/**
 * A single completed solve.
 *
 * `rawMs` is the reading before penalties, in milliseconds; timer recordings
 * are floored to whole milliseconds. Statistics apply their own recorded-result
 * precision. `createdAt` is wall-clock metadata for display and legacy sync
 * fallbacks; it never determines elapsed solve duration.
 */
export interface Solve {
  id: string
  event: PuzzleEvent
  rawMs: number
  penalty: Penalty
  /**
   * Set when a `+2` or `dnf` was applied automatically from inspecting past the
   * 15 s / 17 s WCA limits. Permanently locks the solve's penalty.
   */
  inspectionPenalty?: InspectionPenalty
  scramble: string
  comment: string
  createdAt: number
  /**
   * Wall-clock edit timestamp used for sync conflict comparison and legacy
   * recovery fallbacks. It never determines elapsed solve duration.
   */
  updatedAt?: number
  /**
   * Per-field modification metadata used to resolve independent edits during sync.
   * Fields without metadata fall back to createdAt/updatedAt conservatively.
   */
  fieldUpdates?: Partial<{
    rawMs: FieldUpdate
    penalty: FieldUpdate
    scramble: FieldUpdate
    comment: FieldUpdate
    tags: FieldUpdate
    /** Present when a solve was deliberately reclassified between events. */
    event: FieldUpdate
  }>
  /** Retained csTimer import provenance for safe reclassification. */
  importSource?: CsTimerSolveSource
  /** Competition round membership. Rounds are derived, never stored separately. */
  roundId?: string
  /** Zero-based attempt position within the round, 0..999. */
  roundIndex?: number
  /**
   * Only in a phased session: the time at which each phase ended, counted from
   * the start of the solve. The last phase ends at `rawMs` and has no entry.
   */
  phaseSplitsMs?: number[]
  /** The user's own labels, such as "lockup". Missing when there are none. */
  tags?: string[]
}

/** `none` hides the running time and shows "Solve" instead. */
export type TimerAverageStyle = 'stacked' | 'inline'
export type TimerUpdateMode = 'live' | 'tenths' | 'seconds' | 'none'
export type ScrambleAlignment = 'left' | 'center' | 'right'
export type ScrambleAction = 'none' | 'copy' | 'next'
export type AlertChannel = 'off' | 'visual' | 'sound' | 'sound-visual' | 'haptic' | 'sound-haptic'
export type InspectionCountDirection = 'down' | 'up'
export type InspectionWarningVisualScope = 'timer' | 'screen'
export type AccentColor = 'green' | 'blue' | 'violet' | 'amber'
export type ThemePreference = 'light' | 'dark' | 'system'

/** Optional device-synchronized custom colors. `null` uses the themed default. */
export interface AppearanceColors {
  /** Custom accent hex color. */
  accent: string | null
  /** Page/background hex color. */
  background: string | null
  /** Timer surface hex color. */
  timerBackground: string | null
  /** Timer digits hex color. */
  timerText: string | null
}
/** Sticker colors by cube face. `null` uses the standard color. */
export type CubeColors = Record<'U' | 'D' | 'F' | 'B' | 'R' | 'L', string | null>
/** How the person letters and holds a cube when solving blindfolded. */
export interface BlindSetup {
  /** The colors on top and in front, named by their usual face: U is white and F is green. */
  top: import('./lib/cubeNet').CubeFace
  front: import('./lib/cubeNet').CubeFace
  /** 24 different letters for each piece type, in Speffz order (`src/lib/blind/cube.ts`). */
  letters: Record<import('./lib/blind/cube').BlindPiece, string>
  /** The spot each piece type is solved from, 0–23 in the same order. */
  buffers: Record<import('./lib/blind/cube').BlindPiece, number>
  /** Two edges left swapped in the memo of an odd scramble, such as `UF-UR`. */
  edgeSwap: (typeof import('./lib/blind/setup').EDGE_SWAPS)[number] | null
  /** The person's own word for a pair of letters, by the pair. */
  words: Record<string, string>
}
export type AverageTrimRule = '0' | '1' | 'p1' | 'p5' | 'p10' | 'p20' | 'median'
export interface AverageTrimming {
  better: AverageTrimRule
  worse: AverageTrimRule | 'auto'
}

export type StatPrecision = 'centiseconds' | 'tenths'
/** Time Trend; Full range ignores the Auto cutoff. */
export type TimeTrendScale = 'auto' | 'full'
/** Robust upper-fence preset for the Time Trend Auto Y scale. */
export type TimeTrendCutoff = 'gentle' | 'balanced' | 'strong'
export type StatKey =
  | 'single'
  | 'mo3'
  | 'ao5'
  | 'ao12'
  | 'ao25'
  | 'ao100'
  | 'ao200'
  | 'ao500'
  | 'ao1000'
  | 'ao5000'
  | 'ao10000'

export interface StatVisibility {
  single: boolean
  mo3: boolean
  ao5: boolean
  ao12: boolean
  ao25: boolean
  ao100: boolean
  ao200: boolean
  ao500: boolean
  ao1000: boolean
  ao5000: boolean
  ao10000: boolean
}

/**
 * Independent metric visibility inside every visible statistics row. Current
 * and Best are the primary values; the remaining metrics are optional.
 */
export interface StatMetricVisibility {
  current: boolean
  best: boolean
  target: boolean
  bpa: boolean
  wpa: boolean
}

export interface CustomAverageSetting {
  id: string
  size: number
  visible: boolean
}

/**
 * Legacy per-event goal times keyed by stat identity. CubeLab no longer exposes
 * editable goals; the validated field remains accepted so existing settings and
 * backups round-trip without data loss.
 */
export type StatTargetsMs = Partial<Record<PuzzleEvent, Record<string, number>>>

/**
 * User preferences. Settings are local first and are intentionally small in
 * scope: they control presentation, timer interaction, and training-average trimming.
 */
export type AnalyticsSectionId =
  | 'overview'
  | 'progression'
  | 'averages'
  | 'personalBests'
  | 'distribution'
  | 'consistency'
  | 'subX'
  | 'sessions'
  | 'activity'
  | 'advanced'
  | 'breakdown'

export interface AnalyticsSectionSetting {
  id: AnalyticsSectionId
  visible: boolean
  /** Wider chart/card spans both dashboard columns on desktop. */
  wide: boolean
}

export interface AnalyticsSettings {
  /** Persisted dashboard order, visibility and width. */
  sections: AnalyticsSectionSetting[]
  /** Sub-X target in milliseconds, configured per puzzle event. */
  subXTargetsMs: Partial<Record<PuzzleEvent, number>>
}

/** Timer workspace arrangement. Separate panels is the original layout. */
export type TimerLayout = 'separate' | 'merged' | 'cstimer'

export type SolveEntryMode = 'timer' | 'typing'

/** CubeLab's own Solves panels. `csTimerSolves` replaces any of them. */
export type SolvesView = 'list' | 'averages' | 'pace'

/** What a feature does after a new personal best. The kinds are kept while it is off. */
export interface PersonalBestChoice {
  enabled: boolean
  single: boolean
  ao5: boolean
  ao12: boolean
}

export interface Settings {
  inspectionEnabled: boolean
  inspectionCountDirection: InspectionCountDirection
  fullscreenTimer: boolean
  csTimerInspectionColors: boolean
  csTimerInspectionCues: boolean
  showHoldProgressBar: boolean
  showInspectionProgressBar: boolean
  timerFont: 'cubelab' | 'segmented' | 'sans' | 'serif'
  /** Show the signed difference from the previous solve beside an idle Timer result. */
  showSolveDelta: boolean
  /** Show the latest ao5 below the timer, with a dash until there are five solves. */
  showTimerAo5: boolean
  /** Show the latest ao12 below the timer, with a dash until there are twelve solves. */
  showTimerAo12: boolean
  /** How they are drawn in every layout: csTimer's two large rows, or one small line. */
  timerAverageStyle: TimerAverageStyle
  /** Show the version below the timer. Off gives the timer that space. */
  showTimerFooter: boolean
  /** Let open tool panels cover each other on the Timer page. Off keeps them apart. */
  toolPanelOverlap: boolean
  useMilliseconds: boolean
  timerInputMode: 'keyboard' | 'mouse' | 'both'
  /**
   * How the Timer view adds solves: the timer, or a text box that records a
   * typed time on Enter. Training always uses the timer.
   */
  solveEntryMode: SolveEntryMode
  /** Interface language. `system` follows the browser. */
  uiLanguage: string
  timerUpdateMode: TimerUpdateMode
  holdDurationMs: number
  stopWithAnyKey: boolean
  /** Typing on an idle Timer page opens a floating comment modal for the latest solve. */
  timerTypeToComment: boolean
  /** Keys that change the last solve and the scramble while the timer is stopped. */
  keyboardShortcuts: boolean
  /** Say "eight seconds" and "twelve seconds" during inspection. */
  inspectionVoice: boolean
  /** Start blindfolded events without inspection, whatever their session says. */
  skipBlindInspection: boolean
  /** Not used. It hid the comment box of Confirm Time, which the Add Comment tool replaced. */
  showConfirmTimeComment: boolean
  /** Not used. It chose the shadcn/ui controls, which are now the only ones. */
  experimentalUiComponents: boolean
  /** Opt into backup merging for local files and automatic merging on overlapping Google Drive restores. */
  experimentalBackupMerge: boolean
  showTimerDecimalSmall: boolean
  /** Mask the whole-second digits while the running second is even. */
  hideEvenTimerSeconds: boolean
  uiZoomPercent: number
  /**
   * Timer workspace arrangement. `merged` shares one frame. `cstimer` puts the
   * clock behind the panels and replaces the Timer header with a button square.
   */
  timerLayout: TimerLayout
  logoSessionSingle: boolean
  logoSinglePB: boolean
  logoSessionAverage: boolean
  logoAveragePB: boolean
  logoScrambleCopied: boolean
  statsPanelHeightPercent: number
  scrambleAlignment: ScrambleAlignment
  scrambleLimitHeight: boolean
  scrambleAction: ScrambleAction
  alertChannel: AlertChannel
  alertVolume: number
  inspectionWarning8s: boolean
  inspectionWarning12s: boolean
  inspectionWarningVisualScope: InspectionWarningVisualScope
  theme: ThemePreference
  accentColor: AccentColor
  /** Custom colors layered over the selected theme and accent preset. */
  appearance: AppearanceColors
  /** Sticker colors in Draw Scramble. */
  cubeColors: CubeColors
  /** Lettering, buffers and words for blindfolded solving. `null` until chosen. */
  blind: BlindSetup | null
  /** Show the Blindfolded tab for letter-pair, memo and timed-solve practice. */
  blindTraining: boolean
  statVisibility: StatVisibility
  customAverages: CustomAverageSetting[]
  /** Independent Current/Best/Target/BPA/WPA visibility for statistics rows. */
  csTimerStats: boolean
  /** Desktop Solves panel: detailed rows, one-line averages, or pace against the session mean. */
  solvesView: SolvesView
  csTimerSolves: boolean
  csTimerSolveMenu: boolean
  solvesAo5: boolean
  solvesAo12: boolean
  statMetricVisibility: StatMetricVisibility
  /** Legacy per-event goal times retained for backup and sync compatibility. */
  statTargetsMs: StatTargetsMs
  statPrecision: StatPrecision
  /** Time Trend Y scale: Auto compresses extreme singles, Full range shows all. */
  timeTrendScale: TimeTrendScale
  /** Robust upper-fence preset used when Time Trend is Auto. */
  timeTrendCutoff: TimeTrendCutoff
  averageTrimBetter: AverageTrimRule
  averageTrimWorse: AverageTrimRule | 'auto'
  /** Show completed / total solves for the active session. */
  showSessionSolveProgress: boolean
  /** Show the sum of completed solve times for the active session. */
  showSessionTotalTime: boolean
  /** Analytics page layout and per-puzzle Sub-X targets. */
  analytics: AnalyticsSettings
  /** The practice goals in the order they were added. */
  practiceGoals: import('./lib/practiceGoal').PracticeGoal[]
  /** Not used. It chose the bests for a message with the PB card, which the celebration's Share replaced. */
  pbCard: PersonalBestChoice
  /** Which bests get the celebration and the label with Share. */
  pbCelebration: PersonalBestChoice
  /** Physical KeyboardEvent.code bindings for Player 1 (left) and Player 2 (right) in Local match. */
  multiplayerStartKeys: import('./lib/multiplayer/types').MultiplayerStartKeys
}

/**
/**
 * Session-local overrides for inspection, scramble presentation, and timer behavior.
 * Global appearance, accent, alert volume, stats display, sync, and text scaling
 * remain application-wide and are not duplicated here.
 */
export interface SessionPreferences {
  inspectionEnabled?: boolean
  inspectionCountDirection?: InspectionCountDirection
  inspectionWarning8s?: boolean
  inspectionWarning12s?: boolean
  inspectionWarningVisualScope?: InspectionWarningVisualScope
  scrambleAlignment?: ScrambleAlignment
  scrambleLimitHeight?: boolean
  scrambleAction?: ScrambleAction
  timerUpdateMode?: TimerUpdateMode
  holdDurationMs?: number
  stopWithAnyKey?: boolean
  showTimerDecimalSmall?: boolean
}

export type SessionPreferenceKey = keyof SessionPreferences

/**
 * Per-field session metadata. Fields without an entry fall back to the
 * session's `updatedAt` at merge time; older records stay untouched rather
 * than receiving fabricated historical timestamps.
 */
export interface SessionFieldUpdates {
  name?: FieldUpdate
  event?: FieldUpdate
  inspectionEnabled?: FieldUpdate
  preferences?: Partial<Record<SessionPreferenceKey, FieldUpdate>>
}

/**
 * Durable ownership of solves moved by a partial session split. Unlike a
 * whole-session redirect, the source session remains, so synchronization needs
 * the exact solve IDs that now belong to the destination. Records are retained
 * so a stale device cannot put the same solve back into the source.
 */
export interface SessionTransfer {
  id: string
  fromSessionId: string
  toSessionId: string
  solveIds: string[]
  transferredAt: number
  byDeviceId: string
}

/**
 * Persisted user-defined session ordering. IDs are session identities, never
 * positions, so additions and deletions cannot shift unrelated sessions.
 * `updatedAt`/`editorId` give synchronization a deterministic last-writer-wins
 * decision; sessions missing from `ids` are appended deterministically without
 * being dropped.
 */
export interface SessionOrdering {
  ids: string[]
  updatedAt: number
  editorId: string
}

/**
 * A named local session. Solves are stored newest-first inside the session.
 * Timestamps are wall-clock metadata only; solve duration always comes from
 * the monotonic timer.
 */
export type SessionKind = 'practice' | 'competition' | 'phased'

export interface Session {
  id: string
  name: string
  /** Absent means practice. Competition sessions carry an immutable format. */
  kind?: SessionKind
  competitionFormat?: CompetitionFormat
  /** Two to ten phase names, set when a phased session is created. */
  phases?: string[]
  /** True keeps every solve in this session out of Analytics. Absent means official. */
  unofficial?: boolean
  /** What the person typed in the Alg Helper tool. Absent when it is empty. */
  algHelper?: string
  /** True only for CubeLab's untouched, auto-created local placeholder. */
  isAutoCreatedDefault?: boolean
  /** The WCA puzzle event for every solve in this session. */
  event?: PuzzleEvent
  createdAt: number
  updatedAt: number
  solves: Solve[]
  /** Optional per-session override; falls back to the global default. */
  inspectionEnabled?: boolean
  /** Session-specific inspection, scramble, and timer overrides. */
  preferences?: SessionPreferences
  /** Field-level conflict metadata for synchronization. */
  fieldUpdates?: SessionFieldUpdates
}


/** The complete locally persisted session collection. */
export interface SessionsData {
  activeSessionId: string
  sessions: Session[]
  /**
   * User-defined sessions. Optional so collections written before custom events
   * remain valid without a schema migration.
   */
  customEvents?: CustomEventDefinition[]
  /** User-defined display order for sessions. */
  sessionOrder?: SessionOrdering
  /** Durable partial-split ownership records. */
  sessionTransfers?: SessionTransfer[]
}

export type NewSolve = Omit<Solve, 'id' | 'event' | 'createdAt' | 'comment'>
