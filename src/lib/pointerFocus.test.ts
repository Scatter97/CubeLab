import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { trackPointerFocus, type PointerFocus } from './pointerFocus'

let tracker: PointerFocus
const get = (id: string) => document.getElementById(id)!
const click = (id: string, focus = id) => {
  get(id).dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  get(focus).focus()
}
const tab = (id: string) => get(id).dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))

beforeEach(() => {
  document.body.innerHTML = `
    <button id="plain">Plain</button>
    <button id="other">Other</button>
    <button id="list" role="combobox" aria-expanded="false">List</button>
    <div data-timer-space-ignore><button id="tool">Tool</button></div>
    <div data-timer-space-ignore="always"><button id="question">Keep</button></div>
    <div role="dialog"><button id="inside">Inside</button></div>
    <label id="label"><input id="check" type="checkbox">Check</label>
    <input id="text" type="text"><input id="number" type="number"><textarea id="area"></textarea>
    <div id="divider" role="separator" tabindex="0"></div>
    <div id="round" tabindex="-1"></div>`
  tracker = trackPointerFocus()
})
afterEach(() => tracker.dispose())

describe('trackPointerFocus', () => {
  it('releases a clicked control, also through its label', () => {
    click('plain')
    expect(tracker.current()).toBe(get('plain'))
    click('label', 'check')
    expect(tracker.current()).toBe(get('check'))
  })

  it('keeps a control that was reached with Tab', () => {
    click('plain')
    tab('plain')
    for (const id of ['plain', 'list', 'tool']) {
      get(id).focus()
      expect(tracker.current()).toBeNull()
    }
  })

  it('releases a list or tool control that got the focus back after a click', () => {
    click('other')
    get('list').focus()
    expect(tracker.current()).toBe(get('list'))
    get('tool').focus()
    expect(tracker.current()).toBe(get('tool'))
    get('plain').focus()
    expect(tracker.current()).toBeNull()
  })

  it('still releases after Tab was used inside a window', () => {
    click('list')
    tab('inside')
    expect(tracker.current()).toBe(get('list'))
  })

  it('releases a dragged divider until the arrow keys resize it', () => {
    click('divider')
    expect(tracker.current()).toBe(get('divider'))
    get('divider').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }))
    expect(tracker.current()).toBeNull()
  })

  it('leaves text boxes, open lists, windows and questions alone', () => {
    for (const id of ['text', 'number', 'area', 'inside', 'question', 'round']) {
      click(id)
      expect(tracker.current()).toBeNull()
    }
    click('list')
    get('list').setAttribute('aria-expanded', 'true')
    expect(tracker.current()).toBeNull()
  })
})
