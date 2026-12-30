/**
 * Draws the F2L, VLS, COLL, ZBLL and 1LLL case diagrams. Development only.
 *
 *   node scripts/training/generate-sprites.mjs           write the files
 *   node scripts/training/generate-sprites.mjs --check   fail if they differ
 *
 * Each file holds a whole set or one ZBLL or 1LLL family and the page
 * shows one <symbol> of it. The colors are those of a standard cube held with yellow
 * on top and green in front. The side stickers are larger than in the PLL diagrams
 * because they tell the cases apart. COLL leaves the edge sides gray because they can
 * be anything. F2L shows the top, front and right faces with the last layer gray.
 * VLS uses the same three faces with the last layer colored, because that is the case.
 */

import fs from 'node:fs'
import path from 'node:path'
import { createServer } from 'vite'

const OUTPUT = 'src/assets/training/sprites'
const COLORS = { U: '#FFF200', D: '#F7F9FB', F: '#00C853', B: '#2962FF', R: '#FF8A00', L: '#FF3030' }
const NEUTRAL = '#C3CBD3'
const GRID = '#111418'

const check = process.argv.includes('--check')
const root = process.cwd()
const vite = await createServer({
  root, configFile: false, appType: 'custom', logLevel: 'error',
  server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
})

/** One path per color, in a fixed order, so a case takes a few hundred bytes. */
function paths(stickers) {
  const byColor = new Map()
  for (const { color, d } of stickers) byColor.set(color, (byColor.get(color) ?? '') + d)
  return [NEUTRAL, ...Object.values(COLORS)].filter((color) => byColor.has(color))
    .map((color) => `<path fill="${color}" d="${byColor.get(color)}"/>`).join('')
}
const box = (x, y, width, height) => `M${x} ${y}h${width}v${height}h-${width}z`

/** The U face from above, with the side stickers around it. */
function lastLayer(facelets, graySides) {
  const frame = `<path fill="${GRID}" d="${box(23, 8, 82, 112)}${box(8, 23, 112, 82)}"/>`
  return frame + paths(facelets.filter(({ position }) => position[1] === 1).map(({ position: [x, , z], normal, color, piece }) => {
    const across = 26 + 26 * (x + 1), down = 26 + 26 * (z + 1)
    const d = normal[1] === 1 ? box(across, down, 24, 24)
      : normal[2] !== 0 ? box(across, normal[2] < 0 ? 11 : 105, 24, 12)
        : box(normal[0] < 0 ? 11 : 105, down, 12, 24)
    return { d, color: graySides && normal[1] !== 1 && piece.length === 2 ? NEUTRAL : COLORS[color] }
  }))
}

const CUBE = { x: 64, y: 64, size: 60 }
const round = (value) => Number(value.toFixed(1))
/** The front-right-top corner is nearest; `left`, `back` and `down` count stickers from it. */
function point(left, back, down) {
  const step = CUBE.size / 3
  const across = step * Math.cos(Math.PI / 6)
  return `${round(CUBE.x + (back - left) * across)} ${round(CUBE.y - (back + left) * step / 2 + down * step)}`
}
const shape = (points) => `M${points.map((at) => point(...at)).join('L')}z`

function firstTwoLayers(facelets, grayLastLayer = true) {
  const outline = `<path fill="${GRID}" stroke="${GRID}" stroke-width="3" stroke-linejoin="round" d="${shape([[3, 0, 3], [3, 0, 0], [3, 3, 0], [0, 3, 0], [0, 3, 3], [0, 0, 3]])}"/>`
  const gap = 0.05
  return outline + paths(facelets.filter(({ normal }) => normal[0] === 1 || normal[1] === 1 || normal[2] === 1)
    .map(({ position: [x, y, z], normal, color, piece }) => {
      const left = 1 - x, back = 1 - z, down = 1 - y
      const square = (a, b, at) => shape([[a + gap, b + gap], [a + 1 - gap, b + gap], [a + 1 - gap, b + 1 - gap], [a + gap, b + 1 - gap]].map(([i, j]) => at(i, j)))
      const d = normal[1] === 1 ? square(left, back, (i, j) => [i, j, 0])
        : normal[2] === 1 ? square(left, down, (i, j) => [i, 0, j])
          : square(back, down, (i, j) => [0, i, j])
      const lastLayerPiece = piece.startsWith('U') && !piece.includes('center')
      return { d, color: grayLastLayer && lastLayerPiece ? NEUTRAL : COLORS[color] }
    }))
}

try {
  const { trainingCasesOf } = await vite.ssrLoadModule('/src/lib/training/catalog/trainingCases.ts')
  const { diagramFile, diagramSymbol } = await vite.ssrLoadModule('/src/lib/training/diagrams/sprites.ts')
  const { buildCaseRepresentativeState } = await vite.ssrLoadModule('/src/lib/training/caseState.ts')
  const { cubeFacelets } = await vite.ssrLoadModule('/src/lib/training/diagrams/facelets.ts')
  const { loadCube3Model } = await vite.ssrLoadModule('/src/lib/training/cube3.ts')
  const model = await loadCube3Model()

  const files = new Map()
  for (const setId of ['f2l', 'vls', 'coll', 'zbll', '1lll']) for (const definition of trainingCasesOf(setId)) {
    const facelets = cubeFacelets(buildCaseRepresentativeState(model, definition))
    const drawing = setId === 'f2l' || setId === 'vls' ? firstTwoLayers(facelets, setId === 'f2l') : lastLayer(facelets, setId === 'coll')
    const file = diagramFile(definition)
    files.set(file, [...files.get(file) ?? [], `<symbol id="${diagramSymbol(definition)}" viewBox="0 0 128 128">${drawing}</symbol>`])
  }
  const differing = []
  fs.mkdirSync(path.join(root, OUTPUT), { recursive: true })
  for (const [file, symbols] of files) {
    const target = path.join(root, OUTPUT, file)
    const content = `<svg xmlns="http://www.w3.org/2000/svg">\n${symbols.join('\n')}\n</svg>\n`
    if (!check) fs.writeFileSync(target, content)
    else if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content) differing.push(file)
  }
  if (differing.length) {
    console.error(`Different from the generated drawing: ${differing.join(', ')}`)
    process.exitCode = 1
  } else console.log(`${check ? 'Checked' : 'Wrote'} ${files.size} files in ${OUTPUT}.`)
} finally {
  await vite.close()
}
