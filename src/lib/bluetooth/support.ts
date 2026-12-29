export type BluetoothSupport = 'ready' | 'linux-setting' | 'unavailable'

/** Whether this browser can connect to a timer, and if not, what would help. */
export function bluetoothSupport(
  browser: Pick<Navigator, 'userAgent'> & { bluetooth?: unknown } = navigator,
): BluetoothSupport {
  if (browser.bluetooth) return 'ready'
  // Chrome for Linux has it, but only behind a setting.
  const { userAgent } = browser
  return /Linux/.test(userAgent) && !/Android/.test(userAgent) && /Chrome\//.test(userAgent)
    ? 'linux-setting'
    : 'unavailable'
}
