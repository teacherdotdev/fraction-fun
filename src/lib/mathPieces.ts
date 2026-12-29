import { plainMath } from './compare'

/** A line of math in pieces: its fractions, and the text between them. */
export type MathPiece = string | { top: string; bottom: string }

export function mathPieces(text: string): MathPiece[] {
  return plainMath(text)
    .split(/(\d+\/\d*|(?<!\d)\/\d+)/)
    .map((piece, i) => {
      if (i % 2 === 0) return piece
      // One half may still be missing: "3/".
      const [top, bottom] = piece.split('/')
      return { top, bottom }
    })
    .filter(Boolean)
}
