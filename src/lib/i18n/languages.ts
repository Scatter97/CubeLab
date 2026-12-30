/** csTimer interface languages, plus CubeLab's system default. */
export const UI_LANGUAGES = [
  { id: 'system', label: 'System', html: 'en', dir: 'ltr' },
  { id: 'en-us', label: 'English', html: 'en', dir: 'ltr' },
  { id: 'ar-sa', label: 'العربية', html: 'ar', dir: 'rtl' },
  { id: 'bn-bd', label: 'বাংলা', html: 'bn', dir: 'ltr' },
  { id: 'ca-es', label: 'Català', html: 'ca', dir: 'ltr' },
  { id: 'cs-cz', label: 'Čeština', html: 'cs', dir: 'ltr' },
  { id: 'da-dk', label: 'Dansk', html: 'da', dir: 'ltr' },
  { id: 'de-de', label: 'Deutsch', html: 'de', dir: 'ltr' },
  { id: 'el-gr', label: 'Ελληνικά', html: 'el', dir: 'ltr' },
  { id: 'es-es', label: 'Español', html: 'es', dir: 'ltr' },
  { id: 'fa-ir', label: 'فارسی', html: 'fa', dir: 'rtl' },
  { id: 'fi-fi', label: 'Suomi', html: 'fi', dir: 'ltr' },
  { id: 'fr-fr', label: 'Français', html: 'fr', dir: 'ltr' },
  { id: 'he-il', label: 'עברית', html: 'he', dir: 'rtl' },
  { id: 'hi-in', label: 'हिन्दी', html: 'hi', dir: 'ltr' },
  { id: 'hr-hr', label: 'Hrvatski', html: 'hr', dir: 'ltr' },
  { id: 'hu-hu', label: 'Magyar', html: 'hu', dir: 'ltr' },
  { id: 'it-it', label: 'Italiano', html: 'it', dir: 'ltr' },
  { id: 'ja-jp', label: '日本語', html: 'ja', dir: 'ltr' },
  { id: 'ko-kr', label: '한국어', html: 'ko', dir: 'ltr' },
  { id: 'lv-lv', label: 'Latviešu', html: 'lv', dir: 'ltr' },
  { id: 'nl-nl', label: 'Nederlands', html: 'nl', dir: 'ltr' },
  { id: 'no-no', label: 'Norsk', html: 'no', dir: 'ltr' },
  { id: 'pl-pl', label: 'Polski', html: 'pl', dir: 'ltr' },
  { id: 'pt-pt', label: 'Português', html: 'pt', dir: 'ltr' },
  { id: 'ro-ro', label: 'Română', html: 'ro', dir: 'ltr' },
  { id: 'ru-ru', label: 'Русский', html: 'ru', dir: 'ltr' },
  { id: 'sk-sk', label: 'Slovenčina', html: 'sk', dir: 'ltr' },
  { id: 'sl-si', label: 'Slovenščina', html: 'sl', dir: 'ltr' },
  { id: 'sr-sp', label: 'Srpski', html: 'sr', dir: 'ltr' },
  { id: 'sv-se', label: 'Svenska', html: 'sv', dir: 'ltr' },
  { id: 'tr-tr', label: 'Türkçe', html: 'tr', dir: 'ltr' },
  { id: 'uk-ua', label: 'Українська', html: 'uk', dir: 'ltr' },
  { id: 'vi-vn', label: 'Tiếng Việt', html: 'vi', dir: 'ltr' },
  { id: 'zh-cn', label: '简体中文', html: 'zh-CN', dir: 'ltr' },
  { id: 'zh-tw', label: '繁體中文', html: 'zh-TW', dir: 'ltr' },
] as const

export type UiLanguage = (typeof UI_LANGUAGES)[number]['id']

export function isUiLanguage(value: string): value is UiLanguage {
  return UI_LANGUAGES.some((language) => language.id === value)
}

export function resolveUiLanguage(setting: string, browser = navigator.language): UiLanguage {
  if (setting !== 'system' && isUiLanguage(setting)) return setting
  const lower = browser.toLowerCase()
  const exact = UI_LANGUAGES.find((language) => language.id === lower)
  if (exact) return exact.id
  const prefix = lower.slice(0, 2)
  return UI_LANGUAGES.find((language) => language.html.toLowerCase().startsWith(prefix))?.id ?? 'en-us'
}
