import { useRef, useState, useSyncExternalStore } from 'react'
import { Slider } from '@/components/ui/controls'
import { Alert, Button } from '@/components/ui/elements'
import {
  PICTURE_STRENGTH_MAX, PICTURE_STRENGTH_MIN, PictureError, removeBackgroundPicture, setBackgroundPicture,
  setPictureStrength, shownPicture, subscribePicture,
} from '../lib/backgroundPicture'
import './appearance-extras.css'

export function BackgroundPictureSettings() {
  const picture = useSyncExternalStore(subscribePicture, shownPicture)
  const file = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (change: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await change()
    } catch (reason) {
      setError(reason instanceof PictureError ? reason.message : 'The picture could not be changed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="settings-section" aria-labelledby="settings-picture-title">
      <h4 className="settings-subheading" id="settings-picture-title">Background picture</h4>
      <div className="settings-row">
        <span className="settings-row-description" data-keywords="image photo wallpaper picture background">
          Shown behind the timer. It stays on this device and is not part of a backup.
        </span>
        <div className="background-picture-actions">
          {picture ? <img src={picture.url} alt="Current background" /> : null}
          <Button type="button" className="button button-secondary button-small" disabled={busy}
            onClick={() => file.current?.click()}>
            {busy ? 'Saving…' : picture ? 'Change' : 'Choose picture'}
          </Button>
          {picture ? (
            <Button type="button" className="text-button" disabled={busy} aria-label="Remove background picture"
              onClick={() => void run(removeBackgroundPicture)}>Remove</Button>
          ) : null}
          <input ref={file} type="file" accept="image/*" hidden data-testid="background-picture-file"
            onChange={(event) => {
              const chosen = event.target.files?.[0]
              event.target.value = ''
              if (chosen) void run(() => setBackgroundPicture(chosen))
            }} />
        </div>
      </div>
      {picture ? (
        <div className="settings-row">
          <label className="settings-row-label" htmlFor="picture-strength">Picture strength</label>
          <span className="alert-volume-control">
            <Slider id="picture-strength" min={PICTURE_STRENGTH_MIN} max={PICTURE_STRENGTH_MAX} step={5}
              value={picture.strength} aria-label="Picture strength" onValueChange={setPictureStrength} />
            <output htmlFor="picture-strength">{picture.strength}%</output>
          </span>
        </div>
      ) : null}
      {error ? <Alert className="data-error" role="alert">{error}</Alert> : null}
    </section>
  )
}
