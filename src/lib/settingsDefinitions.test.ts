import { describe, expect, it } from 'vitest'
import { EARLIER_PANELS } from '../test/earlierPanels'
import {
  cloneDefaultSettings,
  DEFAULT_SETTINGS,
  parseSettingsData,
  SETTINGS_FIELD_KEYS,
} from './settingsDefinitions'

describe('settings definitions', () => {
  it('reads its own defaults back unchanged', () => {
    expect(JSON.stringify(parseSettingsData(DEFAULT_SETTINGS))).toBe(JSON.stringify(DEFAULT_SETTINGS))
  })

  it('uses the default for every missing or damaged setting', () => {
    const own = ['inspectionEnabled', 'blindTraining', ...Object.keys(EARLIER_PANELS)]
    for (const key of SETTINGS_FIELD_KEYS.filter((name) => !own.includes(name))) {
      const missing: Record<string, unknown> = { ...DEFAULT_SETTINGS }
      delete missing[key]
      expect(parseSettingsData(missing), key).toEqual(DEFAULT_SETTINGS)
      for (const damaged of [null, 'damaged', -1, Number.NaN]) {
        expect(parseSettingsData({ ...DEFAULT_SETTINGS, [key]: damaged }), key).toEqual(DEFAULT_SETTINGS)
      }
    }
  })

  it('starts new installs with the full Statistics table and the Averages Solves panel', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({
      csTimerStats: true,
      csTimerSolves: false,
      csTimerSolveMenu: false,
      solvesView: 'averages',
      solvesAo5: true,
      solvesAo12: true,
      showSessionSolveProgress: true,
      showSessionTotalTime: true,
      statMetricVisibility: { current: true, best: true, target: true, bpa: true, wpa: true },
    })
    expect(Object.entries(DEFAULT_SETTINGS.statVisibility).filter(([, shown]) => shown).map(([key]) => key))
      .toEqual(['single', 'mo3', 'ao5', 'ao12', 'ao25', 'ao100', 'ao1000', 'ao5000'])
    expect(DEFAULT_SETTINGS.statTargetsMs).toEqual({})
  })

  it('keeps the earlier panels when a saved record does not say', () => {
    for (const [key, earlier] of Object.entries(EARLIER_PANELS)) {
      const missing: Record<string, unknown> = { ...DEFAULT_SETTINGS }
      delete missing[key]
      for (const record of [missing, { ...DEFAULT_SETTINGS, [key]: 'damaged' }]) {
        expect(parseSettingsData(record), key).toEqual({ ...DEFAULT_SETTINGS, [key]: earlier })
      }
    }
  })

  it('keeps the blindfolded tab on when an older record has no choice', () => {
    expect(DEFAULT_SETTINGS.blindTraining).toBe(false)
    const missing: Record<string, unknown> = { ...DEFAULT_SETTINGS }
    delete missing.blindTraining
    expect(parseSettingsData(missing)?.blindTraining).toBe(true)
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, blindTraining: 'damaged' })?.blindTraining).toBe(false)
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, blindTraining: true })?.blindTraining).toBe(true)
  })

  it('refuses a value that is not a settings object', () => {
    for (const value of [null, [], 'settings', {}, { inspectionEnabled: 'true' }]) {
      expect(parseSettingsData(value)).toBeNull()
    }
  })

  it('gives each caller its own copy of the defaults', () => {
    const copy = cloneDefaultSettings()
    copy.statVisibility.ao5 = false
    copy.appearance.accent = '#123456'
    copy.customAverages.push({ id: 'a', size: 7, visible: true })
    copy.analytics.subXTargetsMs['333'] = 1
    copy.multiplayerStartKeys.left = 'KeyA'
    expect(cloneDefaultSettings()).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.statVisibility.ao5).toBe(true)
    expect(DEFAULT_SETTINGS.multiplayerStartKeys).toEqual({
      left: 'ControlLeft',
      right: 'ControlRight',
    })
  })

  it('rejects duplicate or unsupported multiplayer start keys and defaults older settings', () => {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, multiplayerStartKeys: { left: 'KeyA', right: 'KeyA' } })?.multiplayerStartKeys)
      .toEqual({ left: 'ControlLeft', right: 'ControlRight' })
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, multiplayerStartKeys: { left: 'Space', right: 'KeyL' } })?.multiplayerStartKeys)
      .toEqual({ left: 'ControlLeft', right: 'ControlRight' })
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, multiplayerStartKeys: { left: 'KeyF', right: 'KeyJ' } })?.multiplayerStartKeys)
      .toEqual({ left: 'KeyF', right: 'KeyJ' })
  })
})
