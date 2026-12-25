import type { TrainingData, TrainingVisit } from './types'

/** Rows the one-page Hub shows at first, and adds with each Show more. */
export const RECENT_SESSION_PAGE = 20
/** The csTimer and phone Hubs keep a short list. */
export const RECENT_SESSION_SHORT = 5

/** Completed named sessions with attempts, newest first. */
export function recentTrainingSessions(data: TrainingData): TrainingVisit[] {
  return data.visits
    .filter(visit => visit.session && visit.endedAt !== null && visit.attemptIds.length > 0)
    .sort((a, b) => b.startedAt - a.startedAt || (a.id < b.id ? -1 : a.id === b.id ? 0 : 1))
}

/** e.g. "PLL Recognition (BETA)", matching the Hub's practice type buttons. */
export function recentSessionType(visit: TrainingVisit): string {
  return visit.categoryIds.map(category => {
    const [set, mode] = category.split(':')
    return `${set!.toUpperCase()} ${mode === 'recognition' ? 'Recognition (BETA)' : 'Execution'}`
  }).join(', ')
}
