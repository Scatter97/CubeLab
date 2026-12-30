import { EN_MESSAGES, type MessageKey } from './messages'
import { resolveUiLanguage, UI_LANGUAGES, type UiLanguage } from './languages'
import { TRANSLATIONS } from './translations'

let current: UiLanguage = 'en-us'
const listeners = new Set<() => void>()

export function currentLanguage(): UiLanguage {
  return current
}

export function setUiLanguage(setting: string): void {
  const next = resolveUiLanguage(setting)
  if (next === current) {
    applyDocumentLanguage(next)
    return
  }
  current = next
  applyDocumentLanguage(next)
  for (const listener of listeners) listener()
}

export function subscribeLanguage(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function t(key: MessageKey): string {
  if (current === 'en-us' || current === 'system') return EN_MESSAGES[key]
  return TRANSLATIONS[current]?.[key] ?? EN_MESSAGES[key]
}

export function applyDocumentLanguage(language: UiLanguage): void {
  if (typeof document === 'undefined') return
  const meta = UI_LANGUAGES.find((item) => item.id === language) ?? UI_LANGUAGES[1]
  document.documentElement.lang = meta.html
  document.documentElement.dir = meta.dir
}
