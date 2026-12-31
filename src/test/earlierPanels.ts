import type { Settings } from '../types'

/** What the Timer showed before new installs got other panels. Saved records keep it. */
export const EARLIER_PANELS: Partial<Settings> = {
  csTimerStats: false,
  showSessionTotalTime: false,
  solvesView: 'list',
  statVisibility: {
    single: true, mo3: true, ao5: true, ao12: true, ao25: false, ao100: false,
    ao200: false, ao500: false, ao1000: false, ao5000: false, ao10000: false,
  },
  statMetricVisibility: { current: true, best: true, target: false, bpa: false, wpa: false },
}
