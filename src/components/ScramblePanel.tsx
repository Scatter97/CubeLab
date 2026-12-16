import { copyText } from '../lib/clipboard'
import { toolLabel, type CurrentTool } from '../lib/tools'
import { WrenchIcon, ArrowLeftIcon, ArrowRightIcon } from './Icons'
import type { ScrambleAlignment, PuzzleEvent } from '../types'
import { getEventLabel } from '../lib/events'

interface ScramblePanelProps {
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
  alignment?: ScrambleAlignment
  limitHeight?: boolean
  /** True when the text is a custom-event placeholder, not a real scramble. */
  placeholder?: boolean
  activeTool: CurrentTool
  toolPanelOpen: boolean
  onToggleToolPanel: () => void
}

export function ScramblePanel({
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
  alignment,
  limitHeight = false,
  placeholder = false,
  activeTool,
  toolPanelOpen,
  onToggleToolPanel,
}: ScramblePanelProps) {
  const handleCopy = async () => {
    if (!scramble) return
    const didCopy = await copyText(scramble)
    onNotify(didCopy ? 'Scramble copied to clipboard' : 'Could not copy the scramble')
  }

  const canActivate = Boolean(scramble) && !placeholder

  return (
    <section className="panel scramble-panel" aria-labelledby="scramble-title">
      <div className="scramble-header">
        <div className="section-heading">
          <h2 id="scramble-title" className="scramble-heading">
            Scramble
          </h2>
          <span className="scramble-badge">
            {getEventLabel(event)}
          </span>
        </div>

        <div className="scramble-tools">
          <button
            type="button"
            className="icon-button"
            onClick={onPrevious}
            disabled={!canNavigate || !hasPrevious}
            aria-label="Last scramble"
            title="Last scramble"
          >
            <ArrowLeftIcon size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onNext}
            disabled={!canNavigate}
            aria-label="Next scramble"
            title="Next scramble"
          >
            <ArrowRightIcon size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={onToggleToolPanel}
            aria-label={`${toolPanelOpen ? 'Hide' : 'Show'} current tool panel: ${toolLabel(activeTool)}`}
            aria-expanded={toolPanelOpen}
            aria-controls="tool-panel"
            title={toolPanelOpen ? 'Hide tool panel' : 'Show tool panel'}
            data-testid="current-tool-button"
          >
            <WrenchIcon size={17} />
          </button>
        </div>
      </div>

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
              alignment ? ` is-aligned-${alignment}` : ''
            }${limitHeight ? ' is-height-limited' : ''}`}
            aria-live="polite"
          >
            {scramble}
          </p>
        ) : error ? (
          <div className="scramble-error" role="alert">
            <span>{error}</span>
            <button type="button" className="text-button" onClick={onRetry}>
              Retry
            </button>
            {showReload ? (
              <button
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
              </button>
            ) : null}
          </div>
        ) : (
          <div className="scramble-skeleton" aria-label="Generating scramble">
            <span />
            <span />
          </div>
        )}
      </div>

      {error && scramble ? (
        <div className="scramble-footer">
          <span className="scramble-footer-error" role="alert">
            {error}
          </span>
          <button type="button" className="text-button" onClick={onRetry}>
            Retry
          </button>
          {showReload ? (
            <button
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
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}