/**
 * The background picture. It lives in its own small database on this device, so
 * it never reaches the settings record, a backup or the solve database.
 */
import { isSiteResetInProgress } from './siteReset'

const DATABASE = 'cubelab-background'
const STORE = 'picture'

/** Largest file the browser is asked to decode. */
export const PICTURE_FILE_LIMIT_BYTES = 40 * 1024 * 1024
/** Largest copy that is kept. */
export const PICTURE_SAVED_LIMIT_BYTES = 2 * 1024 * 1024
const LONGEST_SIDE = 2560

export const PICTURE_STRENGTH_MIN = 10
export const PICTURE_STRENGTH_MAX = 80
export const PICTURE_STRENGTH_DEFAULT = 40

export class PictureError extends Error {}

/** The size that fits the longest side, never larger than the original. */
export function fitPicture(width: number, height: number, longest = LONGEST_SIDE): { width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

export function clampStrength(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(PICTURE_STRENGTH_MAX, Math.max(PICTURE_STRENGTH_MIN, Math.round(value)))
    : PICTURE_STRENGTH_DEFAULT
}

/** A smaller JPEG copy of the file. Drawing it again also drops its location data. */
export async function preparePicture(file: Blob): Promise<Blob> {
  if (file.size > PICTURE_FILE_LIMIT_BYTES) throw new PictureError('Choose a picture smaller than 40 MB.')
  let source: ImageBitmap
  try {
    source = await createImageBitmap(file)
  } catch {
    throw new PictureError('This file could not be opened as a picture.')
  }
  try {
    for (const [longest, quality] of [[LONGEST_SIDE, 0.85], [LONGEST_SIDE, 0.7], [1920, 0.7], [1280, 0.6]] as const) {
      const canvas = document.createElement('canvas')
      Object.assign(canvas, fitPicture(source.width, source.height, longest))
      const context = canvas.getContext('2d')
      if (!context) break
      // JPEG has no transparency; without this, clear areas turn black.
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(source, 0, 0, canvas.width, canvas.height)
      const copy = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
      if (copy && copy.size <= PICTURE_SAVED_LIMIT_BYTES) return copy
    }
  } finally {
    source.close()
  }
  throw new PictureError('This picture could not be made small enough to keep.')
}

/** Opens, runs one request and closes, so Reset All Site Data is never blocked. */
async function withStore(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest): Promise<unknown> {
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(STORE) }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE, mode)
      const request = run(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

/** Bytes, because some browsers cannot keep a Blob in IndexedDB. */
const read = (key: 'bytes' | 'strength') => withStore('readonly', (store) => store.get(key))
async function write(key: 'bytes' | 'strength', value: unknown): Promise<void> {
  if (isSiteResetInProgress()) return
  await withStore('readwrite', (store) => value === null ? store.delete(key) : store.put(value, key))
}

export interface ShownPicture {
  url: string
  /** How clearly the picture shows through the page, in percent. */
  strength: number
}

let shown: ShownPicture | null = null
const listeners = new Set<() => void>()

export const shownPicture = () => shown
export function subscribePicture(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function show(next: ShownPicture | null): void {
  if (shown && shown.url !== next?.url) URL.revokeObjectURL(shown.url)
  shown = next
  const root = document.documentElement
  if (next) {
    root.dataset.picture = ''
    root.style.setProperty('--picture', `url("${next.url}")`)
    root.style.setProperty('--picture-cover', `${100 - next.strength}%`)
  } else {
    delete root.dataset.picture
    root.style.removeProperty('--picture')
    root.style.removeProperty('--picture-cover')
  }
  for (const listener of listeners) listener()
}

/** Shows the picture saved on this device. One that cannot be read is left out. */
export async function restoreBackgroundPicture(): Promise<void> {
  if (typeof indexedDB === 'undefined' || isSiteResetInProgress()) return
  try {
    const [bytes, strength] = await Promise.all([read('bytes'), read('strength')])
    if (shown || !ArrayBuffer.isView(bytes) || !bytes.byteLength || bytes.byteLength > PICTURE_SAVED_LIMIT_BYTES) return
    show({ url: URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' })), strength: clampStrength(strength) })
  } catch {
    // The page works without its picture.
  }
}

/** Saves a smaller copy first and shows it only once it is kept. */
export async function setBackgroundPicture(file: Blob): Promise<void> {
  const copy = await preparePicture(file)
  try {
    await write('bytes', new Uint8Array(await copy.arrayBuffer()))
  } catch {
    throw new PictureError('The picture could not be saved in this browser.')
  }
  show({ url: URL.createObjectURL(copy), strength: shown?.strength ?? PICTURE_STRENGTH_DEFAULT })
}

export async function removeBackgroundPicture(): Promise<void> {
  try {
    await write('bytes', null)
  } catch {
    throw new PictureError('The picture could not be removed.')
  }
  show(null)
}

export function setPictureStrength(value: number): void {
  if (!shown) return
  const strength = clampStrength(value)
  show({ ...shown, strength })
  // Only a look: if it is not kept, the next visit uses the last one that was.
  write('strength', strength).catch(() => undefined)
}
