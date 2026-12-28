import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from './storage'
import {
  STARTUP_SHELL_STORAGE_KEY,
  loadStartupShellHint,
  parseStartupShellHint,
  serializeStartupShellHint,
  writeStartupShellHint,
  type StartupShellHint,
} from './startupShell'
import { CUBELAB_STORAGE_PREFIX } from './siteReset'

const hint: StartupShellHint = {
  settings: { ...DEFAULT_SETTINGS, timerLayout: 'cstimer', timerFont: 'segmented', uiZoomPercent: 110 },
  sessionId: 'main',
  sessionName: 'Main practice',
  event: '444',
  inspectionEnabled: true,
  showTimerDecimalSmall: true,
  scrambleAlignment: 'left',
}

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('startup shell projection', () => {
  it('round-trips the presentation hint through its own prefixed key', () => {
    expect(STARTUP_SHELL_STORAGE_KEY.startsWith(CUBELAB_STORAGE_PREFIX)).toBe(true)
    writeStartupShellHint(serializeStartupShellHint(hint))
    expect(loadStartupShellHint()).toEqual(hint)
    const phased = { ...hint, phases: ['Memo', 'Execution'] }
    writeStartupShellHint(serializeStartupShellHint(phased))
    expect(loadStartupShellHint()).toEqual(phased)
  })

  it('falls back to the card for missing, corrupt, newer or invalid copies', () => {
    expect(loadStartupShellHint()).toBeNull()
    const raw = JSON.parse(serializeStartupShellHint(hint)) as Record<string, unknown>
    expect(parseStartupShellHint('{')).toBeNull()
    expect(parseStartupShellHint(JSON.stringify({ ...raw, version: 2 }))).toBeNull()
    expect(parseStartupShellHint(JSON.stringify({ ...raw, event: 'not-an-event' }))).toBeNull()
    expect(parseStartupShellHint(JSON.stringify({ ...raw, settings: { timerLayout: 'cstimer' } }))).toBeNull()
    expect(parseStartupShellHint(JSON.stringify({ ...raw, scrambleAlignment: 'diagonal' }))).toBeNull()
    expect(parseStartupShellHint(JSON.stringify({ ...raw, inspectionEnabled: 'yes' }))).toBeNull()
    expect(parseStartupShellHint(JSON.stringify({ ...raw, sessionName: 7 }))).toBeNull()
  })

  it('only mirrors a reload that restores the Timer view', () => {
    writeStartupShellHint(serializeStartupShellHint(hint))
    sessionStorage.setItem('cubelab:view:v1', 'training')
    expect(loadStartupShellHint()).toBeNull()
    sessionStorage.setItem('cubelab:view:v1', 'analytics')
    expect(loadStartupShellHint()).toBeNull()
    sessionStorage.setItem('cubelab:view:v1', 'timer')
    expect(loadStartupShellHint()).toEqual(hint)
  })

  it('removes the projection when asked', () => {
    writeStartupShellHint(serializeStartupShellHint(hint))
    writeStartupShellHint(null)
    expect(localStorage.getItem(STARTUP_SHELL_STORAGE_KEY)).toBeNull()
  })
})
