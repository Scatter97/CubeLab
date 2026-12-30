import type {
  BuiltInPuzzleEvent,
  CustomEventDefinition,
  PuzzleEvent,
  WcaEvent,
} from '../types'

/**
 * Scramble notation families. CubeLab validates each family separately because
 * non-cube puzzles do not use N×N face-turn notation.
 */
export type ScrambleFormat =
  | 'cube'
  /** Several numbered cube scrambles, one per line; see `multiScramble.ts`. */
  | 'multi-cube'
  | 'practice'
  | 'relay'
  | 'pyraminx'
  | 'skewb'
  | 'square1'
  | 'clock'
  | 'megaminx'
  | 'fto'

export interface CubeLabEvent {
  id: BuiltInPuzzleEvent
  label: string
  /** cubing.js event ID, empty for local practice generators. */
  scrambleEventId: string
  /** twisty-player puzzle ID, empty where a model is unavailable. */
  puzzleId: string
  /**
   * The N×N size for the scramble-derived cube net, or `null` for other
   * puzzles. Use `hasScrambleNet` to ask whether any 2D net exists; without one
   * the panel shows an honest unavailable state instead of an unrelated cube.
   */
  cubeSize: number | null
  relay?: readonly WcaEvent[]
  scrambleFormat: ScrambleFormat
}

export interface EventOption {
  id: PuzzleEvent
  label: string
  isCustom: boolean
  placeholder?: string
}

export const WCA_EVENTS: CubeLabEvent[] = [
  { id: '333', label: '3×3', scrambleEventId: '333', puzzleId: '3x3x3', cubeSize: 3, scrambleFormat: 'cube' },
  { id: '222', label: '2×2', scrambleEventId: '222', puzzleId: '2x2x2', cubeSize: 2, scrambleFormat: 'cube' },
  { id: '444', label: '4×4', scrambleEventId: '444', puzzleId: '4x4x4', cubeSize: 4, scrambleFormat: 'cube' },
  { id: '333oh', label: '3×3 OH', scrambleEventId: '333oh', puzzleId: '3x3x3', cubeSize: 3, scrambleFormat: 'cube' },
  { id: '555', label: '5×5', scrambleEventId: '555', puzzleId: '5x5x5', cubeSize: 5, scrambleFormat: 'cube' },
  { id: '666', label: '6×6', scrambleEventId: '666', puzzleId: '6x6x6', cubeSize: 6, scrambleFormat: 'cube' },
  { id: '777', label: '7×7', scrambleEventId: '777', puzzleId: '7x7x7', cubeSize: 7, scrambleFormat: 'cube' },
  { id: 'pyram', label: 'Pyraminx', scrambleEventId: 'pyram', puzzleId: 'pyraminx', cubeSize: null, scrambleFormat: 'pyraminx' },
  { id: 'skewb', label: 'Skewb', scrambleEventId: 'skewb', puzzleId: 'skewb', cubeSize: null, scrambleFormat: 'skewb' },
  { id: 'sq1', label: 'Square-1', scrambleEventId: 'sq1', puzzleId: 'square1', cubeSize: null, scrambleFormat: 'square1' },
  { id: 'clock', label: 'Clock', scrambleEventId: 'clock', puzzleId: 'clock', cubeSize: null, scrambleFormat: 'clock' },
  { id: 'minx', label: 'Megaminx', scrambleEventId: 'minx', puzzleId: 'megaminx', cubeSize: null, scrambleFormat: 'megaminx' },
  { id: 'fto', label: 'FTO', scrambleEventId: 'fto', puzzleId: 'fto', cubeSize: null, scrambleFormat: 'fto' },
  { id: '333bf', label: '3×3 BLD', scrambleEventId: '333bf', puzzleId: '3x3x3', cubeSize: 3, scrambleFormat: 'cube' },
  { id: '333fm', label: '3×3 FM', scrambleEventId: '333', puzzleId: '3x3x3', cubeSize: 3, scrambleFormat: 'cube' },
  { id: '444bf', label: '4×4 BLD', scrambleEventId: '444bf', puzzleId: '4x4x4', cubeSize: 4, scrambleFormat: 'cube' },
  { id: '555bf', label: '5×5 BLD', scrambleEventId: '555bf', puzzleId: '5x5x5', cubeSize: 5, scrambleFormat: 'cube' },
  { id: '333mbf', label: '3×3 MBLD', scrambleEventId: '333mbf', puzzleId: '3x3x3', cubeSize: 3, scrambleFormat: 'multi-cube' },
]

// Each practice event uses its primary csTimer code as its stable ID.
// Keep order explicit (integer-like IDs change order in object keys).
function practice<Id extends string>(id: Id, label: string, options: {
  size?: number
  generator?: string
  puzzle?: string
  aliases?: readonly string[]
  relay?: readonly WcaEvent[]
  format?: ScrambleFormat
} = {}) {
  return {
    id, label, aliases: options.aliases ?? [],
    cubeSize: options.size ?? null,
    puzzleId: options.puzzle ?? options.generator ?? '',
    scrambleEventId: options.generator ?? '',
    scrambleFormat: options.relay ? 'relay' as const : options.format ?? 'practice' as const,
    relay: options.relay,
  }
}

const ascending = ['222', '333', '444', '555', '666', '777'] as const
export const PRACTICE_EVENTS = [
  practice('888', '8×8', { size: 8 }),
  practice('999', '9×9', { size: 9 }),
  practice('101010', '10×10', { size: 10 }),
  practice('111111', '11×11', { size: 11 }),
  practice('cubennn', 'N×N'),
  practice('133', '1×3×3 Floppy'),
  practice('223', '2×2×3 Tower'),
  practice('233', '2×3×3 Domino'),
  practice('334', '3×3×4'),
  practice('335', '3×3×5'),
  practice('336', '3×3×6'),
  practice('337', '3×3×7'),
  practice('sfl', 'Super Floppy'),
  practice('mrbl', 'Mirror Blocks', { generator: '333', puzzle: '3x3x3', size: 3, format: 'cube' }),
  practice('virtual', 'Virtual Cube', { generator: '333', puzzle: '3x3x3', size: 3, format: 'cube' }),
  practice('klmso', 'Kilominx', { generator: 'kilominx', aliases: ['klmp'] }),
  practice('giga', 'Gigaminx'),
  practice('mpyrso', 'Master Pyraminx', { aliases: ['mpyr'] }),
  practice('prcp', 'Pyraminx Crystal', { aliases: ['prco'] }),
  practice('dmdso', 'Diamond', { generator: 'baby_fto' }),
  practice('mfto', 'Master FTO'),
  practice('sq2', 'Square-2'),
  practice('ssq1t', 'Super Square-1'),
  practice('bsq', 'Bandaged Square-1'),
  practice('bic', 'Bicube'),
  practice('sia113', 'Siamese 1×1×3'),
  practice('sia123', 'Siamese 1×2×3'),
  practice('sia222', 'Siamese 2×2×2'),
  practice('8prp', '8-puzzle', { aliases: ['8prap', '8prmp'] }),
  practice('15prp', '15-puzzle', { aliases: ['15prap', '15prmp', '15p', '15pat', '15pm'] }),
  practice('cm3', 'Cmetrick'),
  practice('cm2', 'Cmetrick Mini'),
  practice('ctico', 'Icosamate'),
  practice('gearso', 'Gear Cube', { aliases: ['gear', 'gearo'] }),
  practice('r3', '3×3 Relay', { relay: Array<WcaEvent>(5).fill('333') }),
  practice('r234', '2–4 Relay', { relay: ascending.slice(0, 3), aliases: ['r234w'] }),
  practice('r2345', '2–5 Relay', { relay: ascending.slice(0, 4), aliases: ['r2345w'] }),
  practice('r23456', '2–6 Relay', { relay: ascending.slice(0, 5), aliases: ['r23456w'] }),
  practice('r234567', '2–7 Relay', { relay: ascending, aliases: ['r234567w'] }),
  practice('rmngf', 'Mini Guildford', {
    relay: [...ascending.slice(0, 4), '333oh', 'pyram', 'skewb', 'sq1', 'clock', 'minx'],
  }),
  practice('111', '1×1×1'),
  practice('-1', '−1×−1×−1'),
  practice('112', '1×1×2'),
  practice('lol', 'LOL'),
  practice('eide', 'Derrick Eide'),
]

// The first group also owns the Analytics "All events" choice.
export const EVENT_MENU_GROUPS = [
  { first: '333', label: 'WCA' },
  { first: '888', label: 'Cubes & cuboids' },
  { first: 'klmso', label: 'Minxes & FTO' },
  { first: 'sq2', label: 'Square & bandaged' },
  { first: '8prp', label: 'Other puzzles' },
  { first: 'r3', label: 'Relays' },
  { first: '111', label: 'Jokes & MISC' },
] as const

export type PracticeEvent = typeof PRACTICE_EVENTS[number]['id']
export const CUBELAB_EVENTS: CubeLabEvent[] = [...WCA_EVENTS, ...PRACTICE_EVENTS]

/**
 * The single catch-all event for puzzle types CubeLab cannot generate or draw.
 * It is available in every event picker but is not part of the official event
 * grid. Solves keep their imported scramble text or use the placeholder.
 */
export const MISC_EVENT: CubeLabEvent = {
  id: 'misc',
  label: 'MISC',
  scrambleEventId: '',
  puzzleId: '',
  cubeSize: null,
  scrambleFormat: 'cube',
}

/** Built-in events including MISC, in picker order. */
export const CUBELAB_EVENT_REGISTRY: readonly CubeLabEvent[] = [
  ...CUBELAB_EVENTS,
  MISC_EVENT,
]

export const DEFAULT_CUSTOM_EVENT_PLACEHOLDER = 'No scramble for this event'

const CUSTOM_EVENT_ID_PATTERN = /^custom:[A-Za-z0-9][A-Za-z0-9:_-]{0,119}$/

/**
 * The active custom event definitions are application state, but labels are
 * needed in deeply nested presentation code that already receives only an
 * event ID. `useSessions` publishes the current definitions here before every
 * committed render so those components can resolve custom names without
 * threading a prop through every layer.
 */
let customEventRegistry: readonly CustomEventDefinition[] = []

export function setCustomEventDefinitions(
  definitions: readonly CustomEventDefinition[] | undefined,
): void {
  customEventRegistry = definitions ?? []
}

/** Test-only: clear module state between isolated render cases. */
export function resetCustomEventDefinitionsForTests(): void {
  customEventRegistry = []
}

export function getCustomEventDefinitions(): readonly CustomEventDefinition[] {
  return customEventRegistry
}

export function isCustomEventId(value: unknown): value is string {
  return typeof value === 'string' && CUSTOM_EVENT_ID_PATTERN.test(value)
}

/** Events that have no official generator: MISC and legacy custom IDs. */
export function isUnscrambledEvent(value: unknown): boolean {
  return value === 'misc' || isCustomEventId(value)
}

export function isCustomEvent(value: unknown): boolean {
  return isCustomEventId(value) &&
    customEventRegistry.some((definition) => definition.id === value)
}

export function getCustomEventDefinition(
  id: string | undefined,
): CustomEventDefinition | undefined {
  if (!id) return undefined
  return customEventRegistry.find((definition) => definition.id === id)
}

export function getEventDefinition(id: string): CubeLabEvent | undefined {
  return CUBELAB_EVENT_REGISTRY.find((event) => event.id === id)
}

/** Whether Draw Scramble has a correct 2D net: every cube, plus the FTO. */
const BLINDFOLDED_EVENTS: ReadonlySet<string> = new Set(['333bf', '444bf', '555bf', '333mbf'])

/** Events where memorising is part of the time, so inspection has no use. */
export function isBlindfoldedEvent(event: string | undefined): boolean {
  return event !== undefined && BLINDFOLDED_EVENTS.has(event)
}

/** Cubes solved to an OLL and a PLL step, including big cubes once reduced to a 3×3. */
export function hasLastLayerSteps(event: string | undefined): boolean {
  if (event === undefined || isBlindfoldedEvent(event)) return false
  return event === 'cubennn' || (getEventDefinition(event)?.cubeSize ?? 0) >= 3
}

export function hasScrambleNet(event: CubeLabEvent | undefined): boolean {
  return event !== undefined && (event.cubeSize !== null || event.id === 'cubennn' || event.puzzleId === 'fto')
}

export function isPuzzleEventValue(value: unknown): value is BuiltInPuzzleEvent {
  return (
    typeof value === 'string' &&
    CUBELAB_EVENT_REGISTRY.some((event) => event.id === value)
  )
}

/**
 * Folds every unsupported or legacy custom event ID into the MISC category.
 * Missing values are handled by the caller so legacy records can still fall
 * back to 3×3 without relabeling a present unknown.
 */
export function normalizeStoredEvent(value: unknown): PuzzleEvent | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > 200) {
    return null
  }
  return isPuzzleEventValue(value) ? value : 'misc'
}

/**
 * Storage accepts built-in IDs and well-formed custom IDs. It deliberately does
 * not require the matching definition to be present: losing a definition must
 * never turn a saved custom-event solve into a 3×3 solve.
 */
export function isStoredEventValue(value: unknown): value is PuzzleEvent {
  // Preserve any present, non-empty event classification, even when this build
  // does not recognize it. Missing fields are handled separately so legacy
  // records can still fall back to 3×3 without relabeling present unknowns.
  return typeof value === 'string' && value.length > 0 && value.length <= 200
}

export function getEventLabel(id: string | undefined): string {
  if (!id) return '3×3'
  return (
    getEventDefinition(id)?.label ??
    getCustomEventDefinition(id)?.name ??
    id
  )
}

export function getEventOption(id: string): EventOption | undefined {
  const builtIn = getEventDefinition(id)
  if (builtIn) {
    return { id: builtIn.id, label: builtIn.label, isCustom: false }
  }
  if (id === 'misc') {
    return { id: 'misc', label: MISC_EVENT.label, isCustom: false }
  }
  const custom = getCustomEventDefinition(id)
  if (custom) {
    return {
      id: custom.id,
      label: custom.name,
      isCustom: true,
      placeholder: custom.placeholder,
    }
  }
  return undefined
}

/** Built-ins (including MISC) in registry order. Custom events are retired. */
export function getEventOptions(): EventOption[] {
  return CUBELAB_EVENT_REGISTRY.map((event) => ({
    id: event.id as PuzzleEvent,
    label: event.label,
    isCustom: false,
  }))
}

/** Selected event labels no longer carry a custom-event marker. */
export function formatEventOptionLabel(option: {
  label: string
  isCustom: boolean
}): string {
  return option.label
}

export function customEventPlaceholder(
  id: string | undefined,
): string | undefined {
  if (id === 'misc') return DEFAULT_CUSTOM_EVENT_PLACEHOLDER
  const definition = getCustomEventDefinition(id)
  if (!definition) return undefined
  return definition.placeholder.trim() || DEFAULT_CUSTOM_EVENT_PLACEHOLDER
}
