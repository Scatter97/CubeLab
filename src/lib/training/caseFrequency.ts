/** How often a last-layer case comes up in random solves, skips included. */
const CHANCES = new Map<string, number>([
  ...['oll:1', 'oll:21', 'oll:55', 'oll:56', 'oll:57'].map((id) => [id, 1 / 108] as const),
  ['oll:20', 1 / 216],
  ...['pll:na', 'pll:nb', 'pll:h'].map((id) => [id, 1 / 72] as const),
  ...['pll:e', 'pll:z'].map((id) => [id, 1 / 36] as const),
])

/** The exact share for an OLL or PLL case. The common shares are 1 in 54 and 1 in 18. */
export function lastLayerChance(caseId: string): number {
  return CHANCES.get(caseId) ?? (caseId.startsWith('oll:') ? 1 / 54 : 1 / 18)
}
