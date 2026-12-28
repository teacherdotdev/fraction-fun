import { plainMath } from './compare'

/** A line of math in pieces: its fractions, and the text between them. */
export type MathPiece = string | { top: string; bottom: string }

export function mathPieces(text: string): MathPiece[] {
  return plainMath(text)
    .split(/(\d+\/\d+)/)
    .filter(Boolean)
    .map((piece) => {
      const [, top, bottom] = /^(\d+)\/(\d+)$/.exec(piece) ?? []
      return top ? { top, bottom } : piece
    })
}
