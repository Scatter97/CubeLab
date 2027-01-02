import { describe, expect, it } from 'vitest'
import { EARLIER_PANELS } from '../test/earlierPanels'
import type { Session, SessionsData, Solve } from '../types'
import {
  DEFAULT_SETTINGS,
  SESSIONS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  SETTINGS_STORAGE_VERSION,
  SOLVES_STORAGE_KEY,
  loadSessions,
  loadSettings,
  loadSettingsChecked,
  loadSettingsForStartup,
  loadSolves,
  parseSettingsData,
  readSessionsRaw,
  saveSessions,
  saveSessionsSerialized,
  saveSettings,
  serializeSessionsData,
  type StorageLike,
  SESSIONS_VERSION,
} from './storage'
import { BLIND_METHODS, blindSetupFor } from './blind/setup'
import { DEFAULT_SESSION_NAME } from './sessions'

class MemoryStorage implements StorageLike {
  private values = new Map<string, string>()

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }

  seed(key: string, value: string): void {
    this.values.set(key, value)
  }
}

function solve(overrides: Partial<Solve> = {}): Solve {
  return {
    id: 'solve-1',
    event: '333',
    rawMs: 12_340,
    penalty: 'none',
    scramble: "R U R' U'",
    comment: '',
    createdAt: 1_700_000_000_000,
    ...overrides,
  }
}

function session(overrides: Partial<Session> = {}): Session {
  return {
    id: 'session-1',
    name: DEFAULT_SESSION_NAME,
    event: '333',
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    solves: [],
    ...overrides,
  }
}

function sessionsData(overrides: Partial<SessionsData> = {}): SessionsData {
  return {
    activeSessionId: 'session-1',
    sessions: [session()],
    ...overrides,
  }
}

function seedLegacy(storage: MemoryStorage, solves: readonly Solve[]): void {
  storage.seed(SOLVES_STORAGE_KEY, JSON.stringify({ version: 1, solves }))
}

describe('legacy solve persistence', () => {
  it('reads valid legacy solves from storage', () => {
    const storage = new MemoryStorage()
    const original = [
      solve(),
      solve({
        id: 'solve-2',
        rawMs: 9_999,
        penalty: '+2',
        createdAt: 1_700_000_001_000,
      }),
      solve({
        id: 'solve-3',
        rawMs: 11_111,
        penalty: 'dnf',
        createdAt: 1_700_000_002_000,
      }),
    ]

    seedLegacy(storage, original)
    expect(loadSolves(storage)).toEqual(original)
  })

  it('filters invalid and duplicate legacy records without losing valid solves', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SOLVES_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        solves: [
          solve(),
          { ...solve(), id: '', rawMs: 10 },
          { ...solve(), id: 'bad-penalty', penalty: 'double' },
          { ...solve(), id: 'bad-event', event: '222' },
          solve({ id: 'duplicate-id' }),
          { ...solve(), id: 'duplicate-id', rawMs: 99_999 },
          solve({ id: 'valid-2', rawMs: 10_000 }),
        ],
      }),
    )

    const loaded = loadSolves(storage)
    expect(loaded.map((item) => item.id)).toEqual([
      'solve-1',
      'duplicate-id',
      'valid-2',
    ])
  })

  it('rejects legacy records tagged with a non-3x3 event', () => {
    const storage = new MemoryStorage()
    seedLegacy(storage, [
      solve({ id: 'legacy-333' }),
      solve({ id: 'legacy-222', event: '222' }),
      solve({ id: 'legacy-444', event: '444' }),
      solve({ id: 'legacy-oh', event: '333oh' }),
      solve({ id: 'legacy-555', event: '555' }),
      solve({ id: 'legacy-666', event: '666' }),
      solve({ id: 'legacy-777', event: '777' }),
    ])

    expect(loadSolves(storage).map((item) => item.id)).toEqual([
      'legacy-333',
    ])
    expect(loadSessions(storage).sessions[0]?.solves.map((item) => item.id)).toEqual([
      'legacy-333',
    ])
  })

  it('recovers safely from corrupt legacy JSON', () => {
    const storage = new MemoryStorage()
    storage.seed(SOLVES_STORAGE_KEY, '{not valid json')
    expect(loadSolves(storage)).toEqual([])
  })

  it('rejects an unknown legacy storage version', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SOLVES_STORAGE_KEY,
      JSON.stringify({ version: 3, solves: [solve()] }),
    )
    expect(loadSolves(storage)).toEqual([])
  })
})

describe('session persistence', () => {
  it('creates one empty default session when no data exists', () => {
    const loaded = loadSessions(new MemoryStorage())
    expect(loaded.sessions).toHaveLength(1)
    expect(loaded.sessions[0]).toMatchObject({
      name: DEFAULT_SESSION_NAME,
      solves: [],
    })
    expect(loaded.sessions[0]?.createdAt).toBeGreaterThan(0)
    expect(loaded.activeSessionId).toBe(loaded.sessions[0]?.id)
  })

  it('round-trips multiple sessions and the active session', () => {
    const storage = new MemoryStorage()
    const original = sessionsData({
      activeSessionId: 'session-2',
      sessions: [
        session({
          solves: [solve({ comment: 'First solve' })],
          inspectionEnabled: false,
        }),
        session({
          id: 'session-2',
          name: 'Evening',
          solves: [
            solve({ id: 'solve-2', penalty: '+2', comment: 'Locked up' }),
          ],
          inspectionEnabled: true,
        }),
      ],
    })

    expect(saveSessions(original, storage)).toBe(true)
    expect(loadSessions(storage)).toEqual(original)
  })

  it('returns the exact persisted bytes so callers never reserialize', () => {
    const storage = new MemoryStorage()
    const original = sessionsData({
      sessions: [
        session({
          solves: [
            solve({ id: 'tracked-1' }),
            solve({ id: 'tracked-2', penalty: 'dnf' }),
          ],
        }),
      ],
    })

    const raw = saveSessionsSerialized(original, storage)

    expect(raw).not.toBeNull()
    // The returned string is the exact payload storage now holds, identical
    // to a fresh serialization of the same collection.
    expect(raw).toBe(readSessionsRaw(storage))
    expect(raw).toBe(serializeSessionsData(original))
    expect(loadSessions(storage)).toEqual(original)
  })

  it('reports an unwritten save without touching stored sessions', () => {
    const failing = new MemoryStorage()
    failing.setItem = () => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError')
    }
    const original = sessionsData()

    expect(saveSessionsSerialized(original, failing)).toBeNull()
    expect(readSessionsRaw(failing)).toBeNull()
    // The boolean wrapper keeps its contract for every other caller.
    expect(saveSessions(original, failing)).toBe(false)
  })

  it('round-trips per-field session sync metadata', () => {
    const storage = new MemoryStorage()
    const original = sessionsData({
      sessions: [
        session({
          fieldUpdates: {
            name: { updatedAt: 1, editorId: 'laptop' },
            event: { updatedAt: 2, editorId: 'laptop' },
            inspectionEnabled: { updatedAt: 3, editorId: 'laptop' },
            preferences: {
              timerUpdateMode: { updatedAt: 4, editorId: 'phone' },
              inspectionWarning8s: { updatedAt: 5, editorId: 'phone' },
            },
          },
        }),
      ],
    })

    expect(saveSessions(original, storage)).toBe(true)
    expect(loadSessions(storage)).toEqual(original)
  })

  it('drops malformed session field metadata without losing the session', () => {
    const storage = new MemoryStorage()
    const malformedMetadata = {
      name: { updatedAt: 10, editorId: 'laptop' },
      event: { updatedAt: -1, editorId: 'laptop' },
      inspectionEnabled: { updatedAt: 20, editorId: '' },
      preferences: {
        timerUpdateMode: { updatedAt: 30, editorId: 'phone' },
        unknownPreference: { updatedAt: 40, editorId: 'phone' },
      },
    } as unknown as Session['fieldUpdates']
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 4,
        activeSessionId: 'session-1',
        sessions: [
          session({
            fieldUpdates: malformedMetadata,
          }),
        ],
      }),
    )

    expect(loadSessions(storage).sessions[0]?.fieldUpdates).toEqual({
      name: { updatedAt: 10, editorId: 'laptop' },
      preferences: {
        timerUpdateMode: { updatedAt: 30, editorId: 'phone' },
      },
    })
  })

  it('round-trips every supported puzzle event in modern sessions', () => {
    const storage = new MemoryStorage()
    const events = [
      '333',
      '222',
      '444',
      '333oh',
      '555',
      '666',
      '777',
      'pyram',
      'skewb',
      'sq1',
      'clock',
      'minx',
      'fto',
      '333bf',
      '333fm',
      '444bf',
      '555bf',
      '333mbf',
    ] as const
    const original = sessionsData({
      activeSessionId: 'session-333oh',
      sessions: events.map((event) =>
        session({
          id: `session-${event}`,
          name: `Event ${event}`,
          event,
          solves: [solve({ id: `solve-${event}`, event })],
        }),
      ),
    })

    expect(saveSessions(original, storage)).toBe(true)
    expect(loadSessions(storage)).toEqual(original)
  })

  it('preserves solves with unknown puzzle events while keeping valid records', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 4,
        activeSessionId: 'session-1',
        sessions: [
          session({
            solves: [
              solve({ id: 'valid-pyram', event: 'pyram' }),
              { ...solve({ id: 'unknown-event' }), event: '333ft' as unknown as Solve['event'] },
            ],
          }),
        ],
      }),
    )

    const loaded = loadSessions(storage)
    expect(loaded.sessions[0]?.solves.map((item) => item.id)).toEqual([
      'valid-pyram',
      'unknown-event',
    ])
    expect(loaded.sessions[0]?.solves[1]?.event).toBe('misc')
  })

  it('migrates a valid legacy single session', () => {
    const storage = new MemoryStorage()
    seedLegacy(storage, [
      solve({ id: 'newer', createdAt: 1_700_000_002_000 }),
      solve({ id: 'older', createdAt: 1_700_000_001_000 }),
    ])

    const loaded = loadSessions(storage)
    expect(loaded.sessions).toHaveLength(1)
    expect(loaded.sessions[0]?.name).toBe(DEFAULT_SESSION_NAME)
    expect(loaded.sessions[0]?.solves.map((item) => item.id)).toEqual([
      'newer',
      'older',
    ])
    expect(loaded.sessions[0]?.createdAt).toBe(1_700_000_001_000)
    expect(loaded.sessions[0]?.updatedAt).toBe(1_700_000_002_000)
    expect(loaded.activeSessionId).toBe(loaded.sessions[0]?.id)
  })

  it('migrates a legacy history larger than the argument-spread limit', () => {
    const storage = new MemoryStorage()
    const count = 130_000
    const base = 1_700_000_000_000
    const solves = Array.from({ length: count }, (_, index) =>
      solve({
        id: `large-${index}`,
        rawMs: 10_000 + (index % 1_000),
        createdAt: base + index,
      }),
    )
    seedLegacy(storage, solves)

    const loaded = loadSessions(storage)
    expect(loaded.sessions).toHaveLength(1)
    expect(loaded.sessions[0]?.solves).toHaveLength(count)
    expect(loaded.sessions[0]?.createdAt).toBe(base)
    expect(loaded.sessions[0]?.updatedAt).toBe(base + count - 1)
  })

  it('prefers valid session data over the legacy record', () => {
    const storage = new MemoryStorage()
    seedLegacy(storage, [solve({ id: 'legacy' })])
    saveSessions(
      sessionsData({
        sessions: [
          session({ solves: [solve({ id: 'current' })] }),
        ],
      }),
      storage,
    )

    expect(loadSessions(storage).sessions[0]?.solves[0]?.id).toBe('current')
  })

  it('falls back to the legacy record when session data is corrupt', () => {
    const storage = new MemoryStorage()
    seedLegacy(storage, [solve({ id: 'legacy' })])
    storage.seed(SESSIONS_STORAGE_KEY, '{not valid json')

    expect(loadSessions(storage).sessions[0]?.solves[0]?.id).toBe('legacy')
  })

  it('filters invalid and duplicate sessions and solves', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        activeSessionId: 'missing',
        sessions: [
          session({
            solves: [
              solve(),
              { ...solve(), id: 'bad-solve', rawMs: -1 },
              solve({ id: 'duplicate-solve' }),
              { ...solve(), id: 'duplicate-solve', rawMs: 99_999 },
            ],
          }),
          { ...session(), id: '', name: 'Broken' },
          session({ id: 'session-1', name: 'Duplicate session' }),
          session({
            id: 'session-2',
            name: '  Evening  ',
            solves: [solve({ id: 'solve-2' })],
          }),
        ],
      }),
    )

    const loaded = loadSessions(storage)
    expect(loaded.activeSessionId).toBe('session-1')
    expect(loaded.sessions.map((item) => item.id)).toEqual([
      'session-1',
      'session-2',
    ])
    expect(loaded.sessions[0]?.solves.map((item) => item.id)).toEqual([
      'solve-1',
      'duplicate-solve',
    ])
    expect(loaded.sessions[1]?.name).toBe('Evening')
  })

  it('falls back to legacy when the sessions version is unsupported', () => {
    const storage = new MemoryStorage()
    seedLegacy(storage, [solve({ id: 'legacy' })])
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({ version: 99, sessions: [] }),
    )

    expect(loadSessions(storage).sessions[0]?.solves[0]?.id).toBe('legacy')
  })

  it('migrates v1 sessions with empty comments and no inspection override', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        activeSessionId: 'session-1',
        sessions: [
          {
            id: 'session-1',
            name: 'Session 1',
            createdAt: 1_700_000_000_000,
            updatedAt: 1_700_000_000_000,
            solves: [
              {
                id: 'solve-1',
                event: '333',
                rawMs: 12_340,
                penalty: 'none',
                scramble: "R U R' U'",
                createdAt: 1_700_000_000_000,
              },
            ],
          },
        ],
      }),
    )

    const loaded = loadSessions(storage)
    expect(loaded.sessions[0]?.solves[0]?.comment).toBe('')
    expect(loaded.sessions[0]?.inspectionEnabled).toBeUndefined()
  })

  it('recovers with a default session when storage access throws', () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => undefined,
    }
    expect(loadSessions(storage).sessions).toHaveLength(1)
  })

  it('reports failure when a session write is rejected', () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(saveSessions(sessionsData(), storage)).toBe(false)
  })
})

describe('settings persistence', () => {
  it('uses safe defaults when empty', () => {
    expect(loadSettings(new MemoryStorage())).toEqual(DEFAULT_SETTINGS)
  })

  it('round-trips the complete settings object', () => {
    const storage = new MemoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, inspectionEnabled: true }, storage)
    expect(loadSettings(storage)).toEqual({
      ...DEFAULT_SETTINGS,
      inspectionEnabled: true,
    })
  })

  it('accepts custom hold and zoom values inside their supported ranges', () => {
    expect(
      parseSettingsData({
        inspectionEnabled: false,
        holdDurationMs: 1_200,
        uiZoomPercent: 125,
      }),
    ).toMatchObject({
      holdDurationMs: 1_200,
      uiZoomPercent: 125,
    })
  })

  it('falls back for out-of-range hold and zoom values', () => {
    expect(
      parseSettingsData({
        inspectionEnabled: false,
        holdDurationMs: 10_001,
        uiZoomPercent: 200,
      }),
    ).toMatchObject({
      holdDurationMs: DEFAULT_SETTINGS.holdDurationMs,
      uiZoomPercent: DEFAULT_SETTINGS.uiZoomPercent,
    })
  })

  it('parses alert, appearance, and statistics preferences', () => {
    expect(
      parseSettingsData({
        inspectionEnabled: true,
        alertChannel: 'sound-haptic',
        alertVolume: 85,
        inspectionWarning8s: true,
        inspectionWarning12s: true,
        inspectionCountDirection: 'up',
        theme: 'dark',
        accentColor: 'violet',
        statPrecision: 'tenths',
        statMetricVisibility: {
          current: false,
          best: true,
          target: true,
          bpa: true,
          wpa: false,
        },
        statVisibility: {
          single: false,
          mo3: true,
          ao5: false,
          ao12: true,
          ao25: true,
        },
        customAverages: [
          { id: 'custom-1', size: 7, visible: true },
          { id: 'custom-2', size: 50, visible: false },
        ],
      }),
    ).toMatchObject({
      alertChannel: 'sound-haptic',
      alertVolume: 85,
      inspectionWarning8s: true,
      inspectionWarning12s: true,
      inspectionCountDirection: 'up',
      theme: 'dark',
      accentColor: 'violet',
      statPrecision: 'tenths',
      statMetricVisibility: {
        current: false,
        best: true,
        target: true,
        bpa: true,
        wpa: false,
      },
      statVisibility: {
        single: false,
        mo3: true,
        ao5: false,
        ao12: true,
        ao25: true,
      },
      customAverages: [
        { id: 'custom-1', size: 7, visible: true },
        { id: 'custom-2', size: 50, visible: false },
      ],
    })
  })

  it('falls back field-by-field for invalid newer preferences', () => {
    expect(
      parseSettingsData({
        inspectionEnabled: true,
        alertChannel: 'telepathy',
        alertVolume: 0,
        inspectionWarning: '5s',
        theme: 'sepia',
        accentColor: 'red',
        statPrecision: 'minutes',
        statMetricVisibility: {
          current: 'yes',
          best: null,
          target: true,
          bpa: false,
          wpa: 1,
        },
        statVisibility: {
          single: false,
          mo3: 'yes',
          ao5: null,
        },
      }),
    ).toMatchObject({
      alertChannel: DEFAULT_SETTINGS.alertChannel,
      alertVolume: DEFAULT_SETTINGS.alertVolume,
      inspectionWarning8s: DEFAULT_SETTINGS.inspectionWarning8s,
      inspectionWarning12s: DEFAULT_SETTINGS.inspectionWarning12s,
      theme: DEFAULT_SETTINGS.theme,
      accentColor: DEFAULT_SETTINGS.accentColor,
      statPrecision: DEFAULT_SETTINGS.statPrecision,
      statMetricVisibility: {
        current: true,
        best: true,
        target: true,
        bpa: false,
        wpa: false,
      },
      statVisibility: {
        single: false,
        mo3: true,
        ao5: true,
        ao12: true,
      },
    })
  })

  it('accepts the full divider range while rejecting unusable percentages', () => {
    expect(
      parseSettingsData({ inspectionEnabled: false, statsPanelHeightPercent: 5 })
        ?.statsPanelHeightPercent,
    ).toBe(5)
    expect(
      parseSettingsData({ inspectionEnabled: false, statsPanelHeightPercent: 95 })
        ?.statsPanelHeightPercent,
    ).toBe(95)
    expect(
      parseSettingsData({ inspectionEnabled: false, statsPanelHeightPercent: 4 })
        ?.statsPanelHeightPercent,
    ).toBe(DEFAULT_SETTINGS.statsPanelHeightPercent)
    expect(
      parseSettingsData({ inspectionEnabled: false, statsPanelHeightPercent: 96 })
        ?.statsPanelHeightPercent,
    ).toBe(DEFAULT_SETTINGS.statsPanelHeightPercent)
  })

  it('upgrades a v1 record with defaults for newer preferences', () => {
    expect(parseSettingsData({ inspectionEnabled: true })).toEqual({
      ...DEFAULT_SETTINGS,
      ...EARLIER_PANELS,
      inspectionEnabled: true,
      blindTraining: true,
    })
  })

  it('upgrades a v2 record with defaults for newer preferences', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        settings: {
          inspectionEnabled: true,
          timerUpdateMode: 'tenths',
          holdDurationMs: 500,
          showTimerDecimalSmall: true,
          uiZoomPercent: 90,
          scrambleAlignment: 'right',
          scrambleLimitHeight: true,
          scrambleAction: 'next',
        },
      }),
    )
    expect(loadSettings(storage)).toEqual({
      ...DEFAULT_SETTINGS,
      ...EARLIER_PANELS,
      inspectionEnabled: true,
      timerUpdateMode: 'tenths',
      holdDurationMs: 500,
      showTimerDecimalSmall: true,
      uiZoomPercent: 90,
      scrambleAlignment: 'right',
      scrambleLimitHeight: true,
      scrambleAction: 'next',
      blindTraining: true,
    })
  })

  it('upgrades a v3 record with the default alert volume', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 3,
        settings: {
          inspectionEnabled: true,
          alertChannel: 'sound',
          inspectionWarning: '8s',
          accentColor: 'blue',
          statPrecision: 'tenths',
          statVisibility: {
            single: true,
            mo3: false,
            ao5: true,
            ao12: false,
          },
        },
      }),
    )
    expect(loadSettings(storage)).toMatchObject({
      inspectionEnabled: true,
      alertChannel: 'sound',
      alertVolume: DEFAULT_SETTINGS.alertVolume,
      inspectionWarning8s: true,
      inspectionWarning12s: false,
      accentColor: 'blue',
      statPrecision: 'tenths',
      statVisibility: {
        single: true,
        mo3: false,
        ao5: true,
        ao12: false,
      },
    })
  })

  it('upgrades a v4 record with the new inspection and custom-average fields', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 4,
        settings: {
          inspectionEnabled: true,
          alertChannel: 'visual',
          alertVolume: 50,
          inspectionWarning: '12s',
          accentColor: 'amber',
          statPrecision: 'tenths',
          statVisibility: {
            single: true,
            mo3: false,
            ao5: true,
            ao12: false,
          },
        },
      }),
    )

    expect(loadSettings(storage)).toMatchObject({
      inspectionEnabled: true,
      inspectionCountDirection: 'down',
      inspectionWarning8s: false,
      inspectionWarning12s: true,
      customAverages: [],
      statVisibility: {
        single: true,
        mo3: false,
        ao5: true,
        ao12: false,
        ao25: false,
        ao10000: false,
      },
    })
  })

  it('upgrades a v6 record with the default light theme', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 6,
        settings: {
          inspectionEnabled: true,
          accentColor: 'blue',
          stopWithAnyKey: true,
        },
      }),
    )

    expect(loadSettings(storage)).toMatchObject({
      inspectionEnabled: true,
      accentColor: 'blue',
      stopWithAnyKey: true,
      theme: DEFAULT_SETTINGS.theme,
    })
  })

  it('round-trips an explicit theme preference at schema v8', () => {
    const storage = new MemoryStorage()
    saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark' }, storage)
    expect(loadSettings(storage)).toMatchObject({ theme: 'dark' })
    expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')).toMatchObject({
      version: SETTINGS_STORAGE_VERSION,
    })
  })

  it('filters invalid, duplicate, built-in, and excess custom averages', () => {
    const parsed = parseSettingsData({
      inspectionEnabled: false,
      customAverages: [
        { id: 'custom-1', size: 7, visible: true },
        { id: 'custom-1', size: 8, visible: true },
        { id: 'custom-2', size: 7, visible: true },
        { id: 'custom-3', size: 5, visible: true },
        { id: 'custom-4', size: 2, visible: true },
        { id: 'custom-5', size: 9.5, visible: true },
        { id: 'custom-6', size: 9, visible: false },
        { id: 'custom-7', size: 10, visible: true },
        { id: 'custom-8', size: 11, visible: true },
        { id: 'custom-9', size: 13, visible: true },
      ],
    })

    expect(parsed).not.toBeNull()
    expect(parsed?.customAverages).toEqual([
      { id: 'custom-1', size: 7, visible: true },
      { id: 'custom-6', size: 9, visible: false },
      { id: 'custom-7', size: 10, visible: true },
      { id: 'custom-8', size: 11, visible: true },
      { id: 'custom-9', size: 13, visible: true },
    ])
  })

  it('falls back on malformed settings', () => {
    const storage = new MemoryStorage()
    storage.seed(SETTINGS_STORAGE_KEY, '["unexpected"]')
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS)
  })


  it('accepts valid custom appearance colors and ignores malformed values', () => {
    expect(
      parseSettingsData({
        inspectionEnabled: true,
        appearance: {
          accent: '#AABBCC',
          background: '#123456',
          timerBackground: 'not-a-color',
          timerText: '#000000',
        },
      }),
    ).toMatchObject({
      appearance: {
        accent: '#aabbcc',
        background: '#123456',
        timerBackground: null,
        timerText: '#000000',
      },
    })
    expect(DEFAULT_SETTINGS.inspectionEnabled).toBe(true)
    expect(DEFAULT_SETTINGS.hideEvenTimerSeconds).toBe(false)
  })

  it('falls back when the version is unsupported', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({ version: SETTINGS_STORAGE_VERSION + 1, settings: { inspectionEnabled: true } }),
    )
    expect(loadSettings(storage)).toEqual(DEFAULT_SETTINGS)
  })
})


describe('trimming settings schema v8', () => {
  it.each([1, 2, 3, 4, 5, 6, 7])('migrates v%i to default percentage trimming without losing preferences', (version) => {
    const storage = new MemoryStorage()
    storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version, settings: { inspectionEnabled: true, theme: 'dark' } }))
    const settings = loadSettings(storage)
    expect(settings).toMatchObject({ inspectionEnabled: true, theme: 'dark', averageTrimBetter: 'p5', averageTrimWorse: 'auto' })
    expect(saveSettings(settings, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY)!)).toMatchObject({ version: SETTINGS_STORAGE_VERSION, settings: { averageTrimBetter: 'p5', averageTrimWorse: 'auto' } })
  })
  it('round-trips independent side choices and recovers bad fields independently', () => {
    const storage = new MemoryStorage()
    const settings = { ...DEFAULT_SETTINGS, averageTrimBetter: 'p10' as const, averageTrimWorse: '0' as const }
    saveSettings(settings, storage)
    expect(loadSettings(storage)).toEqual(settings)
    expect(parseSettingsData({ inspectionEnabled: true, averageTrimBetter: 'auto', averageTrimWorse: '1' })).toMatchObject({ averageTrimBetter: 'p5', averageTrimWorse: '1', inspectionEnabled: true })
    expect(parseSettingsData({ inspectionEnabled: false, averageTrimBetter: 'median', averageTrimWorse: 'garbage' })).toMatchObject({ averageTrimBetter: 'median', averageTrimWorse: 'auto' })
  })
})

describe('fullscreen timer settings', () => {
  it('defaults to fullscreen and preserves a saved opt-out after a failed write', () => {
    const storage = new MemoryStorage()
    expect(DEFAULT_SETTINGS.fullscreenTimer).toBe(true)
    expect(parseSettingsData({ inspectionEnabled: false, fullscreenTimer: 'false', showTimerProgressBars: 0, timerInputMode: "true" }))
      .toMatchObject({ inspectionEnabled: false, fullscreenTimer: true, showHoldProgressBar: true, showInspectionProgressBar: true, timerInputMode: 'keyboard' })
    expect(saveSettings({ ...DEFAULT_SETTINGS, fullscreenTimer: false, showInspectionProgressBar: false, timerInputMode: 'both', useMilliseconds: true, csTimerStats: true }, storage)).toBe(true)
    const before = storage.getItem(SETTINGS_STORAGE_KEY)
    storage.setItem = () => { throw new Error('out of space') }
    expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBe(before)
    expect(loadSettings(storage).fullscreenTimer).toBe(false)
    expect(loadSettings(storage).showInspectionProgressBar).toBe(false)
    expect(loadSettings(storage).timerInputMode).toBe('both')
    expect(loadSettings(storage).useMilliseconds).toBe(true)
    expect(loadSettings(storage).csTimerStats).toBe(true)
  })
})

describe('timer layout and logo settings', () => {
  it('remembers disabled messages across layout changes and rejects malformed flags', () => {
    const storage = new MemoryStorage()
    const settings = { ...DEFAULT_SETTINGS, logoSessionSingle: false, logoSessionAverage: false, logoSinglePB: false, logoAveragePB: false, logoScrambleCopied: false }
    expect(saveSettings(settings, storage)).toBe(true)
    expect(loadSettings(storage)).toMatchObject(settings)
    expect(parseSettingsData({ ...settings, logoSinglePB: 'false' })?.logoSinglePB).toBe(true)
  })

  it('keeps older records as separate panels and migrates the merged opt-in', () => {
    const storage = new MemoryStorage()
    storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({
      version: 18,
      settings: { inspectionEnabled: true, csTimerStats: true },
    }))
    const settings = loadSettings(storage)
    expect(settings.timerLayout).toBe('separate')
    expect(settings.csTimerStats).toBe(true)
    expect(saveSettings({ ...settings, timerLayout: 'cstimer' }, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY)!)).toMatchObject({
      version: SETTINGS_STORAGE_VERSION,
      settings: { timerLayout: 'cstimer', csTimerStats: true },
    })
    expect(loadSettings(storage).timerLayout).toBe('cstimer')
    expect(parseSettingsData({ inspectionEnabled: true, mergedWorkspace: true })?.timerLayout).toBe('merged')
    expect(parseSettingsData({ inspectionEnabled: true, mergedWorkspace: 'yes' })?.timerLayout).toBe('separate')
    expect(parseSettingsData({ inspectionEnabled: true, timerLayout: 'cstimer', mergedWorkspace: true })?.timerLayout).toBe('cstimer')
    expect(parseSettingsData({ inspectionEnabled: true, timerLayout: 'sideways' })?.timerLayout).toBe('separate')
  })
})

it('preserves the previous Solves choices after a failed write and defaults malformed fields individually', () => {
  const storage = new MemoryStorage()
  const settings = { ...DEFAULT_SETTINGS, csTimerSolves: true, solvesAo5: false }
  expect(saveSettings(settings, storage)).toBe(true)
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  expect(loadSettings(storage)).toEqual(settings)
  expect(parseSettingsData({ ...settings, csTimerSolveMenu: 'true', solvesAo12: 0 })).toEqual(settings)
})

describe('Time Trend settings schema v13', () => {
  it('defaults older v12 records to Auto / Standard without losing preferences', () => {
    const storage = new MemoryStorage()
    storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({
      version: 12,
      settings: { inspectionEnabled: true, theme: 'dark', averageTrimBetter: 'p10' },
    }))
    const settings = loadSettings(storage)
    expect(settings).toMatchObject({
      inspectionEnabled: true,
      theme: 'dark',
      averageTrimBetter: 'p10',
      timeTrendScale: 'full',
      timeTrendCutoff: 'balanced',
    })
    expect(saveSettings(settings, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY)!)).toMatchObject({
      version: SETTINGS_STORAGE_VERSION,
      settings: { timeTrendScale: 'full', timeTrendCutoff: 'balanced' },
    })
  })

  it('round-trips valid scales and cutoffs and recovers invalid fields independently', () => {
    const storage = new MemoryStorage()
    const settings = { ...DEFAULT_SETTINGS, timeTrendScale: 'full' as const, timeTrendCutoff: 'strong' as const }
    saveSettings(settings, storage)
    expect(loadSettings(storage)).toEqual(settings)
    expect(parseSettingsData({
      inspectionEnabled: true,
      timeTrendScale: 'full',
      timeTrendCutoff: 'gentle',
    })).toMatchObject({ timeTrendScale: 'full', timeTrendCutoff: 'gentle' })
    expect(parseSettingsData({
      inspectionEnabled: true,
      timeTrendScale: 'compressed',
      timeTrendCutoff: 'extreme',
    })).toMatchObject({ timeTrendScale: 'full', timeTrendCutoff: 'balanced' })
  })
})

describe('retired custom event migration', () => {
  it('migrates custom-event sessions and solves into MISC and drops definitions', () => {
    const storage = new MemoryStorage()
    const customId = 'custom:test-event'
    const original = sessionsData({
      customEvents: [
        {
          id: customId,
          name: 'Test puzzle',
          placeholder: 'Type a scramble',
          createdAt: 1_700_000_000_000,
          updatedAt: 1_700_000_002_000,
        },
      ],
      activeSessionId: 'session-1',
      sessions: [
        session({
          event: customId,
          solves: [
            solve({
              event: customId,
              scramble: 'recorded scramble',
              importSource: {
                provider: 'cstimer',
                scrType: 'test',
                sessionNumber: 2,
                solveIndex: 3,
              },
            }),
          ],
        }),
      ],
    })

    expect(saveSessions(original, storage)).toBe(true)
    const loaded = loadSessions(storage)
    expect(loaded.customEvents).toBeUndefined()
    expect(loaded.sessions[0]!.event).toBe('misc')
    expect(loaded.sessions[0]!.solves[0]).toMatchObject({
      event: 'misc',
      scramble: 'recorded scramble',
      importSource: { scrType: 'test', sessionNumber: 2, solveIndex: 3 },
    })
  })

  it('folds unknown stored event IDs into MISC instead of 3×3', () => {
    const storage = new MemoryStorage()
    const original = sessionsData({
      sessions: [
        session({
          event: 'custom:kept',
          solves: [solve({ event: 'custom:kept' })],
        }),
      ],
    })
    expect(saveSessions(original, storage)).toBe(true)
    expect(loadSessions(storage).sessions[0]!.event).toBe('misc')

    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 4,
        activeSessionId: 'session-1',
        sessions: [
          {
            ...session(),
            event: 'not a valid event',
            solves: [{ ...solve(), event: 'not a valid event' }],
          },
        ],
      }),
    )
    const loaded = loadSessions(storage)
    expect(loaded.sessions[0]!.event).toBe('misc')
    expect(loaded.sessions[0]!.solves[0]!.event).toBe('misc')
  })

  it('preserves empty scrambles through save/load', () => {
    const storage = new MemoryStorage()
    const original = sessionsData({
      sessions: [
        session({
          event: '333ft',
          solves: [solve({ event: '333ft', scramble: '' })],
        }),
      ],
    })

    expect(saveSessions(original, storage)).toBe(true)
    const loaded = loadSessions(storage)
    expect(loaded.sessions[0]!.event).toBe('misc')
    expect(loaded.sessions[0]!.solves[0]).toMatchObject({
      event: 'misc',
      scramble: '',
      rawMs: 12_340,
      penalty: 'none',
      comment: '',
      createdAt: 1_700_000_000_000,
    })
  })

  it('keeps the 3×3 fallback only when a legacy event field is missing', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 4,
        activeSessionId: 'legacy-session',
        sessions: [
          {
            id: 'legacy-session',
            name: 'Legacy',
            createdAt: 1_700_000_000_000,
            updatedAt: 1_700_000_000_000,
            solves: [
              {
                id: 'legacy-solve',
                rawMs: 12_000,
                penalty: 'none',
                scramble: '',
                comment: '',
                createdAt: 1_700_000_000_000,
              },
            ],
          },
        ],
      }),
    )
    const loaded = loadSessions(storage)
    expect(loaded.sessions[0]!.event).toBe('333')
    expect(loaded.sessions[0]!.solves[0]!.event).toBe('333')
  })
})

describe('session ordering persistence', () => {
  it('round-trips ordering metadata and sorts the loaded collection', () => {
    const storage = new MemoryStorage()
    const data = sessionsData({
      activeSessionId: 'session-2',
      sessions: [
        session({ id: 'session-1', name: 'First' }),
        session({ id: 'session-2', name: 'Second' }),
        session({ id: 'session-3', name: 'Third' }),
      ],
      sessionOrder: {
        ids: ['session-3', 'session-1', 'session-2'],
        updatedAt: 500,
        editorId: 'laptop',
      },
    })
    expect(saveSessions(data, storage)).toBe(true)
    const loaded = loadSessions(storage)
    expect(loaded.sessions.map((entry) => entry.id)).toEqual([
      'session-3',
      'session-1',
      'session-2',
    ])
    expect(loaded.sessionOrder).toEqual(data.sessionOrder)
  })

  it('drops unknown and duplicate ordering IDs on load', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 5,
        activeSessionId: 'session-1',
        sessions: [
          session({ id: 'session-1', name: 'First' }),
          session({ id: 'session-2', name: 'Second' }),
        ],
        sessionOrder: {
          ids: ['session-2', 'missing', 'session-2', 'session-1'],
          updatedAt: 900,
          editorId: 'phone',
        },
      }),
    )
    const loaded = loadSessions(storage)
    expect(loaded.sessions.map((entry) => entry.id)).toEqual([
      'session-2',
      'session-1',
    ])
    expect(loaded.sessionOrder?.ids).toEqual(['session-2', 'session-1'])
  })

  it('ignores malformed ordering metadata without losing sessions', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 5,
        activeSessionId: 'session-1',
        sessions: [session({ id: 'session-1' }), session({ id: 'session-2' })],
        sessionOrder: { ids: 'not-an-array', updatedAt: 1, editorId: 'x' },
      }),
    )
    const loaded = loadSessions(storage)
    expect(loaded.sessions).toHaveLength(2)
    expect(loaded.sessionOrder).toBeUndefined()
  })
})

describe('session transfer persistence', () => {
  const transfer = {
    id: 'transfer-1',
    fromSessionId: 'session-1',
    toSessionId: 'session-2',
    solveIds: ['solve-1'],
    transferredAt: 1_700_000_100_000,
    byDeviceId: 'laptop',
  }

  it('round-trips split transfer metadata and accepts a v5 collection without it', () => {
    const storage = new MemoryStorage()
    const data = sessionsData({
      sessions: [
        session({ id: 'session-1', solves: [solve()] }),
        session({ id: 'session-2', name: 'Split' }),
      ],
      sessionTransfers: [transfer],
    })
    expect(saveSessions(data, storage)).toBe(true)
    expect(loadSessions(storage).sessionTransfers).toEqual([transfer])

    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 5,
        activeSessionId: 'session-1',
        sessions: [session({ id: 'session-1', solves: [solve()] })],
      }),
    )
    expect(loadSessions(storage).sessionTransfers).toBeUndefined()
  })

  it('drops malformed transfer records without discarding sessions', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 6,
        activeSessionId: 'session-1',
        sessions: [session({ id: 'session-1', solves: [solve()] })],
        sessionTransfers: [
          transfer,
          { ...transfer, id: '', solveIds: [] },
          { ...transfer, id: 'self', toSessionId: 'session-1' },
          null,
        ],
      }),
    )

    const loaded = loadSessions(storage)
    expect(loaded.sessions).toHaveLength(1)
    expect(loaded.sessions[0]?.solves).toHaveLength(1)
    expect(loaded.sessionTransfers).toEqual([transfer])
  })
})

describe('session summary settings migration', () => {
  it('defaults missing progress to on and respects an explicit opt-out', () => {
    const parsed = parseSettingsData({ inspectionEnabled: false })
    expect(parsed?.showSessionSolveProgress).toBe(true)
    expect(parseSettingsData({ inspectionEnabled: false, showSessionSolveProgress: false })?.showSessionSolveProgress).toBe(false)
    expect(parsed?.showSessionTotalTime).toBe(false)
  })

  it('persists independent summary choices', () => {
    const storage = new MemoryStorage()
    const settings = {
      ...DEFAULT_SETTINGS,
      showSessionSolveProgress: true,
      showSessionTotalTime: false,
    }
    expect(saveSettings(settings, storage)).toBe(true)
    expect(loadSettings(storage)).toMatchObject({
      showSessionSolveProgress: true,
      showSessionTotalTime: false,
    })
  })
})

describe('competition sessions schema v7', () => {
  it('reads every stored v6 payload unchanged with the v7 reader', () => {
    const storage = new MemoryStorage()
    const legacy = sessionsData({
      sessions: [
        session({
          event: '666',
          solves: [solve({ id: 'v6-solve', event: '666' })],
        }),
      ],
    })
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({ version: 6, ...legacy }),
    )

    const loaded = loadSessions(storage)
    expect(loaded).toEqual(legacy)
    expect(loaded.sessions[0]?.kind).toBeUndefined()
    expect(loaded.sessions[0]?.solves[0]?.roundId).toBeUndefined()
  })

  it('round-trips competition formats and round membership at v7', () => {
    const storage = new MemoryStorage()
    const original = sessionsData({
      sessions: [
        session({
          kind: 'competition',
          competitionFormat: { type: 'mo', size: 3 },
          solves: [
            solve({
              id: 'round-solve-2',
              roundId: 'round-1',
              roundIndex: 2,
              createdAt: 1_700_000_002_000,
            }),
            solve({
              id: 'round-solve-1',
              roundId: 'round-1',
              roundIndex: 1,
              createdAt: 1_700_000_001_000,
            }),
          ],
        }),
      ],
    })

    expect(saveSessions(original, storage)).toBe(true)
    expect(loadSessions(storage)).toEqual(original)
  })

  it('drops out-of-bounds round fields without losing the solve', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 7,
        activeSessionId: 'session-1',
        sessions: [
          session({
            kind: 'competition',
            competitionFormat: { type: 'ao', size: 5 },
            solves: [
              { ...solve(), id: 'valid', roundId: 'round-1', roundIndex: 0 },
              { ...solve(), id: 'negative', roundId: 'round-1', roundIndex: -1 },
              { ...solve(), id: 'fraction', roundId: 'round-1', roundIndex: 1.5 },
              { ...solve(), id: 'too-large', roundId: 'round-1', roundIndex: 1000 },
              { ...solve(), id: 'empty-round', roundId: '', roundIndex: 1 },
              { ...solve(), id: 'long-round', roundId: 'x'.repeat(201), roundIndex: 1 },
            ],
          }),
        ],
      }),
    )

    const loaded = loadSessions(storage)
    expect(loaded.sessions[0]?.solves.map((entry) => entry.id)).toEqual([
      'valid',
      'negative',
      'fraction',
      'too-large',
      'empty-round',
      'long-round',
    ])
    expect(loaded.sessions[0]?.solves[0]).toMatchObject({
      roundId: 'round-1',
      roundIndex: 0,
    })
    for (const id of ['negative', 'fraction', 'too-large']) {
      const entry = loaded.sessions[0]?.solves.find((candidate) => candidate.id === id)
      expect(entry).toMatchObject({ roundId: 'round-1' })
      expect(entry).not.toHaveProperty('roundIndex')
    }
    for (const id of ['empty-round', 'long-round']) {
      const entry = loaded.sessions[0]?.solves.find((candidate) => candidate.id === id)
      expect(entry).not.toHaveProperty('roundId')
      expect(entry).toMatchObject({ roundIndex: 1 })
    }
  })

  it('keeps the session when competition metadata is malformed', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 7,
        activeSessionId: 'session-1',
        sessions: [
          session({
            kind: 'competition',
            competitionFormat: { type: 'ao', size: 3 },
            solves: [solve()],
          }),
        ],
      }),
    )

    const loaded = loadSessions(storage)
    expect(loaded.sessions[0]?.kind).toBeUndefined()
    expect(loaded.sessions[0]?.competitionFormat).toBeUndefined()
    expect(loaded.sessions[0]?.solves).toHaveLength(1)
  })
})

describe('unofficial sessions schema v8', () => {
  it('reads v7 sessions as official and round-trips the flag', () => {
    const storage = new MemoryStorage()
    const legacy = sessionsData({ sessions: [session({ solves: [solve()] })] })
    storage.seed(SESSIONS_STORAGE_KEY, JSON.stringify({ version: 7, ...legacy }))
    expect(loadSessions(storage)).toEqual(legacy)

    const marked = sessionsData({ sessions: [session({ unofficial: true, solves: [solve()] })] })
    expect(saveSessions(marked, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(SESSIONS_STORAGE_KEY)!).version).toBe(SESSIONS_VERSION)
    expect(loadSessions(storage)).toEqual(marked)
  })

  it.each([false, 'true', 1, null])('reads %j as official and keeps the solves', (unofficial) => {
    const storage = new MemoryStorage()
    storage.seed(SESSIONS_STORAGE_KEY, JSON.stringify({
      version: 8,
      ...sessionsData({ sessions: [{ ...session({ solves: [solve()] }), unofficial } as unknown as Session] }),
    }))
    const loaded = loadSessions(storage)
    expect(loaded.sessions[0]).not.toHaveProperty('unofficial')
    expect(loaded.sessions[0]?.solves).toHaveLength(1)
  })
})

describe('phased sessions schema v9', () => {
  const phased = session({
    kind: 'phased',
    phases: ['Cross', 'F2L', 'OLL', 'PLL'],
    solves: [solve({ rawMs: 10_000, phaseSplitsMs: [1_000, 6_000, 8_000] })],
  })
  const load = (value: unknown, version = 9) => {
    const storage = new MemoryStorage()
    storage.seed(SESSIONS_STORAGE_KEY, JSON.stringify({ version, ...sessionsData({ sessions: [value as Session] }) }))
    return loadSessions(storage).sessions[0]!
  }

  it('reads v8 sessions unchanged and round-trips phases and splits', () => {
    const ordinary = session({ solves: [solve()] })
    expect(load(ordinary, 8)).toEqual(ordinary)

    const storage = new MemoryStorage()
    const data = sessionsData({ sessions: [phased] })
    expect(saveSessions(data, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(SESSIONS_STORAGE_KEY)!).version).toBe(SESSIONS_VERSION)
    expect(loadSessions(storage)).toEqual(data)
  })

  it.each([
    'text', [], [1_000, 900, 2_000], [1_000, 6_000, 10_001], [-1, 2, 3], [1, null, 3], Array.from({ length: 10 }, () => 1),
  ])('keeps a solve whose splits are %j', (phaseSplitsMs) => {
    const { solves } = load({ ...phased, solves: [{ ...phased.solves[0], phaseSplitsMs }] })
    expect(solves).toHaveLength(1)
    expect(solves[0]).toMatchObject({ id: phased.solves[0]!.id, rawMs: 10_000 })
    expect(solves[0]).not.toHaveProperty('phaseSplitsMs')
  })

  it.each([undefined, [], ['Only'], 'Cross', Array.from({ length: 11 }, () => 'x')])(
    'keeps the solves and their splits when the phases are %j', (phases) => {
      const loaded = load({ ...phased, phases })
      expect(loaded).not.toHaveProperty('kind')
      expect(loaded).not.toHaveProperty('phases')
      expect(loaded.solves).toEqual(phased.solves)
    })

  it('names a phase whose name cannot be read', () => {
    expect(load({ ...phased, phases: ['Cross', ' ', 7, 'PLL'] }).phases).toEqual(['Cross', 'Phase 2', 'Phase 3', 'PLL'])
  })
})

describe('solve tags schema v10', () => {
  const tagged = solve({
    tags: ['new cube', 'Lockup'],
    fieldUpdates: { tags: { updatedAt: 1_700_000_000_000, editorId: 'device' } },
  })
  const load = (value: unknown, version = 10) => {
    const storage = new MemoryStorage()
    storage.seed(SESSIONS_STORAGE_KEY, JSON.stringify({ version, ...sessionsData({ sessions: [session({ solves: [value as Solve] })] }) }))
    return loadSessions(storage).sessions[0]!.solves
  }

  it('reads v9 solves unchanged and round-trips tags', () => {
    expect(load(solve(), 9)).toEqual([solve()])

    const storage = new MemoryStorage()
    const data = sessionsData({ sessions: [session({ solves: [tagged] })] })
    expect(saveSessions(data, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(SESSIONS_STORAGE_KEY)!).version).toBe(SESSIONS_VERSION)
    expect(loadSessions(storage)).toEqual(data)
  })

  it.each(['lockup', 7, {}, [], [''], [null, ' , ']])('keeps a solve whose tags are %j', (tags) => {
    const solves = load({ ...solve(), tags })
    expect(solves).toEqual([solve()])
    expect(solves[0]).not.toHaveProperty('tags')
  })

  it('keeps the readable tags of a solve', () => {
    expect(load({ ...solve(), tags: ['  a   b ', 3, 'A B', 'a b', 'c'] })[0]!.tags).toEqual(['a b', 'A B', 'c'])
  })
})

describe('Alg Helper schema v11', () => {
  const load = (value: unknown, version = 11) => {
    const storage = new MemoryStorage()
    storage.seed(SESSIONS_STORAGE_KEY, JSON.stringify({ version, ...sessionsData({ sessions: [value as Session] }) }))
    return loadSessions(storage).sessions[0]!
  }

  it('reads v10 sessions unchanged and keeps each text with its own session', () => {
    expect(load(session(), 10)).toEqual(session())
    const storage = new MemoryStorage()
    const data = sessionsData({ sessions: [session({ algHelper: "T: R U R'\nSune" }), session({ id: 'other' })] })
    expect(saveSessions(data, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(SESSIONS_STORAGE_KEY)!).version).toBe(SESSIONS_VERSION)
    expect(loadSessions(storage)).toEqual(data)
  })

  it.each([7, null, {}, ['a'], '', ' \n '])('keeps a session whose text is %j', (algHelper) => {
    const loaded = load({ ...session(), algHelper })
    expect(loaded).toEqual(session())
    expect(loaded).not.toHaveProperty('algHelper')
  })
})

describe('v12 locked inspection penalties', () => {
  it('round-trips matching inspectionPenalty and drops mismatched or invalid values', () => {
    const storage = new MemoryStorage()
    const valid = sessionsData({
      sessions: [
        session({
          solves: [
            { id: 's1', event: '333', rawMs: 1000, penalty: '+2', inspectionPenalty: '+2', scramble: 'R', comment: '', createdAt: 10 },
            { id: 's2', event: '333', rawMs: 2000, penalty: 'dnf', inspectionPenalty: 'dnf', scramble: 'U', comment: '', createdAt: 20 },
            { id: 's3', event: '333', rawMs: 3000, penalty: 'none', scramble: 'F', comment: '', createdAt: 30 },
          ],
        }),
      ],
    })
    expect(saveSessions(valid, storage)).toBe(true)
    expect(JSON.parse(storage.getItem(SESSIONS_STORAGE_KEY)!).version).toBe(12)
    expect(loadSessions(storage)).toEqual(valid)

    const damaged = new MemoryStorage()
    damaged.seed(
      SESSIONS_STORAGE_KEY,
      JSON.stringify({
        version: 12,
        activeSessionId: 'session-1',
        sessions: [
          session({
            solves: [
              { id: 'mismatched', event: '333', rawMs: 1000, penalty: 'none', inspectionPenalty: '+2', scramble: 'R', comment: '', createdAt: 10 },
              { id: 'wrong-type', event: '333', rawMs: 2000, penalty: '+2', inspectionPenalty: true as unknown as '+2', scramble: 'U', comment: '', createdAt: 20 },
            ],
          }),
        ],
      }),
    )
    const loaded = loadSessions(damaged).sessions[0]!.solves
    expect(loaded[0]).not.toHaveProperty('inspectionPenalty')
    expect(loaded[1]).not.toHaveProperty('inspectionPenalty')
  })
})

describe('statistics target persistence', () => {
  it('round-trips independent per-event targets', () => {
    const storage = new MemoryStorage()
    const settings = {
      ...DEFAULT_SETTINGS,
      statTargetsMs: {
        '333': { single: 10_000, ao5: 15_000, 'custom:custom-id': 25_500 },
        '222': { ao5: 5_000 },
      },
    }
    expect(saveSettings(settings, storage)).toBe(true)
    expect(loadSettings(storage)).toEqual(settings)
  })

  it('filters malformed and out-of-range targets without losing valid ones', () => {
    const parsed = parseSettingsData({
      inspectionEnabled: true,
      statTargetsMs: {
        '333': {
          ao5: 15_000,
          ao12: 14_999.6,
          single: 5,
          bogus: 15_000,
          mo3: 'fast',
        },
        '222': { ao5: 500_000_000 },
        broken: 'nope',
      },
    })
    expect(parsed?.statTargetsMs).toEqual({
      '333': { ao5: 15_000, ao12: 15_000 },
    })
  })

  it('defaults older settings records to no targets', () => {
    expect(parseSettingsData({ inspectionEnabled: false })?.statTargetsMs).toEqual(
      {},
    )
  })
})

describe('checked settings reader', () => {
  it('permits defaults only when the settings key is genuinely absent', () => {
    const storage = new MemoryStorage()
    const loaded = loadSettingsChecked(storage)
    expect(loaded).toMatchObject({
      ok: true,
      settings: DEFAULT_SETTINGS,
      raw: null,
      sourceVersion: null,
      memoryOnly: false,
    })
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBeNull()
  })

  it('reads every supported historical settings version without writing', () => {
    for (let version = 1; version <= SETTINGS_STORAGE_VERSION; version += 1) {
      const storage = new MemoryStorage()
      const payload = JSON.stringify({
        version,
        settings: {
          inspectionEnabled: version % 2 === 0,
          theme: 'dark',
          averageTrimBetter: 'p10',
        },
      })
      storage.seed(SETTINGS_STORAGE_KEY, payload)
      const loaded = loadSettingsChecked(storage)
      expect(loaded.ok, `v${version}`).toBe(true)
      if (!loaded.ok) continue
      expect(loaded.sourceVersion).toBe(version)
      expect(loaded.raw).toBe(payload)
      expect(loaded.settings).toMatchObject({
        inspectionEnabled: version % 2 === 0,
        theme: 'dark',
        averageTrimBetter: 'p10',
      })
      expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBe(payload)
    }
  })

  it.each([
    ['malformed JSON', '{not json', 'invalid-json'],
    ['a non-object record', '[]', 'invalid-schema'],
    ['a missing settings object', JSON.stringify({ version: 13 }), 'invalid-schema'],
    ['a missing version', JSON.stringify({ settings: { inspectionEnabled: true } }), 'invalid-schema'],
    ['an unsupported older version', JSON.stringify({ version: 0, settings: { inspectionEnabled: true } }), 'unsupported-version'],
    ['an unsupported future version', JSON.stringify({ version: SETTINGS_STORAGE_VERSION + 1, settings: { inspectionEnabled: true } }), 'unsupported-version'],
    ['a missing mandatory field', JSON.stringify({ version: 13, settings: { theme: 'dark' } }), 'invalid-schema'],
  ])('fails closed for %s and keeps the exact bytes', (_label, raw, reason) => {
    const storage = new MemoryStorage()
    storage.seed(SETTINGS_STORAGE_KEY, raw)
    const loaded = loadSettingsChecked(storage)
    expect(loaded).toMatchObject({ ok: false, reason, raw })
    expect(storage.getItem(SETTINGS_STORAGE_KEY)).toBe(raw)
  })

  it('fails closed when the storage read throws', () => {
    const storage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => undefined,
    }
    expect(loadSettingsChecked(storage)).toMatchObject({
      ok: false,
      reason: 'read-error',
      raw: undefined,
    })
  })

  it('preserves every supported field through a v1 migration', () => {
    const storage = new MemoryStorage()
    storage.seed(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        settings: {
          inspectionEnabled: false,
          timerUpdateMode: 'tenths',
          holdDurationMs: 450,
          stopWithAnyKey: true,
          uiZoomPercent: 125,
          scrambleAlignment: 'left',
          scrambleAction: 'next',
          alertChannel: 'sound',
          theme: 'dark',
          accentColor: 'blue',
          statVisibility: { ao5: false, ao100: true },
          customAverages: [{ id: 'avg-1', size: 7, visible: false }],
          statPrecision: 'tenths',
          averageTrimBetter: 'p10',
          averageTrimWorse: '1',
          showSessionSolveProgress: true,
          showSessionTotalTime: true,
        },
      }),
    )
    const loaded = loadSettingsChecked(storage)
    expect(loaded.ok).toBe(true)
    if (!loaded.ok) return
    expect(loaded.settings).toMatchObject({
      inspectionEnabled: false,
      timerUpdateMode: 'tenths',
      holdDurationMs: 450,
      stopWithAnyKey: true,
      uiZoomPercent: 125,
      scrambleAlignment: 'left',
      scrambleAction: 'next',
      alertChannel: 'sound',
      theme: 'dark',
      accentColor: 'blue',
      statVisibility: { ao5: false, ao100: true },
      customAverages: [{ id: 'avg-1', size: 7, visible: false }],
      statPrecision: 'tenths',
      averageTrimBetter: 'p10',
      averageTrimWorse: '1',
      showSessionSolveProgress: true,
      showSessionTotalTime: true,
    })
  })

  it('keeps memory-only startup distinct from unreadable storage', () => {
    expect(loadSettingsForStartup(null)).toMatchObject({
      ok: true,
      settings: DEFAULT_SETTINGS,
      raw: undefined,
      memoryOnly: true,
    })
    expect(loadSettingsChecked(null)).toMatchObject({
      ok: false,
      reason: 'unavailable',
    })
  })
})

it('defaults invalid timer presentation settings and preserves valid choices', () => {
  expect(parseSettingsData({ ...DEFAULT_SETTINGS, timerFont: 'unknown', showHoldProgressBar: 0 }))
    .toEqual(DEFAULT_SETTINGS)
  for (const timerFont of ['cubelab', 'segmented', 'sans', 'serif']) {
    const settings = { ...DEFAULT_SETTINGS, timerFont, showHoldProgressBar: false }
    expect(parseSettingsData(settings)).toEqual(settings)
  }
})

it('migrates the previous-solve difference on by default and keeps an explicit choice', () => {
  expect(DEFAULT_SETTINGS.showSolveDelta).toBe(true)
  const { showSolveDelta: _omitted, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)?.showSolveDelta).toBe(true)
  expect(parseSettingsData({ ...DEFAULT_SETTINGS, showSolveDelta: 'false' })?.showSolveDelta).toBe(true)
  expect(parseSettingsData({ ...DEFAULT_SETTINGS, showSolveDelta: false })).toEqual({ ...DEFAULT_SETTINGS, showSolveDelta: false })
  const storage = new MemoryStorage()
  expect(saveSettings({ ...DEFAULT_SETTINGS, showSolveDelta: false }, storage)).toBe(true)
  expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')).toMatchObject({
    version: SETTINGS_STORAGE_VERSION, settings: { showSolveDelta: false },
  })
  expect(loadSettings(storage).showSolveDelta).toBe(false)
})

it('migrates the averages below the timer from the Statistics rows and keeps explicit choices', () => {
  expect(DEFAULT_SETTINGS).toMatchObject({ showTimerAo5: true, showTimerAo12: true })
  const { showTimerAo5: _ao5, showTimerAo12: _ao12, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ showTimerAo5: true, showTimerAo12: true })
  // v1–24 hid the readout with the ao5/ao12 rows, so an absent switch inherits them.
  const hiddenRows = { ...older, statVisibility: { ...DEFAULT_SETTINGS.statVisibility, ao5: false, ao12: false } }
  expect(parseSettingsData(hiddenRows)).toMatchObject({ showTimerAo5: false, showTimerAo12: false })
  expect(parseSettingsData({ ...hiddenRows, statVisibility: 'bad' })).toMatchObject({ showTimerAo5: true, showTimerAo12: true })
  expect(parseSettingsData({ ...DEFAULT_SETTINGS, showTimerAo5: 'false', showTimerAo12: 0 }))
    .toMatchObject({ showTimerAo5: true, showTimerAo12: true })
  // Explicit switches are independent of the Statistics rows in both directions.
  expect(parseSettingsData({ ...hiddenRows, showTimerAo5: true, showTimerAo12: true }))
    .toMatchObject({ showTimerAo5: true, showTimerAo12: true, statVisibility: { ao5: false, ao12: false } })
  const chosen = { ...DEFAULT_SETTINGS, showTimerAo5: false, showTimerAo12: true }
  expect(parseSettingsData(chosen)).toEqual(chosen)
  const storage = new MemoryStorage()
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')).toMatchObject({
    version: SETTINGS_STORAGE_VERSION, settings: { showTimerAo5: false, showTimerAo12: true },
  })
  expect(loadSettings(storage)).toMatchObject({ showTimerAo5: false, showTimerAo12: true })
})

it('keeps the detailed Solves list for older settings and round-trips the optional panels', () => {
  expect(DEFAULT_SETTINGS.solvesView).toBe('averages')
  const { solvesView: _view, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ solvesView: 'list' })
  for (const invalid of ['Pace', 'cstimer', true, 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, solvesView: invalid })).toMatchObject({ solvesView: 'list' })
  }
  const storage = new MemoryStorage()
  for (const solvesView of ['averages', 'pace'] as const) {
    const chosen = { ...DEFAULT_SETTINGS, solvesView }
    expect(parseSettingsData(chosen)).toEqual(chosen)
    expect(saveSettings(chosen, storage)).toBe(true)
    expect(loadSettings(storage)).toEqual(chosen)
  }
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).solvesView).toBe('pace')
  // A v26 envelope without the field still loads, with its csTimer table choice.
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 26, settings: { ...older, csTimerSolves: true } }))
  expect(loadSettingsChecked(storage)).toMatchObject({
    ok: true, sourceVersion: 26, settings: { solvesView: 'list', csTimerSolves: true },
  })
})

it('round-trips a hidden running time and keeps every older timer update choice', () => {
  expect(DEFAULT_SETTINGS.timerUpdateMode).toBe('live')
  for (const invalid of ['None', 'off', '', false, null, 0]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, timerUpdateMode: invalid })).toMatchObject({ timerUpdateMode: 'live' })
  }
  const storage = new MemoryStorage()
  for (const timerUpdateMode of ['live', 'tenths', 'seconds', 'none'] as const) {
    const chosen = { ...DEFAULT_SETTINGS, timerUpdateMode }
    expect(saveSettings(chosen, storage)).toBe(true)
    expect(loadSettings(storage)).toEqual(chosen)
  }
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).timerUpdateMode).toBe('none')
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 27, settings: { ...DEFAULT_SETTINGS, timerUpdateMode: 'seconds' } }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 27, settings: { timerUpdateMode: 'seconds' } })
})

it('stacks the averages below the timer by default and round-trips the one-line style', () => {
  expect(DEFAULT_SETTINGS.timerAverageStyle).toBe('stacked')
  const { timerAverageStyle: _style, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ timerAverageStyle: 'stacked' })
  for (const invalid of ['Inline', 'row', true, 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, timerAverageStyle: invalid })).toMatchObject({ timerAverageStyle: 'stacked' })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, timerAverageStyle: 'inline' as const }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).timerAverageStyle).toBe('inline')
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 28, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 28, settings: { timerAverageStyle: 'stacked' } })
})

it('shows the timer footer by default and round-trips hiding it', () => {
  expect(DEFAULT_SETTINGS.showTimerFooter).toBe(true)
  const { showTimerFooter: _footer, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ showTimerFooter: true })
  for (const invalid of ['false', 0, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, showTimerFooter: invalid })).toMatchObject({ showTimerFooter: true })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, showTimerFooter: false }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).showTimerFooter).toBe(false)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 29, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 29, settings: { showTimerFooter: true } })
})

it('disables Timer type-to-comment by default and round-trips enabling it', () => {
  expect(DEFAULT_SETTINGS.timerTypeToComment).toBe(false)
  const { timerTypeToComment: _typeToComment, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ timerTypeToComment: false })
  for (const invalid of ['true', 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, timerTypeToComment: invalid })).toMatchObject({ timerTypeToComment: false })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, timerTypeToComment: true }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).timerTypeToComment).toBe(true)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 30, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 30, settings: { timerTypeToComment: false } })
})

it('keeps the unused Confirm Time comment choice in the record', () => {
  expect(DEFAULT_SETTINGS.showConfirmTimeComment).toBe(true)
  const { showConfirmTimeComment: _comment, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ showConfirmTimeComment: true })
  for (const invalid of ['false', 0, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, showConfirmTimeComment: invalid })).toMatchObject({ showConfirmTimeComment: true })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, showConfirmTimeComment: false }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).showConfirmTimeComment).toBe(false)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 32, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 32, settings: { showConfirmTimeComment: true } })
})

it('turns keyboard shortcuts on by default and round-trips turning them off', () => {
  expect(DEFAULT_SETTINGS.keyboardShortcuts).toBe(true)
  const { keyboardShortcuts: _shortcuts, ...older } = DEFAULT_SETTINGS
  for (const invalid of ['false', 0, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, keyboardShortcuts: invalid })).toMatchObject({ keyboardShortcuts: true })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, keyboardShortcuts: false }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).keyboardShortcuts).toBe(false)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 33, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 33, settings: { keyboardShortcuts: true } })
})

it('keeps the inspection voice off by default and round-trips turning it on', () => {
  expect(DEFAULT_SETTINGS.inspectionVoice).toBe(false)
  const { inspectionVoice: _voice, ...older } = DEFAULT_SETTINGS
  for (const invalid of ['true', 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, inspectionVoice: invalid })).toMatchObject({ inspectionVoice: false })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, inspectionVoice: true }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 33, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 33, settings: { inspectionVoice: false } })
})

it('keeps blindfolded inspection as it was by default and round-trips skipping it', () => {
  expect(DEFAULT_SETTINGS.skipBlindInspection).toBe(false)
  const { skipBlindInspection: _skip, ...older } = DEFAULT_SETTINGS
  for (const invalid of ['true', 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, skipBlindInspection: invalid })).toMatchObject({ skipBlindInspection: false })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, skipBlindInspection: true }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 33, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 33, settings: { skipBlindInspection: false } })
})

it('still reads and keeps the unused choice of controls', () => {
  expect(DEFAULT_SETTINGS.experimentalUiComponents).toBe(false)
  const { experimentalUiComponents: _experimentalUi, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ experimentalUiComponents: false })
  for (const invalid of ['true', 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, experimentalUiComponents: invalid })).toMatchObject({ experimentalUiComponents: false })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, experimentalUiComponents: true }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).experimentalUiComponents).toBe(true)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 31, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 31, settings: { experimentalUiComponents: false } })
})

it('defaults experimentalBackupMerge off and round-trips an explicit opt-in', () => {
  expect(DEFAULT_SETTINGS.experimentalBackupMerge).toBe(false)
  const { experimentalBackupMerge: _merge, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ experimentalBackupMerge: false })
  for (const invalid of ['true', 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, experimentalBackupMerge: invalid })).toMatchObject({ experimentalBackupMerge: false })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, experimentalBackupMerge: true }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).experimentalBackupMerge).toBe(true)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 43, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 43, settings: { experimentalBackupMerge: false } })
})

it('migrates solve entry to the timer and keeps an explicit typing choice', () => {
  expect(DEFAULT_SETTINGS.solveEntryMode).toBe('timer')
  const { solveEntryMode: _mode, ...older } = DEFAULT_SETTINGS
  expect(parseSettingsData(older)).toMatchObject({ solveEntryMode: 'timer' })
  for (const invalid of ['Typing', 'input', true, 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, solveEntryMode: invalid })).toMatchObject({ solveEntryMode: 'timer' })
  }
  const chosen = { ...DEFAULT_SETTINGS, solveEntryMode: 'typing' as const }
  expect(parseSettingsData(chosen)).toEqual(chosen)
  const storage = new MemoryStorage()
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(JSON.parse(storage.getItem(SETTINGS_STORAGE_KEY) ?? '{}')).toMatchObject({
    version: SETTINGS_STORAGE_VERSION, settings: { solveEntryMode: 'typing' },
  })
  expect(loadSettings(storage).solveEntryMode).toBe('typing')
  // A v25 envelope without the field still loads and reports its source version.
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 25, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 25, settings: { solveEntryMode: 'timer' } })
})

it('keeps the standard cube colors by default and round-trips chosen ones', () => {
  const standard = { U: null, D: null, F: null, B: null, R: null, L: null }
  expect(DEFAULT_SETTINGS.cubeColors).toEqual(standard)
  for (const invalid of ['red', [], null, { U: 'black', D: '#12345', X: '#123456' }]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, cubeColors: invalid })).toMatchObject({ cubeColors: standard })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, cubeColors: { ...standard, U: '#222222' } }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).cubeColors.U).toBe('#222222')
  const { cubeColors: _colors, ...older } = DEFAULT_SETTINGS
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 34, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 34, settings: { cubeColors: standard } })
})

it('has no blind setup until one is chosen, and round-trips it', () => {
  expect(DEFAULT_SETTINGS.blind).toBeNull()
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, blind: { ...blindSetupFor(BLIND_METHODS[1]!), words: { CT: 'Cart' } } }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage).blind).toEqual(chosen.blind)
  const { blind: _blind, ...older } = DEFAULT_SETTINGS
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 35, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 35, settings: { blind: null } })
})

it('leaves the blindfolded tab off by default and keeps it on for older records', () => {
  expect(DEFAULT_SETTINGS.blindTraining).toBe(false)
  const { blindTraining: _blindTraining, ...older } = DEFAULT_SETTINGS
  for (const invalid of ['true', 1, null]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, blindTraining: invalid })).toMatchObject({ blindTraining: false })
  }
  const storage = new MemoryStorage()
  const chosen = { ...DEFAULT_SETTINGS, blindTraining: true }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 38, settings: older }))
  expect(loadSettingsChecked(storage)).toMatchObject({ ok: true, sourceVersion: 38, settings: { blindTraining: true } })
})

it('offers a PB card and celebrates after every kind by default and round-trips a choice', () => {
  const all = { enabled: true, single: true, ao5: true, ao12: true }
  expect(DEFAULT_SETTINGS).toMatchObject({ pbCard: all, pbCelebration: all })
  for (const invalid of ['off', [], null, { enabled: 0, single: 'false', ao50: false }]) {
    expect(parseSettingsData({ ...DEFAULT_SETTINGS, pbCard: invalid, pbCelebration: invalid }))
      .toMatchObject({ pbCard: all, pbCelebration: all })
  }
  const storage = new MemoryStorage()
  const chosen = {
    ...DEFAULT_SETTINGS,
    pbCard: { ...all, enabled: false, ao5: false },
    pbCelebration: { ...all, single: false },
  }
  expect(saveSettings(chosen, storage)).toBe(true)
  expect(loadSettings(storage)).toEqual(chosen)
  const write = storage.setItem
  storage.setItem = () => { throw new Error('quota') }
  expect(saveSettings(DEFAULT_SETTINGS, storage)).toBe(false)
  storage.setItem = write
  expect(loadSettings(storage)).toEqual(chosen)
  const { pbCard: _card, pbCelebration: _celebration, ...older } = DEFAULT_SETTINGS
  storage.seed(SETTINGS_STORAGE_KEY, JSON.stringify({ version: 35, settings: older }))
  expect(loadSettingsChecked(storage))
    .toMatchObject({ ok: true, sourceVersion: 35, settings: { pbCard: all, pbCelebration: all } })
})
