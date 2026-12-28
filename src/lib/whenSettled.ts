function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return typeof (value as { then?: unknown } | null)?.then === 'function'
}

/** Handles a result now, or when its promise settles. A plain value stays synchronous. */
export function whenSettled<T>(value: T | Promise<T>, handle: (value: T) => void): void {
  if (isPromise(value)) {
    void value.then(handle)
    return
  }
  handle(value)
}
