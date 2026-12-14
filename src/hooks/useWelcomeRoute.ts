import { useLayoutEffect } from 'react'

// Follow the onboarding decision made after startup recovery. Replacing the
// current entry keeps Back from reopening setup or reloading the timer.
export function useWelcomeRoute(firstRun: boolean) {
  useLayoutEffect(() => {
    const { pathname, search, hash } = window.location
    if (pathname !== '/' && pathname !== '/welcome' && pathname !== '/welcome/') return
    const target = firstRun ? '/welcome' : '/'
    if (pathname !== target) {
      window.history.replaceState(window.history.state, '', target + search + hash)
    }
  }, [firstRun])
}
