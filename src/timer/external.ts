/**
 * What an outside timer (a Stackmat, a Bluetooth timer or a smart cube) tells
 * CubeLab. A device driver turns its own signal into these events and never
 * touches React, sessions or saving. `useTimer().external` accepts all of them.
 *
 * Every `at` is on the `performance.now()` clock and may lie in the past,
 * because a device usually reports a moment slightly after it happened.
 */
export type ExternalTimerEvent =
  /** Both hands went on the pads, or came off without starting. Display only. */
  | { type: 'hands'; at: number; on: boolean }
  /** Lifting the hands now would start the solve. Display only. */
  | { type: 'ready'; at: number }
  /** The solve began. `at` is the true start, not the moment the news arrived. */
  | { type: 'start'; at: number }
  /** The solve ended. `rawMs` is the device's own time and is what gets saved. */
  | { type: 'stop'; at: number; rawMs: number }
  /** The running solve no longer exists: the device was reset, or the user discarded it. */
  | { type: 'reset'; at: number }
  /** Signal found or lost. Losing it never ends a solve, since the device keeps timing. */
  | { type: 'signal'; at: number; connected: boolean }
