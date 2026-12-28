import { Component, useEffect, useRef, type ReactNode } from 'react'

function describeError(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`
  return typeof error === 'string' && error ? error : 'Unknown error'
}

const reloadPage = () => window.location.reload()

function CrashScreen({ error, onReload }: { error: unknown; onReload: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  return (
    <main className="startup-recovery" data-testid="crash-screen">
      <section className="startup-recovery-card" aria-labelledby="crash-heading">
        <h1 id="crash-heading" ref={headingRef} tabIndex={-1}>
          CubeLab stopped working
        </h1>
        <p>An unexpected error stopped the page from being displayed. Reload to continue.</p>
        <p className="startup-recovery-note">
          Your saved solves are kept in this browser. A solve that was still being
          timed may not have been saved.
        </p>
        <details className="crash-details">
          <summary>Error details</summary>
          <p>{describeError(error)}</p>
        </details>
        <div className="recovery-actions">
          <button type="button" className="primary-button" onClick={onReload}>
            Reload CubeLab
          </button>
        </div>
      </section>
    </main>
  )
}

interface CrashBoundaryProps {
  children: ReactNode
  onReload?: () => void
}

/**
 * Last resort for errors thrown while rendering, including a lazy view that
 * fails to load. It must stay free of storage access: the saved data may be
 * what the failing view could not handle, so it is left exactly as it is.
 */
export class CrashBoundary extends Component<
  CrashBoundaryProps,
  { failure: { error: unknown } | null }
> {
  state: { failure: { error: unknown } | null } = { failure: null }

  static getDerivedStateFromError(error: unknown) {
    return { failure: { error } }
  }

  render() {
    const { failure } = this.state
    if (!failure) return this.props.children
    return <CrashScreen error={failure.error} onReload={this.props.onReload ?? reloadPage} />
  }
}
