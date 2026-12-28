import { useId, useState } from 'react'
import { SproutIcon } from 'lucide-react'
import { Toggle } from '@/components/ui/controls'
import { Button, Input, Label } from '@/components/ui/elements'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import type { ScrambleSeedController } from '../hooks/useScrambleSeed'
import { copyText } from '../lib/clipboard'
import { getEventLabel } from '../lib/events'
import { SEED_MAX_LENGTH, SEED_MAX_NUMBER, seedPositionKey } from '../lib/scrambleSeed'
import type { PuzzleEvent } from '../types'
import './ScrambleSeedButton.css'

interface Props {
  seed: ScrambleSeedController
  event: PuzzleEvent
  cubeSize?: number
  /** The displayed scramble's place in the seed. */
  number: number | null
  disabled: boolean
  onNotify: (message: string) => void
}

export function ScrambleSeedButton(props: Props) {
  const { seed, disabled } = props
  const [wantsOpen, setWantsOpen] = useState(false)
  const open = wantsOpen && !disabled
  if (wantsOpen && disabled) setWantsOpen(false)

  return (
    <Popover open={open} onOpenChange={setWantsOpen}>
      <PopoverTrigger asChild>
        <Toggle
          type="button"
          className="icon-button"
          disabled={disabled}
          aria-label="Scramble seed"
          aria-pressed={seed.code !== null}
          title={seed.code ? `Seed ${seed.code}` : 'Share scrambles with a seed'}
          data-ended={seed.endedCode ? 'true' : undefined}
        >
          <SproutIcon size={17} aria-hidden="true" />
        </Toggle>
      </PopoverTrigger>
      <PopoverContent align="end" className="scramble-seed-popover" aria-label="Scramble seed">
        <SeedForm {...props} onClose={() => setWantsOpen(false)} />
      </PopoverContent>
    </Popover>
  )
}

function SeedForm({ seed, event, cubeSize, number, onNotify, onClose }: Props & { onClose: () => void }) {
  const id = useId()
  const [code, setCode] = useState(seed.code ?? '')
  const [start, setStart] = useState(String(number ?? 1))
  const [error, setError] = useState<string | null>(null)

  return (
    <form
      noValidate
      onSubmit={(submit) => {
        submit.preventDefault()
        const message = seed.start(code, seedPositionKey(event, cubeSize), Number(start))
        if (message) setError(message)
        else onClose()
      }}
    >
      <p>Everyone who enters the same seed gets the same scrambles, in the same order.</p>
      {seed.endedCode && (
        <p className="scramble-seed-notice" role="status">
          {seed.endedCode} stopped because this CubeLab update changed its scrambles. Your
          scrambles are random again. Start a new seed with everyone on the same version.
        </p>
      )}
      <Label htmlFor={`${id}-code`}>Seed</Label>
      <Input
        id={`${id}-code`}
        value={code}
        // Room for the version at the end of a shared code.
        maxLength={SEED_MAX_LENGTH + 7}
        placeholder="For example, friday"
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(change) => {
          setCode(change.target.value)
          setError(null)
        }}
      />
      {error && <p id={`${id}-error`} className="scramble-seed-notice" role="alert">{error}</p>}
      <Label htmlFor={`${id}-number`}>Start at {getEventLabel(event)} scramble</Label>
      <Input
        id={`${id}-number`}
        type="number"
        inputMode="numeric"
        min={1}
        max={SEED_MAX_NUMBER}
        value={start}
        onChange={(change) => setStart(change.target.value)}
      />
      {seed.code && (
        <p>
          Share <strong>{seed.code}</strong>. The number after the dot lets CubeLab warn people
          whose version gives different scrambles.
        </p>
      )}
      <div className="scramble-seed-actions">
        {seed.code && (
          <>
            <Button
              type="button"
              className="button button-secondary"
              onClick={() => {
                seed.stop()
                onClose()
              }}
            >
              Stop
            </Button>
            <Button
              type="button"
              className="button button-secondary"
              onClick={async () => {
                const copied = await copyText(seed.code!)
                onNotify(copied ? 'Seed copied' : 'Could not copy the seed')
              }}
            >
              Copy
            </Button>
          </>
        )}
        {seed.endedCode && (
          <Button type="button" className="button button-secondary" onClick={seed.stop}>
            Dismiss
          </Button>
        )}
        <Button type="submit" className="button button-primary">
          {seed.code ? 'Restart' : 'Start'}
        </Button>
      </div>
    </form>
  )
}
