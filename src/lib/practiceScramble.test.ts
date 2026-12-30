// @vitest-environment node
import { expect, it } from 'vitest'
import { getEventDefinition, PRACTICE_EVENTS } from './events'
import { practiceScramble, variableCube } from './practiceScramble'
import { builtInEventForCsTimerType } from './customEvents'
import { cubeNetForScramble } from './cubeNet'

const create = (id: string) => practiceScramble(getEventDefinition(id)!)

it('maps every selected event and its alternate csTimer codes, without collisions', () => {
  for (const { id, aliases } of PRACTICE_EVENTS) {
    for (const code of [id, ...aliases]) expect(builtInEventForCsTimerType(code)).toBe(id)
  }
  for (const code of ['333ft', 'redi', 'ftotcp']) {
    expect(builtInEventForCsTimerType(code)).toBeNull()
  }
  expect(builtInEventForCsTimerType('mrbl')).toBe('mrbl')
  expect(builtInEventForCsTimerType('gear')).toBe('gearso')
  expect(builtInEventForCsTimerType('gearo')).toBe('gearso')
})

it('keeps variable cube moves and the size together and bounds the net', () => {
  const event = getEventDefinition('cubennn')!
  for (const size of [2, 8, 11, 12, 25]) {
    const cube = variableCube(practiceScramble(event, size))!
    expect(cube.size).toBe(size)
    expect(cubeNetForScramble(cube.moves, cube.size)?.size).toBe(size)
  }
  expect(variableCube('12×13 R U')).toBeNull()
  expect(variableCube('99×99 R')).toBeNull()
  expect(() => practiceScramble(event, 1000)).toThrow()
})

it('keeps sliding tiles inside the board', () => {
  for (const width of [3, 4]) {
    for (let i = 0; i < 20; i++) {
      let x = width - 1
      let y = x
      for (const move of create(width === 3 ? '8prp' : '15prp').split(' ')) {
        if (move === 'U') y++
        if (move === 'D') y--
        if (move === 'L') x++
        if (move === 'R') x--
        expect(Math.min(x, y) >= 0 && Math.max(x, y) < width).toBe(true)
      }
    }
  }
})

it('makes Gear Cube scrambles from U, R and F turns', () => {
  for (let trial = 0; trial < 20; trial++) {
    const scramble = create('gearso')
    expect(scramble.split(' ')).toHaveLength(10)
    expect(scramble.split(' ').every((move) => /^(?:[URF](?:[2-6]|[2-5]')?|[URF]')$/.test(move))).toBe(true)
  }
})

it('can escape dead ends and always completes the constrained scrambles', () => {
  for (let trial = 0; trial < 100; trial++) {
    expect(create('bic')).toMatch(/^([UFLR][2']? ){29}[UFLR][2']?$/)
    expect(create('bsq')).toMatch(/^(\(-?[1-6],0\)\/ ?){25}$/)
    expect(create('ssq1t')).toMatch(/^(\((-?\d,){3}-?\d\)\/ ?){20}$/)
  }
})
