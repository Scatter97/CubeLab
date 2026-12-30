import { useEffect, useRef, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { AppView } from '../components/AppHeader'
import { isModifierKey, isSpaceControlTarget, isTextEntryTarget } from '../lib/keyboardTargets'
import type { TimerInput, TimerPhase } from '../timer/machine'
import type { Settings } from '../types'

/** A stop can land on several keys. None of them may start a comment. */
const COMMENT_FOCUS_DELAY_MS = 500

interface TimerKeyboardOptions {
  view: AppView
  trainingWorkspace: boolean
  status: TimerPhase
  /** A dialog is open, so keys belong to it. */
  modalOpen: boolean
  /** Solves are typed instead of timed. */
  typedEntry: boolean
  /** Letter keys turn the virtual cube, so they must not stop or comment. */
  virtualCube?: boolean
  canStart: boolean
  inputMode: Settings['timerInputMode']
  stopWithAnyKey: boolean
  /** Typing may open the quick comment for the latest solve. */
  canComment: boolean
  openQuickComment: () => void
  timeEntryRef: RefObject<HTMLInputElement | null>
  confirmCommentRef: RefObject<HTMLTextAreaElement | null>
  press: (input: TimerInput) => void
  release: (input: TimerInput) => void
  cancel: () => void
}

/** Keyboard timing, any-key stop, and typing into the time or comment box. */
export function useTimerKeyboard({
  view,
  trainingWorkspace,
  status,
  modalOpen,
  typedEntry,
  virtualCube = false,
  canStart,
  inputMode,
  stopWithAnyKey,
  canComment,
  openQuickComment,
  timeEntryRef,
  confirmCommentRef,
  press,
  release,
  cancel,
}: TimerKeyboardOptions): void {
  const timerActive = status !== 'idle'
  const idleSinceRef = useRef(-Infinity)
  const wasTimerActiveRef = useRef(false)
  const ctrlHeldRef = useRef({ left: false, right: false, timing: false })
  useEffect(() => {
    if (wasTimerActiveRef.current && !timerActive) {
      idleSinceRef.current = performance.now()
    }
    wasTimerActiveRef.current = timerActive
  }, [timerActive])

  // One global keyboard controller keeps Space reliable even if the pointer is
  // over another panel. Space is reserved for timing except in text-entry
  // fields; buttons and switches remain keyboard-operable with Enter.
  useEffect(() => {
    if (view !== 'timer' && !(view === 'training' && trainingWorkspace)) return
    const isActive = status !== 'idle'
    const bothCtrl = () => ctrlHeldRef.current.left && ctrlHeldRef.current.right

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'ControlLeft') ctrlHeldRef.current.left = true
      if (event.code === 'ControlRight') ctrlHeldRef.current.right = true
      if (modalOpen) return
      if (
        (event.code === 'ControlLeft' || event.code === 'ControlRight') &&
        bothCtrl() &&
        !event.repeat &&
        inputMode !== 'mouse' &&
        !typedEntry &&
        !isTextEntryTarget(event.target) &&
        !isSpaceControlTarget(event.target) &&
        !(event.target instanceof Element && event.target.closest('[data-sidebar-divider]'))
      ) {
        if (status === 'idle' && !canStart) return
        event.preventDefault()
        ctrlHeldRef.current.timing = true
        press('keyboard')
        return
      }
      if (ctrlHeldRef.current.timing && event.code !== 'ControlLeft' && event.code !== 'ControlRight') {
        ctrlHeldRef.current.timing = false
        cancel()
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.key === 'Escape') {
        if (isActive) {
          event.preventDefault()
          cancel()
        }
        return
      }

      if (virtualCube && event.key.length === 1 && event.key !== ' ') return

      if (typedEntry) {
        // Nothing starts the timer here, so Space keeps its native meaning.
        // A digit typed outside a field or control goes to the entry box.
        if (
          /^[0-9]$/.test(event.key) &&
          !isTextEntryTarget(event.target) &&
          !isSpaceControlTarget(event.target) &&
          !(event.target instanceof Element && event.target.closest('select, .tool-panel, [data-sidebar-divider]')) &&
          !document.querySelector('[role="menu"], [role="dialog"]')
        ) {
          timeEntryRef.current?.focus({ preventScroll: true })
        }
        return
      }

      // Typing with Confirm Time open writes the latest solve's comment. Space
      // stays with the timer, and keys struck while stopping it are ignored.
      const comment = confirmCommentRef.current
      if (
        comment && view === 'timer' && !isActive && !event.repeat &&
        event.key.length === 1 && event.key !== ' ' &&
        event.timeStamp - idleSinceRef.current > COMMENT_FOCUS_DELAY_MS &&
        !isTextEntryTarget(event.target) &&
        !(event.target instanceof Element && event.target.closest('select, [data-sidebar-divider]')) &&
        (!isSpaceControlTarget(event.target) || (event.target as Element).closest('.confirm-time-tool')) &&
        !document.querySelector('[role="menu"], [role="dialog"]')
      ) {
        comment.focus({ preventScroll: true })
        comment.setSelectionRange(comment.value.length, comment.value.length)
        return
      }

      // Optional Timer page type-to-comment opens a floating comment modal for
      // the latest solve when Confirm Time's comment box is not available.
      if (
        canComment &&
        !comment &&
        view === 'timer' && !isActive && !event.repeat && !event.isComposing &&
        event.key.length === 1 && event.key !== ' ' &&
        event.timeStamp - idleSinceRef.current > COMMENT_FOCUS_DELAY_MS &&
        !isTextEntryTarget(event.target) &&
        !isSpaceControlTarget(event.target) &&
        !(event.target instanceof Element && event.target.closest('select, [data-sidebar-divider]')) &&
        !document.querySelector('[role="menu"], [role="dialog"]')
      ) {
        flushSync(openQuickComment)
        return
      }

      if (inputMode === 'mouse') return
      if (
        stopWithAnyKey &&
        !virtualCube &&
        status === 'running' &&
        !event.repeat &&
        !isModifierKey(event.key) &&
        !isTextEntryTarget(event.target) &&
        !isSpaceControlTarget(event.target) &&
        !(event.target instanceof Element && event.target.closest('[data-sidebar-divider]'))
      ) {
        // The optional any-key stop is intentionally limited to a running
        // timer. Tab is allowed through so keyboard focus can still move.
        if (event.key !== 'Tab') event.preventDefault()
        press('keyboard')
        return
      }

      if (event.code !== 'Space') return

      // Space is reserved for timing throughout the app, including while a
      // button is focused. Keyboard users can activate those buttons with
      // Enter, so timer input never becomes dependent on current focus.
      // Disclosure and custom-combobox controls keep their own Space behavior
      // instead of accidentally starting the timer.
      if (isTextEntryTarget(event.target)) return
      if (isSpaceControlTarget(event.target)) return
      if (event.target instanceof Element && event.target.closest('[data-sidebar-divider]')) return
      event.preventDefault()
      if (event.repeat) return
      if (status === 'idle' && !canStart) return

      press('keyboard')
    }

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'ControlLeft') ctrlHeldRef.current.left = false
      if (event.code === 'ControlRight') ctrlHeldRef.current.right = false
      if (typedEntry) return
      if (
        ctrlHeldRef.current.timing &&
        (event.code === 'ControlLeft' || event.code === 'ControlRight') &&
        inputMode !== 'mouse'
      ) {
        const keyboardHold = status === 'holding' || status === 'ready'
        if (!keyboardHold && modalOpen) return
        event.preventDefault()
        ctrlHeldRef.current.timing = false
        release('keyboard')
        return
      }
      if (inputMode === 'mouse' || event.code !== 'Space') return
      // A keyboard hold must be releasable even if focus moved into a text
      // field, a tool, or a modal while Space was down. Otherwise the timer
      // stays armed but the next press is ignored.
      const keyboardHold =
        status === 'holding' || status === 'ready'
      if (!keyboardHold) {
        if (modalOpen) return
        if (isTextEntryTarget(event.target)) return
        if (isSpaceControlTarget(event.target)) return
      }
      event.preventDefault()
      release('keyboard')
    }

    const handleBlur = () => {
      ctrlHeldRef.current = { left: false, right: false, timing: false }
    }
    window.addEventListener('keydown', handleKeyDown, { passive: false })
    window.addEventListener('keyup', handleKeyUp, { passive: false })
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      window.removeEventListener('blur', handleBlur)
    }
  }, [
    canComment,
    canStart,
    cancel,
    confirmCommentRef,
    inputMode,
    modalOpen,
    openQuickComment,
    press,
    release,
    status,
    stopWithAnyKey,
    timeEntryRef,
    trainingWorkspace,
    typedEntry,
    view,
    virtualCube,
  ])
}
