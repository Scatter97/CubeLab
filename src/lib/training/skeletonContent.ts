import { trainingCategoryName } from './controller'
import { RECENT_SESSION_PAGE, recentSessionType, recentTrainingSessions } from './recentSessions'
import {
  DEFAULT_TRAINING_STATISTICS, parseTrainingStatisticsPreferences, TRAINING_STAT_BY_ID,
} from './statisticsPreferences'
import { defaultTrainingSetPreferences, trainingSetPreferences } from './setPreferences'
import { activeTrainingSession } from './visits'
import { trainingCategory, trainingSetOf, type TrainingCategoryId, type TrainingData, type TrainingSetId } from './types'

/**
 * What the Training loading skeleton can show before the Training chunks
 * arrive: the labels and counts that decide how much room each panel takes.
 * Times and other computed values stay placeholders.
 */
export interface TrainingSkeletonContent {
  /** e.g. "OLL Execution", for the Hub statistics heading. */
  categoryName: string
  /** e.g. "OLL · Execution", for the session caption and csTimer mode tag. */
  caption: string
  setId: TrainingSetId
  recognition: boolean
  /** e.g. "57 cases selected" for the selected set. */
  casesLabel: string
  hasAttempts: boolean
  /** The Hub's Recent sessions rows: completed named sessions, newest first (the first page). */
  recent: { name: string, type: string, attempts: number, detail: string }[]
  session: { name: string, detail: string } | null
  attemptsLabel: string | null
  /** Attempts listed in the open session's Attempts panel. */
  sessionAttempts: number
  statRows: { label: string, window: boolean }[]
  current: boolean
  best: boolean
  /** Saved Statistics share of the sidebar in percent; null uses the default. */
  split: number | null
}

const MODE_LABEL = { execution: 'Execution', recognition: 'Recognition' } as const

function archiveLabel(category: TrainingCategoryId) {
  const [set, mode] = category.split(':')
  return `${set!.toUpperCase()} ${mode === 'recognition' ? 'recognition + execution' : 'execution'}`
}

function plural(count: number, noun: string) {
  return `${count} ${count === 1 ? noun : noun + 's'}`
}

export function trainingSkeletonContent({ data, category, statistics, split }: {
  data: TrainingData | null
  /** The workspace category when a session is open; null on the Hub. */
  category: TrainingCategoryId | null
  /** Raw stored Training statistics preferences and sidebar split. */
  statistics: string | null
  split: string | null
}): TrainingSkeletonContent {
  const setId: TrainingSetId = category ? trainingSetOf(category) : data?.preferences.selectedSetId ?? 'oll'
  const setPreferences = data ? trainingSetPreferences(data.preferences, setId) : defaultTrainingSetPreferences(setId)
  const shown = category ?? trainingCategory(setId, setPreferences.includeSetupMoves)
  const recognition = shown.endsWith(':recognition')
  const open = activeTrainingSession(data)
  const preferences = parseTrainingStatisticsPreferences(statistics)[shown] ?? DEFAULT_TRAINING_STATISTICS
  const storedSplit = Number(split)
  return {
    categoryName: trainingCategoryName(shown),
    caption: `${setId.toUpperCase()} · ${MODE_LABEL[recognition ? 'recognition' : 'execution']}`,
    setId,
    recognition,
    casesLabel: plural(data ? setPreferences.enabledCaseIds.length : 0, 'case') + ' selected',
    hasAttempts: Boolean(data?.attempts.length),
    recent: data ? recentTrainingSessions(data).slice(0, RECENT_SESSION_PAGE).map(visit => ({
      name: visit.session!.name, type: recentSessionType(visit), attempts: visit.attemptIds.length,
      detail: `${visit.categoryIds.map(archiveLabel).join(', ')} · ${plural(visit.attemptIds.length, 'attempt')}`,
    })) : [],
    session: open?.session ? {
      name: open.session.name,
      detail: `${trainingCategoryName(shown)} · ${plural(open.session.cases.length, 'case')}`,
    } : null,
    attemptsLabel: open ? `${plural(open.attemptIds.length, 'attempt')} this session` : null,
    sessionAttempts: open ? (data?.attempts ?? [])
      .filter(attempt => attempt.categoryId === shown && attempt.visitId === open.id).length : 0,
    statRows: preferences.rows.flatMap(id => {
      const row = TRAINING_STAT_BY_ID.get(id)
      return row && preferences.visible.includes(id) && (!('recognitionOnly' in row) || recognition)
        ? [{ label: row.label, window: 'size' in row }] : []
    }),
    current: preferences.current,
    best: preferences.best,
    split: split !== null && storedSplit >= 5 && storedSplit <= 95 ? storedSplit : null,
  }
}
