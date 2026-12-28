import { describe, expect, it, vi } from 'vitest'
import {
  CUBE_FACE_COLORS, FTO_FACE_COLORS, activeCubeColors, applyCubeFaceColors, applyFtoFaceColors, applyOwnCubeColors,
  subscribeCubeColors, type PuzzleGeometryColors,
} from './cubeColors'
import { CUBE_FACES } from './cubeNet'
import { FTO_FACES } from './ftoNet'

describe('cube face colours', () => {
  it('uses the standard U/D/F/B/R/L scheme', () => {
    expect(CUBE_FACE_COLORS).toEqual({
      U: '#FFFFFF',
      D: '#FFFF00',
      F: '#00FF00',
      B: '#0000FF',
      R: '#FF0000',
      L: '#FF8000',
    })
  })

  it('applies the standard scheme to a puzzle geometry in place', () => {
    const geometry = {
      colors: {
        U: '#ffffff',
        D: '#f4f400',
        F: '#44ee00',
        B: '#2266ff',
        R: '#ff0000',
        L: '#ff8000',
        other: '#123456',
      },
    }

    applyCubeFaceColors(geometry)

    for (const face of CUBE_FACES) {
      expect(geometry.colors[face]).toBe(CUBE_FACE_COLORS[face])
    }
    // Non-cube keys (e.g. megaminx faces) must be left alone.
    expect(geometry.colors.other).toBe('#123456')
  })

  it('ignores geometries without a colour map', () => {
    expect(() => applyCubeFaceColors({})).not.toThrow()
  })

  it('rewrites the cached cubing.js puzzle-geometry palette', async () => {
    const { puzzles } = await import('cubing/puzzles')
    const loader = puzzles['3x3x3']
    if (!loader) throw new Error('missing puzzle loader')
    const geometry = await loader.pg!()

    applyCubeFaceColors(geometry as unknown as PuzzleGeometryColors)

    const colors = (geometry as unknown as PuzzleGeometryColors).colors
    expect(colors).toBeTruthy()
    for (const face of CUBE_FACES) {
      // PG3D copies these values into its vertex colours.
      expect(colors?.[face]).toBe(CUBE_FACE_COLORS[face])
    }
  })

  it('rewrites every FTO colour, including the back face cubing.js calls BB', async () => {
    const { puzzles } = await import('cubing/puzzles')
    const geometry = (await puzzles.fto!.pg!()) as unknown as PuzzleGeometryColors
    const keys = Object.keys(geometry.colors!).sort()

    applyFtoFaceColors(geometry)

    expect(Object.keys(geometry.colors!).sort()).toEqual(keys)
    for (const face of FTO_FACES) {
      expect(geometry.colors![face === 'B' ? 'BB' : face]).toBe(FTO_FACE_COLORS[face])
    }
    expect(new Set(Object.values(FTO_FACE_COLORS)).size).toBe(8)
  })
})

it('draws nets and 3D puzzles with the chosen colours and goes back to the standard ones', () => {
  const standard = { U: null, D: null, F: null, B: null, R: null, L: null }
  const root = document.createElement('div')
  const changed = vi.fn()
  const stop = subscribeCubeColors(changed)
  applyOwnCubeColors({ ...standard, U: '#222222', L: '#ff66cc' }, root)
  expect(root.style.getPropertyValue('--cube-face-u')).toBe('#222222')
  expect(root.style.getPropertyValue('--cube-face-d')).toBe('')
  expect(activeCubeColors()).toEqual({ ...CUBE_FACE_COLORS, U: '#222222', L: '#ff66cc' })
  const cube = { colors: {} as Record<string, string> }
  applyCubeFaceColors(cube)
  expect(cube.colors).toMatchObject({ U: '#222222', D: CUBE_FACE_COLORS.D, L: '#ff66cc' })
  // The FTO shares U, F, R, B and D with the cube; its L is purple.
  const fto = { colors: {} as Record<string, string> }
  applyFtoFaceColors(fto)
  expect(fto.colors).toMatchObject({ U: '#222222', L: FTO_FACE_COLORS.L, BL: FTO_FACE_COLORS.BL })

  applyOwnCubeColors({ ...standard, U: '#222222', L: '#ff66cc' }, root)
  expect(changed).toHaveBeenCalledOnce()
  applyOwnCubeColors(standard, root)
  expect(root.style.getPropertyValue('--cube-face-u')).toBe('')
  expect(activeCubeColors()).toEqual(CUBE_FACE_COLORS)
  stop()
})
