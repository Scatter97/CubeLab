/** Production is gated on Web Locks. Memory repositories share one JS realm. */
let tail = Promise.resolve()
export function withWriter<T>(work: () => Promise<T>): Promise<T> {
  if (globalThis.navigator?.locks) return sharedActivity(() => navigator.locks.request('cubelab-db-writer', work))
  const result = tail.then(work)
  tail = result.then(() => undefined, () => undefined)
  return result
}

export const TAB_REFRESH = 'cubelab:tab-refresh'
/** A save was refused because the stored records are not the ones this tab last read or wrote. */
export const STORED_DATA_CHANGED = 'cubelab:stored-data-changed'
export const TAB_CHANNEL = 'cubelab-commits-v1'

/** This tab committed a change to the saved data. */
export const DATA_COMMITTED = 'cubelab:data-committed'

export function announceRevision(revision: number) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new Event(DATA_COMMITTED))
  if (!window.BroadcastChannel) return
  try {
    const channel = new BroadcastChannel(TAB_CHANNEL)
    channel.postMessage(revision)
    channel.close()
  } catch { /* Read the durable revision on focus or resume. */ }
}

let timing = false
export function timingActive() { return timing }
export function setTimingActive(active: boolean) { timing = active }

export const ACTIVITY_LOCK = 'cubelab-activity'
export const BUSY_MESSAGE = 'Finish timing or saving in the other CubeLab tab, then try again.'
let exclusive = false

export function sharedActivity<T>(work: () => Promise<T>): Promise<T> {
  if (!globalThis.navigator?.locks || exclusive) return work()
  return navigator.locks.request(ACTIVITY_LOCK, { mode: 'shared' }, work)
}

/** Fail immediately rather than execute a destructive action after a delayed grant. */
export async function exclusiveActivity<T>(work: () => Promise<T>, refused: () => T): Promise<T> {
  if (!globalThis.navigator?.locks) return work()
  return navigator.locks.request(ACTIVITY_LOCK, { mode: 'exclusive', ifAvailable: true }, async lock => {
    if (!lock || timing) return refused()
    exclusive = true
    try { return await work() }
    finally { exclusive = false }
  })
}

export function startup<T>(work: () => Promise<T>): Promise<T> {
  if (!globalThis.navigator?.locks) return work()
  return navigator.locks.request('cubelab-startup', () => sharedActivity(work))
}

export const REVIEW_LOCK = 'cubelab-restore-review'
export const MATCH_WRITER_LOCK = 'cubelab-match-writer'
export const STACKMAT_CAPTURE_LOCK = 'cubelab-stackmat-capture'

export function withMatchWriter<T>(work: () => Promise<T>): Promise<T> {
  if (!globalThis.navigator?.locks) return work()
  return navigator.locks.request(MATCH_WRITER_LOCK, work)
}

/** Request before releasing the timer lock, so replacement cannot overtake a pending save. */
export function holdShared(name: string): () => void {
  if (!globalThis.navigator?.locks) return () => {}
  let release!: () => void
  const held = new Promise<void>(resolve => { release = resolve })
  void navigator.locks.request(name, { mode: 'shared' }, () => held)
    .catch(() => window.dispatchEvent(new Event('cubelab:refresh-failed')))
  return release
}

/** Holds the lock until the caller releases it, or returns null when any tab has it. */
export function tryHold(name: string): Promise<(() => void) | null> {
  if (!globalThis.navigator?.locks) return Promise.resolve(() => {})
  return new Promise(resolve => {
    navigator.locks.request(name, { mode: 'exclusive', ifAvailable: true }, lock => {
      if (!lock) return resolve(null)
      return new Promise<void>(release => resolve(release))
    }).catch(() => resolve(null))
  })
}

export function outsideReview(automatic: boolean, work: () => Promise<void>): Promise<void> {
  if (!automatic || !globalThis.navigator?.locks) return work()
  return navigator.locks.request(REVIEW_LOCK, { mode: 'exclusive', ifAvailable: true },
    async lock => { if (lock) await work() })
}

/** For `useSyncExternalStore`: the saved data changed here or in another tab. */
export function subscribeToSaves(onChange: () => void) {
  window.addEventListener(DATA_COMMITTED, onChange)
  window.addEventListener(TAB_REFRESH, onChange)
  return () => {
    window.removeEventListener(DATA_COMMITTED, onChange)
    window.removeEventListener(TAB_REFRESH, onChange)
  }
}
