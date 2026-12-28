import { useEffect, useState, type ReactNode } from 'react'

export const ACTIVE_TAB_LOCK = 'cubelab-active-tab'

type Ownership = 'checking' | 'active' | 'waiting' | 'unavailable'

/**
 * Share access with current tabs. Legacy builds request this name exclusively.
 * `checking` renders the locked startup shell when available, or a quiet themed
 * screen otherwise; waiting and unavailable states always explain why.
 */
export function SingleTabGate({ children, checking }: { children: ReactNode; checking?: ReactNode }) {
  const [ownership, setOwnership] = useState<Ownership>(() => navigator.locks ? 'checking' : 'unavailable')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const locks = navigator.locks
    if (!locks) return
    const controller = new AbortController()
    let disposed = false
    let acquired = false
    let release: (() => void) | undefined

    const hold = (lock: Lock | null): Promise<void> | undefined => {
      if (disposed || !lock) return
      acquired = true
      setOwnership('active')
      // Browsers release this lock when the document closes or crashes. Never
      // steal it or expire it on a heartbeat: a background tab may be timing.
      return new Promise<void>((resolve) => { release = resolve })
    }

    void locks.request(
      ACTIVE_TAB_LOCK,
      { mode: 'shared', ifAvailable: true },
      hold,
    ).then(() => {
      if (disposed || acquired) return
      setOwnership('waiting')
      // Queue without polling. Legacy owners release all waiting current clients together.
      return locks.request(
        ACTIVE_TAB_LOCK,
        { mode: 'shared', signal: controller.signal },
        hold,
      )
    }).catch(() => {
      if (!disposed) setOwnership('unavailable')
    })

    return () => {
      disposed = true
      controller.abort()
      release?.()
    }
  }, [attempt])

  if (ownership === 'active') return children
  if (ownership === 'checking') {
    if (checking) return checking
    return (
      <main
        className="startup-recovery"
        data-testid="single-tab-checking"
        aria-busy="true"
      >
        <span className="sr-only" role="status">
          Opening CubeLab…
        </span>
      </main>
    )
  }
  const waiting = ownership === 'waiting'
  const unavailable = ownership === 'unavailable'
  const locksAvailable = Boolean(navigator.locks)
  const retryable = unavailable && locksAvailable
  return (
    <main
      className="startup-recovery"
      data-testid={`single-tab-${ownership}`}
      aria-live="polite"
    >
      <section className="startup-recovery-card">
        <h1>{waiting ? 'An older CubeLab tab is open' : 'Unable to open CubeLab'}</h1>
        <p>
          {waiting
            ? 'Close the older version to open this tab safely.'
            : locksAvailable
              ? 'CubeLab could not safely check for another open tab. Try again.'
              : 'CubeLab requires the Web Locks API to coordinate tabs. This browser does not provide it.'}
        </p>
        {waiting ? <p>Your saved history will load when this tab opens.</p> : null}
        {retryable ? (
          <button type="button" className="primary-button" onClick={() => {
            setOwnership('checking')
            setAttempt((value) => value + 1)
          }}>
            Try again
          </button>
        ) : null}
      </section>
    </main>
  )
}
