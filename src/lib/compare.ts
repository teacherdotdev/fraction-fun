// Comparing numbers: a problem is 1 to 4 numbers, as the teacher wrote them (fractions,
// mixed numbers, whole numbers and decimals up to thousandths, all from −10 to 10).
// Each time a student opens it, random pairs that cover every number are compared. Each number is built on bars over one shared number
// line, plotted with a dot, named, and then compared with others using <, = or >.

export const MIN_VALUE = -10
export const MAX_VALUE = 10
export const MAX_DENOMINATOR = 12
export const MAX_PLACES = 3
export const MAX_NUMBERS = 4

export type Form = 'fraction' | 'mixed' | 'whole' | 'decimal'

/**
 * A number as it's written. `whole`, `numerator` and `denominator` are its size without
 * the sign: −1 3/4 is negative, 1 whole, 3/4. A decimal keeps its digits as a fraction
 * over 10, 100 or 1000 (2.35 is 2 and 35/100, `places` 2); a whole number is n/1.
 */
export type Num = {
  form: Form
  negative: boolean
  whole: number
  numerator: number
  denominator: number
  /** A decimal's places (1 to 3); 0 for any other form. */
  places: number
}

/**
 * A problem row as typed in the editor (one comma-separated list) or carried in a link: its
 * numbers as written, and the pairs it asks about, if its settings chose them. Without
 * them the student gets random pairs that cover every number.
 */
export type CompareRow = { numbers: string[]; pairs?: [number, number][] }

/** A problem that makes sense: its numbers, and the pairs it compares (none when Compare numbers is off). */
export type Comparing = { numbers: Num[]; pairs: [number, number][] }

// ——— reading and writing ———

/** "2/3", "−1 1/2", "0.25", "3". A leading minus (or the − sign) makes it negative. */
export function parseNumber(text: string): Num | null {
  const t = text.trim().replace(/[−–]/g, '-').replace(/\s+/g, ' ')
  const m = /^(-)?\s*(.*)$/.exec(t)!
  const negative = !!m[1]
  const body = m[2]
  let match: RegExpExecArray | null
  if ((match = /^(\d+)$/.exec(body))) {
    return { form: 'whole', negative, whole: Number(match[1]), numerator: 0, denominator: 1, places: 0 }
  }
  if ((match = /^(\d+)\/(\d+)$/.exec(body))) {
    return { form: 'fraction', negative, whole: 0, numerator: Number(match[1]), denominator: Number(match[2]), places: 0 }
  }
  if ((match = /^(\d+) (\d+)\/(\d+)$/.exec(body))) {
    return {
      form: 'mixed',
      negative,
      whole: Number(match[1]),
      numerator: Number(match[2]),
      denominator: Number(match[3]),
      places: 0,
    }
  }
  if ((match = /^(\d*)\.(\d+)$/.exec(body))) {
    const places = match[2].length
    return {
      form: 'decimal',
      negative,
      whole: Number(match[1] || '0'),
      numerator: Number(match[2]),
      denominator: 10 ** places,
      places,
    }
  }
  return null
}

/** How the number is written: "−1 1/2" with a true minus sign, "0.25", "3". */
export function formatNumber(n: Num): string {
  const sign = n.negative && !isZero(n) ? '−' : ''
  switch (n.form) {
    case 'whole':
      return `${sign}${n.whole}`
    case 'fraction':
      return `${sign}${n.numerator}/${n.denominator}`
    case 'mixed':
      return `${sign}${n.whole} ${n.numerator}/${n.denominator}`
    case 'decimal':
      return `${sign}${n.whole}.${String(n.numerator).padStart(n.places, '0')}`
  }
}

/** The same, with a plain hyphen for the minus: what the editor and a link keep. */
export const plainNumber = (n: Num) => formatNumber(n).replace('−', '-')

const isZero = (n: Num) => n.whole === 0 && n.numerator === 0

/** The number as a fraction: −1 1/2 → −3/2. Exact, so comparing never rounds. */
export function asFraction(n: Num): { numerator: number; denominator: number } {
  const size = n.whole * n.denominator + n.numerator
  return { numerator: n.negative ? -size : size, denominator: n.denominator }
}

export const valueOf = (n: Num) => asFraction(n).numerator / asFraction(n).denominator

/** −1, 0 or 1 as `a` is less than, equal to or more than `b`, worked out exactly. */
export function compareNums(a: Num, b: Num): -1 | 0 | 1 {
  const x = asFraction(a)
  const y = asFraction(b)
  const diff = x.numerator * y.denominator - y.numerator * x.denominator
  return diff < 0 ? -1 : diff > 0 ? 1 : 0
}

export type Sign = '<' | '=' | '>'

export const signFor = (a: Num, b: Num): Sign => ({ '-1': '<', '0': '=', '1': '>' } as const)[compareNums(a, b)]

/** True when the two are written the same way: the Name step's exact form. */
export const sameWritten = (a: Num, b: Num) => formatNumber(a) === formatNumber(b)

// ——— what makes a number ———

export type NumberIssue = { message: string; suggestion?: string }

const EXAMPLES = 'like 2/3, 1 1/2, 3, 0.25 or −3/4'

/** Why a number can't be used, or null when it can. */
export function numberIssue(text: string): NumberIssue | null {
  if (!text.trim()) return { message: `Type a number, ${EXAMPLES}.` }
  const n = parseNumber(text)
  if (!n) return { message: `“${text.trim()}” isn’t a number we can show. Write it ${EXAMPLES}.` }
  if (n.form === 'decimal') {
    if (n.places > MAX_PLACES) return { message: `Decimals go up to thousandths: at most ${MAX_PLACES} places.` }
    if (n.numerator % 10 === 0) {
      const tidy = parseNumber(text.trim().replace(/0+$/, '').replace(/\.$/, ''))
      return { message: 'Leave off the zeros at the end of a decimal.', suggestion: tidy ? plainNumber(tidy) : undefined }
    }
  }
  if (n.form === 'fraction' || n.form === 'mixed') {
    const { numerator, denominator, whole } = n
    if (denominator < 2 || denominator > MAX_DENOMINATOR) {
      return { message: `The denominator must be from 2 to ${MAX_DENOMINATOR}, so a whole has at most ${MAX_DENOMINATOR} strips.` }
    }
    if (numerator < 1) return { message: 'The numerator must be 1 or more.' }
    if (numerator >= denominator) {
      if (n.form === 'mixed') {
        return { message: `In a mixed number the fraction is less than one: ${numerator}/${denominator} isn’t.` }
      }
      const extra = Math.floor(numerator / denominator)
      const left = numerator % denominator
      const fixed: Num = left
        ? { ...n, form: 'mixed', whole: whole + extra, numerator: left }
        : { ...n, form: 'whole', whole: extra, numerator: 0, denominator: 1 }
      return { message: `${numerator}/${denominator} is a whole or more: write it as a mixed or whole number.`, suggestion: plainNumber(fixed) }
    }
  }
  if (isZero(n)) return { message: 'Use a number that isn’t 0: 0 is already on the line.' }
  if (n.form === 'mixed' && n.whole === 0) return { message: 'Write a fraction under 1 without the 0 in front.' }
  const v = valueOf(n)
  if (v < MIN_VALUE || v > MAX_VALUE) return { message: 'Numbers go from −10 to 10.' }
  return null
}

/** Why a row can't be used. Empty exactly when it parses to a valid problem. */
export function compareIssues(row: CompareRow, compare: boolean): { index: number | null; message: string; suggestion?: string }[] {
  const out: { index: number | null; message: string; suggestion?: string }[] = []
  rowNumbers(row).forEach((text, index) => {
    const issue = numberIssue(text)
    if (issue) out.push({ index, ...issue })
  })
  if (out.length) return out
  const nums = rowNumbers(row).map((t) => parseNumber(t)!)
  const min = compare ? 2 : 1
  if (nums.length < min) out.push({ index: null, message: compare ? 'Compare at least 2 numbers.' : 'Give at least one number.' })
  if (nums.length > MAX_NUMBERS) out.push({ index: null, message: `A problem has at most ${MAX_NUMBERS} numbers.` })
  nums.forEach((n, i) => {
    if (nums.slice(0, i).some((m) => sameWritten(m, n))) out.push({ index: i, message: `${formatNumber(n)} is in this problem already.` })
  })
  return out
}

/** A row's numbers without blanks or padding: "1/2, 1.17,, 0.2" is three numbers. */
export const rowNumbers = (row: CompareRow) => row.numbers.map((t) => t.trim()).filter((t) => t !== '')

/** A comma-separated list as a row's numbers: "1/2, 1.17, 0.2". */
export const splitNumbers = (text: string) => rowNumbers({ numbers: text.split(',') })

/**
 * The fewest pairs that compare every number at least once, chosen at random: 2 numbers
 * make 1 pair, 3 make 2 pairs sharing a number, 4 make 2 pairs with no number in common.
 * Each pair is [earlier, later] as the numbers are written, in order of the earlier one.
 */
export function coveringPairs(count: number, random: () => number = Math.random): [number, number][] {
  if (count < 2) return []
  const order = Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  const picked: [number, number][] = []
  for (let i = 0; i + 1 < count; i += 2) picked.push([order[i], order[i + 1]])
  // An odd one out is compared with one of the others.
  if (count % 2) picked.push([order[count - 1], order[Math.floor(random() * (count - 1))]])
  return picked
    .map(([a, b]) => (a < b ? [a, b] : [b, a]) as [number, number])
    .sort((p, q) => p[0] - q[0] || p[1] - q[1])
}

/** The pairs a row asks about, or null when it has none that fit its numbers. */
export function rowPairs(row: CompareRow): [number, number][] | null {
  const count = rowNumbers(row).length
  const pairs = (row.pairs ?? []).filter(([a, b]) => a >= 0 && a < b && b < count)
  return pairs.length ? pairs : null
}

export function parseCompareRow(row: CompareRow, compare: boolean, random: () => number = Math.random): Comparing | null {
  if (compareIssues(row, compare).length) return null
  const numbers = rowNumbers(row).map((t) => parseNumber(t)!)
  if (!compare) return { numbers, pairs: [] }
  return { numbers, pairs: rowPairs(row) ?? coveringPairs(numbers.length, random) }
}

/** The numbers in order as an answer key: "0.2 < 1/2 < 1.17", or "0.5 = 1/2 < 0.95". */
export function orderText(numbers: Num[]): string {
  const sorted = [...numbers].sort(compareNums)
  return sorted.map((n, i) => (i ? `${signFor(sorted[i - 1], n)} ${formatNumber(n)}` : formatNumber(n))).join(' ')
}

// ——— the number line ———

/**
 * The line's ends: always showing 0, from the whole just below the smallest number to
 * the whole just above the largest (3 runs to 4, 2/3 to 1), but never past −10 or 10.
 */
export function lineRange(numbers: Num[]): { from: number; to: number } {
  const values = numbers.map(valueOf)
  const lo = Math.min(0, ...values.map((v) => Math.ceil(v) - 1))
  const hi = Math.max(0, ...values.map((v) => Math.floor(v) + 1))
  return { from: Math.max(MIN_VALUE, lo), to: Math.min(MAX_VALUE, hi) }
}

// ——— building a number on bars ———

/**
 * A number as the student builds it. `bars` are the wholes laid out from 0 (leftward
 * for a negative number), each cut into that many strips; `shade` is how many strips
 * are shaded, counted outward from 0 across the bars. For a decimal's hundredths and
 * thousandths, `subs` cuts the strip just past the shading again, and the next sub's
 * strip just past its own shading. `other` are wholes put on the wrong side of 0 for
 * this number, outward from 0 too: only while adding wholes, as none can be there to go on.
 */
export type Build = {
  bars: number[]
  other?: number[]
  shade: number
  subs: { denominator: number; shade: number }[]
}

/**
 * How a number's build starts: one whole, right of 0, so most fractions only need cutting.
 * For a negative number that's the wrong side, for the student to notice.
 */
export const startBuild = (n?: Num): Build =>
  n?.negative ? { bars: [], other: [1], shade: 0, subs: [] } : { bars: [1], shade: 0, subs: [] }

/** How many bars a number takes: one per whole, and one for its fraction or decimal part. */
export const barCount = (n: Num) => n.whole + (n.numerator > 0 ? 1 : 0)

/** What the last bar is cut into: the fraction's denominator, tenths for a decimal, 1 for a whole number. */
export const cutFor = (n: Num) => (n.form === 'decimal' ? 10 : n.numerator ? n.denominator : 1)

/** The number's digits after the point: 2.305 → [3, 0, 5]. */
export const digits = (n: Num) =>
  n.form === 'decimal' ? String(n.numerator).padStart(n.places, '0').split('').map(Number) : []

/** How many strips the Shade step shades, counted outward across bars cut as `bars` are. */
export function stripsToShade(n: Num, bars: number[]): number {
  const before = bars.slice(0, n.whole).reduce((s, d) => s + d, 0)
  if (!n.numerator) return before
  const last = n.form === 'decimal' ? digits(n)[0] : n.numerator
  return before + last
}

/** Strip `flat`, counted outward across the bars, as [bar, strip in that bar]; null past the end. */
export function stripAt(bars: number[], flat: number): [number, number] | null {
  let left = flat
  for (let b = 0; b < bars.length; b++) {
    if (left < bars[b]) return [b, left]
    left -= bars[b]
  }
  return null
}

export const stripCount = (bars: number[]) => bars.reduce((s, d) => s + d, 0)

/** How far the shading reaches from 0, as a distance (not signed): where the dot sits. */
export function reach(build: Build): number {
  const at = stripAt(build.bars, build.shade)
  let far = at ? at[0] + at[1] / build.bars[at[0]] : build.bars.length
  let size = at ? 1 / build.bars[at[0]] : 0
  for (const sub of build.subs) {
    if (!size) break
    size /= sub.denominator
    far += sub.shade * size
  }
  return far
}

/** The span a sub cuts: the strip just past the shading, or just past the last sub's shading. */
export function subSpan(build: Build, level: number): { from: number; size: number } | null {
  const at = stripAt(build.bars, build.shade)
  if (!at) return null
  let from = at[0] + at[1] / build.bars[at[0]]
  let size = 1 / build.bars[at[0]]
  for (let i = 0; i < level; i++) {
    const sub = build.subs[i]
    if (!sub) return null
    size /= sub.denominator
    from += sub.shade * size
  }
  return { from, size }
}

// ——— checks ———

/** Why the bars aren't right yet, or null when they are. */
export function barsWrong(n: Num, bars: number[], other: number[] = []): 'side' | 'count' | 'fraction' | 'wholes' | null {
  if (other.length) return 'side'
  if (bars.length !== barCount(n)) return 'count'
  const cut = cutFor(n)
  const wholes = n.numerator ? bars.slice(0, -1) : bars
  if (n.numerator && bars[bars.length - 1] !== cut) return 'fraction'
  // Whole bars may stay uncut, or be cut like the last; a whole number's stay whole.
  if (wholes.some((d) => d !== 1 && (n.form === 'whole' || d !== cut))) return 'wholes'
  return null
}

export const shadeRight = (n: Num, build: Build) => build.shade === stripsToShade(n, build.bars)

/** Hundredths cut (level 0) and Thousandths cut (level 1): the strip is cut into ten. */
export const subCutRight = (build: Build, level: number) => build.subs[level]?.denominator === 10

/** Hundredths shade and Thousandths shade: as many as the decimal's digit. */
export const subShadeRight = (n: Num, build: Build, level: number) =>
  subCutRight(build, level) && build.subs[level].shade === digits(n)[level + 1]

/** The decimal steps a number needs: 2 for hundredths, 4 with thousandths too. */
export const extraDecimalLevels = (n: Num) => Math.max(0, n.places - 1)

/** The words a student sees for strips: "thirds", "a third", "tenths"; "wholes" for 1. */
export const FRACTION_WORDS: Record<number, [string, string]> = {
  1: ['whole', 'wholes'],
  2: ['half', 'halves'],
  3: ['third', 'thirds'],
  4: ['fourth', 'fourths'],
  5: ['fifth', 'fifths'],
  6: ['sixth', 'sixths'],
  7: ['seventh', 'sevenths'],
  8: ['eighth', 'eighths'],
  9: ['ninth', 'ninths'],
  10: ['tenth', 'tenths'],
  11: ['eleventh', 'elevenths'],
  12: ['twelfth', 'twelfths'],
}

export const stripWord = (d: number, count = 2) => FRACTION_WORDS[d]?.[count === 1 ? 0 : 1] ?? `${d}ths`

/** A sub's strips: hundredths at level 0, thousandths at level 1. */
export const subWord = (level: number, count = 2) =>
  level === 0 ? (count === 1 ? 'hundredth' : 'hundredths') : count === 1 ? 'thousandth' : 'thousandths'

/** The name the student types, read back: what's in the boxes for the number's form. */
export function readName(form: Form, boxes: { whole: string; numerator: string; denominator: string; single: string }): Num | null {
  const clean = (s: string) => s.trim().replace(/[−–]/g, '-')
  if (form === 'fraction') {
    const top = clean(boxes.numerator)
    const bottom = clean(boxes.denominator)
    const minus = top.startsWith('-') || bottom.startsWith('-')
    return parseNumber(`${minus ? '-' : ''}${top.replace('-', '')}/${bottom.replace('-', '')}`)
  }
  if (form === 'mixed') {
    const w = clean(boxes.whole)
    const minus = w.startsWith('-')
    return parseNumber(`${minus ? '-' : ''}${w.replace('-', '')} ${clean(boxes.numerator)}/${clean(boxes.denominator)}`)
  }
  return parseNumber(clean(boxes.single))
}

/** "a comparison written out": 1/4 < 2/3. */
export const comparisonText = (a: Num, b: Num) => `${formatNumber(a)} ${signFor(a, b)} ${formatNumber(b)}`

// ——— typing a name into the boxes ———

export type NameField = 'whole' | 'numerator' | 'denominator'

const onlyDigits = (s: string) => s.replace(/\D/g, '')
/** Digits, after a minus sign if it leads. */
const signedDigits = (s: string) => (s.trim().startsWith('-') ? '-' : '') + onlyDigits(s)

/**
 * What typing (or pasting) into one of a Name's boxes does. Boxes keep only digits, with a
 * leading minus where a negative goes (a fraction's top box, a mixed number's whole box).
 * A "/" (or "÷") in the top box carries on into the bottom box; a space or "/" in the whole
 * box carries on into the top box, so "1 1/2" typed straight through lands in all three.
 * `focus` is the box the typing ends in.
 */
export function typeName(form: Form, field: NameField, value: string): { set: Partial<Record<NameField, string>>; focus: NameField } {
  const text = value.replace(/[−–]/g, '-').replace(/÷/g, '/')
  if (field === 'whole') {
    const split = text.match(/^\s*([^\s/]*)[\s/]+(.*)$/)
    if (!split) return { set: { whole: signedDigits(text) }, focus: 'whole' }
    const rest = split[2] ? typeName(form, 'numerator', split[2]) : { set: {}, focus: 'numerator' as NameField }
    return { set: { whole: signedDigits(split[1]), ...rest.set }, focus: rest.focus }
  }
  if (field === 'numerator') {
    const top = form === 'fraction' ? signedDigits : onlyDigits
    const at = text.indexOf('/')
    if (at < 0) return { set: { numerator: top(text) }, focus: 'numerator' }
    const bottom = onlyDigits(text.slice(at + 1))
    return { set: { numerator: top(text.slice(0, at)), ...(bottom ? { denominator: bottom } : {}) }, focus: 'denominator' }
  }
  return { set: { denominator: onlyDigits(text) }, focus: 'denominator' }
}
