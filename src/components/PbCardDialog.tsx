import { Button, ButtonGroup } from '@/components/ui/elements'
import { Segments } from '@/components/ui/controls'
import { useEffect, useId, useLayoutEffect, useState } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { downloadFile } from '../lib/downloadFile'
import { buildPbCards, type PbCard } from '../lib/pbCard'
import { PB_CARD_SIZE, renderPbCard } from '../lib/pbCardImage'
import type { StatWindow } from '../lib/statWindows'
import type { AverageTrimming, Session } from '../types'
import { CloseIcon } from './Icons'
import './pb-card.css'

/** The history as it was when the card was opened. At least one window is a personal best in it. */
export interface PbCardRequest {
  sessions: readonly Session[]
  sessionId: string
  windows: readonly StatWindow[]
  trimming: AverageTrimming
}

interface Props {
  request: PbCardRequest
  onClose: () => void
}

interface Picture {
  card: PbCard
  blob: Blob | null
  url: string
}

const canCopy = () => typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function'

function canShare(file: File): boolean {
  try {
    return navigator.canShare?.({ files: [file] }) ?? false
  } catch {
    return false
  }
}

export default function PbCardDialog({ request, onClose }: Props) {
  const { dialogRef, handleKeyDown } = useModalDialog(true)
  const titleId = useId()
  const [cards] = useState(() => buildPbCards(request.sessions, request.sessionId, request.windows, request.trimming))
  const [index, setIndex] = useState(0)
  const [picture, setPicture] = useState<Picture | null>(null)
  const [message, setMessage] = useState('')
  const card = cards[index]!
  // The last picture stays in view until the next one is drawn, but it is not saved under the new name.
  const blob = picture?.card === card ? picture.blob : null
  const failed = picture?.card === card && !picture.blob
  const file = blob && new File([blob], card.fileName, { type: 'image/png' })

  // Closing returns focus to the button that opened the card. Just removing the window does not.
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    return () => dialog?.close()
  }, [dialogRef])

  useEffect(() => {
    let current = true
    renderPbCard(card).then(blob => {
      if (current) setPicture({ card, blob, url: URL.createObjectURL(blob) })
    }, () => {
      if (current) setPicture({ card, blob: null, url: '' })
    })
    return () => { current = false }
  }, [card])

  useEffect(() => {
    if (!picture?.url) return
    return () => URL.revokeObjectURL(picture.url)
  }, [picture])

  const copy = async (blob: Blob) => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      setMessage('Picture copied')
    } catch {
      setMessage('Could not copy the picture. Save it instead.')
    }
  }
  const share = async (file: File) => {
    setMessage('')
    try {
      await navigator.share({ files: [file] })
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage('Could not share the picture. Save it instead.')
    }
  }

  return (
    <dialog ref={dialogRef} className="confirm-dialog pb-card-dialog" aria-labelledby={titleId} data-testid="pb-card-dialog"
      onKeyDown={handleKeyDown}
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose()
      }}>
      <div className="dialog-content">
        <header className="pb-card-header">
          <h2 id={titleId}>PB card</h2>
          <Button type="button" className="text-button" aria-label="Close" onClick={onClose}><CloseIcon /></Button>
        </header>
        {cards.length > 1 ? (
          <Segments name="pb-card-kind" label="Personal best" value={index} className="pb-card-kinds"
            options={cards.map((option, value) => ({ value, label: option.kind }))}
            onChange={next => { setMessage(''); setIndex(next) }} />
        ) : null}
        <div className="pb-card-picture" aria-busy={!blob && !failed}>
          {picture?.url ? <img src={picture.url} alt={picture.card.alt} width={PB_CARD_SIZE} height={PB_CARD_SIZE} /> : null}
        </div>
        <p role="status">{failed ? 'This browser could not draw the picture.' : message}</p>
        <ButtonGroup className="dialog-actions">
          {file && canShare(file) ? (
            <Button type="button" className="button button-secondary" onClick={() => void share(file)}>Share</Button>
          ) : null}
          {canCopy() ? (
            <Button type="button" className="button button-secondary" disabled={!blob}
              onClick={() => { if (blob) void copy(blob) }}>Copy</Button>
          ) : null}
          <Button type="button" className="button button-primary" disabled={!blob}
            onClick={() => { if (blob) downloadFile(blob, card.fileName, 'image/png') }}>Save</Button>
        </ButtonGroup>
      </div>
    </dialog>
  )
}
