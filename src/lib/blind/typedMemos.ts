import type { BlindPiece } from './cube'

export type TypedPieces = Readonly<Partial<Record<BlindPiece, string>>>

/** A memo typed before a solve is still there after it, for this many scrambles. */
const KEPT_SCRAMBLES = 12
const NONE: TypedPieces = {}

// Outside the tool, because its panel goes away with another tool, page or session.
const typed = new Map<string, TypedPieces>()

export const typedMemoFor = (scramble: string | null): TypedPieces => (scramble === null ? NONE : typed.get(scramble) ?? NONE)

export function keepTypedMemo(scramble: string, memo: TypedPieces): void {
  typed.delete(scramble)
  typed.set(scramble, memo)
  if (typed.size > KEPT_SCRAMBLES) typed.delete(typed.keys().next().value!)
}

/** Test-only: a reload does this in the app. */
export const forgetTypedMemosForTests = (): void => typed.clear()
