/** Where the diagram of an F2L, VLS, COLL or ZBLL case is. OLL and PLL cases have a file each. */

import type { TrainingCaseDefinition } from '../catalog/types'

type DiagramCase = Pick<TrainingCaseDefinition, 'id' | 'setId' | 'groupId'>

/** One file per set. ZBLL is large, so it has one for each family. */
export const diagramFile = ({ setId, groupId }: DiagramCase) =>
  setId === 'zbll' ? `zbll-${groupId.toLowerCase()}.svg` : `${setId}.svg`

export const diagramSymbol = ({ id }: DiagramCase) => id.replace(':', '-')
