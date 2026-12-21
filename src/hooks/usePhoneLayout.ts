import { useSyncExternalStore } from 'react'

/** Matches the 900 px breakpoint the stylesheet uses for the phone layout. */
export const PHONE_QUERY = '(max-width: 900px)'
/** A phone on its side: the navigation becomes a side rail. */
export const PHONE_LANDSCAPE_QUERY =
  '(max-width: 900px) and (max-height: 520px) and (orientation: landscape)'

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (notify) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
      const list = window.matchMedia(query)
      list.addEventListener('change', notify)
      return () => list.removeEventListener('change', notify)
    },
    () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(query).matches
      : false,
    () => false,
  )
}

export interface PhoneLayout {
  /** The viewport is at most 900 px wide. */
  phone: boolean
  /** A short landscape phone viewport. */
  landscape: boolean
}

export function usePhoneLayout(): PhoneLayout {
  const phone = useMediaQuery(PHONE_QUERY)
  const landscape = useMediaQuery(PHONE_LANDSCAPE_QUERY)
  return { phone, landscape: phone && landscape }
}
