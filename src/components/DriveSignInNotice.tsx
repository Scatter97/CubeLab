import { Button } from '@/components/ui/elements'
import { useId, useState } from 'react'
import { popupHelp } from '../lib/popupHelp'

export function DriveSignInNotice({ reason, message, onSignIn, onDismiss }: {
  reason: 'blocked' | 'account' | 'redirect'
  message: string
  onSignIn: () => void
  onDismiss: () => void
}) {
  const [open, setOpen] = useState(false)
  const helpId = useId()
  const help = reason === 'blocked' && open ? popupHelp(navigator, window.location.host) : null
  return <div className="training-notice drive-sign-in-notice" role="status" data-testid="drive-sign-in-notice">
    <span>{message}</span>
    <Button type="button" onClick={onSignIn}>Sign in</Button>
    {reason === 'blocked' ? <Button type="button" aria-expanded={open} aria-controls={help ? helpId : undefined}
      aria-label="How to allow pop-ups" onClick={() => setOpen(value => !value)}>How?</Button> : null}
    <Button type="button" onClick={onDismiss}>Dismiss</Button>
    {help ? <div className="drive-sign-in-help" id={helpId}>
      <strong>Allow pop-ups in {help.browser}</strong>
      <ol>{help.steps.map(step => <li key={step}>{step}</li>)}</ol>
    </div> : null}
  </div>
}
