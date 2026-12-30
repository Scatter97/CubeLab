import type { Penalty } from '../types'

export type ShortcutAction =
  | { type: 'penalty'; penalty: Penalty }
  | { type: 'delete' }
  | { type: 'undo' }
  | { type: 'scramble'; direction: 'previous' | 'next' }

/**
 * Shown in Settings. Browsers and Zen leave these combinations alone; Ctrl or
 * Alt with a digit alone switches browser tabs. A plain key would start a
 * comment while Add Comment is open or Type to comment is on.
 */
export const SHORTCUT_HELP: readonly { keys: string; label: string }[] = [
  { keys: 'Ctrl+Shift+1', label: 'Set the last solve to OK' },
  { keys: 'Ctrl+Shift+2', label: 'Set the last solve to +2' },
  { keys: 'Ctrl+Shift+3', label: 'Set the last solve to DNF' },
  { keys: 'Ctrl+Shift+Backspace', label: 'Delete the last solve' },
  { keys: 'Ctrl+Z', label: 'Undo the last result change, deletion or tag rename' },
  { keys: 'Ctrl+Shift+←', label: 'Last scramble' },
  { keys: 'Ctrl+Shift+→', label: 'Next scramble' },
]

type ShortcutKey = Pick<
  KeyboardEvent,
  'altKey' | 'code' | 'ctrlKey' | 'key' | 'metaKey' | 'shiftKey'
>

export function shortcutAction(event: ShortcutKey): ShortcutAction | null {
  if (event.altKey || event.ctrlKey === event.metaKey) return null
  // On a Mac, Cmd also works where the system does not already use it.
  if (!event.shiftKey) {
    return event.key.toLowerCase() === 'z' ? { type: 'undo' } : null
  }
  if (event.code === 'ArrowLeft') return { type: 'scramble', direction: 'previous' }
  if (event.code === 'ArrowRight') return { type: 'scramble', direction: 'next' }
  // Cmd+Shift+3 takes a screenshot on a Mac, so results need Ctrl everywhere.
  if (event.metaKey) return null
  // Shift changes event.key to a layout-specific symbol, so match the position.
  if (event.code === 'Digit1') return { type: 'penalty', penalty: 'none' }
  if (event.code === 'Digit2') return { type: 'penalty', penalty: '+2' }
  if (event.code === 'Digit3') return { type: 'penalty', penalty: 'dnf' }
  if (event.code === 'Backspace') return { type: 'delete' }
  return null
}

/**
 * True while a key press belongs to a field, menu or dialog instead. Typed
 * entry keeps focus in its box, which has no text to edit while it is empty.
 */
export function shortcutBlocked(
  target: EventTarget | null,
  timeEntry: HTMLInputElement | null,
): boolean {
  if (document.querySelector('[role="menu"], [role="dialog"], dialog[open]')) return true
  if (!(target instanceof Element)) return false
  if (target === timeEntry) return timeEntry.value !== ''
  return target.closest('input, textarea, select, [contenteditable="true"]') !== null
}

export function resultLabel(penalty: Penalty): string {
  return penalty === 'none' ? 'OK' : penalty === 'dnf' ? 'DNF' : penalty
}

/** Changes that can be undone, newest last. */
export interface UndoStack {
  /**
   * Returns the same undo for another button, such as the one in a toast.
   * Whichever comes first runs it; the other does nothing.
   */
  push: (undo: () => void) => () => void
  /** Runs the newest undo. False means there was nothing to undo. */
  undo: () => boolean
  /** Forgets every change. A button that is still on screen keeps working. */
  clear: () => void
}

export function createUndoStack(limit = 20): UndoStack {
  let entries: (() => void)[] = []
  return {
    push(undo) {
      let used = false
      const run = () => {
        if (used) return
        used = true
        entries = entries.filter((entry) => entry !== run)
        undo()
      }
      entries = [...entries, run].slice(-limit)
      return run
    },
    undo() {
      const run = entries.at(-1)
      run?.()
      return run !== undefined
    },
    clear() {
      entries = []
    },
  }
}
