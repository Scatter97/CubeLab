import { useEffect, useState } from 'react'
import type { CrossSolution } from '../../lib/crossSolver'
import { runCrossSolver } from '../../lib/crossSolverClient'
import { cubeFaceName } from '../../lib/cubeColors'
import type { CubeFace } from '../../lib/cubeNet'
import { formatMoveCount } from '../../lib/format'
import { crossBottom, crossFaces } from '../../lib/training/catalog/crossCases'
import type { TrainingSetupSnapshot } from '../../lib/training/types'
import { CrossMoves } from '../CrossMoves'

interface Cross { face: CubeFace; solution: CrossSolution }

/** The shortest cross in any of the colors the attempt could use. */
async function findShortest(scramble: string, faces: readonly CubeFace[]): Promise<Cross> {
  const found = await Promise.all(faces.map(async (face) => {
    const solutions = await runCrossSolver({ scramble, kind: 'cross', face })
    if (!solutions) throw new Error('This scramble cannot be solved.')
    return { face, solution: solutions[0]! }
  }))
  return found.reduce((best, next) => next.solution.moves.length < best.solution.moves.length ? next : best)
}

/** What an attempt's cross can be compared with. Starts no search while `disabled`, when a cross is being timed. */
export function ShortestCross({ setup, disabled = false }: { setup: TrainingSetupSnapshot; disabled?: boolean }) {
  const { scramble, caseId } = setup.generated
  const held = crossBottom(setup) !== null
  // An answer names its question, so it never shows under another attempt.
  const question = `${caseId} ${held} ${scramble}`
  const [answer, setAnswer] = useState<{ question: string; cross: Cross | null } | null>(null)
  const current = answer?.question === question ? answer : null
  const searching = !current && !disabled

  useEffect(() => {
    if (!searching) return
    let wanted = true
    const show = (cross: Cross | null) => { if (wanted) setAnswer({ question, cross }) }
    // A color held on the bottom is the scramble's own D, whichever side is in front.
    findShortest(scramble, held ? ['D'] : crossFaces([caseId])).then(show, () => show(null))
    return () => { wanted = false }
  }, [caseId, held, question, scramble, searching])

  const cross = current?.cross
  return (
    <div className="training-shortest-cross" data-testid="shortest-cross">
      {cross ? <>
        <small>Shortest cross: {formatMoveCount(cross.solution.moves.length)}
          {crossFaces([caseId]).length > 1 ? `, ${cubeFaceName(cross.face).toLowerCase()}` : ''}</small>
        <CrossMoves solution={cross.solution} />
      </> : <small className={current ? undefined : 'cross-wait'}>
        {current ? 'Could not find the shortest cross.' : 'Finding the shortest cross…'}</small>}
    </div>
  )
}
