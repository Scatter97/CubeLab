/** A cross setup is an official 3×3 scramble. Nothing is verified, because any cube has a cross to solve. */
import { generateScramble } from '../scramble'
import { CROSS_GENERATOR, CROSS_SCRAMBLE } from './catalog/crossCases'
import type { TrainingCaseId, TrainingSetupSnapshot } from './types'

export async function prepareCrossSetup(caseId: TrainingCaseId): Promise<TrainingSetupSnapshot> {
  const scramble = await generateScramble('333')
  // An attempt with anything else could not be saved.
  if (!CROSS_SCRAMBLE.test(scramble)) throw new Error('The scramble has moves that a cross setup cannot hold.')
  return {
    version: 1,
    generatedAt: Date.now(),
    generatorVersion: CROSS_GENERATOR,
    generatorAlgorithm: null,
    generated: { mode: 'execution', setId: 'cross', caseId, scramble, precursor: null, targetHidden: false },
  }
}
