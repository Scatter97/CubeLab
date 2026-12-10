import type { Settings } from '../types'

/** Every persisted settings field. Cross-tab adoption compares these one by one. */
export const SETTINGS_FIELD_KEYS = [
  'inspectionEnabled',
  'inspectionCountDirection',
  'timerUpdateMode',
  'holdDurationMs',
  'stopWithAnyKey',
  'showTimerDecimalSmall',
  'hideEvenTimerSeconds',
  'uiZoomPercent',
  'statsPanelHeightPercent',
  'scrambleAlignment',
  'scrambleLimitHeight',
  'scrambleAction',
  'alertChannel',
  'alertVolume',
  'inspectionWarning8s',
  'inspectionWarning12s',
  'inspectionWarningVisualScope',
  'theme',
  'accentColor',
  'appearance',
  'statVisibility',
  'customAverages',
  'statMetricVisibility',
  'statTargetsMs',
  'statPrecision',
  'timeTrendScale',
  'timeTrendCutoff',
  'averageTrimBetter',
  'averageTrimWorse',
  'showSessionSolveProgress',
  'showSessionTotalTime',
  'analytics',
] as const satisfies readonly (keyof Settings)[]

export type SettingsFieldKey = (typeof SETTINGS_FIELD_KEYS)[number]
