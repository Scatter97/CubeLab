import { useSyncExternalStore } from 'react'
import { currentLanguage, subscribeLanguage, t } from '../lib/i18n/runtime'
import type { MessageKey } from '../lib/i18n/messages'

export function useI18n(): { language: string; t: (key: MessageKey) => string } {
  const language = useSyncExternalStore(subscribeLanguage, currentLanguage, () => 'en-us')
  return { language, t }
}
