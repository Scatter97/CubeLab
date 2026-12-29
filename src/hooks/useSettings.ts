import { TAB_REFRESH } from '../lib/repository/tabLocks'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type { Settings } from '../types'
import {
  loadSettingsChecked,
  loadSettingsForStartup,
  parseSettingsData,
  saveSettings,
  SETTINGS_STORAGE_KEY,
  SETTINGS_STORAGE_VERSION,
  type SettingsSnapshot,
} from '../lib/storage'
import { SETTINGS_FIELD_KEYS } from '../lib/settingsDefinitions'
import { getApplicationRepository } from '../lib/repository/authority'
import { isSiteResetInProgress } from '../lib/siteReset'
import { replacementBlocksSync } from '../lib/replacement'
import { createPendingEditLog } from '../lib/pendingEdits'

function fieldEquals(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true
  if (
    (Array.isArray(left) || (left !== null && typeof left === 'object')) &&
    (Array.isArray(right) || (right !== null && typeof right === 'object'))
  ) {
    return JSON.stringify(left) === JSON.stringify(right)
  }
  return false
}

/**
 * Replacement input must be a complete settings record. Field-level migration
 * is allowed, but a partial object must never silently become defaults.
 */
function parseCompleteSettings(value: unknown): Settings | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  for (const key of SETTINGS_FIELD_KEYS) {
    if (!Object.hasOwn(value, key)) return null
    if ((value as Record<string, unknown>)[key] === undefined) return null
  }
  return parseSettingsData(value)
}

export interface UseSettingsResult {
  settings: Settings
  settingsStorageOk: boolean
  setInspectionEnabled: (enabled: boolean) => void
  updateSettings: (next: Partial<Settings>) => void
  /**
   * Validates and publishes a complete replacement. Returns false without
   * changing persisted or visible state when the candidate is invalid.
   */
  replaceSettings: (settings: Settings) => boolean
  /** Saves a validated replacement without publishing React state. */
  stageSettings: (settings: Settings) => boolean | Promise<boolean>
  /**
   * Defers external settings adoption while the timer is armed, running, or
   * inspecting so a cross-tab change cannot cancel inspection mid-solve.
   */
  setTimerActive: (active: boolean) => void
  /**
   * Fields adopted from another tab on the last storage event. Sync uses this
   * to preserve the other tab's field timestamps instead of recording the
   * adoption as a fresh local edit.
   */
  adoptedFieldsRef: RefObject<ReadonlySet<keyof Settings> | null>
}

export function useSettings(
  initialSnapshot?: SettingsSnapshot,
): UseSettingsResult {
  const [snapshot] = useState<SettingsSnapshot>(() => {
    if (initialSnapshot) return initialSnapshot
    const loaded = loadSettingsForStartup()
    if (!loaded.ok) throw new Error(loaded.message)
    return loaded
  })
  const [settings, setSettings] = useState<Settings>(snapshot.settings)
  const [settingsStorageOk, setSettingsStorageOk] = useState(true)
  const submitted = useRef(snapshot.settings)
  const pending = useRef(0)
  const [unsaved] = useState(() => createPendingEditLog('settings'))
  const initialWrite = useRef(true)
  // Fields changed from this tab since the last external reconciliation. A
  // local pending edit wins over a stale external snapshot for the same field,
  // while unrelated external fields are still adopted.
  const localEdits = useRef<Set<keyof Settings>>(new Set())
  const adoptedFieldsRef = useRef<ReadonlySet<keyof Settings> | null>(null)
  const timerActiveRef = useRef(false)
  const pendingExternalRef = useRef<Settings | null>(null)

  useEffect(() => {
    if (
      initialWrite.current &&
      (snapshot.raw === undefined ||
        snapshot.sourceVersion === SETTINGS_STORAGE_VERSION)
    ) {
      initialWrite.current = false
      return
    }
    if (isSiteResetInProgress()) return
    const repository = getApplicationRepository()
    if (!repository) {
      const success = saveSettings(settings)
      if (initialWrite.current) {
        initialWrite.current = false
        return
      }
      setSettingsStorageOk(success)
      return
    }
    let cancelled = false
    const base = submitted.current
    if (base === settings) return
    submitted.current = settings
    pending.current++
    unsaved.record(base, settings)
    const edits = unsaved.mark()
    void repository.saveSettings(settings, base).then((success) => {
      pending.current--
      if (success) unsaved.release(edits)
      else submitted.current = base
      if (success && !pending.current) {
        localEdits.current.clear()
        window.dispatchEvent(new Event(TAB_REFRESH))
      }
      if (cancelled) return
      if (initialWrite.current) {
        initialWrite.current = false
        return
      }
      setSettingsStorageOk(success)
    })
    return () => {
      cancelled = true
    }
  }, [settings, snapshot.raw, snapshot.sourceVersion, unsaved])

  useEffect(() => {
    const refresh = () => {
      const loaded = getApplicationRepository()?.settingsSnapshot()
      if (!loaded?.ok || pending.current || timerActiveRef.current || localEdits.current.size) return
      if (fieldEquals(submitted.current, loaded.settings)) return
      submitted.current = loaded.settings
      setSettings(loaded.settings)
    }
    window.addEventListener(TAB_REFRESH, refresh)
    return () => window.removeEventListener(TAB_REFRESH, refresh)
  }, [])

  const mergeExternal = useCallback((loaded: Settings) => {
    setSettings((previous) => {
      const merged: Settings = { ...previous }
      const adopted = new Set<keyof Settings>()
      let changed = false
      for (const key of SETTINGS_FIELD_KEYS) {
        if (localEdits.current.has(key)) {
          if (fieldEquals(previous[key], loaded[key])) {
            localEdits.current.delete(key)
          }
          continue
        }
        if (!fieldEquals(previous[key], loaded[key])) {
          Object.assign(merged, { [key]: loaded[key] })
          adopted.add(key)
          changed = true
        }
      }
      adoptedFieldsRef.current = adopted.size > 0 ? adopted : null
      return changed ? merged : previous
    })
  }, [])

  // Reconcile settings changed in another tab per field. Fields edited locally
  // are retained until the other tab's snapshot agrees with this tab, so an
  // unrelated local edit cannot be clobbered by (or clobber) another tab's
  // change. While the timer is active the whole external snapshot is deferred,
  // because changing inspection or hold behavior mid-solve is unsafe.
  useEffect(() => {
    const handler = (event: StorageEvent) => {
      if (event.key !== SETTINGS_STORAGE_KEY) return
      // Do not adopt a settings key written during another tab's staged
      // replacement. The replacement listener adopts the final outcome.
      if (replacementBlocksSync()) return
      const loaded = loadSettingsChecked()
      if (!loaded.ok) return
      if (timerActiveRef.current) {
        pendingExternalRef.current = loaded.settings
        return
      }
      mergeExternal(loaded.settings)
    }
    window.addEventListener('storage', handler)
    return () => window.removeEventListener('storage', handler)
  }, [mergeExternal])

  const setTimerActive = useCallback(
    (active: boolean) => {
      timerActiveRef.current = active
      if (active) return
      const pending = pendingExternalRef.current
      pendingExternalRef.current = null
      if (pending) mergeExternal(pending)
    },
    [mergeExternal],
  )

  const updateSettings = useCallback((next: Partial<Settings>) => {
    setSettings((previous) => {
      const merged = { ...previous, ...next }
      for (const key of SETTINGS_FIELD_KEYS) {
        if (!fieldEquals(previous[key], merged[key])) {
          localEdits.current.add(key)
        }
      }
      return merged
    })
  }, [])

  const setInspectionEnabled = useCallback(
    (enabled: boolean) => {
      updateSettings({ inspectionEnabled: enabled })
    },
    [updateSettings],
  )

  const replaceSettings = useCallback((candidate: Settings): boolean => {
    const next = parseCompleteSettings(candidate)
    if (!next) return false
    // Replacements come from imports, Drive restores, or a sync merge. They
    // are authoritative and must not be treated as pending cross-tab edits.
    localEdits.current.clear()
    adoptedFieldsRef.current = null
    if (getApplicationRepository()) submitted.current = next
    unsaved.clear()
    setSettings(next)
    return true
  }, [unsaved])

  const stageSettings = useCallback((candidate: Settings): boolean | Promise<boolean> => {
    const next = parseCompleteSettings(candidate)
    if (!next) {
      setSettingsStorageOk(false)
      return false
    }
    const repository = getApplicationRepository()
    if (!repository) {
      if (!saveSettings(next)) {
        setSettingsStorageOk(false)
        return false
      }
      setSettingsStorageOk(true)
      return true
    }
    return repository.saveSettings(next).then((ok) => {
      setSettingsStorageOk(ok)
      return ok
    })
  }, [])

  return {
    settings,
    settingsStorageOk,
    setInspectionEnabled,
    updateSettings,
    replaceSettings,
    stageSettings,
    setTimerActive,
    adoptedFieldsRef,
  }
}
