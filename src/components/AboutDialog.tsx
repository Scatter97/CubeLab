import { Button } from '@/components/ui/elements'
import { useId } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { CUBELAB_VERSION } from '../lib/version'
import { CloseIcon, InfoIcon } from './Icons'
import { LegalLinks } from './LegalLinks'
import { VersionHistory } from './VersionHistory'

interface AboutInfoProps {
  headingId: string
  headingLevel?: 'h3' | 'h4'
}

export function AboutInfo({ headingId, headingLevel = 'h4' }: AboutInfoProps) {
  const Heading = headingLevel
  return (
    <section className="settings-section" aria-labelledby={headingId}>
      <Heading className="settings-subheading" id={headingId}>
        Version and legal
      </Heading>
      <dl className="settings-about">
        <div>
          <dt>Version</dt>
          <dd>{CUBELAB_VERSION}</dd>
        </div>
      </dl>
      <VersionHistory />
      <p className="legal-links">
        <a href="/third-party-licenses.txt" target="_blank" rel="noopener noreferrer">
          Open-source notices
        </a>
      </p>
      <LegalLinks className="settings-legal-links" />
    </section>
  )
}

interface AboutDialogProps {
  open: boolean
  onClose: () => void
}

export function AboutDialog({ open, onClose }: AboutDialogProps) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const titleId = useId()
  const sectionTitleId = useId()

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog about-dialog"
      aria-labelledby={titleId}
      data-testid="about-dialog"
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === dialogRef.current) onClose()
      }}
    >
      {open ? (
        <div className="dialog-content settings-content">
          <header className="settings-header about-dialog-header">
            <h2 id={titleId} className="about-dialog-title">
              <InfoIcon size={18} />
              <span>About</span>
            </h2>
            <Button
              type="button"
              className="icon-button settings-close"
              aria-label="Close about"
              title="Close about"
              onClick={onClose}
              data-testid="about-close"
            >
              <CloseIcon size={16} />
            </Button>
          </header>

          <div className="about-dialog-body">
            <AboutInfo headingId={sectionTitleId} headingLevel="h3" />
          </div>

          <footer className="settings-footer">
            <Button
              type="button"
              className="button button-secondary"
              onClick={onClose}
              data-testid="about-done"
            >
              Done
            </Button>
          </footer>
        </div>
      ) : null}
    </dialog>
  )
}
