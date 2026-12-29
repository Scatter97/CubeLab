import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/elements'
import { spotName } from '../../lib/blind/cube'
import { bestMemo, PIECE_LABELS } from '../../lib/blind/scrambleMemo'
import { isBlindfoldedEvent } from '../../lib/events'
import type { BlindSetup } from '../../types'
import { BlindSetupPrompt } from './BlindSetupPrompt'
import { PairList } from './PairList'
import { useBlindScramble, type BlindToolProps } from './useBlindScramble'

const letterCount = (count: number) => `${count} ${count === 1 ? 'letter' : 'letters'}`

export function LetterPairsTool({ setup, onSetup, ...tool }: BlindToolProps & {
  setup: BlindSetup | null
  onSetup: (setup: BlindSetup) => void
}) {
  const { size, source, cube, controls } = useBlindScramble(tool)
  const [shown, setShown] = useState<string | null>(null)
  // In a blindfolded session the answer would give away the memo being made.
  const visible = cube !== null && (source === 'last' || shown === cube || !isBlindfoldedEvent(tool.event))
  const memo = useMemo(
    () => (visible && setup && size !== null ? bestMemo(cube, size, setup) : null),
    [cube, setup, size, visible],
  )

  if (size === null) return <div className="blind-tool"><p className="tool-note">Letter Pairs works with 3×3, 4×4 and 5×5 scrambles.</p></div>
  if (!setup) return <div className="blind-tool tool-scroll" data-testid="letter-pairs-tool"><BlindSetupPrompt disabled={tool.disabled} onChoose={onSetup} /></div>

  const total = memo?.pieces.reduce((sum, { letters }) => sum + [...letters].length, 0) ?? 0
  return (
    <div className="blind-tool" data-testid="letter-pairs-tool">
      {controls}
      <div className="blind-answer tool-scroll">
        {cube === null ? <p className="tool-note">Preparing scramble…</p>
          : !visible ? (
            <Button type="button" className="button button-secondary button-small" disabled={tool.disabled}
              onClick={() => setShown(cube)}>Show the shortest memo</Button>
          ) : !memo ? <p className="tool-note">This scramble cannot be read.</p> : (
            <>
              {memo.hold ? <p className="tool-note">First turn the cube <b>{memo.hold}</b>.{size === 4 ? ' This hold needs the fewest letters.' : ''}</p> : null}
              {memo.pieces.map(({ piece, letters }) => (
                <section key={piece} aria-label={PIECE_LABELS[piece]}>
                  <h4>
                    {PIECE_LABELS[piece]}
                    <small>{letters ? `${letterCount([...letters].length)} from ${spotName(piece, setup.buffers[piece])}` : 'Solved'}</small>
                  </h4>
                  {letters ? <PairList letters={letters} words={setup.words} /> : null}
                </section>
              ))}
              <p className="tool-note">
                {total ? `${letterCount(total)}, the fewest these buffers allow.` : 'Nothing to remember.'}
                {memo.swapped ? ` ${setup.edgeSwap!.replace('-', ' and ')} are left swapped.` : ''}
              </p>
            </>
          )}
      </div>
    </div>
  )
}
