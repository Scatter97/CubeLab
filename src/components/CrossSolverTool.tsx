import { useEffect, useState, useSyncExternalStore } from 'react'
import { Toggle } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import type { CrossKind, CrossSolution } from '../lib/crossSolver'
import { runCrossSolver } from '../lib/crossSolverClient'
import { activeCubeColors, cubeFaceFill, cubeFaceName, subscribeCubeColors } from '../lib/cubeColors'
import { CUBE_FACES, type CubeFace } from '../lib/cubeNet'
import { formatMoveCount } from '../lib/format'
import { isSiteResetInProgress } from '../lib/siteReset'
import { CrossMoves } from './CrossMoves'
import { FaceToggles } from './FaceToggles'
import './cross-solver.css'

const STORAGE_KEY = 'cubelab:crossSolver:v1'
const KINDS: readonly { kind: CrossKind; label: string }[] = [
  { kind: 'cross', label: 'Cross' },
  { kind: 'xcross', label: 'X-cross' },
]

interface Choice {
  kind: CrossKind
  face: CubeFace
}

function loadChoice(): Choice {
  let stored: Partial<Choice> | null = null
  try {
    stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Choice> | null
  } catch {
    // Use the defaults.
  }
  return {
    kind: stored?.kind === 'xcross' ? 'xcross' : 'cross',
    face: CUBE_FACES.find((face) => face === stored?.face) ?? 'U',
  }
}

function saveChoice(choice: Choice) {
  try {
    if (!isSiteResetInProgress()) localStorage.setItem(STORAGE_KEY, JSON.stringify(choice))
  } catch {
    // The choice still holds until the tool closes.
  }
}

interface Props {
  scramble: string | null
  /** The event has one 3×3 scramble at a time. */
  supported: boolean
  /** Starts no search while a solve is being timed. */
  disabled: boolean
}

export function CrossSolverTool({ scramble, supported, disabled }: Props) {
  const [choice, setChoice] = useState(loadChoice)
  const { kind, face } = choice
  const colors = useSyncExternalStore(subscribeCubeColors, activeCubeColors)

  // An answer names its question, so it never shows under another scramble or choice.
  const question = `${kind} ${face} ${scramble}`
  const [answer, setAnswer] = useState<{ question: string; solutions: CrossSolution[] | 'unreadable' | 'failed' } | null>(null)
  const solutions = answer?.question === question ? answer.solutions : null
  const unanswered = supported && scramble !== null && !solutions
  const searching = unanswered && !disabled

  useEffect(() => {
    if (!searching) return
    let wanted = true
    const show = (found: CrossSolution[] | 'unreadable' | 'failed') => {
      if (wanted) setAnswer({ question, solutions: found })
    }
    runCrossSolver({ scramble, kind, face }).then((found) => show(found ?? 'unreadable'), () => show('failed'))
    return () => { wanted = false }
  }, [face, kind, question, scramble, searching])

  const choose = (change: Partial<Choice>) => {
    const next = { ...choice, ...change }
    setChoice(next)
    saveChoice(next)
  }

  const note = !supported ? 'The cross solver works with single 3×3 scrambles.'
    : scramble === null ? 'Preparing scramble…'
      : solutions === 'unreadable' ? 'This scramble cannot be solved.'
        : solutions === 'failed' ? 'Could not solve this scramble.'
          : !solutions ? (disabled ? 'Solves after this attempt.' : 'Solving…')
            : null

  return (
    <div className="cross-solver" data-testid="cross-solver-tool">
      <div className="pill-switch cross-solver-kinds" role="group" aria-label="Solve" data-selected-index={kind === 'cross' ? 0 : 1}>
        {KINDS.map((option) => (
          <Toggle key={option.kind} type="button" disabled={disabled} aria-pressed={kind === option.kind}
            onClick={() => choose({ kind: option.kind })}>{option.label}</Toggle>
        ))}
      </div>
      <FaceToggles pressed={[face]} disabled={disabled} onPress={(side) => choose({ face: side })} />
      <div className="cross-solver-answer" role="status">
        {note ? <p className={`tool-note${unanswered ? ' cross-wait' : ''}`}>{note}</p> : null}
        {solutions === 'failed' ? (
          <Button type="button" className="button button-secondary button-small" disabled={disabled}
            onClick={() => setAnswer(null)}>Try again</Button>
        ) : null}
        {note || !Array.isArray(solutions) ? null : kind === 'cross' ? (
          <div className="cross-solver-single">
            <CrossMoves solution={solutions[0]!} />
            {solutions[0]!.moves.length ? <small>{formatMoveCount(solutions[0]!.moves.length)}</small> : null}
          </div>
        ) : (
          <ol>
            {solutions.map((solution) => {
              const [first, second] = solution.pair!
              const pair = `${cubeFaceName(first, colors)} and ${cubeFaceName(second, colors).toLowerCase()} pair, ${solution.slot}`
              return (
                <li key={solution.slot} title={pair}>
                  <span className="cross-solver-pair" role="img" aria-label={pair}>
                    <i style={{ background: cubeFaceFill(first) }} /><i style={{ background: cubeFaceFill(second) }} />
                  </span>
                  <CrossMoves solution={solution} />
                  <small aria-label={formatMoveCount(solution.moves.length)}>{solution.moves.length}</small>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </div>
  )
}
