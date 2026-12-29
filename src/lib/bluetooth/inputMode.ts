import { isSiteResetInProgress } from '../siteReset'

/**
 * Whether Add solves by is set to Bluetooth timer. The timer and the browser's
 * Bluetooth belong to this device, so this is not in Settings backups.
 */
export const BLUETOOTH_INPUT_STORAGE_KEY = 'cubelab:bluetooth-timer:v1'

export function loadBluetoothInput(): boolean {
  try {
    return localStorage.getItem(BLUETOOTH_INPUT_STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

export function saveBluetoothInput(on: boolean): void {
  try {
    if (isSiteResetInProgress()) return
    if (on) localStorage.setItem(BLUETOOTH_INPUT_STORAGE_KEY, 'on')
    else localStorage.removeItem(BLUETOOTH_INPUT_STORAGE_KEY)
  } catch {
    // A failed write keeps the choice for this visit.
  }
}
