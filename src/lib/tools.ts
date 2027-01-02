export type CurrentTool =
  | 'drawScramble'
  | 'seededScrambles'
  | 'timeTrend'
  | 'confirmTime'
  | 'comment'
  | 'tags'
  | 'statistics'
  | 'distribution'
  | 'dailyStats'
  | 'heatMap'
  | 'metronome'
  | 'scrambleSheet'
  | 'crossSolver'
  | 'memoCheck'
  | 'letterPairs'
  | 'today'
  | 'algHelper'

export interface ToolOption {
  id: CurrentTool
  label: string
  description: string
  /** Only for sessions of a blindfolded event. */
  blindOnly?: true
}

/** The tool shown when the panel is first opened. */
export const DEFAULT_TOOL: CurrentTool = 'drawScramble'

/**
 * The single source of truth for the in-panel Function dropdown. Only add a
 * tool here when it has real content; the panel switches on these IDs.
 */
export const TOOL_OPTIONS: readonly ToolOption[] = [
  {
    id: 'drawScramble',
    label: 'Draw Scramble',
    description: 'Show the current scramble as a cube diagram',
  },
  {
    id: 'seededScrambles',
    label: 'Seeded Scrambles',
    description: 'Get the same scrambles as everyone with the same seed',
  },
  {
    id: 'timeTrend',
    label: 'Time Trend',
    description: 'Plot time, ao5, ao12 and personal bests',
  },
  {
    id: 'confirmTime',
    label: 'Confirm Time',
    description: 'Confirm or correct the latest solve',
  },
  {
    id: 'comment',
    label: 'Add Comment',
    description: 'Write a comment on the latest solve',
  },
  {
    id: 'tags',
    label: 'Add Tags',
    description: 'Tag the latest solve',
  },
  {
    id: 'statistics',
    label: 'Statistics',
    description: 'Session summary for the current solve set',
  },
  {
    id: 'distribution',
    label: 'Time Distribution',
    description: 'Solve counts, current streaks and totals by time range',
  },
  {
    id: 'dailyStats',
    label: 'Daily Statistics',
    description: 'Solves, best and mean for each day of the current session',
  },
  {
    id: 'heatMap',
    label: 'Heat Map',
    description: 'Solves per day on a calendar, by session or event',
  },
  {
    id: 'metronome',
    label: 'Metronome',
    description: 'Click track with tap tempo and time cues during solves',
  },
  {
    id: 'scrambleSheet',
    label: 'Scramble Sheet',
    description: 'Make many scrambles at once to copy or print',
  },
  {
    id: 'crossSolver',
    label: 'Cross Solver',
    description: 'Shortest cross or x-cross for the current scramble',
  },
  {
    id: 'memoCheck',
    label: 'Memo Check',
    description: 'Type your blindfolded memo to see if it is right',
    blindOnly: true,
  },
  {
    id: 'letterPairs',
    label: 'Letter Pairs',
    description: 'The shortest blindfolded memo for the current scramble',
  },
  {
    id: 'today',
    label: 'Today',
    description: 'Your goals and the practice for today',
  },
  {
    id: 'algHelper',
    label: 'Alg Helper',
    description: 'Type the algorithms you need and keep them above the timer',
  },
]

/** The tools a session can open. Memo Check needs a blindfolded one. */
export function toolOptionsFor(blindSession: boolean): readonly ToolOption[] {
  return blindSession ? TOOL_OPTIONS : TOOL_OPTIONS.filter((option) => !option.blindOnly)
}

/**
 * The order in which new panels pick an unused tool. Seeds are something to
 * choose, so they come after the tools that work by themselves.
 */
export const NEW_PANEL_TOOLS: readonly CurrentTool[] = [
  ...TOOL_OPTIONS.map((option) => option.id).filter((id) => id !== 'seededScrambles'),
  'seededScrambles',
]

const TOOL_IDS: ReadonlySet<string> = new Set(TOOL_OPTIONS.map((option) => option.id))

export function isCurrentTool(value: unknown): value is CurrentTool {
  return typeof value === 'string' && TOOL_IDS.has(value)
}

/**
 * Tool IDs that earlier releases could store and that no longer exist.
 * `battle` (Online Battle) was removed on 2026-12-21. A device or a complete
 * backup may still hold one, so they stay readable and resolve to the default.
 */
const RETIRED_TOOL_IDS = ['battle'] as const

export type RetiredTool = (typeof RETIRED_TOOL_IDS)[number]

/** A tool ID as it may appear in device storage or a complete backup. */
export type StoredTool = CurrentTool | RetiredTool

export function isStoredTool(value: unknown): value is StoredTool {
  return (
    isCurrentTool(value) ||
    (RETIRED_TOOL_IDS as readonly unknown[]).includes(value)
  )
}

/** Maps a stored ID to a tool that exists: a retired ID becomes the default. */
export function resolveStoredTool(value: StoredTool): CurrentTool {
  return isCurrentTool(value) ? value : DEFAULT_TOOL
}

export function toolLabel(tool: CurrentTool): string {
  return TOOL_OPTIONS.find((option) => option.id === tool)?.label ?? 'Draw Scramble'
}

/** Slot zero keeps the original keys in complete backups. Extra slots use
 * the same value formats, scoped to this browser. */
export function toolPanelKey(base: string, slot: number): string {
  return slot === 0 ? base : `${base}:${slot + 1}`
}
