// A Comparing numbers problem in a math box: its text as bamboo-math's beads and back, and
// the keys that write a list of numbers and comparisons in one line.

import { defaults, defineKeyHandler, definePlugin, type PluginList, type Transaction } from '@bamboo-math/input'
import { bead, char, fraction, type Bead, type Strand } from '@bamboo-math/strands'
import { mathPieces } from './mathPieces'

const chars = (text: string): Bead[] => [...text].map((value) => bead(char, { value }))
/** Kept between a whole number and what's typed after it, until that's a fraction. */
const GAP = '\u00a0'

/** "1 1/2 < 2" with real fractions. Spaces go, as the box has its own around the signs. */
export function toStrand(text: string): Strand {
  const pieces = mathPieces(text)
  return pieces.flatMap((piece, i) => {
    if (typeof piece !== 'string') return [bead(fraction, {}, { numerator: chars(piece.top), denominator: chars(piece.bottom) })]
    const last = i === pieces.length - 1
    const kept = piece
      .replace(/(\d) +(?=\d)/g, `$1${GAP}`)
      .replace(/ +$/, (space, at: number) => (last && /\d/.test(piece[at - 1] ?? '') ? GAP : ''))
      .replace(/ /g, '')
      .replace(/-/g, '−')
    return chars(kept)
  })
}

/** What's in the box as plain text: "1 1/2<2". */
export function toText(strand: Strand): string {
  let out = ''
  for (const b of strand) {
    if (b.type === 'fraction') {
      const { numerator, denominator } = b.slots as { numerator: Strand; denominator: Strand }
      out += `${/\d$/.test(out) ? ' ' : ''}${toText(numerator)}/${toText(denominator)}`
    } else {
      const value = String((b.properties as { value?: unknown }).value ?? '')
      // A digit straight after a fraction isn't part of its denominator.
      if (/\d/.test(value) && out.includes('/') && strand[strand.indexOf(b) - 1]?.type === 'fraction') out += ' '
      out += value === GAP ? ' ' : value === '−' ? '-' : value
    }
  }
  return out
}

/** Leaves a fraction for the line it's in, so a comma or sign after 1/2 doesn't go under its bar. */
const next = defineKeyHandler({
  keys: [',', ';', '<', '>', '=', ' '],
  handle(press, tx) {
    const { path } = tx.state.selection.head
    const outer = path[0]
    if (outer) tx.select({ path: [], gap: outer.bead + 1 })
    if (press.key !== ' ') return tx.insert(chars(press.key), { mergeTyping: true })
    // A space after a whole number starts its fraction: 1 1/2.
    const { range } = tx
    if (outer || range.kind !== 'strand' || range.start !== range.end) return
    const before = tx.state.root[range.start - 1]
    if (before?.type === 'char' && /\d/.test(String((before.properties as { value?: unknown }).value))) {
      tx.insert(chars(GAP), { mergeTyping: true })
    }
  },
})

const PLAIN = 'text/plain'

/** Pasted text comes in as it would be typed, with its fractions, and is copied the same way. */
const paste = defineKeyHandler({
  keys: 'Mod+v',
  handle(press, tx) {
    const text = press.clipboard?.[PLAIN]
    if (!text?.trim()) return
    const { path } = tx.state.selection.head
    const outer = path[0]
    // Digits go into the fraction the caret is in; anything more goes after it.
    if (outer && !/^\s*\d+\s*$/.test(text)) tx.select({ path: [], gap: outer.bead + 1 })
    tx.insert(toStrand(text.trim()))
  },
})

const copy = defineKeyHandler({
  keys: ['Mod+c', 'Mod+x'],
  handle(press, tx) {
    const { range } = tx
    if (!press.clipboard || range.kind !== 'strand' || range.start === range.end || range.path.length) return
    tx.setClipboard({ [PLAIN]: toText(tx.state.root.slice(range.start, range.end)) })
    if (press.key.toLowerCase() === 'x') tx.delete()
  },
})

const comparisons = definePlugin('comparisons', () => ({ keyHandlers: [next, paste, copy] }))

/** Digits just before the caret go over the bar: "1 1/" is 1 and 1 over something. */
const digitsBefore = (strand: Strand, gap: number) => {
  let start = gap
  while (start > 0) {
    const b = strand[start - 1]
    if (b.type !== 'char' || !/\d/.test(String((b.properties as { value?: unknown }).value))) break
    start -= 1
  }
  return start
}

/** What "/" does in a number: the digits before it go over a bar, or from the top of a fraction it goes on to the bottom. */
export function overBar(tx: Transaction) {
  const { range } = tx
  const outer = tx.state.selection.head.path[0]
  if (outer || range.kind !== 'strand') {
    return tx.select(outer?.slot === 'numerator' ? { path: [{ ...outer, slot: 'denominator' }], gap: 0 } : tx.state.selection)
  }
  const start = range.start === range.end ? digitsBefore(tx.state.root, range.start) : range.start
  const empty = start === range.end
  tx.wrap({ ...range, start }, bead(fraction), 'numerator', empty ? 'numerator' : 'denominator')
}

const bar = defineKeyHandler({ keys: ['/', '÷'], handle: (_, tx) => overBar(tx) })

/** In a number, no other characters than a number's. */
const others = defineKeyHandler({
  handle(press, tx) {
    if (press.key.length > 1 || press.ctrl || press.meta || press.alt || /[\d.\-−/÷ ]/.test(press.key)) return
    // Handled, with nothing changed.
    tx.select(tx.state.selection)
  },
})

const oneNumber = definePlugin('one-number', () => ({ keyHandlers: [bar, others] }))

/** Numbers, signs and fractions: none of the rest of math. */
export const mathPlugins: PluginList = [
  defaults({
    fractions: { numeratorRule: digitsBefore },
    scripts: false,
    radicals: false,
    sums: false,
    integrals: false,
    limits: false,
    matrices: false,
    systems: false,
    piecewiseFunctions: false,
    greek: false,
    symbols: false,
    uprightNames: false,
    names: false,
    parameters: false,
    caretMatches: false,
  }),
  // Last, as the last plugin listed has the first go at a key.
  comparisons(),
]

/** One number: digits, a point, a minus sign and a fraction. */
export const numberPlugins: PluginList = [...mathPlugins, oneNumber()]
