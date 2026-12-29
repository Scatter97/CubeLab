/** What the app calls the Training sets and categories. */
import { trainingCase } from './catalog/trainingCases'
import { trainingSetOf, type TrainingCategoryId, type TrainingSessionConfiguration, type TrainingSetId } from './types'

export const trainingSetName = (setId: TrainingSetId) => setId === 'cross' ? 'Cross' : setId.toUpperCase()

/** The set, then how it is practiced. A cross is only ever solved, so its name says enough. */
function named(category: TrainingCategoryId, execution: string, recognition: string) {
  const setId = trainingSetOf(category)
  return trainingSetName(setId) + (setId === 'cross' ? '' : category.endsWith(':recognition') ? recognition : execution)
}

/** e.g. "PLL Recognition" */
export const trainingCategoryName = (category: TrainingCategoryId) => named(category, ' Execution', ' Recognition')
/** e.g. "PLL · Recognition" */
export const trainingCategoryCaption = (category: TrainingCategoryId) => named(category, ' · Execution', ' · Recognition')
/** e.g. "PLL recognition + execution" */
export const trainingCategoryLabel = (category: TrainingCategoryId) => named(category, ' execution', ' recognition + execution')
/** e.g. "PLL Recognition (BETA)", as on the Hub's practice type buttons. */
export const trainingCategoryType = (category: TrainingCategoryId) => named(category, ' Execution', ' Recognition (BETA)')

/** What an open session practices, e.g. "PLL Execution · 21 cases" or "White cross". */
export function trainingSessionDetail(category: TrainingCategoryId, { cases }: Pick<TrainingSessionConfiguration, 'cases'>) {
  if (trainingSetOf(category) === 'cross' && cases.length === 1) return trainingCase(cases[0]!.caseId)?.name ?? trainingSetName('cross')
  return `${trainingCategoryName(category)} · ${cases.length} ${cases.length === 1 ? 'case' : 'cases'}`
}
