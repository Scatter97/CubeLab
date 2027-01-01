import { useEffect, useEffectEvent, useRef } from 'react'
import { createCelebration, type Box } from '../lib/celebration'
import { activeCubeColors } from '../lib/cubeColors'
import './pb-celebration.css'

export interface PbCelebrationProps {
  onDone?: () => void
}

/** The time, where the stickers start. */
const TIME = '.timer-display:not(.time-entry), .time-entry-input, [data-celebration-readout]'
/** In the csTimer layout the panels, the scramble and the version lie on the timer too. They stay free. */
const PANELS = '.cstimer-dock, .side-column'
const AVOID = '.scramble-panel, .app-version'

const around = (boxes: readonly Box[]): Box => ({
  left: Math.min(...boxes.map(box => box.left)),
  top: Math.min(...boxes.map(box => box.top)),
  right: Math.max(...boxes.map(box => box.right)),
  bottom: Math.max(...boxes.map(box => box.bottom)),
})

/** Stickers over the panel it is in, behind the time and its averages. It never takes a click, a key or the focus. */
export default function PbCelebrationCanvas({ onDone }: PbCelebrationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const done = useEffectEvent(() => onDone?.())

  const start = useEffectEvent((canvas: HTMLCanvasElement) => {
    const context = canvas.getContext('2d')
    const panel = canvas.getBoundingClientRect()
    const { width, height } = panel
    if (!context || !width || !height) return done()
    const boxes = (selector: string): Box[] =>
      [...(canvas.closest('.cstimer-shell') ?? canvas.closest('.workspace') ?? canvas.parentElement!).querySelectorAll(selector)].flatMap(element => {
        const { left, top, right, bottom } = element.getBoundingClientRect()
        const shown = right > left && bottom > top && left < panel.right && right > panel.left && top < panel.bottom && bottom > panel.top
        return shown ? [{ left: left - panel.left, top: top - panel.top, right: right - panel.left, bottom: bottom - panel.top }] : []
      })
    const time = boxes(TIME)[0] ?? { left: 0, top: 0, right: width, bottom: height }
    const panels = boxes(PANELS)
    const scale = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3_000_000 / (width * height)))
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const styles = getComputedStyle(canvas)
    const draw = createCelebration({
      width, height,
      from: { x: (time.left + time.right) / 2, y: (time.top + time.bottom) / 2 },
      avoid: [...boxes(AVOID), ...panels.length ? [around(panels)] : []],
      faces: Object.values(activeCubeColors()),
      solved: styles.color,
      edge: styles.getPropertyValue('--cube-net-line'),
    })
    let played = 0
    let last: number | undefined
    let frame = requestAnimationFrame(function paint(now) {
      // After a slow frame or a hidden tab it goes on from where it was.
      played += Math.min(100, now - (last ?? now))
      last = now
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, width, height)
      if (draw(context, played)) frame = requestAnimationFrame(paint)
      else done()
    })
    return () => cancelAnimationFrame(frame)
  })
  useEffect(() => start(canvasRef.current!), [])

  return <canvas ref={canvasRef} className="pb-celebration" data-testid="pb-celebration" aria-hidden="true" />
}
