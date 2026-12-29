import { trainingCase } from '../../lib/training/catalog/trainingCases'
import { diagramFile, diagramSymbol } from '../../lib/training/diagrams/sprites'

// URL imports keep the approved SVG bytes. Nothing is drawn at runtime.
const assets = import.meta.glob('../../assets/training/diagrams/**/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const sprites = import.meta.glob('../../assets/training/sprites/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

export function CaseDiagram({ caseId, size = 64, decorative = false }: { caseId: string; size?: number; decorative?: boolean }) {
  const definition = trainingCase(caseId)
  if (!definition) return null
  const label = decorative ? '' : `${definition.name} case diagram`
  const src = definition.diagramAsset ? assets[`../../assets/${definition.diagramAsset}`] : undefined
  if (src) return <img src={src} width={size} height={size} alt={label} className="training-diagram" />
  const sprite = sprites[`../../assets/training/sprites/${diagramFile(definition)}`]
  return sprite ? (
    <svg width={size} height={size} viewBox="0 0 128 128" className="training-diagram"
      {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': label })}>
      <use href={`${sprite}#${diagramSymbol(definition)}`} />
    </svg>
  ) : null
}
