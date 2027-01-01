import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Button, Card, Input } from '@/components/ui/elements'
import { Toggle } from '@/components/ui/controls'
import {
  allPairs, drillPairs, lettersOf, loadPractice, markRecall, randomCubeMemo, randomPairs, recordMemo, recordPair,
  weakness, type BlindPractice, type MemoResult,
} from '../../lib/blind/practice'
import { PIECE_LABELS } from '../../lib/blind/scrambleMemo'
import { wordFor } from '../../lib/blind/words'
import { getEventLabel } from '../../lib/events'
import { formatOptionalTime, formatSolveCount, formatTime } from '../../lib/format'
import { phaseMeans, phaseTimes, sessionPhases } from '../../lib/phases'
import type { BlindSetup, PuzzleEvent, Session } from '../../types'
import { ArrowLeftIcon } from '../Icons'
import { Select } from '../Select'
import { AppVersion } from '../AppVersion'
import { BlindSetupPrompt } from './BlindSetupPrompt'
import { PairList } from './PairList'
import { WordInput } from './WordInput'
import './blind.css'

const ROUND_PAIRS = 20
const RECENT_MEMOS = 12
const WEAKEST_PAIRS = 10
const TIMED_SOLVES = 12
const TIMED_EVENTS = ['333bf', '444bf', '555bf', '333mbf'] as const satisfies readonly PuzzleEvent[]
const MEMO_KINDS = [
  { value: 'cube', label: 'A whole 3×3' },
  ...[5, 10, 15, 20, 30].map((count) => ({ value: String(count), label: `${count} random pairs` })),
]

/** Pairs with plain words, for the page before the first round. */
const EXAMPLE_PAIRS = ['CB', 'DG', 'FH', 'RO', 'SN', 'TG', 'PA', 'MN', 'KI']

const memoKindOf = (memo: MemoResult) => (memo.kind === 'cube' ? 'cube' : String(memo.pairs))

interface MemoPart { label: string | null; letters: string }

type Round =
  | { kind: 'pairs'; pairs: readonly string[] }
  | { kind: 'memo'; id: number; parts: readonly MemoPart[]; whole: boolean }

interface Props {
  setup: BlindSetup | null
  sessions: readonly Session[]
  onSetup: (setup: BlindSetup) => void
  onOpenSetup: () => void
  /** Opens a session of this event that times memo and execution. */
  onTimeSolves: (event: PuzzleEvent) => void
  cstimerLayout?: boolean
  phone?: boolean
  showFooter?: boolean
}

/** Practice for blindfolded solving: words for pairs, whole memos, and timed solves in the Timer. */
export default function BlindTrainer({
  setup, sessions, onSetup, onOpenSetup, onTimeSolves, cstimerLayout = false, phone = false, showFooter = true,
}: Props) {
  const [practice, setPractice] = useState(loadPractice)
  const [round, setRound] = useState<Round | null>(null)
  const [drill, setDrill] = useState('weakest')
  // Starts with what was practiced last, so its results are on the page.
  const [memoKind, setMemoKind] = useState(() => {
    const last = practice.memos[0]
    return last && MEMO_KINDS.some(({ value }) => value === memoKindOf(last)) ? memoKindOf(last) : 'cube'
  })
  const [event, setEvent] = useState<PuzzleEvent>('333bf')
  const letters = useMemo(() => (setup ? lettersOf(setup) : []), [setup])
  // The chosen letter may since have been replaced in the lettering.
  const chosenDrill = drill === 'any' || letters.includes(drill) ? drill : 'weakest'
  // Desktop fits on one page. The csTimer layout and phones keep their own arrangement.
  const onePage = !cstimerLayout && !phone

  const startPairs = () => setRound({
    kind: 'pairs',
    pairs: drillPairs(practice, letters, ROUND_PAIRS, {
      weakest: chosenDrill === 'weakest', first: letters.includes(chosenDrill) ? chosenDrill : undefined,
    }),
  })
  const startMemo = () => setup && setRound((last) => ({
    kind: 'memo',
    id: last?.kind === 'memo' ? last.id + 1 : 1,
    whole: memoKind === 'cube',
    parts: memoKind === 'cube'
      ? randomCubeMemo(setup).filter((part) => part.letters).map((part) => ({ label: PIECE_LABELS[part.piece], letters: part.letters }))
      : [{ label: null, letters: randomPairs(letters, Number(memoKind)) }],
  }))

  const header = (
    <header className="blind-trainer-header">
      {round ? (
        <Button type="button" className="button button-secondary" onClick={() => setRound(null)}>
          <ArrowLeftIcon size={13} /> End round
        </Button>
      ) : null}
      <h1 id="blind-trainer-title">Blindfolded</h1>
      {setup && !round && !cstimerLayout ? <Button type="button" className="button button-secondary" onClick={onOpenSetup}>Lettering and buffers</Button> : null}
    </header>
  )
  const body = !setup ? (
    <Card className="panel blind-round"><BlindSetupPrompt onChoose={onSetup} /></Card>
  ) : round?.kind === 'pairs' ? (
    <PairRound pairs={round.pairs} setup={setup} onSetup={onSetup}
      onResult={(pair, ms) => setPractice(recordPair(pair, ms))} onAgain={startPairs} onDone={() => setRound(null)} />
  ) : round ? (
    <MemoRound key={round.id} parts={round.parts} setup={setup}
      onResult={(result) => setPractice(recordMemo({ ...result, at: Date.now(), kind: round.whole ? 'cube' : 'pairs' }))}
      onAgain={startMemo} onDone={() => setRound(null)} />
  ) : (
    <div className="blind-trainer-cards">
      <Card className="panel blind-trainer-row" aria-labelledby="blind-pairs-title">
        <div className="blind-trainer-controls">
          <h2 id="blind-pairs-title">Letter pairs</h2>
          <p>See a pair, think of its word, then check yourself. {ROUND_PAIRS} pairs a round.</p>
          <div className="blind-trainer-start">
            <div className="blind-trainer-field">
              <span>Pairs</span>
              <Select ariaLabel="Pairs to practice" testId="blind-drill-pairs" value={chosenDrill} onChange={setDrill}
                options={[
                  { value: 'weakest', label: 'Weakest first' },
                  { value: 'any', label: 'Any pair' },
                  ...letters.map((letter) => ({ value: letter, label: `Starting with ${letter}` })),
                ]} />
            </div>
            <Button type="button" className="button button-primary" onClick={startPairs}>Practice pairs</Button>
          </div>
        </div>
        <PairStatistics practice={practice} letters={letters} words={setup.words} />
      </Card>

      <Card className="panel blind-trainer-row" aria-labelledby="blind-memo-title">
        <div className="blind-trainer-controls">
          <h2 id="blind-memo-title">Memo</h2>
          <p>Remember the pairs, then type them back. Memo and recall are timed separately.</p>
          <div className="blind-trainer-start">
            <div className="blind-trainer-field">
              <span>Remember</span>
              <Select ariaLabel="What to remember" testId="blind-memo-kind" value={memoKind} onChange={setMemoKind} options={MEMO_KINDS} />
            </div>
            <Button type="button" className="button button-primary" onClick={startMemo}>Practice memo</Button>
          </div>
        </div>
        <RecentMemos memos={practice.memos} kind={memoKind} letters={letters} words={setup.words} />
      </Card>

      <Card className="panel blind-trainer-row" aria-labelledby="blind-solves-title">
        <div className="blind-trainer-controls">
          <h2 id="blind-solves-title">Timed solves</h2>
          <p>Solve in the Timer. Stop once when your memo is done and again when the cube is.</p>
          <div className="blind-trainer-start">
            <div className="blind-trainer-field">
              <span>Event</span>
              <Select ariaLabel="Blindfolded event" testId="blind-solve-event" value={event} onChange={setEvent}
                options={TIMED_EVENTS.map((id) => ({ value: id, label: getEventLabel(id) }))} />
            </div>
            <Button type="button" className="button button-primary" onClick={() => onTimeSolves(event)}>Open in Timer</Button>
          </div>
        </div>
        <SolvePhases sessions={sessions} event={event} />
      </Card>
    </div>
  )
  return (
    <main className={`blind-trainer${cstimerLayout ? ' is-cstimer' : ''}${onePage ? ' is-one-page' : ''}`}
      aria-labelledby="blind-trainer-title" data-testid="blind-trainer">
      <div className="blind-trainer-content">
        {header}
        {cstimerLayout && !round ? (
          <aside className="blind-trainer-rail" aria-label="Blindfolded practice">
            <Card className="panel blind-trainer-card">
              <h2>Practice</h2>
              <p>Letter pairs, a memo, then timed solves in the Timer. Results stay on this browser.</p>
              {setup ? <Button type="button" className="button button-secondary" onClick={onOpenSetup}>Lettering and buffers</Button> : null}
            </Card>
          </aside>
        ) : null}
        {body}
        {cstimerLayout && showFooter ? <footer className="blind-trainer-footer"><AppVersion /></footer> : null}
      </div>
    </main>
  )
}

function Numbers({ items }: { items: readonly (readonly [label: string, value: string])[] }) {
  return (
    <dl className="blind-trainer-numbers">
      {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  )
}

/** The right side of a row before its first result: what the practice is about. */
function RowIntro({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="blind-trainer-results is-intro">
      <div className="blind-trainer-about"><h3>{title}</h3><p>{text}</p></div>
      {children ? <div className="blind-trainer-detail">{children}</div> : null}
    </div>
  )
}

function PairTiles({ pairs, words }: { pairs: readonly string[]; words: BlindSetup['words'] }) {
  return (
    <ul className="blind-trainer-pairs">
      {pairs.map((pair) => <li key={pair}><b>{pair}</b><small>{wordFor(pair, words) || 'No word'}</small></li>)}
    </ul>
  )
}

/** The plain examples, or other pairs with a word when the person uses other letters. */
function examplePairs(letters: readonly string[], words: BlindSetup['words']): string[] {
  const usable = (pair: string) => Boolean(wordFor(pair, words))
  const pairs = allPairs(letters)
  const examples = EXAMPLE_PAIRS.filter((pair) => pairs.includes(pair) && usable(pair))
  return examples.length === EXAMPLE_PAIRS.length ? examples : pairs.filter(usable).slice(0, EXAMPLE_PAIRS.length)
}

interface Bar {
  key: string | number
  label: string
  missed?: boolean
  title: string
  times: readonly [first: number, second: number]
}

/** Two times for each result, stacked. The oldest is on the left. A hidden table holds the same numbers. */
function TimeBars({ caption, labels, names, bars }: {
  caption: string
  /** What the labels above the bars say. They show only where there is room. */
  labels?: string
  names: readonly [string, string]
  bars: readonly Bar[]
}) {
  const longest = Math.max(1, ...bars.map(({ times }) => times[0] + times[1]))
  return (
    <>
      <div className="blind-trainer-legend">
        <span>{caption}{labels ? <span className="blind-trainer-labels">, {labels}</span> : null}</span>
        {names.map((name) => <span key={name}><i aria-hidden="true" />{name}</span>)}
      </div>
      <div className="blind-trainer-bars" aria-hidden="true">
        {bars.map(({ key, label, missed, title, times }) => (
          <div key={key} title={title}>
            <span className={missed ? 'is-missed' : undefined}>{label}</span>
            <div>
              <i style={{ height: `${(times[1] / longest) * 100}%` }} />
              <i style={{ height: `${(times[0] / longest) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>{caption}</caption>
        <thead><tr>{names.map((name) => <th key={name} scope="col">{name}</th>)}<th scope="col">Result</th></tr></thead>
        <tbody>
          {bars.map(({ key, label, times }) => (
            <tr key={key}><td>{formatTime(times[0])}</td><td>{formatTime(times[1])}</td><td>{label}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

function PairStatistics({ practice, letters, words }: { practice: BlindPractice; letters: readonly string[]; words: BlindSetup['words'] }) {
  const pairs = allPairs(letters)
  const seen = pairs.filter((pair) => practice.pairs[pair])
  if (!seen.length) {
    const examples = examplePairs(letters, words).slice(0, 8)
    return examples.length ? (
      <RowIntro title="Some of the words" text="Pairs start with a word. Change any of them in Lettering and buffers.">
        <PairTiles pairs={examples} words={words} />
      </RowIntro>
    ) : <RowIntro title="No words yet" text="Add a word for each pair in Lettering and buffers, or during a round." />
  }
  const results = seen.map((pair) => practice.pairs[pair]!)
  const times = results.flatMap(({ meanMs }) => (meanMs === null ? [] : [meanMs]))
  const total = results.reduce((sum, result) => sum + result.seen, 0)
  const known = total - results.reduce((sum, result) => sum + result.missed, 0)
  const weakest = [...seen].sort((a, b) => weakness(practice.pairs[b]) - weakness(practice.pairs[a])).slice(0, WEAKEST_PAIRS)
  return (
    <div className="blind-trainer-results">
      <Numbers items={[
        ['Practiced', `${seen.length} of ${pairs.length}`],
        ['Known', `${Math.round((known / total) * 100)}%`],
        ['Mean time', formatOptionalTime(times.length ? times.reduce((sum, ms) => sum + ms, 0) / times.length : null)],
      ]} />
      <div className="blind-trainer-detail">
        <h3>Weakest pairs</h3>
        <PairTiles pairs={weakest} words={words} />
      </div>
    </div>
  )
}

function RecentMemos({ memos, kind, letters, words }: {
  memos: readonly MemoResult[]
  kind: string
  letters: readonly string[]
  words: BlindSetup['words']
}) {
  const recent = memos.filter((memo) => memoKindOf(memo) === kind).slice(0, RECENT_MEMOS)
  if (!recent.length) {
    const examples = examplePairs(letters, words)
    return kind === 'cube' ? (
      <RowIntro title="What you will see" text="The corners and edges of a mixed cube, as pairs. Hide the words to make it harder.">
        {examples.length ? <>
          <h3>Corners</h3>
          <PairTiles pairs={examples.slice(0, 3)} words={words} />
          <h3>Edges</h3>
          <PairTiles pairs={examples.slice(3)} words={words} />
        </> : null}
      </RowIntro>
    ) : (
      <RowIntro title="What you will see" text={`${kind} random pairs in a row. Hide the words to make it harder.`}>
        {examples.length ? <PairTiles pairs={examples.slice(0, 5)} words={words} /> : null}
      </RowIntro>
    )
  }
  const sum = (value: (memo: MemoResult) => number) => recent.reduce((total, memo) => total + value(memo), 0)
  return (
    <div className="blind-trainer-results">
      <Numbers items={[
        ['Mean memo', formatTime(sum((memo) => memo.memoMs) / recent.length)],
        ['Mean recall', formatTime(sum((memo) => memo.recallMs) / recent.length)],
        ['Pairs right', `${sum((memo) => memo.right)} of ${sum((memo) => memo.pairs)}`],
      ]} />
      <div className="blind-trainer-detail">
        <TimeBars caption={recent.length === 1 ? 'Last memo' : `Last ${recent.length} memos`} labels="pairs right" names={['Memo', 'Recall']}
          bars={[...recent].reverse().map((memo) => ({
            key: memo.at,
            label: `${memo.right}/${memo.pairs}`,
            title: `${new Date(memo.at).toLocaleString()}: memo ${formatTime(memo.memoMs)}, recall ${formatTime(memo.recallMs)}`,
            times: [memo.memoMs, memo.recallMs],
          }))} />
      </div>
    </div>
  )
}

/** Sessions that split a solve in two, which is how CubeLab times memo and execution. */
const timesMemo = (session: Session, event: PuzzleEvent) => session.event === event && sessionPhases(session)?.length === 2

function SolvePhases({ sessions, event }: { sessions: readonly Session[]; event: PuzzleEvent }) {
  const recent = useMemo(() => sessions.filter((session) => timesMemo(session, event)).flatMap((session) => session.solves)
    .sort((a, b) => b.createdAt - a.createdAt).slice(0, TIMED_SOLVES), [event, sessions])
  if (!recent.length) return (
    <RowIntro title="One solve, two times" text="Your means show here after your first solve.">
      <div className="blind-trainer-split">
        <div><b>Memo</b><b>Execution</b></div>
        <div><span>Start</span><span>Stop once</span><span>Stop again</span></div>
      </div>
    </RowIntro>
  )
  const means = phaseMeans(recent, 2)
  const bars = [...recent].reverse().flatMap((solve): Bar[] => {
    const times = phaseTimes(solve, 2)
    if (!times) return []
    const [memo, execution] = times as [number, number]
    const dnf = solve.penalty === 'dnf'
    return [{
      key: solve.id,
      label: dnf ? 'DNF' : `${formatTime(solve.rawMs)}${solve.penalty === '+2' ? '+2' : ''}`,
      missed: dnf,
      title: `${new Date(solve.createdAt).toLocaleString()}: memo ${formatTime(memo)}, execution ${formatTime(execution)}`,
      times: [memo, execution],
    }]
  })
  return (
    <div className="blind-trainer-results">
      <Numbers items={[
        ['Mean memo', formatOptionalTime(means?.[0] ?? null)],
        ['Mean execution', formatOptionalTime(means?.[1] ?? null)],
        ['Solved', `${recent.filter((solve) => solve.penalty !== 'dnf').length} of ${recent.length}`],
      ]} />
      <div className="blind-trainer-detail">
        <TimeBars caption={`Last ${formatSolveCount(recent.length)}. Means leave out DNFs.`} names={['Memo', 'Execution']} bars={bars} />
      </div>
    </div>
  )
}

/**
 * A step of a round. It takes the focus, so the keys work at once. Space and
 * Enter do the main action; a focused button or field keeps its own keys.
 */
function RoundStep({ children, label, keys }: {
  children: ReactNode
  label: string
  keys: Readonly<Record<string, () => void>>
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus({ preventScroll: true }) }, [])
  return (
    <div ref={ref} className="blind-round" role="group" aria-label={label} tabIndex={-1} onKeyDown={(event) => {
      // Enter finishes a word, and the keys go back to the round.
      if (event.key === 'Enter' && event.target instanceof HTMLInputElement) event.currentTarget.focus({ preventScroll: true })
      if (event.target !== event.currentTarget || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return
      const action = keys[event.key === 'Enter' ? ' ' : event.key.toLowerCase()]
      if (!action) return
      event.preventDefault()
      action()
    }}>{children}</div>
  )
}

function PairRound({ pairs, setup, onSetup, onResult, onAgain, onDone }: {
  pairs: readonly string[]
  setup: BlindSetup
  onSetup: (setup: BlindSetup) => void
  onResult: (pair: string, ms: number | null) => void
  onAgain: () => void
  onDone: () => void
}) {
  const [answers, setAnswers] = useState<{ pair: string; ms: number | null }[]>([])
  const [recallMs, setRecallMs] = useState<number | null>(null)
  const shownAt = useRef(0)
  const pair = pairs[answers.length]
  useEffect(() => { shownAt.current = performance.now() }, [pair])

  if (!pair) {
    const known = answers.flatMap(({ ms }) => (ms === null ? [] : [ms]))
    const missed = answers.filter(({ ms }) => ms === null)
    return (
      <Card className="panel">
        <RoundStep key="done" label="Round finished" keys={{ ' ': () => { setAnswers([]); onAgain() } }}>
          <h2>{known.length} of {answers.length} known</h2>
          <p>{known.length ? `${formatTime(known.reduce((sum, ms) => sum + ms, 0) / known.length)} for a word on average.` : 'Every pair was missed this time.'}</p>
          {missed.length ? (
            <section aria-label="Missed pairs">
              <h3>Missed</h3>
              <ol className="blind-pairs">
                {missed.map((answer) => <li key={answer.pair}><b>{answer.pair}</b><small>{wordFor(answer.pair, setup.words)}</small></li>)}
              </ol>
            </section>
          ) : null}
          <div className="blind-round-actions">
            <Button type="button" className="button button-primary" onClick={() => { setAnswers([]); onAgain() }}>Another round</Button>
            <Button type="button" className="button button-secondary" onClick={onDone}>Done</Button>
          </div>
        </RoundStep>
      </Card>
    )
  }

  const reveal = () => setRecallMs(performance.now() - shownAt.current)
  const answer = (known: boolean) => {
    const ms = known ? recallMs : null
    onResult(pair, ms)
    setAnswers([...answers, { pair, ms }])
    setRecallMs(null)
  }
  const word = wordFor(pair, setup.words)
  return (
    <Card className="panel">
      {recallMs === null ? (
        <RoundStep key={`${pair}-ask`} label={`Pair ${answers.length + 1} of ${pairs.length}`} keys={{ ' ': reveal }}>
          <p>{answers.length + 1} of {pairs.length}</p>
          <div className="blind-round-pair" data-testid="blind-drill-pair">{pair}</div>
          <div className="blind-round-word" />
          <div className="blind-round-actions">
            <Button type="button" className="button button-primary" onClick={reveal}>Show word</Button>
          </div>
          <p className="blind-round-keys">Press Space when you have the word.</p>
        </RoundStep>
      ) : (
        <RoundStep key={`${pair}-answer`} label={`Word for ${pair}`} keys={{ ' ': () => answer(true), m: () => answer(false) }}>
          <p>{formatTime(recallMs)}</p>
          <div className="blind-round-pair">{pair}</div>
          <div className="blind-round-word" role="status" data-testid="blind-drill-word">{word || 'No word yet'}</div>
          <div className="blind-round-actions">
            <Button type="button" className="button button-primary" onClick={() => answer(true)}>Knew it</Button>
            <Button type="button" className="button button-secondary" onClick={() => answer(false)}>Missed it</Button>
          </div>
          <p className="blind-round-keys">Space for known, M for missed.</p>
          <p>Your own word:</p>
          <WordInput pair={pair} setup={setup} onChange={onSetup} label={`Your word for ${pair}`} />
        </RoundStep>
      )}
    </Card>
  )
}

function MemoRound({ parts, setup, onResult, onAgain, onDone }: {
  parts: readonly MemoPart[]
  setup: BlindSetup
  onResult: (result: Pick<MemoResult, 'pairs' | 'right' | 'memoMs' | 'recallMs'>) => void
  onAgain: () => void
  onDone: () => void
}) {
  const id = useId()
  const [showWords, setShowWords] = useState(true)
  const [memoMs, setMemoMs] = useState<number | null>(null)
  const [recalled, setRecalled] = useState<readonly string[]>(() => parts.map(() => ''))
  const [result, setResult] = useState<{ marks: boolean[][]; recallMs: number } | null>(null)
  const stepAt = useRef(0)
  const first = useRef<HTMLInputElement>(null)
  useEffect(() => {
    stepAt.current = performance.now()
    if (memoMs !== null) first.current?.focus()
  }, [memoMs])

  if (memoMs === null) {
    const finish = () => setMemoMs(performance.now() - stepAt.current)
    return (
      <Card className="panel">
        <RoundStep key="memo" label="Memorize" keys={{ ' ': finish }}>
          {parts.map((part) => (
            <section key={part.label ?? 'pairs'} aria-label={part.label ?? 'Pairs'}>
              {part.label ? <h3>{part.label}</h3> : null}
              <PairList letters={part.letters} words={showWords ? setup.words : null} />
            </section>
          ))}
          <div className="blind-round-actions">
            <Button type="button" className="button button-primary" onClick={finish}>I have it</Button>
            <Toggle type="button" className="button button-secondary" aria-pressed={showWords}
              onClick={(event) => {
                setShowWords(!showWords)
                event.currentTarget.closest<HTMLElement>('.blind-round')?.focus({ preventScroll: true })
              }}>{showWords ? 'Hide words' : 'Show words'}</Toggle>
          </div>
          <p className="blind-round-keys">Press Space when you have it.</p>
        </RoundStep>
      </Card>
    )
  }

  if (!result) {
    const check = (event: FormEvent) => {
      event.preventDefault()
      const recallMs = performance.now() - stepAt.current
      const marks = parts.map((part, index) => markRecall(part.letters, recalled[index]!, setup.words))
      const all = marks.flat()
      setResult({ marks, recallMs })
      onResult({ pairs: all.length, right: all.filter(Boolean).length, memoMs, recallMs })
    }
    return (
      <Card className="panel">
        <form className="blind-round" onSubmit={check}>
          <h2>Type it back</h2>
          <div className="blind-round-recall">
            {parts.map((part, index) => (
              <label key={part.label ?? 'pairs'} htmlFor={`${id}-${index}`}>
                {part.label ?? 'Pairs'}
                <Input ref={index === 0 ? first : undefined} id={`${id}-${index}`} className="blind-word-input" value={recalled[index]}
                  placeholder="Letters or words" autoCapitalize="characters" autoComplete="off" autoCorrect="off" spellCheck={false}
                  onKeyDown={(event) => {
                    // Enter goes on to a field that is still empty before it finishes the round.
                    const empty = event.key === 'Enter' ? [...event.currentTarget.form!.querySelectorAll('input')]
                      .find((field) => field !== event.currentTarget && !field.value.trim()) : undefined
                    if (!empty) return
                    event.preventDefault()
                    empty.focus()
                  }}
                  onChange={(event) => setRecalled(recalled.map((text, each) => (each === index ? event.target.value : text)))} />
              </label>
            ))}
          </div>
          <div className="blind-round-actions"><Button type="submit" className="button button-primary">Check</Button></div>
        </form>
      </Card>
    )
  }

  const all = result.marks.flat()
  return (
    <Card className="panel">
      <RoundStep key="result" label="Memo result" keys={{ ' ': onAgain }}>
        <h2 role="status">{all.filter(Boolean).length} of {all.length} pairs right</h2>
        <Numbers items={[
          ['Memo', formatTime(memoMs)], ['Recall', formatTime(result.recallMs)], ['Total', formatTime(memoMs + result.recallMs)],
        ]} />
        {parts.map((part, index) => (
          <section key={part.label ?? 'pairs'} aria-label={part.label ?? 'Pairs'}>
            {part.label ? <h3>{part.label}</h3> : null}
            <PairList letters={part.letters} words={setup.words} marks={result.marks[index]} />
          </section>
        ))}
        <div className="blind-round-actions">
          <Button type="button" className="button button-primary" onClick={onAgain}>Another memo</Button>
          <Button type="button" className="button button-secondary" onClick={onDone}>Done</Button>
        </div>
      </RoundStep>
    </Card>
  )
}
