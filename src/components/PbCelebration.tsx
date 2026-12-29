import { lazy, Suspense, type ComponentType } from 'react'
import { prefersLessMotion } from '../lib/motion'
import type { PbCelebrationProps } from './PbCelebrationCanvas'

// Loaded for the first best. Decoration must never stop the app, so nothing shows if that fails.
const Canvas = lazy<ComponentType<PbCelebrationProps>>(() =>
  import('./PbCelebrationCanvas').catch(() => ({ default: () => null })))

export function PbCelebration(props: PbCelebrationProps) {
  return prefersLessMotion() ? null : <Suspense fallback={null}><Canvas {...props} /></Suspense>
}
