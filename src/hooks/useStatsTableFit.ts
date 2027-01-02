import { useLayoutEffect, useRef } from 'react'

/** Far wider than any panel at this size, so every column shrinks to its own text. */
const SAMPLE_FONT = 100

/**
 * Tells stats.css how many ems the statistics table needs to keep every value
 * on one line (`--stats-em`). The font then follows the panel's width in CSS,
 * with nothing to measure again on a resize. The sample size is fixed, so the
 * fitted font can never feed back into the measurement.
 *
 * Returns the ref for a table's box. Only the hidden measuring copy is `enabled`.
 * `equalColumns` is the column editor, which gives every metric the width of
 * the widest one.
 */
export function useStatsTableFit(enabled: boolean, equalColumns: boolean) {
  const box = useRef<HTMLDivElement>(null)
  const measured = useRef(false)
  const measure = useRef(() => {})

  useLayoutEffect(() => {
    if (!enabled) return
    measure.current = () => {
      const table = box.current?.querySelector('table')
      const panel = box.current?.closest<HTMLElement>('.stats-panel')
      if (!table || !panel) return
      table.style.fontSize = `${SAMPLE_FONT}px`
      const [label = 0, ...metrics] = Array.from(table.rows[0]!.cells, cell => cell.offsetWidth / SAMPLE_FONT)
      table.style.fontSize = ''
      // A hidden panel has no widths. The observer below measures it once it shows.
      measured.current = label > 0
      if (!measured.current) return
      const total = equalColumns
        ? metrics.length * Math.max(0, ...metrics)
        : metrics.reduce((sum, width) => sum + width, 0)
      panel.style.setProperty('--stats-em', (label + total).toFixed(2))
      panel.style.setProperty('--stats-label-em', label.toFixed(2))
    }
    measure.current()
  })

  useLayoutEffect(() => {
    if (!enabled || !box.current) return
    const remeasure = () => measure.current()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (!measured.current) remeasure()
    })
    observer?.observe(box.current)
    document.fonts?.addEventListener?.('loadingdone', remeasure)
    return () => {
      observer?.disconnect()
      document.fonts?.removeEventListener?.('loadingdone', remeasure)
    }
  }, [enabled])

  return box
}
