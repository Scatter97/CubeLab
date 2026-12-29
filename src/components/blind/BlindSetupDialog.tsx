import { useId, useState, useSyncExternalStore } from 'react'
import { flushSync } from 'react-dom'
import { Button } from '@/components/ui/elements'
import { useModalDialog } from '../../hooks/useModalDialog'
import { BLIND_PIECES, heldColors, SPOTS, spotCell, spotName, type BlindPiece } from '../../lib/blind/cube'
import {
  BLIND_METHODS, blindSetupFor, EDGE_SWAPS, readLetter, STANDARD_LETTERS,
} from '../../lib/blind/setup'
import { PIECE_LABELS } from '../../lib/blind/scrambleMemo'
import { activeCubeColors, cubeFaceName, subscribeCubeColors } from '../../lib/cubeColors'
import { CUBE_FACES, type CubeFace } from '../../lib/cubeNet'
import type { BlindSetup } from '../../types'
import { CloseIcon } from '../Icons'
import { Select } from '../Select'
import { WordInput } from './WordInput'
import './blind.css'

interface Props {
  /** `null` before the first choice; the window then starts from the standard setup. */
  setup: BlindSetup | null
  onChange: (setup: BlindSetup) => void
  onClose: () => void
}

/** Letters being changed, by piece type. They are saved once all 24 are different, so a swap can pass through a repeat. */
type LetterDrafts = Partial<Record<BlindPiece, readonly string[]>>

const isFaulty = (letter: string, letters: readonly string[]) =>
  !letter || letters.indexOf(letter) !== letters.lastIndexOf(letter)

const SPOT_LIST = Array.from({ length: SPOTS }, (_, spot) => spot)
/** Where each face goes in the unfolded cube, as grid row and column. */
const NET_PLACES: Record<CubeFace, string> = { U: '1 / 2', L: '2 / 1', F: '2 / 2', R: '2 / 3', B: '2 / 4', D: '3 / 2' }

export default function BlindSetupDialog({ setup, onChange, onClose }: Props) {
  const { dialogRef, handleKeyDown } = useModalDialog(true)
  const id = useId()
  const [drafts, setDrafts] = useState<LetterDrafts>({})
  const [piece, setPiece] = useState<BlindPiece>('corners')
  const [asked, setAsked] = useState(false)

  const close = () => {
    const unfinished = BLIND_PIECES.find((each) => drafts[each])
    if (unfinished && !asked) {
      flushSync(() => {
        setPiece(unfinished)
        setAsked(true)
      })
      dialogRef.current?.querySelector<HTMLInputElement>('.blind-net input[aria-invalid="true"]')?.focus()
      return
    }
    // Leaving the field saves the word being typed.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    // Closing it before it is removed gives the focus back to what opened the window.
    dialogRef.current?.close()
    onClose()
  }
  return (
    <dialog ref={dialogRef} className="confirm-dialog blind-setup-dialog" aria-labelledby={`${id}-title`}
      data-testid="blind-setup-dialog" onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === dialogRef.current) close()
      }}>
      <div className="dialog-content">
        <header className="blind-setup-header">
          <h2 id={`${id}-title`}>Lettering and buffers</h2>
          <Button type="button" className="icon-button settings-close" aria-label="Close lettering and buffers"
            title="Close" onClick={close}><CloseIcon size={16} /></Button>
        </header>
        <SetupFields setup={setup ?? blindSetupFor(BLIND_METHODS[0]!)} onChange={onChange}
          letterFields={{
            piece, onPiece: setPiece, drafts, asked,
            onDrafts: (next) => {
              setDrafts(next)
              setAsked(false)
            },
          }} />
      </div>
    </dialog>
  )
}

interface LetterFieldsState {
  piece: BlindPiece
  onPiece: (piece: BlindPiece) => void
  drafts: LetterDrafts
  onDrafts: (drafts: LetterDrafts) => void
  /** The person tried to close the window with letters that cannot be saved. */
  asked: boolean
}

function SetupFields({ setup, onChange, letterFields }: {
  setup: BlindSetup
  onChange: (setup: BlindSetup) => void
  letterFields: LetterFieldsState
}) {
  const colors = useSyncExternalStore(subscribeCubeColors, activeCubeColors)
  const method = BLIND_METHODS.find(({ buffers }) => BLIND_PIECES.every((piece) => buffers[piece] === setup.buffers[piece]))
  const faceOptions = (faces: readonly CubeFace[]) => faces.map((face) => ({ value: face, label: cubeFaceName(face, colors) }))
  const frontsFor = (top: CubeFace) => CUBE_FACES.filter((front) => heldColors(top, front))
  const chooseTop = (top: CubeFace) => onChange({
    ...setup, top, front: heldColors(top, setup.front) ? setup.front : frontsFor(top)[0]!,
  })

  return (
    <div className="blind-setup-body">
      <section aria-label="Buffers">
        <h3>Buffers</h3>
        <div className="blind-setup-fields">
          <div>
            <span>Method</span>
            <Select ariaLabel="Method" testId="blind-method" value={method?.id ?? 'own'}
              options={[
                ...BLIND_METHODS.map(({ id, label }) => ({ value: id, label })),
                ...(method ? [] : [{ value: 'own', label: 'Own buffers' }]),
              ]}
              onChange={(value) => {
                const chosen = BLIND_METHODS.find(({ id }) => id === value)
                if (chosen) onChange({ ...setup, buffers: { ...chosen.buffers } })
              }} />
          </div>
          {BLIND_PIECES.map((piece) => (
            <div key={piece}>
              <span>{PIECE_LABELS[piece]}</span>
              <Select ariaLabel={`${PIECE_LABELS[piece]} buffer`} testId={`blind-buffer-${piece}`} value={String(setup.buffers[piece])}
                options={SPOT_LIST.map((spot) => ({
                  value: String(spot), label: `${spotName(piece, spot)} (${[...setup.letters[piece]][spot]!})`,
                }))}
                onChange={(value) => onChange({ ...setup, buffers: { ...setup.buffers, [piece]: Number(value) } })} />
            </div>
          ))}
        </div>
        <p>Wings and centers only matter on a 4×4 and a 5×5.</p>
      </section>

      <section aria-label="Holding the cube">
        <h3>Holding the cube</h3>
        <div className="blind-setup-fields">
          <div>
            <span>On top</span>
            <Select ariaLabel="Color on top" testId="blind-top" value={setup.top} options={faceOptions(CUBE_FACES)}
              onChange={(value) => chooseTop(value as CubeFace)} />
          </div>
          <div>
            <span>In front</span>
            <Select ariaLabel="Color in front" testId="blind-front" value={setup.front} options={faceOptions(frontsFor(setup.top))}
              onChange={(value) => onChange({ ...setup, front: value as CubeFace })} />
          </div>
          <div>
            <span>Edges swapped for parity</span>
            <Select ariaLabel="Edges swapped for parity" testId="blind-edge-swap" value={setup.edgeSwap ?? 'none'}
              options={[{ value: 'none', label: 'None' },
                ...EDGE_SWAPS.map((swap) => ({ value: swap, label: swap.replace('-', ' and ') }))]}
              onChange={(value) => onChange({ ...setup, edgeSwap: EDGE_SWAPS.find((swap) => swap === value) ?? null })} />
          </div>
        </div>
      </section>

      <LetterFields setup={setup} onChange={onChange} {...letterFields} />
      <WordFields setup={setup} onChange={onChange} />
    </div>
  )
}

function LetterFields({ setup, onChange, piece, onPiece, drafts, onDrafts, asked }: LetterFieldsState & {
  setup: BlindSetup
  onChange: (setup: BlindSetup) => void
}) {
  const saved = [...setup.letters[piece]]
  const draft = drafts[piece]
  const letters = draft ?? saved
  const repeated = letters.find((letter) => letter && isFaulty(letter, letters))

  const change = (spot: number, text: string) => {
    // The new letter can be typed in front of the old one.
    const typed = [...text].findLast((each) => each !== letters[spot]) ?? [...text].at(-1) ?? ''
    const letter = typed && readLetter(typed)
    if (letter === null) return
    const next = letters.map((old, index) => (index === spot ? letter : old))
    if (next.some((each) => isFaulty(each, next))) onDrafts({ ...drafts, [piece]: next })
    else setLetters(next.join(''), [piece])
  }
  const setLetters = (text: string, pieces: readonly BlindPiece[]) => {
    onDrafts(Object.fromEntries(Object.entries(drafts).filter(([each]) => !pieces.includes(each as BlindPiece))))
    onChange({ ...setup, letters: { ...setup.letters, ...Object.fromEntries(pieces.map((each) => [each, text])) } })
  }

  return (
    <section aria-label="Letters">
      <h3>Letters</h3>
      <div className="blind-setup-row">
        <Select ariaLabel="Pieces to letter" testId="blind-letter-piece" value={piece}
          options={BLIND_PIECES.map((each) => ({ value: each, label: PIECE_LABELS[each] }))}
          onChange={(value) => onPiece(value as BlindPiece)} />
        <Button type="button" className="button button-secondary button-small" disabled={draft !== undefined}
          onClick={() => setLetters(saved.join(''), BLIND_PIECES)}>Use for every piece</Button>
        <Button type="button" className="button button-secondary button-small"
          disabled={!draft && saved.join('') === STANDARD_LETTERS}
          onClick={() => setLetters(STANDARD_LETTERS, [piece])}>Reset to Speffz</Button>
      </div>
      <div className="blind-net" role="group" aria-label={`${PIECE_LABELS[piece]} letters`}>
        {CUBE_FACES.map((face, faceIndex) => (
          <div key={face} className="blind-net-face" style={{ gridArea: NET_PLACES[face] }}>
            {Array.from({ length: 9 }, (_, cell) => {
              // A 3×3 face has room for every type: corners and x-centers in its corners, the rest on its sides.
              const spot = [0, 1, 2, 3].map((index) => faceIndex * 4 + index).find((each) => {
                const [row, col] = spotCell(piece === 'corners' || piece === 'xCenters' ? 'corners' : 'edges', each, 3)
                return row * 3 + col === cell
              })
              return spot === undefined ? <i key={cell} /> : (
                <input key={cell} value={letters[spot]} aria-label={spotName(piece, spot)} title={spotName(piece, spot)}
                  autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
                  aria-invalid={isFaulty(letters[spot]!, letters)}
                  onFocus={(event) => event.currentTarget.select()}
                  onChange={(event) => change(spot, event.target.value)} />
              )
            })}
          </div>
        ))}
      </div>
      {piece === 'wings' ? (
        <p>Each side of a face has two wings. The letter is for the first one going clockwise, such as {spotName(piece, 0)} for {letters[0] || 'the first'}.</p>
      ) : null}
      {draft ? (
        <p role="status">
          {repeated ? `${repeated} is used twice.` : 'One sticker has no letter.'} Not saved yet.
          {asked ? ' Close again to keep your old letters.' : ''}
        </p>
      ) : null}
    </section>
  )
}

function WordFields({ setup, onChange }: { setup: BlindSetup; onChange: (setup: BlindSetup) => void }) {
  const letters = [...new Set(BLIND_PIECES.flatMap((piece) => [...setup.letters[piece]]))].sort((a, b) => a.localeCompare(b))
  const [chosen, setChosen] = useState(letters[0]!)
  const first = letters.includes(chosen) ? chosen : letters[0]!
  return (
    <section aria-label="Words">
      <h3>Words</h3>
      <p>Every pair starts with a word. Type your own to replace it, or clear yours to get it back.</p>
      <div className="blind-setup-row">
        <span>Pairs starting with</span>
        <Select ariaLabel="Pairs starting with" testId="blind-word-letter" value={first}
          options={letters.map((letter) => ({ value: letter, label: letter }))} onChange={setChosen} />
      </div>
      <div className="blind-words">
        {letters.filter((letter) => letter !== first).map((second) => (
          <label key={first + second}>
            {first + second}
            <WordInput pair={first + second} setup={setup} onChange={onChange} />
          </label>
        ))}
      </div>
    </section>
  )
}
