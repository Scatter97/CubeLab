/**
 * Portable presentation preferences included in a complete backup.
 * Credentials, the theme cache, onboarding drafts, backup schedule and
 * device identity stay out.
 *
 * Tool panels belong to computers. A phone neither shows the panels in a backup
 * nor puts its own in one. It keeps the restored ones aside, so that its next
 * backup still carries them to a computer.
 */
import { isStoredTool, resolveStoredTool, type StoredTool } from './tools'
import {
  isToolPanelLayout,
  type ToolPanelLayout,
} from './toolPanelLayout'
import {
  TRAINING_STAT_BY_ID,
  TRAINING_STATISTICS_KEY,
  TRAINING_SPLIT_KEY,
  TRAINING_UPCOMING_CASE_KEY,
  type TrainingStatId,
  type TrainingStatisticsByCategory,
  type TrainingStatisticsPreferences,
} from './training/statisticsPreferences'
import { TRAINING_CATEGORIES, type TrainingCategoryId } from './training/types'
import type { StorageLike } from './storage'
import { isSiteResetInProgress } from './siteReset'
import { isPhoneDevice } from './phoneDevice'

export const PRESENTATION_RESTORED_EVENT = 'cubelab:presentation-restored'
export const CURRENT_TOOL_STORAGE_KEY = 'cubelab:currentTool:v1'
export const TOOL_PANEL_OPEN_STORAGE_KEY = 'cubelab:toolPanelOpen:v1'
export const TOOL_PANEL_LAYOUT_STORAGE_KEY = 'cubelab:toolPanelLayout:v1'
export const TRAINING_RESULT_LAYOUT_KEY = 'cubelab:training-last-result:layout:v1'
/** On a phone only: the computer's panels from the last restored backup. */
export const COMPUTER_PANELS_KEY = 'cubelab:computerPanels:v1'
export const DRAW_SCRAMBLE_MODE_KEY = 'cubelab:drawScrambleMode:v1'
export const DRAW_SCRAMBLE_MODE_CHOSEN_KEY = 'cubelab:drawScrambleModeChosen:v1'

const PRESENTATION_KEYS = [
  'currentTool',
  'toolPanelOpen',
  'toolPanelLayout',
  'trainingLastResultLayout',
  'drawScrambleMode',
  'drawScrambleModeChosen',
  'trainingStatistics',
  'trainingSidebarSplit',
  'showUpcomingCase',
] as const

export interface FullBackupPresentation {
  /** May be a retired ID in an older backup; applying it selects the default. */
  currentTool: StoredTool
  toolPanelOpen: boolean
  toolPanelLayout: ToolPanelLayout | null
  trainingLastResultLayout: ToolPanelLayout | null
  drawScrambleMode: 'net' | '3d'
  drawScrambleModeChosen: boolean
  trainingStatistics: TrainingStatisticsByCategory
  trainingSidebarSplit: number | null
  showUpcomingCase: boolean
}

type ToolPanels = Pick<
  FullBackupPresentation,
  'currentTool' | 'toolPanelOpen' | 'toolPanelLayout' | 'trainingLastResultLayout'
>

const NO_PANELS: ToolPanels = {
  currentTool: 'drawScramble',
  toolPanelOpen: false,
  toolPanelLayout: null,
  trainingLastResultLayout: null,
}

export function emptyPresentation(): FullBackupPresentation {
  return {
    ...NO_PANELS,
    drawScrambleMode: 'net',
    drawScrambleModeChosen: false,
    trainingStatistics: {},
    trainingSidebarSplit: null,
    showUpcomingCase: true,
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readRaw(storage: StorageLike, key: string): { ok: true; raw: string | null } | { ok: false } {
  try {
    return { ok: true, raw: storage.getItem(key) }
  } catch {
    return { ok: false }
  }
}

function strictLayout(value: unknown): ToolPanelLayout | null {
  if (!isToolPanelLayout(value) || !isRecord(value)) return null
  const keys = Object.keys(value)
  const allowed = new Set(['x', 'y', 'width', 'height', 'keepPosition'])
  if (keys.some((key) => !allowed.has(key))) return null
  if (value.keepPosition !== undefined && value.keepPosition !== true) return null
  return {
    x: value.x,
    y: value.y,
    width: value.width,
    height: value.height,
    ...(value.keepPosition === true ? { keepPosition: true } : {}),
  }
}

function layoutFromRaw(raw: string | null): { ok: true; layout: ToolPanelLayout | null } | { ok: false } {
  if (raw === null) return { ok: true, layout: null }
  try {
    const layout = strictLayout(JSON.parse(raw))
    return layout ? { ok: true, layout } : { ok: false }
  } catch {
    return { ok: false }
  }
}

function statList(value: unknown): TrainingStatId[] | null {
  if (!Array.isArray(value)) return null
  const ids: TrainingStatId[] = []
  for (const entry of value) {
    if (typeof entry !== 'string' || !TRAINING_STAT_BY_ID.has(entry as TrainingStatId)) return null
    if (!ids.includes(entry as TrainingStatId)) ids.push(entry as TrainingStatId)
  }
  return ids
}

function statisticsFromRaw(
  raw: string | null,
): { ok: true; statistics: TrainingStatisticsByCategory } | { ok: false } {
  if (raw === null) return { ok: true, statistics: {} }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return { ok: false }
  }
  if (!isRecord(parsed)) return { ok: false }
  const statistics: TrainingStatisticsByCategory = {}
  for (const [key, value] of Object.entries(parsed)) {
    if (!TRAINING_CATEGORIES.includes(key as TrainingCategoryId)) return { ok: false }
    if (!isRecord(value)) return { ok: false }
    const rows = statList(value.rows)
    const visible = statList(value.visible)
    if (!rows || !visible) return { ok: false }
    if (value.metric !== 'raw' && value.metric !== 'estimated') return { ok: false }
    if (typeof value.current !== 'boolean' || typeof value.best !== 'boolean') return { ok: false }
    const extra = Object.keys(value).filter(
      (field) => !['rows', 'visible', 'metric', 'current', 'best'].includes(field),
    )
    if (extra.length > 0) return { ok: false }
    const preference: TrainingStatisticsPreferences = {
      rows,
      visible,
      metric: value.metric,
      current: value.current,
      best: value.best,
    }
    statistics[key as TrainingCategoryId] = preference
  }
  return { ok: true, statistics }
}

function isToolPanels(value: Record<string, unknown>): boolean {
  return isStoredTool(value.currentTool) &&
    typeof value.toolPanelOpen === 'boolean' &&
    (value.toolPanelLayout === null || strictLayout(value.toolPanelLayout) !== null) &&
    (value.trainingLastResultLayout === null || strictLayout(value.trainingLastResultLayout) !== null)
}

function panelsOf(value: ToolPanels): ToolPanels {
  return {
    currentTool: resolveStoredTool(value.currentTool),
    toolPanelOpen: value.toolPanelOpen,
    toolPanelLayout: value.toolPanelLayout,
    trainingLastResultLayout: value.trainingLastResultLayout,
  }
}

/** The computer's panels a phone keeps, or none. A damaged copy never stops a backup. */
function keptComputerPanels(storage: StorageLike): ToolPanels {
  const kept = readRaw(storage, COMPUTER_PANELS_KEY)
  if (!kept.ok || kept.raw === null) return NO_PANELS
  try {
    const value = JSON.parse(kept.raw) as unknown
    return isRecord(value) && isToolPanels(value) ? panelsOf(value as unknown as ToolPanels) : NO_PANELS
  } catch {
    return NO_PANELS
  }
}

function capturePanels(target: StorageLike): { ok: true; panels: ToolPanels } | { ok: false; error: string } {
  const currentToolRaw = readRaw(target, CURRENT_TOOL_STORAGE_KEY)
  const openRaw = readRaw(target, TOOL_PANEL_OPEN_STORAGE_KEY)
  const layoutRaw = readRaw(target, TOOL_PANEL_LAYOUT_STORAGE_KEY)
  const trainingLayoutRaw = readRaw(target, TRAINING_RESULT_LAYOUT_KEY)
  if (!currentToolRaw.ok || !openRaw.ok || !layoutRaw.ok || !trainingLayoutRaw.ok) {
    return { ok: false, error: 'Display preferences could not be read. No backup was uploaded.' }
  }
  if (currentToolRaw.raw !== null && !isStoredTool(currentToolRaw.raw)) {
    return { ok: false, error: 'The selected tool could not be backed up. No backup was uploaded.' }
  }
  if (openRaw.raw !== null && openRaw.raw !== 'true' && openRaw.raw !== 'false') {
    return { ok: false, error: 'The tool panel state could not be backed up. No backup was uploaded.' }
  }
  const layout = layoutFromRaw(layoutRaw.raw)
  const trainingLayout = layoutFromRaw(trainingLayoutRaw.raw)
  if (!layout.ok || !trainingLayout.ok) {
    return { ok: false, error: 'A panel position could not be backed up. No backup was uploaded.' }
  }
  return {
    ok: true,
    panels: {
      // A retired selection left on this device is recorded as the default.
      currentTool: currentToolRaw.raw === null ? 'drawScramble' : resolveStoredTool(currentToolRaw.raw),
      toolPanelOpen: openRaw.raw === 'true',
      toolPanelLayout: layout.layout,
      trainingLastResultLayout: trainingLayout.layout,
    },
  }
}

export function capturePresentation(
  storage?: StorageLike | null,
): { ok: true; presentation: FullBackupPresentation } | { ok: false; error: string } {
  const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage)
  if (!target) {
    return { ok: false, error: 'Display preferences could not be read. No backup was uploaded.' }
  }
  const captured = isPhoneDevice()
    ? { ok: true as const, panels: keptComputerPanels(target) }
    : capturePanels(target)
  if (!captured.ok) return captured
  const modeRaw = readRaw(target, DRAW_SCRAMBLE_MODE_KEY)
  const chosenRaw = readRaw(target, DRAW_SCRAMBLE_MODE_CHOSEN_KEY)
  const statisticsRaw = readRaw(target, TRAINING_STATISTICS_KEY)
  const splitRaw = readRaw(target, TRAINING_SPLIT_KEY)
  const upcomingRaw = readRaw(target, TRAINING_UPCOMING_CASE_KEY)
  if (
    !modeRaw.ok ||
    !chosenRaw.ok ||
    !statisticsRaw.ok ||
    !splitRaw.ok ||
    !upcomingRaw.ok
  ) {
    return { ok: false, error: 'Display preferences could not be read. No backup was uploaded.' }
  }
  if (modeRaw.raw !== null && modeRaw.raw !== 'net' && modeRaw.raw !== '3d') {
    return { ok: false, error: 'The scramble view could not be backed up. No backup was uploaded.' }
  }
  if (chosenRaw.raw !== null && chosenRaw.raw !== '1') {
    return { ok: false, error: 'The scramble view choice could not be backed up. No backup was uploaded.' }
  }
  const statistics = statisticsFromRaw(statisticsRaw.raw)
  if (!statistics.ok) {
    return { ok: false, error: 'Training display preferences could not be backed up. No backup was uploaded.' }
  }
  let split: number | null = null
  if (splitRaw.raw !== null) {
    try {
      const value = JSON.parse(splitRaw.raw) as unknown
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 5 || value > 95) {
        return { ok: false, error: 'The Training layout could not be backed up. No backup was uploaded.' }
      }
      split = value
    } catch {
      return { ok: false, error: 'The Training layout could not be backed up. No backup was uploaded.' }
    }
  }
  let showUpcomingCase = true
  if (upcomingRaw.raw !== null) {
    try {
      const value = JSON.parse(upcomingRaw.raw) as unknown
      if (typeof value !== 'boolean') {
        return { ok: false, error: 'The Training case preview could not be backed up. No backup was uploaded.' }
      }
      showUpcomingCase = value
    } catch {
      return { ok: false, error: 'The Training case preview could not be backed up. No backup was uploaded.' }
    }
  }
  return {
    ok: true,
    presentation: {
      ...captured.panels,
      drawScrambleMode: modeRaw.raw === '3d' ? '3d' : 'net',
      drawScrambleModeChosen: chosenRaw.raw === '1',
      trainingStatistics: statistics.statistics,
      trainingSidebarSplit: split,
      showUpcomingCase,
    },
  }
}

function writeRaw(storage: StorageLike, key: string, value: string | null): boolean {
  try {
    if (value === null) {
      if (!storage.removeItem) return false
      storage.removeItem(key)
    }
    else storage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export function isFullBackupPresentation(value: unknown): value is FullBackupPresentation {
  if (!isRecord(value)) return false
  const keys = Object.keys(value)
  if (keys.length !== PRESENTATION_KEYS.length || PRESENTATION_KEYS.some((key) => !keys.includes(key))) {
    return false
  }
  if (!isToolPanels(value)) return false
  if (value.drawScrambleMode !== 'net' && value.drawScrambleMode !== '3d') return false
  if (typeof value.drawScrambleModeChosen !== 'boolean') return false
  if (!isRecord(value.trainingStatistics)) return false
  const statistics = statisticsFromRaw(JSON.stringify(value.trainingStatistics))
  if (!statistics.ok) return false
  if (
    value.trainingSidebarSplit !== null &&
    (typeof value.trainingSidebarSplit !== 'number' ||
      !Number.isFinite(value.trainingSidebarSplit) ||
      value.trainingSidebarSplit < 5 ||
      value.trainingSidebarSplit > 95)
  ) {
    return false
  }
  return typeof value.showUpcomingCase === 'boolean'
}

function restorePanels(storage: StorageLike, panels: ToolPanels): boolean {
  // A phone that never held a computer's panels backs up none. Such a backup
  // must not close the panels of the computer it is restored on.
  if (
    panels.currentTool === NO_PANELS.currentTool && !panels.toolPanelOpen &&
    !panels.toolPanelLayout && !panels.trainingLastResultLayout
  ) return true
  if (isPhoneDevice()) return writeRaw(storage, COMPUTER_PANELS_KEY, JSON.stringify(panels))
  const layout = (value: ToolPanelLayout | null) => (value ? JSON.stringify(value) : null)
  return [
    writeRaw(storage, CURRENT_TOOL_STORAGE_KEY, panels.currentTool),
    writeRaw(storage, TOOL_PANEL_OPEN_STORAGE_KEY, panels.toolPanelOpen ? 'true' : 'false'),
    writeRaw(storage, TOOL_PANEL_LAYOUT_STORAGE_KEY, layout(panels.toolPanelLayout)),
    writeRaw(storage, TRAINING_RESULT_LAYOUT_KEY, layout(panels.trainingLastResultLayout)),
  ].every(Boolean)
}

export function applyPresentation(
  presentation: FullBackupPresentation,
  storage?: StorageLike | null,
): boolean {
  const target = storage ?? (typeof localStorage === 'undefined' ? null : localStorage)
  if (!target || isSiteResetInProgress() || !isFullBackupPresentation(presentation)) return false
  const writes = [
    restorePanels(target, panelsOf(presentation)),
    writeRaw(target, DRAW_SCRAMBLE_MODE_KEY, presentation.drawScrambleMode),
    writeRaw(
      target,
      DRAW_SCRAMBLE_MODE_CHOSEN_KEY,
      presentation.drawScrambleModeChosen ? '1' : null,
    ),
    writeRaw(target, TRAINING_STATISTICS_KEY, JSON.stringify(presentation.trainingStatistics)),
    writeRaw(
      target,
      TRAINING_SPLIT_KEY,
      presentation.trainingSidebarSplit === null ? null : JSON.stringify(presentation.trainingSidebarSplit),
    ),
    writeRaw(target, TRAINING_UPCOMING_CASE_KEY, JSON.stringify(presentation.showUpcomingCase)),
  ]
  if (writes.some((saved) => !saved)) return false
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(PRESENTATION_RESTORED_EVENT))
  }
  return true
}
