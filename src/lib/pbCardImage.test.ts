import { describe, expect, it } from 'vitest'
import { readable } from './pbCardImage'

describe('readable', () => {
  const white = 'rgb(255, 255, 255)'

  it('keeps the first color that can be read', () => {
    expect(readable('rgb(55, 118, 50)', white)).toBe(white)
    expect(readable(white, 'rgb(255, 233, 77)', 'rgb(27, 36, 48)')).toBe('rgb(27, 36, 48)')
  })

  it('falls back to black or white, also behind a mixed color', () => {
    expect(readable('rgb(255, 233, 77)', white)).toBe('rgb(16, 22, 28)')
    expect(readable('color(srgb 0.1 0.1 0.1)', 'rgb(27, 36, 48)')).toBe(white)
  })
})
