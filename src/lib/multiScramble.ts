/** Cubes in one generated 3×3 MBLD scramble, matching csTimer's default. */
export const MULTI_BLIND_CUBES = 5

/** Numbers one scramble per line, the way csTimer writes multi-cube scrambles. */
export function joinMultiScramble(scrambles: readonly string[]): string {
  return scrambles.map((scramble, index) => `${index + 1}) ${scramble}`).join('\n')
}

/**
 * Splits a numbered scramble back into its cubes. Pasted text may have lost its
 * line breaks and csTimer exports may hold a literal `\n`, so the numbers are
 * the separator. Text without numbers is one cube.
 */
export function splitMultiScramble(text: string): string[] {
  // A positive second coordinate in Square-1, e.g. (0, 3), also
  // ends in a number and a closing parenthesis. Only split relay headers.
  const separator = text.includes(' · ')
    ? /(?:^|\s)\d+\)\s*(?=\S+(?: OH)? · )/
    : /(?:^|\s)\d+\)\s*/
  const cubes = text
    .replaceAll('\\n', '\n')
    .split(separator)
    .map((cube) => cube.trim())
    .filter(Boolean)
  return cubes.length > 0 ? cubes : [text.trim()]
}
