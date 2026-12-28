import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUndoStack, shortcutAction, shortcutBlocked } from './shortcuts'

const press = (init: Partial<KeyboardEventInit>) =>
  shortcutAction(new KeyboardEvent('keydown', init))

describe('shortcutAction', () => {
  it('maps the result keys by position, whatever Shift types', () => {
    const keys = { ctrlKey: true, shiftKey: true }
    expect(press({ ...keys, code: 'Digit1', key: '!' })).toEqual({ type: 'penalty', penalty: 'none' })
    expect(press({ ...keys, code: 'Digit2', key: '"' })).toEqual({ type: 'penalty', penalty: '+2' })
    expect(press({ ...keys, code: 'Digit3', key: '3' })).toEqual({ type: 'penalty', penalty: 'dnf' })
    expect(press({ ...keys, code: 'Backspace', key: 'Backspace' })).toEqual({ type: 'delete' })
  })

  it('maps undo and the scramble keys, with Ctrl or Cmd', () => {
    for (const modifier of [{ ctrlKey: true }, { metaKey: true }]) {
      expect(press({ ...modifier, code: 'KeyY', key: 'z' })).toEqual({ type: 'undo' })
      expect(press({ ...modifier, shiftKey: true, code: 'ArrowLeft' })).toEqual({ type: 'scramble', direction: 'previous' })
      expect(press({ ...modifier, shiftKey: true, code: 'ArrowRight' })).toEqual({ type: 'scramble', direction: 'next' })
    }
  })

  it('leaves tab switching, typing, redo and Mac screenshots alone', () => {
    expect(press({ ctrlKey: true, code: 'Digit1', key: '1' })).toBeNull()
    expect(press({ altKey: true, code: 'Digit1', key: '1' })).toBeNull()
    expect(press({ code: 'Digit1', key: '1' })).toBeNull()
    expect(press({ shiftKey: true, code: 'Digit1', key: '!' })).toBeNull()
    expect(press({ ctrlKey: true, shiftKey: true, code: 'KeyZ', key: 'Z' })).toBeNull()
    expect(press({ metaKey: true, shiftKey: true, code: 'Digit3', key: '#' })).toBeNull()
    expect(press({ ctrlKey: true, altKey: true, shiftKey: true, code: 'Digit1' })).toBeNull()
  })
})

describe('shortcutBlocked', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('keeps keys in fields, menus and dialogs', () => {
    document.body.innerHTML = '<button id="b"></button><textarea id="t"></textarea>'
    const button = document.getElementById('b')
    expect(shortcutBlocked(document.body, null)).toBe(false)
    expect(shortcutBlocked(button, null)).toBe(false)
    expect(shortcutBlocked(document.getElementById('t'), null)).toBe(true)
    document.body.insertAdjacentHTML('beforeend', '<div role="menu"></div>')
    expect(shortcutBlocked(button, null)).toBe(true)
  })

  it('allows the typed-entry box only while it is empty', () => {
    document.body.innerHTML = '<input id="entry">'
    const entry = document.getElementById('entry') as HTMLInputElement
    expect(shortcutBlocked(entry, entry)).toBe(false)
    expect(shortcutBlocked(entry, null)).toBe(true)
    entry.value = '12.3'
    expect(shortcutBlocked(entry, entry)).toBe(true)
  })
})

describe('createUndoStack', () => {
  it('undoes the newest change first and reports when nothing is left', () => {
    const calls: string[] = []
    const stack = createUndoStack()
    stack.push(() => calls.push('first'))
    stack.push(() => calls.push('second'))
    expect([stack.undo(), stack.undo(), stack.undo()]).toEqual([true, true, false])
    expect(calls).toEqual(['second', 'first'])
  })

  it('runs a change once, whether from the key or its button', () => {
    const undo = vi.fn()
    const stack = createUndoStack()
    const button = stack.push(undo)
    button()
    expect(stack.undo()).toBe(false)
    button()
    expect(undo).toHaveBeenCalledOnce()
  })

  it('forgets old changes but leaves a visible button working', () => {
    const undo = vi.fn()
    const stack = createUndoStack(1)
    const button = stack.push(undo)
    stack.push(() => {})
    stack.clear()
    expect(stack.undo()).toBe(false)
    button()
    expect(undo).toHaveBeenCalledOnce()
  })
})
