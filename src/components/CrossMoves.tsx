import type { CrossSolution } from '../lib/crossSolver'
import './cross-moves.css'

/** The moves of a cross, after the turn that puts its color on the bottom. */
export function CrossMoves({ solution: { rotation, moves } }: { solution: CrossSolution }) {
  if (!moves.length) return <span>Already solved</span>
  return <code className="cross-moves">{rotation ? <><span>{rotation}</span> </> : null}{moves.join(' ')}</code>
}
