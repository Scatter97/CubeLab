/**
 * Scramble text whose Megaminx moves never split across lines. Chromium can
 * break `D--` between its hyphens, and Firefox `D++` between its plus signs.
 */
export function ScrambleMoves({ text }: { text: string }) {
  // Splitting on a captured group puts the Megaminx moves at odd indexes.
  return text.split(/(\S*(?:--|\+\+)\S*)/).map((part, index) =>
    index % 2 ? <span key={index} className="scramble-move">{part}</span> : part)
}
