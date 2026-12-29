/**
 * Writes src/lib/training/catalog/moreAlgorithms.ts. Development only; needs g++.
 *
 *   node scripts/training/generate-algorithms.mjs
 *
 * Every algorithm comes from our own search (find-algorithms.cpp), so no
 * third-party list is copied. The unit tests check each one with the cube model.
 */

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createServer } from 'vite'

const OUTPUT = 'src/lib/training/catalog/moreAlgorithms.ts'
const SETUPS_PER_PAIR = 8
const FACES = ['U', 'R', 'F', 'D', 'L', 'B']
const root = process.cwd()
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'cubelab-algorithms-'))
const vite = await createServer({
  root, configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
})

try {
  const { deriveZbllCases, collCaseOf, deriveCollCases } = await vite.ssrLoadModule('/src/lib/training/catalog/zbllCases.ts')
  const ZBLL_CASES = deriveZbllCases(), COLL_CASES = deriveCollCases()
  const { F2L_CASES } = await vite.ssrLoadModule('/src/lib/training/catalog/f2lCases.ts')
  const { applyAlgorithm, loadCube3Model } = await vite.ssrLoadModule('/src/lib/training/cube3.ts')
  const { invertAlgorithm } = await vite.ssrLoadModule('/src/lib/training/notation.ts')
  const model = await loadCube3Model()

  const moves = FACES.flatMap((face) => ['', '2', "'"].map((turn) => {
    const { CORNERS, EDGES } = model.kpuzzle.algToTransformation(face + turn).transformationData
    return [CORNERS.permutation, CORNERS.orientationDelta, EDGES.permutation, EDGES.orientationDelta].flat().join(' ')
  }))
  fs.writeFileSync(path.join(work, 'moves.txt'), moves.join('\n'))

  // Each raw state the search can reach -> the case and the U turn that brings it to the shown angle.
  const turned = (values, k) => values.map((_, i) => values[(i + k) % 4])
  const renamed = (values, k) => values.map((value) => (value + 4 - k) % 4)
  const digits = (value) => [...value].map(Number)
  const lastLayer = new Map()
  ZBLL_CASES.forEach((item, index) => {
    const [corners, twists, edges] = item.representativeSignature.split('|').map(digits)
    for (let k = 0; k < 4; k += 1) for (let m = 0; m < 4; m += 1) {
      const state = [renamed(turned(corners, k), m), turned(twists, k), renamed(turned(edges, k), m)].flat().join('')
      if (!lastLayer.has(state)) lastLayer.set(state, `${index} ${k}`)
    }
  })
  const pairs = new Map()
  F2L_CASES.forEach((item, index) => {
    const [corner, edge] = item.representativeSignature.split('|')
    for (let k = 0; k < 4; k += 1) {
      const at = (place, slot) => place === 's' ? slot : (Number(place) + 4 - k) % 4
      const state = `${at(corner[0], 4)}${corner[1]}${at(edge[0], 8)}${edge[1]}`
      if (!pairs.has(state)) pairs.set(state, `${index} ${k}`)
    }
  })
  const table = (map) => [...map].map(([state, target]) => `${state} ${target}`).join('\n')
  fs.writeFileSync(path.join(work, 'raw.txt'), table(lastLayer))
  fs.writeFileSync(path.join(work, 'rawf2l.txt'), table(pairs))

  const binary = path.join(work, 'find')
  execFileSync('g++', ['-O2', '-o', binary, path.join(root, 'scripts/training/find-algorithms.cpp')], { stdio: ['ignore', 'ignore', 'inherit'] })
  const find = (...args) => {
    const found = new Map()
    for (const line of execFileSync(binary, [work, ...args], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim().split('\n')) {
      const [index, cost, notation] = line.split('\t')
      if (!found.has(Number(index))) found.set(Number(index), [])
      found.get(Number(index)).push({ cost: Number(cost), notation })
    }
    return found
  }
  const best = find('ll', '1', 'RUF8', 'RUL8', 'RUD8', 'RUFD7', 'RUFL7', 'RULD7', 'RUFB6')
  const zbll = ZBLL_CASES.map((item, index) => [item.id, best.get(index)[0]])
  const coll = COLL_CASES.map((item) => [item.id, zbll.filter(([id]) => collCaseOf(id) === item.id)
    .map(([, found]) => found).sort((a, b) => a.cost - b.cost)[0]])

  const pairSolutions = find('f2l', '1500', 'RUF6', 'RUFL5', 'RUL6')
  const f2l = F2L_CASES.map((item, index) => [item.id, pairSolutions.get(index)[0]])
  // Setups mix the last layer too, so the pair does not stand out on an otherwise solved cube.
  const setups = F2L_CASES.map((item, index) => {
    const seen = new Set()
    const chosen = []
    for (const { notation } of pairSolutions.get(index)) {
      const length = notation.split(' ').length
      if (length < 7 || length > 11) continue
      const { CORNERS, EDGES } = applyAlgorithm(model.solved, invertAlgorithm(notation)).patternData
      const places = [...[0, 1, 2, 3, 4].map((i) => ['c', i]), ...[0, 1, 2, 3, 8].map((i) => ['e', i])]
      const misplaced = Math.min(...[0, 1, 2, 3].map((k) => places.filter(([orbit, i]) => {
        const { pieces, orientation } = orbit === 'c' ? CORNERS : EDGES
        return pieces[i] < 4 && (i > 3 || pieces[i] !== (i + k) % 4 || orientation[i] !== 0)
      }).length))
      const state = JSON.stringify(places.map(([orbit, i]) => {
        const { pieces, orientation } = orbit === 'c' ? CORNERS : EDGES
        return pieces[i] < 4 ? orientation[i] : 'pair'
      }))
      if (misplaced < 6 || seen.has(state)) continue
      seen.add(state)
      chosen.push(notation)
      if (chosen.length === SETUPS_PER_PAIR) break
    }
    if (chosen.length < SETUPS_PER_PAIR) throw new Error(`${item.id} has only ${chosen.length} setups.`)
    return [item.id, chosen]
  })

  const quoted = (value) => JSON.stringify(value)
  const algorithms = (rows) => rows.map(([id, found]) => `  '${id}': ${quoted(found.notation)},`).join('\n')
  fs.writeFileSync(OUTPUT, `/**
 * F2L, COLL and ZBLL algorithms, found by CubeLab's own search. Generated by
 * scripts/training/generate-algorithms.mjs; do not edit by hand.
 *
 * Saved sessions keep a copy of the algorithm they used. A changed algorithm
 * needs a new version in \`trainingAlgorithms.ts\`.
 */

export const F2L_ALGORITHMS: Readonly<Record<string, string>> = {
${algorithms(f2l)}
}

/** Other ways to solve each pair. Undoing one gives the case with a mixed last layer. */
export const F2L_SETUPS: Readonly<Record<string, readonly string[]>> = {
${setups.map(([id, list]) => `  '${id}': [\n${list.map((item) => `    ${quoted(item)},`).join('\n')}\n  ],`).join('\n')}
}

export const COLL_ALGORITHMS: Readonly<Record<string, string>> = {
${algorithms(coll)}
}

export const ZBLL_ALGORITHMS: Readonly<Record<string, string>> = {
${algorithms(zbll)}
}
`)
  const lengths = zbll.map(([, found]) => found.notation.split(' ').length)
  console.log(`Wrote ${OUTPUT}: ${f2l.length} F2L, ${coll.length} COLL, ${zbll.length} ZBLL (longest ${Math.max(...lengths)} moves).`)
} finally {
  await vite.close()
  fs.rmSync(work, { recursive: true, force: true })
}
