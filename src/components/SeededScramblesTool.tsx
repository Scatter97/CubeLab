import { useId, useRef, useState } from 'react'
import { Button, Input, Label } from '@/components/ui/elements'
import type { ScrambleSeedController } from '../hooks/useScrambleSeed'
import { copyText } from '../lib/clipboard'
import { getEventLabel, isUnscrambledEvent } from '../lib/events'
import { SEED_MAX_LENGTH, SEED_MAX_NUMBER, seedPositionKey } from '../lib/scrambleSeed'
import type { PuzzleEvent } from '../types'
import './seeded-scrambles.css'

interface Props {
  seed: ScrambleSeedController
  event: PuzzleEvent
  cubeSize?: number
  /** The displayed scramble's place in the seed. */
  number: number | null
  /** True while a solve is being timed. */
  disabled: boolean
  onNotify?: (message: string) => void
}

export function SeededScramblesTool({ seed, event, cubeSize, number, disabled, onNotify }: Props) {
  const id = useId()
  const submitRef = useRef<HTMLButtonElement>(null)
  // Both fields show the running seed until the person types in them.
  const [typedCode, setTypedCode] = useState<string | null>(null)
  const [typedStart, setTypedStart] = useState<{ key: string; value: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const unscrambled = isUnscrambledEvent(event)
  const locked = disabled || unscrambled
  const key = seedPositionKey(event, cubeSize)
  const code = typedCode ?? seed.code ?? ''
  const current = String(number ?? seed.active?.position(key) ?? 1)
  // A number typed for one event or cube size says nothing about another.
  const start = typedStart?.key === key ? typedStart.value : current

  const settle = () => {
    setTypedCode(null)
    setTypedStart(null)
    setError(null)
    // Out of the fields and off the buttons that go away, so Space times again.
    submitRef.current?.focus({ preventScroll: true })
  }
  const stop = () => {
    seed.stop()
    settle()
  }

  return (
    <form
      className="tool-scroll seeded-scrambles"
      data-testid="seeded-scrambles-tool"
      aria-label="Seeded scrambles"
      noValidate
      onSubmit={(submit) => {
        submit.preventDefault()
        if (locked) return
        const message = seed.start(code, key, Number(start || current))
        if (message) setError(message)
        else settle()
      }}
    >
      {seed.endedCode ? (
        <p className="seeded-scrambles-notice" role="status">
          {seed.endedCode} stopped: an update changed its scrambles. Start a new seed with
          everyone on the same version.
        </p>
      ) : (
        <p>
          {unscrambled ? `${getEventLabel(event)} has no scrambles.`
            : seed.code ? <>Share <strong>{seed.code}</strong> so others get the same scrambles.</>
              : 'The same seed gives everyone the same scrambles.'}
        </p>
      )}
      <Label htmlFor={`${id}-code`}>Seed</Label>
      <Input
        id={`${id}-code`}
        value={code}
        disabled={locked}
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
          setTypedCode(change.target.value)
          setError(null)
        }}
      />
      {error && <p id={`${id}-error`} className="seeded-scrambles-notice" role="alert">{error}</p>}
      <div className="seeded-scrambles-start">
        <Label htmlFor={`${id}-number`}>Start at {getEventLabel(event)} scramble</Label>
        <Input
          id={`${id}-number`}
          type="number"
          inputMode="numeric"
          min={1}
          max={SEED_MAX_NUMBER}
          value={start}
          disabled={locked}
          onChange={(change) => setTypedStart({ key, value: change.target.value })}
          onBlur={() => { if (!start) setTypedStart(null) }}
        />
      </div>
      <div className="seeded-scrambles-actions">
        {seed.code && (
          <>
            <Button type="button" className="button button-secondary button-small" disabled={locked} onClick={stop}>
              Stop
            </Button>
            <Button
              type="button"
              className="button button-secondary button-small"
              disabled={locked}
              onClick={async () => {
                const copied = await copyText(seed.code!)
                onNotify?.(copied ? 'Seed copied' : 'Could not copy the seed')
              }}
            >
              Copy
            </Button>
          </>
        )}
        {seed.endedCode && (
          <Button type="button" className="button button-secondary button-small" disabled={locked} onClick={stop}>
            Dismiss
          </Button>
        )}
        <Button ref={submitRef} type="submit" className="button button-primary button-small" disabled={locked}>
          {seed.code ? 'Restart' : 'Start'}
        </Button>
      </div>
    </form>
  )
}
