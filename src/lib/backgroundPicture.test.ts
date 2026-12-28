import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createMemoryIdb } from './repository/memoryIdb'

const source = { width: 6000, height: 3000, close: vi.fn() }
/** Every size and quality the copy was tried at, and the bytes each one gives. */
let tries: { width: number; height: number; quality: number }[]
let bytesFor: (attempt: number) => number
const root = document.documentElement

/** A fresh copy each time, as after a reload. */
async function load() {
  vi.resetModules()
  return import('./backgroundPicture')
}

beforeEach(() => {
  tries = []
  bytesFor = () => 1000
  source.close.mockClear()
  vi.stubGlobal('indexedDB', createMemoryIdb())
  vi.stubGlobal('createImageBitmap', vi.fn(async () => source))
  let made = 0
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:picture-${++made}`)
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ fillRect: vi.fn(), drawImage: vi.fn() } as unknown as RenderingContext)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, done, type, quality) {
    tries.push({ width: this.width, height: this.height, quality: quality as number })
    done(new Blob([new Uint8Array(bytesFor(tries.length))], { type }))
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  root.removeAttribute('style')
  delete root.dataset.picture
})

it('keeps a smaller copy and shows it again after a reload', async () => {
  const picture = await load()
  await picture.setBackgroundPicture(new Blob(['original']))
  expect(tries).toEqual([{ width: 2560, height: 1280, quality: 0.85 }])
  expect(source.close).toHaveBeenCalledOnce()
  expect(root.style.getPropertyValue('--picture')).toBe('url("blob:picture-1")')
  expect(root.style.getPropertyValue('--picture-cover')).toBe('60%')
  picture.setPictureStrength(999)
  expect(picture.shownPicture()?.strength).toBe(picture.PICTURE_STRENGTH_MAX)
  await new Promise((resolve) => setTimeout(resolve))

  const reloaded = await load()
  expect(reloaded.shownPicture()).toBeNull()
  await reloaded.restoreBackgroundPicture()
  expect(reloaded.shownPicture()).toEqual({ url: 'blob:picture-2', strength: picture.PICTURE_STRENGTH_MAX })

  await reloaded.removeBackgroundPicture()
  expect(root.dataset.picture).toBeUndefined()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:picture-2')
  const again = await load()
  await again.restoreBackgroundPicture()
  expect(again.shownPicture()).toBeNull()
})

it('tries smaller copies until one fits, and refuses a picture that never does', async () => {
  const picture = await load()
  bytesFor = (attempt) => attempt < 3 ? picture.PICTURE_SAVED_LIMIT_BYTES + 1 : 1000
  await picture.setBackgroundPicture(new Blob(['original']))
  expect(tries.map(({ width }) => width)).toEqual([2560, 2560, 1920])
  bytesFor = () => picture.PICTURE_SAVED_LIMIT_BYTES + 1
  await expect(picture.setBackgroundPicture(new Blob(['original']))).rejects.toThrow('small enough')
  expect(picture.shownPicture()?.url).toBe('blob:picture-1')
})

it('leaves the current picture alone when a file cannot be used or saved', async () => {
  const picture = await load()
  await picture.setBackgroundPicture(new Blob(['original']))
  vi.mocked(createImageBitmap).mockRejectedValueOnce(new Error('not a picture'))
  await expect(picture.setBackgroundPicture(new Blob(['text']))).rejects.toThrow('could not be opened')
  await expect(picture.setBackgroundPicture({ size: picture.PICTURE_FILE_LIMIT_BYTES + 1 } as Blob)).rejects.toThrow('40 MB')
  vi.stubGlobal('indexedDB', { open: () => { throw new Error('blocked') } })
  await expect(picture.setBackgroundPicture(new Blob(['next']))).rejects.toThrow('could not be saved')
  await expect(picture.removeBackgroundPicture()).rejects.toThrow('could not be removed')
  expect(picture.shownPicture()?.url).toBe('blob:picture-1')
})

it('starts without a picture when storage cannot be read', async () => {
  const picture = await load()
  vi.stubGlobal('indexedDB', { open: () => { throw new Error('blocked') } })
  await expect(picture.restoreBackgroundPicture()).resolves.toBeUndefined()
  expect(picture.shownPicture()).toBeNull()
})

it('never enlarges a small picture', async () => {
  const { fitPicture } = await load()
  expect(fitPicture(800, 600)).toEqual({ width: 800, height: 600 })
  expect(fitPicture(3000, 6000)).toEqual({ width: 1280, height: 2560 })
  expect(fitPicture(10_000, 1)).toEqual({ width: 2560, height: 1 })
})
