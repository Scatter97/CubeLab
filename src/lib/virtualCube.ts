/** Face turns for the virtual cube. Shift makes a half turn. */
export const VIRTUAL_CUBE_KEYS: Readonly<Record<string, string>> = {
  KeyI: 'R',
  KeyK: "R'",
  KeyD: 'L',
  KeyE: "L'",
  KeyJ: 'U',
  KeyF: "U'",
  KeyS: 'D',
  KeyL: "D'",
  KeyH: 'F',
  KeyG: "F'",
  KeyW: 'B',
  KeyO: "B'",
}

export function virtualCubeMove(code: string, shift: boolean): string | null {
  const move = VIRTUAL_CUBE_KEYS[code]
  if (!move) return null
  if (!shift) return move
  return move.endsWith("'") ? `${move[0]}2'` : `${move}2`
}

export const VIRTUAL_CUBE_HELP =
  'R I/K · L D/E · U J/F · D S/L · F H/G · B W/O. Shift makes a half turn. Drag a face to turn it.'
