import type { SiteReset } from '../hooks/useSiteReset'
import { ConfirmDialog } from './ConfirmDialog'

/** Progress of a site reset in this tab or another, and what to do if it fails. */
export function SiteResetStatus({ reset }: { reset: SiteReset }) {
  const { phase, result, remotePhase } = reset
  return (
    <>
      {phase === 'resetting' || remotePhase ? (
        <div
          className="dialog-loading-overlay"
          data-testid="site-reset-progress"
          role="status"
          aria-live="polite"
        >
          {phase === 'resetting'
            ? 'Resetting CubeLab…'
            : remotePhase === 'failed'
              ? 'Another CubeLab tab could not finish resetting site data. This tab is locked to prevent stale writes. Retry or close that tab.'
              : 'Another CubeLab tab is resetting site data…'}
        </div>
      ) : null}

      {phase === 'failed' && result ? (
        <ConfirmDialog
          open
          eyebrow="Developer · Danger zone"
          title="Reset could not finish"
          description={
            <>
              CubeLab did not report success. Google Drive synchronization
              remains disabled, local sign-in remains blocked, and other
              CubeLab tabs stay locked to prevent stale writes. Close other
              CubeLab tabs, then retry.
            </>
          }
          details={
            <ul>
              {result.errors.map((error, index) => (
                <li key={`${index}-${error}`}>{error}</li>
              ))}
            </ul>
          }
          cancelLabel="Reload without finishing"
          confirmLabel="Retry reset"
          onCancel={reset.abandon}
          onConfirm={reset.confirm}
        />
      ) : null}
    </>
  )
}
