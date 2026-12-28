import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Button, Input } from '@/components/ui/elements'
import { copyText } from '../lib/clipboard'
import { EVENT_MENU_GROUPS, formatEventOptionLabel, getEventLabel, getEventOptions, isUnscrambledEvent } from '../lib/events'
import { generateScramble } from '../lib/scramble'
import { parseSheetCount, scrambleSheetText, SCRAMBLE_SHEET_DEFAULT, SCRAMBLE_SHEET_MAX } from '../lib/scrambleSheet'
import type { PuzzleEvent } from '../types'
import { AdaptiveSelect } from './ShadcnSelectAdapter'
import './scramble-sheet.css'

interface Props {
  event: PuzzleEvent
  cubeSize?: number
  /** Pauses the sheet, so it never competes with a running solve. */
  disabled: boolean
  onNotify?: (message: string) => void
}

interface Sheet {
  event: PuzzleEvent
  count: number
  scrambles: string[]
  state: 'working' | 'stopped' | 'failed'
}

/** The event menu without MISC, which has no scrambles. */
function eventGroups() {
  const groups: { label: string; options: { value: string; label: string }[] }[] = []
  for (const item of getEventOptions()) {
    const group = EVENT_MENU_GROUPS.find(({ first }) => first === item.id)
    if (group) groups.push({ label: group.label, options: [] })
    if (!isUnscrambledEvent(item.id)) groups.at(-1)?.options.push({ value: item.id, label: formatEventOptionLabel(item) })
  }
  return groups
}

/** Outlives the panel, so another tool or page does not lose the sheet. */
let kept: Sheet | null = null

/** Prints only the sheet, which the page keeps hidden on screen. */
function printSheet() {
  const root = document.documentElement
  root.dataset.printing = 'scramble-sheet'
  window.addEventListener('afterprint', () => { delete root.dataset.printing }, { once: true })
  window.print()
}

export function ScrambleSheetTool({ event: sessionEvent, cubeSize, disabled, onNotify }: Props) {
  // The session's event until the person picks another one.
  const [picked, setPicked] = useState<PuzzleEvent | null>(null)
  const [count, setCount] = useState(String(SCRAMBLE_SHEET_DEFAULT))
  const [sheet, setSheet] = useState<Sheet | null>(() => kept)
  const event = picked ?? sessionEvent
  const amount = parseSheetCount(count)
  const made = sheet?.scrambles.length ?? 0
  const working = sheet?.state === 'working' && made < sheet.count

  useEffect(() => { kept = sheet }, [sheet])
  useEffect(() => {
    if (!sheet || !working || disabled) return
    const request = new AbortController()
    generateScramble(sheet.event, { cubeSize, signal: request.signal }).then(
      (scramble) => {
        if (!request.signal.aborted) setSheet({ ...sheet, scrambles: [...sheet.scrambles, scramble] })
      },
      () => {
        if (!request.signal.aborted) setSheet({ ...sheet, state: 'failed' })
      },
    )
    return () => request.abort()
  }, [cubeSize, disabled, sheet, working])

  const title = sheet ? `${getEventLabel(sheet.event)} scrambles` : ''
  const list = sheet?.scrambles.map((scramble, index) => <li key={index}>{scramble}</li>)

  return (
    <div className="scramble-sheet" data-testid="scramble-sheet-tool">
      <div className="scramble-sheet-setup">
        <AdaptiveSelect
          ariaLabel="Scramble sheet event"
          value={event}
          disabled={disabled || working}
          onChange={(value) => setPicked(value as PuzzleEvent)}
          shadcnClassName="w-full"
          optionGroups={eventGroups()}
        />
        <Input
          type="text" inputMode="numeric" aria-label="Number of scrambles" value={count}
          disabled={disabled || working} aria-invalid={amount === null}
          title={`1 to ${SCRAMBLE_SHEET_MAX}`}
          onChange={(change) => setCount(change.target.value)}
        />
        {working ? (
          <Button type="button" className="button button-secondary button-small"
            onClick={() => setSheet({ ...sheet, state: 'stopped' })}>Stop</Button>
        ) : (
          <Button type="button" className="button button-primary button-small"
            disabled={disabled || amount === null || isUnscrambledEvent(event)}
            onClick={() => setSheet({ event, count: amount!, scrambles: [], state: 'working' })}>Make</Button>
        )}
      </div>
      <p className="tool-note" role="status">
        {amount === null ? `Enter a number from 1 to ${SCRAMBLE_SHEET_MAX}.`
          : sheet?.state === 'failed' ? `Could not make more scrambles. ${made} of ${sheet.count} are ready.`
            : working ? `${disabled ? 'Paused at' : 'Made'} ${made} of ${sheet.count}`
              : sheet ? `${made} ${title}` : 'Make scrambles to copy or print.'}
      </p>
      {sheet && made ? (
        <>
          <ol className="scramble-sheet-list" tabIndex={0} aria-label={title}>{list}</ol>
          <div className="scramble-sheet-actions">
            <Button type="button" className="button button-secondary button-small" disabled={disabled}
              onClick={() => void copyText(scrambleSheetText(sheet.scrambles, sheet.event)).then((copied) =>
                onNotify?.(copied ? `${made} scrambles copied` : 'Could not copy the scrambles'))}>Copy</Button>
            <Button type="button" className="button button-secondary button-small" disabled={disabled}
              onClick={printSheet}>Print</Button>
          </div>
          {createPortal(
            <section className="scramble-sheet-print" aria-hidden="true">
              <h1>{title}</h1>
              <ol>{list}</ol>
            </section>,
            document.body,
          )}
        </>
      ) : null}
    </div>
  )
}
