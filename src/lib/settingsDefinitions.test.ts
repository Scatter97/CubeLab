import { describe, expect, it } from 'vitest'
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
    for (const key of SETTINGS_FIELD_KEYS.filter((name) => name !== 'inspectionEnabled' && name !== 'blindTraining')) {
      const missing: Record<string, unknown> = { ...DEFAULT_SETTINGS }
      delete missing[key]
      expect(parseSettingsData(missing), key).toEqual(DEFAULT_SETTINGS)
      for (const damaged of [null, 'damaged', -1, Number.NaN]) {
        expect(parseSettingsData({ ...DEFAULT_SETTINGS, [key]: damaged }), key).toEqual(DEFAULT_SETTINGS)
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
    expect(cloneDefaultSettings()).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.statVisibility.ao5).toBe(true)
  })
})
