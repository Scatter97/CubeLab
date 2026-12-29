import { useState } from 'react'
import { Input } from '@/components/ui/elements'
import { MAX_WORD_LENGTH } from '../../lib/blind/setup'
import { starterWordFor } from '../../lib/blind/words'
import type { BlindSetup } from '../../types'
import './blind.css'

/** The person's word for one pair. Saved when they leave the field or press Enter. */
export function WordInput({ pair, setup, onChange, label }: {
  pair: string
  setup: BlindSetup
  onChange: (setup: BlindSetup) => void
  label?: string
}) {
  const saved = setup.words[pair] ?? ''
  const [draft, setDraft] = useState<string | null>(null)
  const save = () => {
    const word = draft?.trim()
    setDraft(null)
    if (word === undefined || word === saved) return
    const { [pair]: _old, ...others } = setup.words
    onChange({ ...setup, words: word ? { ...others, [pair]: word } : others })
  }
  return (
    <Input className="blind-word-input" value={draft ?? saved} placeholder={starterWordFor(pair)} aria-label={label ?? `Word for ${pair}`}
      maxLength={MAX_WORD_LENGTH} autoComplete="off"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        save()
      }} />
  )
}
