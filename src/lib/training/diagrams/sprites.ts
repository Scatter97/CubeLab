/** Where the diagram of an F2L, VLS, COLL, ZBLL or 1LLL case is. OLL and PLL cases have a file each. */

import type { TrainingCaseDefinition } from '../catalog/types'

type DiagramCase = Pick<TrainingCaseDefinition, 'id' | 'setId' | 'groupId'>

/** One file per set. ZBLL and 1LLL are large, so they have one for each family. */
export const diagramFile = ({ setId, groupId }: DiagramCase) =>
  setId === 'zbll' ? `zbll-${groupId.toLowerCase()}.svg`
    : setId === '1lll' ? `1lll-${groupId.toLowerCase().replaceAll(' ', '-')}.svg`
      : `${setId}.svg`

export const diagramSymbol = ({ id }: DiagramCase) => id.replace(':', '-')
