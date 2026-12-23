/**
 * When CubeLab may open Google's sign-in window without a click. Times come
 * from one monotonic clock.
 */
export const SIGN_IN_LOCK = 'cubelab-google-sign-in'

/** Long enough that a scramble or an untimed solve does not look like a break. */
export const SIGN_IN_QUIET_MS = 3 * 60 * 1000
/** Google's own window can hide and show the page again while it closes. */
const SIGN_IN_SETTLE_MS = 10_000

export interface SignInMoment {
  now: number
  visible: boolean
  focused: boolean
  online: boolean
  /** Timing, Training, a dialog, or another file or Drive operation. */
  occupied: boolean
  /** When the page loaded or was last shown again. */
  arrivedAt: number
  /** The last key, click or touch, or null. */
  lastInputAt: number | null
  /** The end of the last successful sign-in, or null. */
  signedInAt: number | null
}

export function maySignInNow(moment: SignInMoment): boolean {
  if (!moment.visible || !moment.online || moment.occupied) return false
  const lastInputAt = moment.lastInputAt ?? -Infinity
  // An unattended page must not open Google every hour.
  if (moment.signedInAt !== null &&
      Math.max(moment.arrivedAt, lastInputAt) <= moment.signedInAt + SIGN_IN_SETTLE_MS) return false
  if (lastInputAt < moment.arrivedAt) return true
  return moment.focused && moment.now - lastInputAt >= SIGN_IN_QUIET_MS
}

/** Reload shortcuts leave their modifiers and repeats behind. They are not use of the page. */
export function isSignInInput(event: Event): boolean {
  if (event.type !== 'keydown') return true
  const { key, repeat } = event as KeyboardEvent
  return !repeat && !['Control', 'Shift', 'Alt', 'AltGraph', 'Meta'].includes(key)
}
