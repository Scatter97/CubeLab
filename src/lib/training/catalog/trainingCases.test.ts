import { beforeAll, describe, expect, it } from 'vitest'
import { solvesUpToAuf } from '../algorithms'
import { applyAlgorithm, isF2lSolved, loadCube3Model, type Auf, type Cube3Model } from '../cube3'
import { buildCaseRepresentativeState, identifyCaseState } from '../caseState'
import { invertAlgorithm } from '../notation'
import { generateTrainingSetup } from '../setupGeneration'
import { hasRecognition, TRAINING_SETS, type TrainingSetId } from '../types'
import { F2L_CASES, f2lSignature, type F2lPair } from './f2lCases'
import { F2L_SETUPS } from './moreAlgorithms'
import { STANDARD_CASES } from './standardCases'
import { builtInAlgorithm, builtInAlgorithmOf, setupAlgorithms } from './trainingAlgorithms'
import { trainingCase, trainingCasesOf } from './trainingCases'
import { deriveLllCases, lllSignature, parseLllSignature } from './lllCases'
import { deriveVlsCases } from './vlsCases'
import { collCaseOf, deriveCollCases, deriveZbllCases, zbllSignature } from './zbllCases'

let model: Cube3Model
beforeAll(async () => { model = await loadCube3Model() })

const COUNTS: Record<TrainingSetId, number> = { cross: 63, f2l: 41, vls: 216, oll: 57, pll: 21, coll: 40, zbll: 472, '1lll': 3915 }
const COLL_CASES = deriveCollCases()
const ZBLL_CASES = deriveZbllCases()
const NEW_SETS = ['f2l', 'vls', 'coll', 'zbll', '1lll'] as const

const orders = (values: readonly number[]): number[][] => values.length < 2 ? [[...values]]
  : values.flatMap((value, index) => orders(values.filter((_, other) => other !== index)).map(rest => [value, ...rest]))
const isOdd = (order: readonly number[]) =>
  order.reduce((count, value, index) => count + order.slice(index + 1).filter(other => other < value).length, 0) % 2 === 1

describe('Training case lists', () => {
  it('has every case of every set once', () => {
    for (const setId of TRAINING_SETS) {
      const cases = trainingCasesOf(setId)
      expect(cases).toHaveLength(COUNTS[setId])
      expect(cases.every(item => item.setId === setId)).toBe(true)
      expect(new Set(cases.map(item => item.id)).size).toBe(cases.length)
      expect(new Set(cases.map(item => item.name)).size).toBe(cases.length)
      expect(new Set(cases.map(item => item.canonicalSignature)).size).toBe(cases.length)
      for (const item of cases) expect(trainingCase(item.id)).toBe(item)
    }
    expect([...trainingCasesOf('oll'), ...trainingCasesOf('pll')]).toEqual([...STANDARD_CASES])
    expect(trainingCase('zbll:t1-99')).toBeUndefined()
    expect(trainingCase('f2l:0')).toBeUndefined()
    expect(trainingCase('vls:wv-00')).toBeUndefined()
    expect(trainingCase('1lll:01-00')).toBeUndefined()
  })

  it('covers every place the F2L pair can be in', () => {
    const places = ['slot', 0, 1, 2, 3] as const
    const found = new Set<string>()
    for (const corner of places) for (const twist of [0, 1, 2]) for (const edge of places) for (const flip of [0, 1]) {
      found.add(f2lSignature({ corner, twist, edge, flip } as F2lPair))
    }
    found.delete(f2lSignature({ corner: 'slot', twist: 0, edge: 'slot', flip: 0 }))
    expect(new Set(F2L_CASES.map(item => item.canonicalSignature))).toEqual(found)
  })

  it('covers every last layer with oriented edges', () => {
    const found = new Set<string>()
    const all = orders([0, 1, 2, 3])
    for (const corners of all) for (const edges of all) {
      if (isOdd(corners) !== isOdd(edges)) continue
      for (let code = 0; code < 27; code += 1) {
        const first = [code % 3, Math.floor(code / 3) % 3, Math.floor(code / 9)]
        const twists = [...first, (6 - first.reduce((sum, value) => sum + value, 0)) % 3]
        // Oriented corners are PLL, which is a set of its own.
        if (twists.some(Boolean)) found.add(zbllSignature({ corners, twists, edges }))
      }
    }
    expect(found.size).toBe(472)
    expect(new Set(ZBLL_CASES.map(item => item.canonicalSignature))).toEqual(found)
  })

  it('covers every VLS orientation in eight families of 27', () => {
    const cases = deriveVlsCases()
    expect(cases).toHaveLength(216)
    const families = new Map<string, number>()
    for (const item of cases) {
      const state = buildCaseRepresentativeState(model, item)
      expect(identifyCaseState(state, 'vls-last-slot').canonicalSignature).toBe(item.canonicalSignature)
      families.set(item.groupId, (families.get(item.groupId) ?? 0) + 1)
    }
    expect([...families.entries()]).toEqual([['WV', 27], ['UF', 27], ['UL', 27], ['UB', 27], ['UFUL', 27], ['ULUB', 27], ['UFUB', 27], ['All edges', 27]])
  })

  it('covers every unsolved last layer up to a U turn before and after', () => {
    const found = new Set<string>()
    const all = orders([0, 1, 2, 3])
    for (const corners of all) for (const edges of all) {
      if (isOdd(corners) !== isOdd(edges)) continue
      for (let twistCode = 0; twistCode < 27; twistCode += 1) {
        const firstTwists = [twistCode % 3, Math.floor(twistCode / 3) % 3, Math.floor(twistCode / 9)]
        const twists = [...firstTwists, (6 - firstTwists.reduce((sum, value) => sum + value, 0)) % 3]
        for (let flipCode = 0; flipCode < 8; flipCode += 1) {
          const firstFlips = [flipCode % 2, Math.floor(flipCode / 2) % 2, Math.floor(flipCode / 4)]
          const flips = [...firstFlips, firstFlips.reduce((sum, value) => sum + value, 0) % 2]
          found.add(lllSignature({ corners, twists, edges, flips }))
        }
      }
    }
    found.delete(lllSignature({ corners: [0, 1, 2, 3], twists: [0, 0, 0, 0], edges: [0, 1, 2, 3], flips: [0, 0, 0, 0] }))
    expect(found.size).toBe(3915)
    expect(new Set(deriveLllCases().map(item => item.canonicalSignature))).toEqual(found)
    expect(deriveLllCases().filter(item => item.groupId === 'PLL')).toHaveLength(21)
    expect(deriveLllCases().filter(item => parseLllSignature(item.representativeSignature!).flips.every(flip => flip === 0) && parseLllSignature(item.representativeSignature!).twists.some(Boolean))).toHaveLength(472)
  })

  it('puts each ZBLL case under the COLL case its corners show', () => {
    const counts = new Map<string, number>()
    for (const item of ZBLL_CASES) {
      const corners = collCaseOf(item.id)
      const state = buildCaseRepresentativeState(model, item)
      expect(identifyCaseState(state, 'coll-corners').canonicalSignature).toBe(trainingCase(corners)!.canonicalSignature)
      counts.set(corners, (counts.get(corners) ?? 0) + 1)
    }
    expect([...counts.keys()].sort()).toEqual(COLL_CASES.map(item => item.id).sort())
    for (const [id, count] of counts) expect(count).toBe(id === 'coll:h1' || id === 'coll:h4' ? 8 : 12)
  })
})

describe('built-in algorithms of the added sets', () => {
  it('solves every case and is kept under a fixed ID', () => {
    for (const setId of NEW_SETS) for (const item of trainingCasesOf(setId)) {
      const algorithm = builtInAlgorithmOf(item.id)!
      expect(algorithm.id).toBe(`${item.id}:alg:default-v1`)
      expect(builtInAlgorithm(algorithm.id)).toBe(algorithm)
      expect(algorithm.provenance.sourceKind).toBe('independently-authored')
      const start = applyAlgorithm(model.solved, invertAlgorithm(algorithm.notation))
      expect(identifyCaseState(start, item.kind).canonicalSignature, item.id).toBe(item.canonicalSignature)
      expect(isF2lSolved(start)).toBe(setId !== 'f2l' && setId !== 'vls')
    }
    expect(builtInAlgorithm('zbll:t1-99:alg:default-v1')).toBeUndefined()
    expect(builtInAlgorithm('oll:1:alg:default-v1')?.setId).toBe('oll')
  })

  it.each(NEW_SETS)('makes a checked setup for every %s case, from every set-up algorithm', (setId) => {
    for (const item of trainingCasesOf(setId)) {
      const algorithm = builtInAlgorithmOf(item.id)!
      const sources = setupAlgorithms(item.id)
      expect(sources.length).toBe(setId === 'zbll' || setId === 'vls' || setId === '1lll' ? 0 : setId === 'f2l' ? 8 : ZBLL_CASES.filter(other => collCaseOf(other.id) === item.id).length)
      const modes = hasRecognition(setId) ? ['execution', 'recognition'] as const : ['execution'] as const
      for (const [index, setupNotation] of (sources.length ? sources : [undefined]).entries()) for (const mode of modes) {
        const setup = generateTrainingSetup({
          model, caseDefinition: { ...item, generatorAlgorithmId: algorithm.id }, algorithms: [algorithm], mode, setupNotation, auf: (['', 'U', 'U2', "U'"] as const)[index % 4] as Auf,
        })
        expect(setup.caseId).toBe(item.id)
        expect(setup.targetAlgorithmId).toBe(algorithm.id)
        expect(setup.targetAlgorithmNotation).toBe(algorithm.notation)
        expect(setup.verification.canonicalSignature).toBe(item.canonicalSignature)
        expect(setup.scramble.split(' ').length).toBeGreaterThan(3)
      }
    }
  }, 180_000)

  it('rarely ends an F2L attempt on a solved cube', () => {
    for (const [id, setups] of Object.entries(F2L_SETUPS)) {
      const states = setups.map(notation => applyAlgorithm(model.solved, invertAlgorithm(notation)))
      expect(new Set(states.map(state => JSON.stringify(state.patternData))).size, id).toBe(setups.length)
      const solved = states.filter(state => solvesUpToAuf(applyAlgorithm(state, builtInAlgorithmOf(id)!.notation)))
      expect(solved.length, id).toBeLessThan(2)
    }
  })

  it('refuses F2L and VLS recognition', () => {
    for (const id of ['f2l:1', 'vls:wv-01'] as const) {
      const algorithm = builtInAlgorithmOf(id)!
      const caseDefinition = { ...trainingCase(id)!, generatorAlgorithmId: algorithm.id }
      expect(() => generateTrainingSetup({ model, caseDefinition, algorithms: [algorithm], mode: 'recognition' })).toThrow('No verified setup')
    }
  })
})
