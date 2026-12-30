import { Toggle } from '@/components/ui/controls'
import { Button, Card, Textarea } from '@/components/ui/elements'
import { MAX_CUBE_SIZE } from '../lib/cubeNet'
import { useMemo, useRef, useState } from 'react'
import { copyText, SCRAMBLE_COPIED } from '../lib/clipboard'
import type { ScrambleListPosition } from '../hooks/useScramble'
import { parseScrambles, SCRAMBLE_LIST_MAX_LENGTH } from '../lib/scrambleList'
import { CloseIcon, WrenchIcon, ArrowLeftIcon, ArrowRightIcon, PencilIcon } from './Icons'
import { ScrambleMoves } from './ScrambleMoves'
import type { ScrambleSeedController } from '../hooks/useScrambleSeed'
import type { ScrambleAlignment, PuzzleEvent } from '../types'
import { getEventLabel } from '../lib/events'
import { AdaptiveSelect } from './ShadcnSelectAdapter'
import './scramble-list.css'

interface ScramblePanelProps {
  cubeSize?: number
  onChangeCubeSize?: (size: number) => void
  closeButton?: React.ReactNode
  resizeHandle?: React.ReactNode
  event: PuzzleEvent
  scramble: string | null
  isLoading: boolean
  error: string | null
  canNavigate: boolean
  onNext: () => void
  onRetry: () => void
  /** Show the explicit fallback once repeated retries cannot recover. */
  showReload?: boolean
  canReload?: boolean
  onReload?: () => void
  onNotify: (message: string) => void
  hasPrevious: boolean
  onPrevious: () => void
  /** True when a hand-entered scramble may replace the displayed one. */
  canEnter: boolean
  /** Receives the cleaned scrambles the user typed or pasted, in order. */
  onEnter: (scrambles: string[]) => void
  list?: ScrambleListPosition | null
  onLeaveList?: () => void
  /** The seed named beside the event. The Seeded Scrambles tool controls it. */
  seed?: Pick<ScrambleSeedController, 'code' | 'endedCode'>
  /** The displayed scramble's place in the seed. */
  seedNumber?: number | null
  alignment?: ScrambleAlignment
  limitHeight?: boolean
  /** True when the text is a custom-event placeholder, not a real scramble. */
  placeholder?: boolean
  allToolsOpen?: boolean
  addToolRef?: React.Ref<HTMLButtonElement>
  onAddToolPanel: () => void
  /** Shown first among the buttons while time cues are on and the Metronome is closed. */
  timeCuesIndicator?: React.ReactNode
  /** Hide the scramble text. Virtual Cube applies the scramble itself. */
  hideBody?: boolean
}

export function ScramblePanel({
  cubeSize,
  onChangeCubeSize,
  closeButton,
  resizeHandle,
  event,
  scramble,
  isLoading,
  error,
  canNavigate,
  onNext,
  onRetry,
  showReload = false,
  canReload = true,
  onReload,
  onNotify,
  hasPrevious,
  onPrevious,
  canEnter,
  onEnter,
  seed,
  seedNumber = null,
  list,
  onLeaveList,
  alignment,
  limitHeight = false,
  placeholder = false,
  allToolsOpen,
  addToolRef,
  onAddToolPanel,
  timeCuesIndicator,
  hideBody = false,
}: ScramblePanelProps) {
  const handleCopy = async () => {
    if (!scramble) return
    const didCopy = await copyText(scramble)
    onNotify(didCopy ? SCRAMBLE_COPIED : 'Could not copy the scramble')
  }

  const canActivate = Boolean(scramble) && !placeholder

  // The entry box belongs to one event. A timer start or an event change
  // closes it, so it cannot reappear later holding a stale draft.
  const [enteringFor, setEnteringFor] = useState<PuzzleEvent | null>(null)
  const [draft, setDraft] = useState('')
  const enterButtonRef = useRef<HTMLButtonElement>(null)
  if (enteringFor !== null && (!canEnter || enteringFor !== event)) setEnteringFor(null)
  const entering = canEnter && enteringFor === event

  const closeEntry = () => {
    setEnteringFor(null)
    // Focus returns to the button, where Space stays reserved for the timer.
    enterButtonRef.current?.focus()
  }

  const drafted = useMemo(() => entering ? parseScrambles(draft, event) : [], [draft, entering, event])
  const submitEntry = () => {
    if (drafted.length) onEnter(drafted)
    closeEntry()
  }

  return (
    <Card className="panel scramble-panel timer-scramble" aria-labelledby="scramble-title">
      <h2 id="scramble-title" className="sr-only">Scramble</h2>
      <span className="scramble-badge">
        {getEventLabel(event)}
        {event === 'cubennn' && (
          <AdaptiveSelect
            ariaLabel="Cube size"
            value={String(cubeSize)}
            disabled={!canNavigate || entering}
            size="sm"
            shadcnClassName="shadcn-badge-select"
            options={Array.from({ length: MAX_CUBE_SIZE - 1 }, (_, i) => ({
              value: String(i + 2),
              label: `${i + 2}×${i + 2}`,
            }))}
            onChange={(value) => onChangeCubeSize?.(Number(value))}
          />
        )}
        {seed?.code && seedNumber !== null && (
          <span className="scramble-seed" title={`Seed ${seed.code}`} data-testid="seed-marker">
            <span className="sr-only">Seed </span>
            <span className="scramble-seed-code">{seed.code}</span>
            {` #${seedNumber}`}
          </span>
        )}
        {seed?.endedCode && <span className="scramble-seed">Seed stopped</span>}
        {list && !entering ? (
          <span className="scramble-list" data-testid="scramble-list">
            {list.position} of {list.total}
            <button type="button" disabled={!canNavigate} aria-label="Skip the rest of the list"
              title="Skip the rest of the list" onClick={onLeaveList}>
              <CloseIcon size={11} />
            </button>
          </span>
        ) : null}
      </span>

      {entering ? (
        <div className="scramble-body is-entering">
          <Textarea
            className="scramble-entry"
            rows={1}
            value={draft}
            maxLength={SCRAMBLE_LIST_MAX_LENGTH}
            aria-label="Scramble to use"
            aria-describedby="scramble-entry-count"
            placeholder="Type or paste one or more scrambles, then press Enter"
            autoFocus
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="done"
            data-testid="scramble-entry"
            onChange={(change) => setDraft(change.target.value)}
            onKeyDown={(press) => {
              if (press.key === 'Escape') {
                press.preventDefault()
                closeEntry()
              } else if (press.key === 'Enter' && !press.shiftKey && !press.nativeEvent.isComposing) {
                press.preventDefault()
                if (!press.repeat) submitEntry()
              }
            }}
          />
          <span className="scramble-entry-count" id="scramble-entry-count" aria-live="polite">
            {drafted.length > 1 ? `${drafted.length} scrambles, used in order` : null}
          </span>
        </div>
      ) : hideBody ? (
        scramble ? (
          <p className="sr-only" aria-live="polite">{scramble}</p>
        ) : error ? (
          <div className="scramble-error" role="alert">
            <span>{error}</span>
            <Button type="button" className="text-button" onClick={onRetry}>
              Retry
            </Button>
          </div>
        ) : null
      ) : (
        <div
          className="scramble-body"
          aria-busy={isLoading && !scramble}
          role={canActivate ? 'button' : undefined}
          tabIndex={canActivate ? 0 : undefined}
          aria-label={canActivate ? `Copy scramble: ${scramble}` : undefined}
          title={canActivate ? 'Copy scramble' : undefined}
          onClick={canActivate ? handleCopy : undefined}
          onKeyDown={(event) => {
            // Space remains reserved for the timer; Enter activates the
            // scramble action for keyboard users.
            if (!canActivate || event.repeat || event.key !== 'Enter') return
            event.preventDefault()
            void handleCopy()
          }}
        >
          {scramble ? (
            <p
              className={`scramble-text${
                placeholder ? ' is-placeholder' : ''
              }${
                scramble.includes('\n') ? ' is-multi-cube' : ''
              }${
                alignment ? ` is-aligned-${alignment}` : ''
              }${limitHeight ? ' is-height-limited' : ''}`}
              data-long-scramble={scramble.length > 280 || undefined}
              aria-live="polite"
            >
              <ScrambleMoves text={scramble} />
            </p>
          ) : error ? (
            <div className="scramble-error" role="alert">
              <span>{error}</span>
              <Button type="button" className="text-button" onClick={onRetry}>
                Retry
              </Button>
              {showReload ? (
                <Button
                  type="button"
                  className="text-button"
                  onClick={onReload}
                  disabled={!canReload}
                  title={
                    canReload
                      ? undefined
                      : 'Reload is available when the timer is idle and local data is saved.'
                  }
                >
                  Reload to recover
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="scramble-skeleton" aria-label="Generating scramble">
              <span />
              <span />
            </div>
          )}
        </div>
      )}

      <div className="scramble-tools">
        {timeCuesIndicator}
        <Button
          type="button"
          className="icon-button"
          onClick={onPrevious}
          disabled={!canNavigate || !hasPrevious}
          aria-label="Last scramble"
          title="Last scramble"
        >
          <ArrowLeftIcon size={17} />
        </Button>
        <Button
          type="button"
          className="icon-button"
          onClick={onNext}
          disabled={!canNavigate}
          aria-label="Next scramble"
          title="Next scramble"
        >
          <ArrowRightIcon size={17} />
        </Button>
        <Toggle
          ref={enterButtonRef}
          type="button"
          className="icon-button"
          onClick={() => {
            if (entering) {
              closeEntry()
              return
            }
            setDraft('')
            setEnteringFor(event)
          }}
          disabled={!canEnter}
          aria-label="Enter scramble"
          aria-pressed={entering}
          title={entering ? 'Cancel scramble entry' : 'Enter a scramble'}
        >
          <PencilIcon size={17} />
        </Toggle>
        {closeButton ?? (
          <Button
            type="button"
            className="icon-button"
            ref={addToolRef}
            onClick={onAddToolPanel}
            aria-label="Add tool panel"
            disabled={allToolsOpen}
            title={allToolsOpen ? 'All tools are open' : 'Add tool panel'}
            data-testid="current-tool-button"
          >
            <WrenchIcon size={17} />
          </Button>
        )}
      </div>

      {error && scramble ? (
        <div className="scramble-footer">
          <span className="scramble-footer-error" role="alert">
            {error}
          </span>
          <Button type="button" className="text-button" onClick={onRetry}>
            Retry
          </Button>
          {showReload ? (
            <Button
              type="button"
              className="text-button"
              onClick={onReload}
              disabled={!canReload}
              title={
                canReload
                  ? undefined
                  : 'Reload is available when the timer is idle and local data is saved.'
              }
            >
              Reload to recover
            </Button>
          ) : null}
        </div>
      ) : null}
      {resizeHandle}
    </Card>
  )
}