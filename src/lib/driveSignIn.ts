/**
 * When CubeLab may open Google's sign-in window without a click. Times come
 * from one monotonic clock.
 */
export const SIGN_IN_LOCK = 'cubelab-google-sign-in'

/**
 * Google's window belongs to a page load or reload. This leaves time for the
 * saved sign-in to be checked. Later the page is in use or idle, and only a
 * click may open the window.
 */
export const SIGN_IN_LOAD_MS = 30_000

export interface SignInMoment {
  now: number
  visible: boolean
  online: boolean
  /** Timing, Training, a dialog, or another file or Drive operation. */
  occupied: boolean
  loadedAt: number
  /** A key, click or touch since the page loaded. */
  used: boolean
  /** This page load already had a valid sign-in. */
  signedIn: boolean
}

export function maySignInNow(moment: SignInMoment): boolean {
  return moment.visible && moment.online && !moment.occupied && !moment.used && !moment.signedIn &&
    moment.now - moment.loadedAt < SIGN_IN_LOAD_MS
}

/** Reload shortcuts leave their modifiers and repeats behind. They are not use of the page. */
export function isSignInInput(event: Event): boolean {
  if (event.type !== 'keydown') return true
  const { key, repeat } = event as KeyboardEvent
  return !repeat && !['Control', 'Shift', 'Alt', 'AltGraph', 'Meta'].includes(key)
}

export interface RedirectSignInEnvironment {
  userAgent?: string
  standalone?: boolean
}

/**
 * Firefox for Android runs installed PWAs inside its Custom Tab shell, where
 * `window.open()` opens a Custom Tab whose `window.opener` / `window.close()`
 * handoff breaks Google Identity Services popups. Use full-page OAuth redirect
 * there instead of popups.
 */
export function prefersRedirectSignIn(env?: RedirectSignInEnvironment): boolean {
  const userAgent = env?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  if (!/Android/i.test(userAgent) || !/Firefox\//i.test(userAgent)) return false
  if (env?.standalone !== undefined) return env.standalone
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches
  )
}
