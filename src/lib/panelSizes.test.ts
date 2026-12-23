import { afterEach, describe, expect, it } from 'vitest'
import { CSTIMER_SCRAMBLE_HEIGHT_STORAGE_KEY as SHARED, loadScrambleHeight, saveScrambleHeight } from './cstimerLayout'
import { PANEL_SIZES_MAX_ENTRIES, PANEL_SIZES_STORAGE_KEY, panelSizeScope, readPanelSize, savePanelSize } from './panelSizes'
import { beginSiteResetGate, resetSiteResetGateForTests } from './siteReset'

afterEach(() => {
  resetSiteResetGateForTests()
  localStorage.clear()
})

const load = (scope: string) => loadScrambleHeight(SHARED, undefined, scope)

describe('panel sizes', () => {
  it('keeps heights apart by session and layout, starting from the shared height', () => {
    const shared = { height: 200, baseHeight: 100 }
    const own = { height: 300, baseHeight: 100 }
    saveScrambleHeight(SHARED, shared)
    const a = panelSizeScope('cstimer', 'a')
    savePanelSize(a, 'times', 400)
    saveScrambleHeight(SHARED, own, a)
    expect(load(a)).toEqual(own)
    expect(readPanelSize(a, 'times')).toBe(400)
    expect(load(panelSizeScope('cstimer', 'b'))).toEqual(shared)
    expect(load(panelSizeScope('merged', 'a'))).toEqual(shared)
    // A reset stays automatic instead of returning to the shared height.
    saveScrambleHeight(SHARED, null, a)
    expect(load(a)).toBeNull()
    expect(loadScrambleHeight(SHARED)).toEqual(shared)
  })

  it.each(['{', '{}', 'null', '[null,["a"],["a",null],[1,{}]]'])('ignores unreadable data %s', (raw) => {
    localStorage.setItem(PANEL_SIZES_STORAGE_KEY, raw)
    expect(readPanelSize('a', 'times')).toBeUndefined()
    savePanelSize('a', 'times', 300)
    expect(readPanelSize('a', 'times')).toBe(300)
  })

  it('ignores an invalid saved height', () => {
    savePanelSize('a', 'scramble', { height: 5, baseHeight: 100 })
    expect(load('a')).toBeNull()
  })

  it('drops the least recently resized entry at the limit', () => {
    for (let i = 0; i < PANEL_SIZES_MAX_ENTRIES; i += 1) savePanelSize(String(i), 'times', 300)
    savePanelSize('0', 'times', 310)
    savePanelSize('new', 'times', 320)
    expect(readPanelSize('0', 'times')).toBe(310)
    expect(readPanelSize('1', 'times')).toBeUndefined()
    expect(readPanelSize('2', 'times')).toBe(300)
  })

  it('writes nothing during a site reset', () => {
    beginSiteResetGate()
    savePanelSize('a', 'times', 300)
    expect(localStorage.getItem(PANEL_SIZES_STORAGE_KEY)).toBeNull()
  })
})
