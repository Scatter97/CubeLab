import { useEffect, useEffectEvent, useRef } from 'react'
import { createCelebration } from '../lib/celebration'
import { activeCubeColors } from '../lib/cubeColors'
import './pb-celebration.css'

export interface PbCelebrationProps {
  /** Solves in each new best: 1, 5 or 12. */
  sizes: readonly number[]
  /** Layers of the small cubes. */
  layers?: number
  /** Where the first burst comes from. The time on the Timer page unless given. */
  from?: Element
  onDone: () => void
}

/** Confetti over the whole page for a few seconds. It never takes a click, a key or the focus. */
export default function PbCelebrationCanvas({ sizes, layers = 3, from, onDone }: PbCelebrationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const done = useEffectEvent(onDone)

  const start = useEffectEvent((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('2d')
    const page = canvas.getBoundingClientRect()
    if (!context || !page.width || !page.height) return done()
    const source = (from ?? document.querySelector('.timer-display'))?.getBoundingClientRect()
    const { width, height } = page
    // Confetti needs no more pixels than this, also on a very large screen.
    const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3_000_000 / (width * height)))
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const celebration = createCelebration({
      width, height, sizes, layers,
      faces: activeCubeColors(),
      origin: source
        ? { x: source.left + source.width / 2 - page.left, y: source.top + source.height / 2 - page.top }
        : { x: width / 2, y: height / 2 },
    })
    let last: number | undefined
    let frame = requestAnimationFrame(function draw(now) {
      // After a slow frame or a hidden tab it goes on from where it was.
      const more = celebration.step(Math.min(100, now - (last ?? now)))
      last = now
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.scale(scale, scale)
      celebration.draw(context)
      if (more) frame = requestAnimationFrame(draw)
      else done()
    })
    return () => cancelAnimationFrame(frame)
  })
  useEffect(() => start(canvasRef.current!), [])

  return <canvas ref={canvasRef} className="pb-celebration" data-testid="pb-celebration" aria-hidden="true" />
}
