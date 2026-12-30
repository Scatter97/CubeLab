import { describe, expect, it } from 'vitest'
import { resolveUiLanguage } from './languages'
import { setUiLanguage, t } from './runtime'

describe('i18n', () => {
  it('resolves system and explicit languages', () => {
    expect(resolveUiLanguage('fr-fr')).toBe('fr-fr')
    expect(resolveUiLanguage('system', 'de-DE')).toBe('de-de')
    expect(resolveUiLanguage('nope', 'xx')).toBe('en-us')
  })

  it('translates known keys and falls back to English', () => {
    setUiLanguage('fr-fr')
    expect(t('settings')).toBe('Réglages')
    setUiLanguage('en-us')
    expect(t('settings')).toBe('Settings')
  })
})
