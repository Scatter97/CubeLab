import type { MatchInputKind, MultiplayerStartKeys, Seat } from './types'

export const DEFAULT_MULTIPLAYER_START_KEYS: MultiplayerStartKeys = {
  left: 'ControlLeft',
  right: 'ControlRight',
}

export interface KeyboardMapKey {
  readonly code: string
  readonly defaultLabel: string
  readonly seat: Seat | null
  readonly width?: number
}

export interface KeyboardMapRow {
  readonly id: string
  readonly label: string
  readonly keys: readonly KeyboardMapKey[]
}

/**
 * Authoritative physical US split table (5|6, T|Y, G|H, B|N) used for both
 * Stop-with-any-key routing and the setup keyboard map. Bound start keys are
 * always resolved BEFORE this table.
 */
const LEFT_PHYSICAL_CODES: readonly string[] = [
  // Function keys when delivered
  'F1', 'F2', 'F3', 'F4', 'F5', 'F6',
  // Number row
  'Backquote', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5',
  // Upper letters
  'Tab', 'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT',
  // Home row
  'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG',
  // Lower letters
  'IntlBackslash', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB',
]

const RIGHT_PHYSICAL_CODES: readonly string[] = [
  // Function keys when delivered
  'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
  // Number row
  'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Backspace',
  // Upper letters
  'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight', 'Backslash',
  // Home row
  'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote', 'Enter',
  // Lower letters
  'KeyN', 'KeyM', 'Comma', 'Period', 'Slash',
  // Navigation and keypad
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown',
  'Numpad0', 'Numpad1', 'Numpad2', 'Numpad3', 'Numpad4',
  'Numpad5', 'Numpad6', 'Numpad7', 'Numpad8', 'Numpad9',
  'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide',
  'NumpadDecimal', 'NumpadEnter',
]

const PHYSICAL_OWNER_MAP = new Map<string, Seat>([
  ...LEFT_PHYSICAL_CODES.map((code): [string, Seat] => [code, 'left']),
  ...RIGHT_PHYSICAL_CODES.map((code): [string, Seat] => [code, 'right']),
])

/**
 * Safe rebind candidates: printable keys and the two physical Ctrl keys.
 * Excludes Space, Escape, Shift/Alt/Meta, lock keys, function keys,
 * navigation keys, numpad, Tab, Enter, Backspace, system/media and unmapped codes.
 */
const REBINDABLE_CODES: ReadonlySet<string> = new Set([
  'ControlLeft',
  'ControlRight',
  'Backquote',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5',
  'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0',
  'Minus', 'Equal',
  'KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT',
  'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP',
  'BracketLeft', 'BracketRight', 'Backslash',
  'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG',
  'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote',
  'IntlBackslash',
  'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB',
  'KeyN', 'KeyM', 'Comma', 'Period', 'Slash',
])

const CODE_LABELS: Readonly<Record<string, string>> = {
  ControlLeft: 'Left Ctrl',
  ControlRight: 'Right Ctrl',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  Backspace: 'Backspace',
  Tab: 'Tab',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Enter: 'Enter',
  IntlBackslash: '\\ (ISO)',
  Comma: ',',
  Period: '.',
  Slash: '/',
  Space: 'Space',
  Escape: 'Esc',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  NumpadAdd: 'Num +',
  NumpadSubtract: 'Num -',
  NumpadMultiply: 'Num *',
  NumpadDivide: 'Num /',
  NumpadDecimal: 'Num .',
  NumpadEnter: 'Num Enter',
}

export function isRebindableMultiplayerCode(code: unknown): code is string {
  return typeof code === 'string' && REBINDABLE_CODES.has(code)
}

export function isPhysicalSplitCode(code: string): boolean {
  return PHYSICAL_OWNER_MAP.has(code)
}

export function physicalSplitOwner(code: string): Seat | null {
  return PHYSICAL_OWNER_MAP.get(code) ?? null
}

/** Strict validation: returns null on malformed, unsupported, or duplicate pairs. */
export function validateMultiplayerStartKeys(value: unknown): MultiplayerStartKeys | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (!isRebindableMultiplayerCode(record.left) || !isRebindableMultiplayerCode(record.right)) {
    return null
  }
  if (record.left === record.right) return null
  return { left: record.left, right: record.right }
}

/** Tolerant settings parser: always yields a valid, non-duplicate pair. */
export function parseMultiplayerStartKeys(value: unknown): MultiplayerStartKeys {
  return validateMultiplayerStartKeys(value) ?? { ...DEFAULT_MULTIPLAYER_START_KEYS }
}

/** Swaps Player 1 and Player 2 start bindings atomically. */
export function swapMultiplayerStartKeys(keys: MultiplayerStartKeys): MultiplayerStartKeys {
  return { left: keys.right, right: keys.left }
}

/** Human-readable, locale-aware key label with side-specific Ctrl names. */
export function formatKeyCodeLabel(
  code: string,
  layoutMap?: ReadonlyMap<string, string>,
): string {
  if (code === 'ControlLeft') return 'Left Ctrl'
  if (code === 'ControlRight') return 'Right Ctrl'
  const mapped = layoutMap?.get(code)
  if (mapped && mapped.trim().length > 0 && mapped.length <= 4) {
    return mapped.length === 1 ? mapped.toLocaleUpperCase() : mapped
  }
  if (code in CODE_LABELS) return CODE_LABELS[code]!
  if (code.startsWith('Key') && code.length === 4) return code.slice(3)
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5)
  if (code.startsWith('Numpad') && code.length === 7) return `Num ${code.slice(6)}`
  return code
}

export type RebindValidationResult =
  | { ok: true; next: MultiplayerStartKeys; swapped?: boolean }
  | { ok: false; reason: string }

/**
 * Validates one captured key press during Settings press-to-bind.
 * Rejects missing/unidentified codes, multi-key combos, Space, Escape,
 * browser/system modifiers, function/navigation keys and duplicate bindings.
 */
export function validateCapturedStartKey(
  seat: Seat,
  event: Pick<KeyboardEvent, 'code' | 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey' | 'isComposing'>,
  current: MultiplayerStartKeys,
): RebindValidationResult {
  if (event.isComposing || event.key === 'Process' || event.key === 'Dead' || event.key === 'Unidentified') {
    return { ok: false, reason: 'Finish IME composition before binding a key.' }
  }
  const code = event.code
  if (!code || code === 'Unidentified') {
    return { ok: false, reason: 'This key has no physical key code and cannot be bound.' }
  }
  if (code === 'Escape') {
    return { ok: false, reason: 'Escape cancels binding and cannot be assigned.' }
  }
  if (code === 'Space') {
    return { ok: false, reason: 'Space is shared across both hands and cannot be bound.' }
  }
  if (event.metaKey || event.altKey || event.shiftKey) {
    return { ok: false, reason: 'Press a single key without Shift, Alt or Meta.' }
  }
  // Accept Left Ctrl or Right Ctrl on its own; reject Ctrl + another key.
  const isCtrlCode = code === 'ControlLeft' || code === 'ControlRight'
  if (event.ctrlKey && !isCtrlCode) {
    return { ok: false, reason: 'Press a single key without combining it with Ctrl.' }
  }
  if (!isRebindableMultiplayerCode(code)) {
    return {
      ok: false,
      reason: 'Choose a letter, number, punctuation key, Left Ctrl or Right Ctrl.',
    }
  }
  const opponentCode = seat === 'left' ? current.right : current.left
  if (code === opponentCode) {
    return {
      ok: false,
      reason: `${formatKeyCodeLabel(code)} is already assigned to ${seat === 'left' ? 'Player 2' : 'Player 1'}. Choose another key or swap bindings.`,
    }
  }
  return {
    ok: true,
    next: seat === 'left'
      ? { left: code, right: current.right }
      : { left: current.left, right: code },
  }
}

export interface KeyOwnership {
  readonly seat: Seat
  readonly isStartKey: boolean
}

/**
 * Resolves exclusive ownership of a physical key code.
 *
 * 1. Both bound start keys are checked FIRST (even across the middle).
 * 2. Unbound Ctrl keys NEVER participate.
 * 3. Space, Escape, modifiers, lock keys, system/media and unmapped codes return null.
 * 4. Otherwise falls back to the physical US split table.
 */
export function resolveMultiplayerKeyOwner(
  code: string,
  startKeys: MultiplayerStartKeys,
): KeyOwnership | null {
  if (!code || code === 'Space' || code === 'Escape') return null
  if (code === startKeys.left) return { seat: 'left', isStartKey: true }
  if (code === startKeys.right) return { seat: 'right', isStartKey: true }
  if (code === 'ControlLeft' || code === 'ControlRight') return null
  const physical = PHYSICAL_OWNER_MAP.get(code)
  if (!physical) return null
  return { seat: physical, isStartKey: false }
}

export interface KeyboardRoutingInput {
  readonly event: Pick<
    KeyboardEvent,
    'code' | 'key' | 'repeat' | 'isComposing' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'
  >
  readonly type: 'keydown' | 'keyup'
  readonly heldCodes: ReadonlySet<string>
  readonly startKeys: MultiplayerStartKeys
  readonly stopWithAnyKey: boolean
  readonly seatInputs: Record<Seat, MatchInputKind>
  /** Whether each seat is currently running (stop-eligible). */
  readonly seatRunning: Record<Seat, boolean>
}

export interface RoutedMultiplayerKey {
  readonly seat: Seat
  readonly code: string
  readonly kind: 'start-key' | 'any-key-stop'
}

/**
 * Pure event router for active multiplayer timing.
 *
 * Guarantees:
 * - Space never stops or starts either player.
 * - Never rejects a designated Ctrl because `ctrlKey` is true.
 * - Never rejects a valid stop pressed while the opponent holds a match-owned Ctrl.
 * - Never steals unrelated browser shortcuts (Meta/Alt, or Ctrl when no match-owned Ctrl is held).
 * - Never routes an event to a non-keyboard seat or lets a key fall through to the opponent.
 */
export function routeMultiplayerKeyEvent(
  input: KeyboardRoutingInput,
): RoutedMultiplayerKey | null {
  const { event, type, heldCodes, startKeys, stopWithAnyKey, seatInputs, seatRunning } = input
  if (event.isComposing || event.key === 'Process' || event.key === 'Dead' || event.key === 'Unidentified') {
    return null
  }
  const code = event.code
  if (!code || code === 'Space' || code === 'Escape') return null

  const owner = resolveMultiplayerKeyOwner(code, startKeys)
  if (!owner) return null

  // Keys assigned to a non-keyboard seat have no timing effect and never fall through.
  if (seatInputs[owner.seat] !== 'keyboard') return null

  // Never steal browser/OS Meta or Alt shortcuts.
  if (event.metaKey || event.altKey) return null

  // Distinguish match-owned Ctrl from unrelated browser Ctrl shortcuts.
  const isBoundCtrl = (c: string) =>
    (c === 'ControlLeft' || c === 'ControlRight') &&
    ((startKeys.left === c && seatInputs.left === 'keyboard') ||
      (startKeys.right === c && seatInputs.right === 'keyboard'))

  if (event.ctrlKey && !isBoundCtrl(code)) {
    const matchCtrlHeld =
      (heldCodes.has('ControlLeft') && isBoundCtrl('ControlLeft')) ||
      (heldCodes.has('ControlRight') && isBoundCtrl('ControlRight'))
    if (!matchCtrlHeld) return null
  }

  if (owner.isStartKey) {
    if (type === 'keydown' && event.repeat) return null
    return { seat: owner.seat, code, kind: 'start-key' }
  }

  // Non-start keys only act as a fresh keydown stop while Stop with any key is ON
  // and that exact owner seat is currently running.
  if (type === 'keydown' && !event.repeat && stopWithAnyKey && seatRunning[owner.seat]) {
    return { seat: owner.seat, code, kind: 'any-key-stop' }
  }

  return null
}

/** Visual keyboard rows built from the exact same physical split table. */
export function buildKeyboardMapRows(
  startKeys: MultiplayerStartKeys,
  layoutMap?: ReadonlyMap<string, string>,
): KeyboardMapRow[] {
  const key = (code: string, width?: number): KeyboardMapKey => {
    const owner = resolveMultiplayerKeyOwner(code, startKeys)
    return {
      code,
      defaultLabel: formatKeyCodeLabel(code, layoutMap),
      seat: owner?.seat ?? null,
      ...(width ? { width } : {}),
    }
  }
  return [
    {
      id: 'fn',
      label: 'Function row',
      keys: ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'].map((c) => key(c)),
    },
    {
      id: 'num',
      label: 'Number row',
      keys: [
        key('Backquote'),
        key('Digit1'), key('Digit2'), key('Digit3'), key('Digit4'), key('Digit5'),
        key('Digit6'), key('Digit7'), key('Digit8'), key('Digit9'), key('Digit0'),
        key('Minus'), key('Equal'), key('Backspace', 1.6),
      ],
    },
    {
      id: 'top',
      label: 'Upper letters',
      keys: [
        key('Tab', 1.4),
        key('KeyQ'), key('KeyW'), key('KeyE'), key('KeyR'), key('KeyT'),
        key('KeyY'), key('KeyU'), key('KeyI'), key('KeyO'), key('KeyP'),
        key('BracketLeft'), key('BracketRight'), key('Backslash', 1.2),
      ],
    },
    {
      id: 'home',
      label: 'Home row',
      keys: [
        key('KeyA'), key('KeyS'), key('KeyD'), key('KeyF'), key('KeyG'),
        key('KeyH'), key('KeyJ'), key('KeyK'), key('KeyL'),
        key('Semicolon'), key('Quote'), key('Enter', 1.8),
      ],
    },
    {
      id: 'bottom',
      label: 'Lower letters',
      keys: [
        key('KeyZ'), key('KeyX'), key('KeyC'), key('KeyV'), key('KeyB'),
        key('KeyN'), key('KeyM'), key('Comma'), key('Period'), key('Slash'),
      ],
    },
    {
      id: 'mods',
      label: 'Bottom row',
      keys: [
        key('ControlLeft', 1.8),
        { code: 'Space', defaultLabel: 'Space (excluded)', seat: null, width: 5.4 },
        key('ControlRight', 1.8),
      ],
    },
  ]
}
