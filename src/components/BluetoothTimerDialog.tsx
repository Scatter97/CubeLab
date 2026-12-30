import { Button, ButtonGroup } from '@/components/ui/elements'
import { useEffect, useId, useRef, useState } from 'react'
import type { BluetoothTimer } from '../hooks/useBluetoothTimer'
import { useModalDialog } from '../hooks/useModalDialog'
import { bluetoothSupport } from '../lib/bluetooth/support'
import { copyText } from '../lib/clipboard'

const LINUX_FLAG = 'chrome://flags/#enable-experimental-web-platform-features'

interface Props {
  open: boolean
  timer: BluetoothTimer
  /** Closes the window and stays on Bluetooth. */
  onClose: () => void
  /** Goes back to timing with the keyboard or touch. */
  onUseKeyboard: () => void
}

/** Asks for the timer after a reload or a failed connection, shows a connected timer, or says what the browser needs. */
export function BluetoothTimerDialog({ open, timer, onClose, onUseKeyboard }: Props) {
  const { dialogRef, handleKeyDown } = useModalDialog(open)
  const titleId = useId()
  const descriptionId = useId()
  const [copied, setCopied] = useState(false)
  const support = bluetoothSupport()
  const { status, name, problem, solving } = timer
  const connected = status === 'connected'
  // Closing without a timer would leave nothing that can time a solve.
  const close = connected || solving || status === 'lost' ? onClose : onUseKeyboard
  const busy = status === 'connecting' || status === 'lost'
  // One key press is enough to connect, also after the browser's list closes.
  const mainAction = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (open && !busy) mainAction.current?.focus()
  }, [busy, open])

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog bluetooth-timer-dialog"
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      data-testid="bluetooth-timer-dialog"
      onKeyDown={handleKeyDown}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        // A stray click must not switch the timer.
        if (event.target === dialogRef.current && close === onClose) close()
      }}
    >
      {open ? (
        <div className="dialog-content">
          <h2 id={titleId}>{connected ? `${name} is connected` : status === 'lost' || status === 'gone' ? `Lost ${name}` : 'Connect your Bluetooth timer'}</h2>
          {connected ? (
            <p id={descriptionId}>Your timer starts and stops each solve.</p>
          ) : support === 'ready' ? (
            <>
              <p id={descriptionId}>
                {solving ? 'Your timer keeps its own time. Reconnect before you stop it, or discard this solve.'
                  : problem ?? 'Turn on your timer, then press Connect.'}
              </p>
              <p role="status" data-testid="bluetooth-timer-state">
                {status === 'connecting' ? (name ? `Connecting to ${name}…` : 'Waiting for you to choose a timer…')
                  : status === 'lost' ? 'Reconnecting…' : solving ? problem : null}
              </p>
            </>
          ) : support === 'linux-setting' ? (
            <div id={descriptionId}>
              <p>On Linux, your browser needs a setting turned on first:</p>
              <ol className="bluetooth-timer-steps">
                <li>Open <code>{LINUX_FLAG}</code> in a new tab.</li>
                <li>Choose <strong>Enabled</strong>.</li>
                <li>Restart the browser, then open CubeLab again.</li>
              </ol>
            </div>
          ) : (
            <p id={descriptionId}>
              This browser cannot connect to Bluetooth timers. Use Chrome or Edge on a computer or an Android phone.
            </p>
          )}
          <ButtonGroup className="dialog-actions">
            {connected ? (
              <>
                <Button type="button" className="button button-secondary" onClick={() => { timer.disconnect(); onClose() }}>Disconnect</Button>
                <Button ref={mainAction} type="button" className="button button-primary" onClick={onClose}>Close</Button>
              </>
            ) : solving ? (
              <Button type="button" className="button button-secondary" onClick={() => { timer.discard(); if (status !== 'gone') onClose() }}>Discard solve</Button>
            ) : (
              <Button type="button" className="button button-secondary" onClick={onUseKeyboard}>Use keyboard timer</Button>
            )}
            {connected ? null : support === 'ready' ? (
              <Button ref={mainAction} type="button" className="button button-primary" disabled={busy}
                onClick={solving ? timer.reconnect : timer.connect}>
                {solving ? 'Reconnect' : problem ? 'Connect again' : 'Connect'}
              </Button>
            ) : support === 'linux-setting' ? (
              <Button type="button" ref={mainAction} className="button button-primary"
                onClick={() => void copyText(LINUX_FLAG, dialogRef.current ?? undefined).then(setCopied)}>
                {copied ? 'Copied' : 'Copy the address'}
              </Button>
            ) : null}
          </ButtonGroup>
        </div>
      ) : null}
    </dialog>
  )
}
