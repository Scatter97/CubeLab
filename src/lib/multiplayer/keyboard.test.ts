import { describe, expect, it } from 'vitest'
import {
  buildKeyboardMapRows,
  DEFAULT_MULTIPLAYER_START_KEYS,
  formatKeyCodeLabel,
  isRebindableMultiplayerCode,
  parseMultiplayerStartKeys,
  resolveMultiplayerKeyOwner,
  routeMultiplayerKeyEvent,
  swapMultiplayerStartKeys,
  validateCapturedStartKey,
  validateMultiplayerStartKeys,
} from './keyboard'
import type { MatchInputKind, Seat } from './types'

function keyEvent(overrides: Partial<KeyboardEvent> = {}) {
  return {
    code: 'ControlLeft',
    key: 'Control',
    repeat: false,
    isComposing: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    shiftKey: false,
    ...overrides,
  }
}

describe('multiplayer keyboard contract', () => {
  it('defaults to ControlLeft and ControlRight and rejects duplicate/invalid pairs', () => {
    expect(DEFAULT_MULTIPLAYER_START_KEYS).toEqual({
      left: 'ControlLeft',
      right: 'ControlRight',
    })
    expect(parseMultiplayerStartKeys(undefined)).toEqual(DEFAULT_MULTIPLAYER_START_KEYS)
    expect(parseMultiplayerStartKeys({ left: 'KeyA', right: 'KeyA' })).toEqual(
      DEFAULT_MULTIPLAYER_START_KEYS,
    )
    expect(parseMultiplayerStartKeys({ left: 'Space', right: 'KeyL' })).toEqual(
      DEFAULT_MULTIPLAYER_START_KEYS,
    )
    expect(parseMultiplayerStartKeys({ left: 'F1', right: 'KeyL' })).toEqual(
      DEFAULT_MULTIPLAYER_START_KEYS,
    )
    expect(validateMultiplayerStartKeys({ left: 'KeyA', right: 'KeyA' })).toBeNull()
    expect(validateMultiplayerStartKeys({ left: 'KeyJ', right: 'KeyF' })).toEqual({
      left: 'KeyJ',
      right: 'KeyF',
    })
    expect(swapMultiplayerStartKeys({ left: 'ControlLeft', right: 'KeyJ' })).toEqual({
      left: 'KeyJ',
      right: 'ControlLeft',
    })
  })

  it('formats side-specific Ctrl names and locale-friendly labels', () => {
    expect(formatKeyCodeLabel('ControlLeft')).toBe('Left Ctrl')
    expect(formatKeyCodeLabel('ControlRight')).toBe('Right Ctrl')
    expect(formatKeyCodeLabel('KeyG')).toBe('G')
    expect(formatKeyCodeLabel('Digit5')).toBe('5')
    const azerty = new Map([['KeyQ', 'a']])
    expect(formatKeyCodeLabel('KeyQ', azerty)).toBe('A')
    expect(formatKeyCodeLabel('ControlLeft', azerty)).toBe('Left Ctrl')
  })

  it('validates press-to-bind candidates and rejects excluded/conflicting keys', () => {
    const current = DEFAULT_MULTIPLAYER_START_KEYS
    expect(
      validateCapturedStartKey('left', keyEvent({ code: 'KeyF', key: 'f' }), current),
    ).toEqual({ ok: true, next: { left: 'KeyF', right: 'ControlRight' } })

    // Accepts physical Ctrl on its own even with ctrlKey true.
    expect(
      validateCapturedStartKey(
        'left',
        keyEvent({ code: 'ControlLeft', key: 'Control', ctrlKey: true }),
        { left: 'KeyF', right: 'ControlRight' },
      ),
    ).toEqual({ ok: true, next: { left: 'ControlLeft', right: 'ControlRight' } })

    // Rejects duplicate with opponent.
    expect(
      validateCapturedStartKey('left', keyEvent({ code: 'ControlRight', ctrlKey: true }), current).ok,
    ).toBe(false)

    // Rejects Space, Escape, modifiers, function keys, nav keys, combos and IME.
    for (const bad of [
      keyEvent({ code: 'Space', key: ' ' }),
      keyEvent({ code: 'Escape', key: 'Escape' }),
      keyEvent({ code: 'ShiftLeft', key: 'Shift', shiftKey: true }),
      keyEvent({ code: 'F1', key: 'F1' }),
      keyEvent({ code: 'ArrowLeft', key: 'ArrowLeft' }),
      keyEvent({ code: 'KeyA', key: 'a', ctrlKey: true }),
      keyEvent({ code: 'KeyA', key: 'A', shiftKey: true }),
      keyEvent({ code: 'KeyA', key: 'a', altKey: true }),
      keyEvent({ code: 'KeyA', key: 'a', metaKey: true }),
      keyEvent({ code: '', key: 'Unidentified' }),
      keyEvent({ code: 'KeyA', key: 'Process', isComposing: true }),
    ]) {
      expect(validateCapturedStartKey('left', bad, current).ok).toBe(false)
    }
    expect(isRebindableMultiplayerCode('F1')).toBe(false)
    expect(isRebindableMultiplayerCode('ArrowUp')).toBe(false)
    expect(isRebindableMultiplayerCode('Space')).toBe(false)
    expect(isRebindableMultiplayerCode('ControlLeft')).toBe(true)
    expect(isRebindableMultiplayerCode('KeyJ')).toBe(true)
  })

  it('enforces the exact US physical split boundaries 5|6, T|Y, G|H, B|N, F1-F6|F7-F12, nav/numpad to P2', () => {
    const keys = DEFAULT_MULTIPLAYER_START_KEYS
    const leftCodes = [
      'F1', 'F6', 'Backquote', 'Digit1', 'Digit5',
      'Tab', 'KeyQ', 'KeyT', 'KeyA', 'KeyG', 'IntlBackslash', 'KeyZ', 'KeyB',
    ]
    const rightCodes = [
      'F7', 'F12', 'Digit6', 'Digit0', 'Minus', 'Equal', 'Backspace',
      'KeyY', 'KeyP', 'BracketLeft', 'Backslash',
      'KeyH', 'KeyL', 'Semicolon', 'Quote', 'Enter',
      'KeyN', 'KeyM', 'Comma', 'Period', 'Slash',
      'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
      'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown',
      'Numpad0', 'Numpad9', 'NumpadAdd', 'NumpadDecimal', 'NumpadEnter',
    ]
    for (const code of leftCodes) {
      expect(resolveMultiplayerKeyOwner(code, keys), code).toEqual({
        seat: 'left',
        isStartKey: false,
      })
    }
    for (const code of rightCodes) {
      expect(resolveMultiplayerKeyOwner(code, keys), code).toEqual({
        seat: 'right',
        isStartKey: false,
      })
    }
    // Space, Escape, unbound modifiers, lock keys, system/media, unknown are excluded.
    for (const excluded of [
      'Space', 'Escape', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'MetaLeft',
      'CapsLock', 'NumLock', 'ScrollLock', 'AudioVolumeUp', 'UnknownCode',
    ]) {
      expect(resolveMultiplayerKeyOwner(excluded, keys), excluded).toBeNull()
    }
  })

  it('resolves bound keys BEFORE physical split and drops unbound Ctrl', () => {
    // Rebind P1 across the middle to KeyJ; P2 stays Right Ctrl.
    const rebound = { left: 'KeyJ', right: 'ControlRight' }
    expect(resolveMultiplayerKeyOwner('KeyJ', rebound)).toEqual({
      seat: 'left',
      isStartKey: true,
    })
    // Previous unbound Left Ctrl no longer participates.
    expect(resolveMultiplayerKeyOwner('ControlLeft', rebound)).toBeNull()
    // Releasing an ordinary key returns it to its physical side.
    const restored = { left: 'ControlLeft', right: 'ControlRight' }
    expect(resolveMultiplayerKeyOwner('KeyJ', restored)).toEqual({
      seat: 'right',
      isStartKey: false,
    })
  })

  it('routes Stop-with-any-key OFF vs ON, rejects Space always, and handles opponent holding Ctrl', () => {
    const bothKeyboard: Record<Seat, MatchInputKind> = { left: 'keyboard', right: 'keyboard' }
    const bothRunning: Record<Seat, boolean> = { left: true, right: true }

    // OFF: Space, KeyA, KeyL do nothing; only bound Ctrl keys stop their owner.
    for (const code of ['Space', 'KeyA', 'KeyL']) {
      expect(
        routeMultiplayerKeyEvent({
          event: keyEvent({ code, key: code }),
          type: 'keydown',
          heldCodes: new Set(),
          startKeys: DEFAULT_MULTIPLAYER_START_KEYS,
          stopWithAnyKey: false,
          seatInputs: bothKeyboard,
          seatRunning: bothRunning,
        }),
      ).toBeNull()
    }
    expect(
      routeMultiplayerKeyEvent({
        event: keyEvent({ code: 'ControlLeft', ctrlKey: true }),
        type: 'keydown',
        heldCodes: new Set(['ControlLeft']),
        startKeys: DEFAULT_MULTIPLAYER_START_KEYS,
        stopWithAnyKey: false,
        seatInputs: bothKeyboard,
        seatRunning: bothRunning,
      }),
    ).toEqual({ seat: 'left', code: 'ControlLeft', kind: 'start-key' })

    // ON: Space STILL does nothing!
    expect(
      routeMultiplayerKeyEvent({
        event: keyEvent({ code: 'Space', key: ' ' }),
        type: 'keydown',
        heldCodes: new Set(),
        startKeys: DEFAULT_MULTIPLAYER_START_KEYS,
        stopWithAnyKey: true,
        seatInputs: bothKeyboard,
        seatRunning: bothRunning,
      }),
    ).toBeNull()

    // Regression 4: ON with P2 holding Right Ctrl (ctrlKey === true), P1 stops with KeyG!
    expect(
      routeMultiplayerKeyEvent({
        event: keyEvent({ code: 'KeyG', key: 'g', ctrlKey: true }),
        type: 'keydown',
        heldCodes: new Set(['ControlRight']),
        startKeys: DEFAULT_MULTIPLAYER_START_KEYS,
        stopWithAnyKey: true,
        seatInputs: bothKeyboard,
        seatRunning: { left: true, right: false },
      }),
    ).toEqual({ seat: 'left', code: 'KeyG', kind: 'any-key-stop' })

    // Mirror: ON with P1 holding Left Ctrl, P2 stops with KeyH!
    expect(
      routeMultiplayerKeyEvent({
        event: keyEvent({ code: 'KeyH', key: 'h', ctrlKey: true }),
        type: 'keydown',
        heldCodes: new Set(['ControlLeft']),
        startKeys: DEFAULT_MULTIPLAYER_START_KEYS,
        stopWithAnyKey: true,
        seatInputs: bothKeyboard,
        seatRunning: { left: false, right: true },
      }),
    ).toEqual({ seat: 'right', code: 'KeyH', kind: 'any-key-stop' })

    // Unrelated browser shortcut (Ctrl+G when NO match-owned Ctrl is held) is NOT stolen.
    expect(
      routeMultiplayerKeyEvent({
        event: keyEvent({ code: 'KeyG', key: 'g', ctrlKey: true }),
        type: 'keydown',
        heldCodes: new Set(),
        startKeys: { left: 'KeyF', right: 'KeyJ' },
        stopWithAnyKey: true,
        seatInputs: bothKeyboard,
        seatRunning: bothRunning,
      }),
    ).toBeNull()

    // Mixed match: keys owned by non-keyboard seat have no timing effect and never fall through.
    expect(
      routeMultiplayerKeyEvent({
        event: keyEvent({ code: 'ControlRight', ctrlKey: true }),
        type: 'keydown',
        heldCodes: new Set(['ControlRight']),
        startKeys: DEFAULT_MULTIPLAYER_START_KEYS,
        stopWithAnyKey: true,
        seatInputs: { left: 'keyboard', right: 'gan' },
        seatRunning: { left: true, right: true },
      }),
    ).toBeNull()
    expect(
      routeMultiplayerKeyEvent({
        event: keyEvent({ code: 'KeyH', key: 'h' }),
        type: 'keydown',
        heldCodes: new Set(),
        startKeys: DEFAULT_MULTIPLAYER_START_KEYS,
        stopWithAnyKey: true,
        seatInputs: { left: 'keyboard', right: 'manual' },
        seatRunning: { left: true, right: false },
      }),
    ).toBeNull()

    // Repeat keydown and IME composition never route.
    expect(
      routeMultiplayerKeyEvent({
        event: keyEvent({ code: 'ControlLeft', repeat: true, ctrlKey: true }),
        type: 'keydown',
        heldCodes: new Set(['ControlLeft']),
        startKeys: DEFAULT_MULTIPLAYER_START_KEYS,
        stopWithAnyKey: true,
        seatInputs: bothKeyboard,
        seatRunning: bothRunning,
      }),
    ).toBeNull()
  })

  it('builds the visual keyboard map directly from the ownership rules', () => {
    const rows = buildKeyboardMapRows({ left: 'KeyJ', right: 'ControlRight' })
    const allKeys = rows.flatMap((row) => row.keys)
    expect(allKeys.find((k) => k.code === 'KeyJ')?.seat).toBe('left')
    expect(allKeys.find((k) => k.code === 'ControlLeft')?.seat).toBeNull()
    expect(allKeys.find((k) => k.code === 'Space')?.seat).toBeNull()
    expect(allKeys.find((k) => k.code === 'KeyG')?.seat).toBe('left')
    expect(allKeys.find((k) => k.code === 'KeyH')?.seat).toBe('right')
  })
})
