import { useState } from 'react'
import { Toggle } from '@/components/ui/controls'
import { Button } from '@/components/ui/elements'
import { PIECES_BY_SIZE } from '../../lib/blind/cube'
import { getEventDefinition } from '../../lib/events'
import { splitMultiScramble } from '../../lib/multiScramble'
import type { PuzzleEvent, Solve } from '../../types'
import { ArrowLeftIcon, ArrowRightIcon, SettingsIcon } from '../Icons'
import './blind.css'

export interface BlindToolProps {
  scramble: string | null
  event: PuzzleEvent
  /** Newest first. The last one can be looked at after its scramble is gone. */
  solves: readonly Solve[]
  /** True while a solve is being timed. */
  disabled: boolean
  /** Opens the lettering and buffers. */
  onOpenSetup?: () => void
}

const SOURCES = [['current', 'Current'], ['last', 'Last solve']] as const

/** The cube a blindfolded tool works on, and the controls that choose it. */
export function useBlindScramble({ scramble, event, solves, disabled, onOpenSetup }: BlindToolProps) {
  const [chosenSource, setSource] = useState<'current' | 'last'>('current')
  const [picked, setPicked] = useState<{ text: string | null; index: number }>({ text: null, index: 0 })

  const definition = getEventDefinition(event)
  const multi = definition?.scrambleFormat === 'multi-cube'
  const cubeSize = definition?.cubeSize ?? 0
  const size = PIECES_BY_SIZE[cubeSize] && (multi || definition?.scrambleFormat === 'cube') ? cubeSize : null

  const last = solves[0]?.event === event && solves[0].scramble ? solves[0].scramble : null
  const source = last ? chosenSource : 'current'
  const text = source === 'last' ? last : scramble
  const cubes = text === null ? [] : multi ? splitMultiScramble(text) : [text]
  // A cube picked for one scramble says nothing about the next.
  const index = picked.text === text ? Math.min(picked.index, Math.max(0, cubes.length - 1)) : 0

  const controls = size === null ? null : (
    <>
      <div className="blind-tool-top">
        <div className="pill-switch" role="group" aria-label="Scramble" data-selected-index={source === 'current' ? 0 : 1}>
          {SOURCES.map(([id, label]) => (
            <Toggle key={id} type="button" disabled={disabled || (id === 'last' && !last)} aria-pressed={source === id}
              onClick={() => setSource(id)}>{label}</Toggle>
          ))}
        </div>
        <Button type="button" className="icon-button" disabled={disabled} aria-label="Lettering and buffers"
          title="Lettering and buffers" onClick={onOpenSetup}><SettingsIcon size={14} /></Button>
      </div>
      {cubes.length > 1 ? (
        <div className="tool-cube-picker" role="group" aria-label="Cube">
          <Button type="button" disabled={disabled || index === 0} aria-label="Previous cube" title="Previous cube"
            onClick={() => setPicked({ text, index: index - 1 })}><ArrowLeftIcon size={13} /></Button>
          <span aria-live="polite">Cube {index + 1} of {cubes.length}</span>
          <Button type="button" disabled={disabled || index === cubes.length - 1} aria-label="Next cube" title="Next cube"
            onClick={() => setPicked({ text, index: index + 1 })}><ArrowRightIcon size={13} /></Button>
        </div>
      ) : null}
    </>
  )
  return { size, source, cube: cubes[index] ?? null, controls }
}
