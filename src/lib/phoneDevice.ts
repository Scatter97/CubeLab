/** Phones are narrower than this on their short side; tablets and computers are not. */
const PHONE_SHORT_SIDE = 600

/**
 * Whether this device is a phone, in either orientation. A narrow window on a
 * computer uses the phone layout but is not a phone, so the layout query cannot
 * answer this. A phone that asks for desktop sites hides its name, but still has
 * a small touch screen.
 */
export function isPhoneDevice(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false
  if (/iPhone|iPod|Android.*Mobile/.test(navigator.userAgent)) return true
  return Math.min(window.screen.width, window.screen.height) < PHONE_SHORT_SIDE &&
    window.matchMedia?.('(pointer: coarse)').matches === true
}
