import { describe, expect, it } from 'vitest'
import { virtualCubeMove } from './virtualCube'

describe('virtualCubeMove', () => {
  it('maps face keys and Shift half turns', () => {
    expect(virtualCubeMove('KeyI', false)).toBe('R')
    expect(virtualCubeMove('KeyK', false)).toBe("R'")
    expect(virtualCubeMove('KeyI', true)).toBe('R2')
    expect(virtualCubeMove('KeyK', true)).toBe("R2'")
    expect(virtualCubeMove('Space', false)).toBeNull()
  })
})
