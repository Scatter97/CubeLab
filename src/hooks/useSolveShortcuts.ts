import { useEffect, useEffectEvent } from 'react'
import type { RefObject } from 'react'
import { shortcutAction, shortcutBlocked, type ShortcutAction } from '../lib/shortcuts'

/**
 * Global keys for the last solve and the scramble. The caller turns them off
 * while a solve is armed or running, so they can never change one in flight.
 */
export function useSolveShortcuts(
  enabled: boolean,
  timeEntryRef: RefObject<HTMLInputElement | null>,
  onAction: (action: ShortcutAction) => void,
): void {
  // Two quick presses must both see the state the first one left behind.
  const run = useEffectEvent(onAction)
  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return
      const action = shortcutAction(event)
      if (!action || shortcutBlocked(event.target, timeEntryRef.current)) return
      event.preventDefault()
      // Holding the keys must not change or delete several solves.
      if (!event.repeat) run(action)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [enabled, timeEntryRef])
}
