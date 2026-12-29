import { cubeFaceFill } from '../../lib/cubeColors'
import { crossFaces } from '../../lib/training/catalog/crossCases'
import { trainingCase } from '../../lib/training/catalog/trainingCases'
import { diagramFile, diagramSymbol } from '../../lib/training/diagrams/sprites'

// URL imports keep the approved SVG bytes. Only the cross is drawn at runtime, in the person's own cube colors.
const assets = import.meta.glob('../../assets/training/diagrams/**/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const sprites = import.meta.glob('../../assets/training/sprites/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

const stickers = (places: readonly (readonly [number, number])[]) => places.map(([x, y]) => `M${x} ${y}h28v28h-28z`).join('')
const CROSS_STICKERS = stickers([[50, 20], [20, 50], [50, 50], [80, 50], [50, 80]])
const CORNER_STICKERS = stickers([[20, 20], [80, 20], [20, 80], [80, 80]])

/** A stripe for each color, seen through the five stickers of the cross. */
function CrossPicture({ caseId }: { caseId: string }) {
  const faces = crossFaces([caseId])
  const width = 92 / faces.length
  return <>
    {faces.map((face, i) => <rect key={face} x={18 + i * width} y="18" width={width} height="92" fill={cubeFaceFill(face)} />)}
    <path fill="#111418" fillRule="evenodd" d={`M18 18h92v92h-92z${CROSS_STICKERS}`} />
    <path fill="#C3CBD3" d={CORNER_STICKERS} />
  </>
}

export function CaseDiagram({ caseId, size = 64, decorative = false }: { caseId: string; size?: number; decorative?: boolean }) {
  const definition = trainingCase(caseId)
  if (!definition) return null
  const label = decorative ? '' : `${definition.name} case diagram`
  const src = definition.diagramAsset ? assets[`../../assets/${definition.diagramAsset}`] : undefined
  if (src) return <img src={src} width={size} height={size} alt={label} className="training-diagram" />
  const cross = definition.setId === 'cross'
  const sprite = sprites[`../../assets/training/sprites/${diagramFile(definition)}`]
  return cross || sprite ? (
    <svg width={size} height={size} viewBox="0 0 128 128" className="training-diagram"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}>
      {cross ? <CrossPicture caseId={caseId} /> : <use href={`${sprite}#${diagramSymbol(definition)}`} />}
    </svg>
  ) : null
}
