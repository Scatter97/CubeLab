import type { PuzzleEvent } from '../../types'
import {
  CUBELAB_EVENTS,
  getEventDefinition,
  isUnscrambledEvent,
  type CubeLabEvent,
} from '../events'

/**
 * Events excluded from head-to-head local matches:
 * - `333fm`: move-count/score-based rather than elapsed time
 * - `333mbf`: multi-cube score-based / multi-result format
 * - `virtual`: single-player interactive 3D keyboard cube
 * - `111`, `-1`, `112`, `lol`, `eide`: joke/novelty prompts without standard race timing
 * - `misc` and custom events: no reproducible shared scramble generator
 */
const EXCLUDED_MULTIPLAYER_EVENTS: ReadonlySet<string> = new Set([
  '333fm',
  '333mbf',
  'virtual',
  'misc',
  '111',
  '-1',
  '112',
  'lol',
  'eide',
])

export const DEFAULT_MULTIPLAYER_EVENT: PuzzleEvent = '333'

export function isEligibleMultiplayerEventDefinition(
  event: CubeLabEvent | undefined,
): event is CubeLabEvent {
  if (!event) return false
  if (isUnscrambledEvent(event.id)) return false
  if (EXCLUDED_MULTIPLAYER_EVENTS.has(event.id)) return false
  if (event.scrambleFormat === 'multi-cube') return false
  return true
}

export function isEligibleMultiplayerEvent(eventId: string): boolean {
  return isEligibleMultiplayerEventDefinition(getEventDefinition(eventId))
}

export function getMultiplayerEvents(): readonly CubeLabEvent[] {
  return CUBELAB_EVENTS.filter(isEligibleMultiplayerEventDefinition)
}

export function getMultiplayerEventOptions(): { id: PuzzleEvent; label: string }[] {
  return getMultiplayerEvents().map((event) => ({
    id: event.id,
    label: event.label,
  }))
}
