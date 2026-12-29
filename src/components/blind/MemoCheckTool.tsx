import { useId, useState } from 'react'
import { Button, Input, Label } from '@/components/ui/elements'
import { PIECES_BY_SIZE, type BlindPiece } from '../../lib/blind/cube'
import { checkTypedMemo, describeCheck, PIECE_LABELS, type TypedCheck } from '../../lib/blind/scrambleMemo'
import { keepTypedMemo, typedMemoFor, type TypedPieces } from '../../lib/blind/typedMemos'
import type { BlindSetup } from '../../types'
import { BlindSetupPrompt } from './BlindSetupPrompt'
import { useBlindScramble, type BlindToolProps } from './useBlindScramble'

export function MemoCheckTool({ setup, onSetup, ...tool }: BlindToolProps & {
  setup: BlindSetup | null
  onSetup: (setup: BlindSetup) => void
}) {
  const id = useId()
  const { size, cube, controls } = useBlindScramble(tool)
  const [edited, setEdited] = useState<{ cube: string; memo: TypedPieces } | null>(null)
  const [checked, setChecked] = useState<{ cube: string; setup: BlindSetup; memo: TypedPieces; answer: TypedCheck | null } | null>(null)
  const memo = edited && edited.cube === cube ? edited.memo : typedMemoFor(cube)
  const locked = tool.disabled || cube === null
  // An answer belongs to one text, so changing a letter or the scramble takes it away.
  const answer = checked && checked.cube === cube && checked.setup === setup ? checked : null

  if (size === null) return <div className="blind-tool"><p className="tool-note">Memo Check works with 3×3, 4×4 and 5×5 blindfolded scrambles.</p></div>
  if (!setup) return <div className="blind-tool tool-scroll" data-testid="memo-check-tool"><BlindSetupPrompt disabled={tool.disabled} onChoose={onSetup} /></div>

  const pieces = PIECES_BY_SIZE[size]!
  const change = (piece: BlindPiece, text: string) => {
    if (cube === null) return
    const next = { ...memo, [piece]: text }
    keepTypedMemo(cube, next)
    setEdited({ cube, memo: next })
  }
  const hold = answer?.answer?.hold

  return (
    <div className="blind-tool" data-testid="memo-check-tool">
      {controls}
      <form className="blind-check tool-scroll" noValidate onSubmit={(event) => {
        event.preventDefault()
        if (locked) return
        setChecked({ cube, setup, memo, answer: checkTypedMemo(cube, size, setup, memo) })
        // Enter gives Space back to the timer.
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur()
      }}>
        {pieces.map((piece) => {
          const check = answer && answer.memo[piece] === memo[piece] ? answer.answer?.pieces[piece] : undefined
          return (
            <div key={piece} className="blind-check-piece">
              <Label htmlFor={`${id}-${piece}`}>{PIECE_LABELS[piece]}</Label>
              <Input id={`${id}-${piece}`} value={memo[piece] ?? ''} disabled={locked} placeholder="Letters or words"
                autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
                aria-describedby={`${id}-${piece}-result`}
                onKeyDown={(event) => { if (event.key === 'Escape') event.currentTarget.blur() }}
                onChange={(event) => change(piece, event.target.value)} />
              <p id={`${id}-${piece}-result`} role="status" data-testid={`memo-check-${piece}`}
                className={check ? (check.result === 'right' ? 'is-right' : check.result === 'turned' ? '' : 'is-wrong') : ''}>
                {check ? describeCheck(piece, check, setup) : null}
              </p>
            </div>
          )
        })}
        {answer && !answer.answer ? <p className="tool-note" role="alert">This scramble cannot be read.</p> : null}
        {hold ? <p className="tool-note">Checked with the cube turned {hold} after the scramble.</p>
          : hold === '' && size === 4 ? <p className="tool-note">Checked with the cube held as it was scrambled.</p> : null}
        <Button type="submit" className="button button-primary button-small"
          disabled={locked || !pieces.some((piece) => memo[piece]?.trim())}>Check</Button>
      </form>
    </div>
  )
}
