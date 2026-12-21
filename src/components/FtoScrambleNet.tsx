import { FTO_FACES, FTO_STICKER_SLOTS, type FtoFace, type FtoNet } from '../lib/ftoNet'
import { FTO_NET_HEIGHT, FTO_NET_WIDTH, FTO_STICKER_LAYOUT } from '../lib/ftoNetLayout'

const FACE_FILL: Record<FtoFace, string> = {
  U: 'var(--cube-face-u)',
  F: 'var(--cube-face-f)',
  R: 'var(--cube-face-r)',
  L: 'var(--fto-face-l)',
  B: 'var(--cube-face-b)',
  BR: 'var(--fto-face-br)',
  BL: 'var(--fto-face-bl)',
  D: 'var(--cube-face-d)',
}

interface Props {
  net: FtoNet
  className?: string
}

/** Unfolded FTO: front half on the left, back half on the right. */
export function FtoScrambleNet({ net, className }: Props) {
  return (
    <svg
      className={`scramble-net${className ? ` ${className}` : ''}`}
      viewBox={`0 0 ${FTO_NET_WIDTH} ${FTO_NET_HEIGHT}`}
      width={FTO_NET_WIDTH * 100}
      height={FTO_NET_HEIGHT * 100}
      role="img"
      aria-label="2D net for the current FTO scramble, front half on the left and back half on the right"
      data-testid="scramble-net"
      data-puzzle="fto"
    >
      {FTO_FACES.map((face) => (
        <g key={face} data-face={face}>
          {FTO_STICKER_SLOTS.map((slot, index) =>
            slot.face === face ? (
              <polygon
                key={index}
                data-sticker={net[index]}
                points={FTO_STICKER_LAYOUT[index]!.points}
                fill={FACE_FILL[net[index]!]}
                stroke="var(--cube-net-line)"
                strokeWidth={0.04}
                strokeLinejoin="round"
              />
            ) : null,
          )}
        </g>
      ))}
    </svg>
  )
}
