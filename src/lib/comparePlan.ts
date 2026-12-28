// Comparing numbers' problem settings, and making a problem set from them. Every number
// made is in simplest form, isn't 0, and lies in the Numbers between range; numbers in
// one problem are never written the same, and only equal in value with Include equal
// pairs on (1/2 and 0.5).

import { fitRange, type Range } from './plan'
import {
  compareNums,
  coveringPairs,
  MAX_DENOMINATOR,
  MAX_NUMBERS,
  MAX_PLACES,
  MAX_VALUE,
  MIN_VALUE,
  plainNumber,
  writeRow,
  valueOf,
  type CompareRow,
  type Form,
  type Num,
} from './compare'

export type ComparePlan = {
  /** Which forms of number come up. */
  forms: Record<Form, boolean>
  /** A fraction's denominator: 2 to 12. */
  denominators: Range
  /** A mixed number's denominator: 2 to 12. */
  mixedDenominators: Range
  /** A decimal's places: 1 to 3. */
  places: Range
  /** Numbers per problem: 2 to 4, or 1 to 4 with Compare numbers off. */
  count: number
  /** Every number lies in this range: −100 to 100. */
  between: Range
  /** Some problems have two numbers equal in value, written differently. */
  equal: boolean
  /** How many comparisons each problem asks for: 0 to only plot its numbers, or null for just enough to use every number. */
  comparisons: number | null
  /** The kinds of comparison not asked for, such as "fx" for a fraction with a decimal. */
  skipped: Pairing[]
}

/** Two number types compared with each other, as their letters in FORMS order: "ff", "fx". */
export type Pairing = string

export const DEFAULT_COMPARE_PLAN: ComparePlan = {
  forms: { fraction: true, mixed: false, whole: false, decimal: true },
  denominators: [2, 10],
  mixedDenominators: [2, 10],
  places: [1, 2],
  count: 3,
  between: [0, 3],
  equal: true,
  comparisons: 0,
  skipped: [],
}

export const COMPARE_DENOMINATOR_LIMITS: Range = [2, MAX_DENOMINATOR]
export const PLACES_LIMITS: Range = [1, MAX_PLACES]
export const BETWEEN_LIMITS: Range = [MIN_VALUE, MAX_VALUE]
export const FORMS: Form[] = ['fraction', 'mixed', 'whole', 'decimal']
const FORM_LETTERS: Record<Form, string> = { fraction: 'f', mixed: 'm', whole: 'w', decimal: 'x' }

/** Every kind of comparison these number types can make. */
export const pairingsOf = (forms: Record<Form, boolean>): { id: Pairing; a: Form; b: Form }[] => {
  const on = FORMS.filter((form) => forms[form])
  return on.flatMap((a, i) => on.slice(i).map((b) => ({ id: FORM_LETTERS[a] + FORM_LETTERS[b], a, b })))
}

/** The kinds of comparison a plan asks for. If every one is skipped, that's all of them: a problem has to ask something. */
export function askedPairings(plan: ComparePlan): { id: Pairing; a: Form; b: Form }[] {
  const all = pairingsOf(plan.forms)
  const asked = all.filter(({ id }) => !plan.skipped.includes(id))
  return asked.length ? asked : all
}

/** The most different comparisons `count` numbers can make. */
export const mostComparisons = (count: number) => (count * (count - 1)) / 2

/** How many comparisons a problem of `count` numbers asks for: the plan's, or just enough to use every number. */
export const comparisonsFor = (plan: ComparePlan, count: number) =>
  Math.min(plan.comparisons ?? Math.ceil(count / 2), mostComparisons(count))

/** The fewest numbers a problem made from the settings can have: 2 when it compares them, else 1. */
export const fewestNumbers = (compare: boolean, plan: ComparePlan) => (compare && plan.comparisons !== 0 ? 2 : 1)

const EVERY_PAIRING = pairingsOf({ fraction: true, mixed: true, whole: true, decimal: true }).map(({ id }) => id)

export function parseComparePlan(data: unknown): ComparePlan {
  const d = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>
  const range = (value: unknown, fallback: Range, limits: Range): Range =>
    Array.isArray(value) && value.length === 2 ? fitRange([Number(value[0]), Number(value[1])], limits) : fallback
  const letters = typeof d.n === 'string' ? d.n : null
  const forms = letters
    ? (Object.fromEntries(FORMS.map((f) => [f, letters.includes(FORM_LETTERS[f])])) as Record<Form, boolean>)
    : { ...DEFAULT_COMPARE_PLAN.forms }
  const count = Number(d.c)
  const denominators = range(d.d, DEFAULT_COMPARE_PLAN.denominators, COMPARE_DENOMINATOR_LIMITS)
  return {
    forms,
    denominators,
    // Older activities had one range for fractions and mixed numbers.
    mixedDenominators: range(d.m, denominators, COMPARE_DENOMINATOR_LIMITS),
    places: range(d.p, DEFAULT_COMPARE_PLAN.places, PLACES_LIMITS),
    count: Number.isInteger(count) && count >= 1 && count <= MAX_NUMBERS ? count : DEFAULT_COMPARE_PLAN.count,
    between: range(d.b, DEFAULT_COMPARE_PLAN.between, BETWEEN_LIMITS),
    // On unless switched off, as it starts on.
    equal: d.e !== 0,
    comparisons:
      Number.isInteger(d.k) && Number(d.k) >= 0 && Number(d.k) <= mostComparisons(MAX_NUMBERS) ? Number(d.k) : null,
    skipped: typeof d.o === 'string' ? d.o.split(',').filter((id) => EVERY_PAIRING.includes(id)) : [],
  }
}

export function storeComparePlan(plan: ComparePlan): Record<string, unknown> {
  return {
    n: FORMS.filter((f) => plan.forms[f]).map((f) => FORM_LETTERS[f]).join(''),
    d: plan.denominators,
    m: plan.mixedDenominators,
    p: plan.places,
    c: plan.count,
    b: plan.between,
    ...(plan.equal ? {} : { e: 0 }),
    ...(plan.comparisons === null ? {} : { k: plan.comparisons }),
    ...(plan.skipped.length ? { o: plan.skipped.join(',') } : {}),
  }
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
const inRange = (n: Num, [lo, hi]: Range) => valueOf(n) >= lo && valueOf(n) <= hi

/** The signs a number in the range can have. */
function signs([lo, hi]: Range): boolean[] {
  const out: boolean[] = []
  if (hi > 0) out.push(false)
  if (lo < 0) out.push(true)
  return out
}

/** Every fraction, mixed number or whole number the plan allows, in simplest form. */
function listed(plan: ComparePlan, form: Form): Num[] {
  const out: Num[] = []
  const [dLo, dHi] = form === 'mixed' ? plan.mixedDenominators : plan.denominators
  for (const negative of signs(plan.between)) {
    const most = Math.abs(plan.between[negative ? 0 : 1])
    if (form === 'whole') {
      for (let w = 1; w <= most; w++) out.push({ form, negative, whole: w, numerator: 0, denominator: 1, places: 0 })
    } else if (form === 'fraction' || form === 'mixed') {
      const wholes = form === 'fraction' ? [0] : Array.from({ length: Math.ceil(most) }, (_, i) => i + 1)
      for (const whole of wholes) {
        for (let d = dLo; d <= dHi; d++) {
          for (let n = 1; n < d; n++) {
            if (gcd(n, d) === 1) out.push({ form, negative, whole, numerator: n, denominator: d, places: 0 })
          }
        }
      }
    }
  }
  return out.filter((n) => inRange(n, plan.between))
}

/** The decimals the plan allows, as groups to pick digits in: a sign, a whole part and a number of places. */
function decimalGroups(plan: ComparePlan): { negative: boolean; whole: number; places: number }[] {
  const out: { negative: boolean; whole: number; places: number }[] = []
  const [lo, hi] = plan.between
  for (const negative of signs(plan.between)) {
    for (let whole = 0; whole < Math.abs(negative ? lo : hi); whole++) {
      const fits = negative ? lo <= -(whole + 1) && -whole <= hi : lo <= whole && whole + 1 <= hi
      if (!fits) continue
      for (let places = plan.places[0]; places <= plan.places[1]; places++) out.push({ negative, whole, places })
    }
  }
  return out
}

/** A decimal from a group, with its last digit not 0. */
function decimalIn(group: { negative: boolean; whole: number; places: number }, random: () => number): Num {
  const denominator = 10 ** group.places
  let numerator = 1 + Math.floor(random() * (denominator - 1))
  while (numerator % 10 === 0) numerator = 1 + Math.floor(random() * (denominator - 1))
  return { form: 'decimal', negative: group.negative, whole: group.whole, numerator, denominator, places: group.places }
}

/** The decimal equal to a fraction or mixed number, if it has one in the plan's places. */
function decimalTwin(n: Num, plan: ComparePlan): Num | null {
  if (n.form !== 'fraction' && n.form !== 'mixed') return null
  for (let places = plan.places[0]; places <= plan.places[1]; places++) {
    const denominator = 10 ** places
    if (denominator % n.denominator) continue
    const numerator = (n.numerator * denominator) / n.denominator
    // The shortest way to write it: 0.5, not 0.50.
    if (places > 1 && numerator % 10 === 0) continue
    return { form: 'decimal', negative: n.negative, whole: n.whole, numerator, denominator, places }
  }
  return null
}

type Source = { form: Form; pick: (random: () => number) => Num }

function sources(plan: ComparePlan): Source[] {
  const out: Source[] = []
  for (const form of FORMS) {
    if (!plan.forms[form]) continue
    if (form === 'decimal') {
      const groups = decimalGroups(plan)
      if (groups.length) out.push({ form, pick: (r) => decimalIn(groups[Math.floor(r() * groups.length)], r) })
    } else {
      const list = listed(plan, form)
      if (list.length) out.push({ form, pick: (r) => list[Math.floor(r() * list.length)] })
    }
  }
  return out
}

/** How many different numbers the plan allows, up to `enough`. */
function variety(plan: ComparePlan, enough: number): number {
  let n = 0
  for (const form of FORMS) {
    if (!plan.forms[form]) continue
    n += form === 'decimal' ? (decimalGroups(plan).length ? enough : 0) : listed(plan, form).length
  }
  return Math.min(n, enough)
}

/** True when the plan allows at least one problem of `fewest` numbers. */
export const comparePlanFits = (plan: ComparePlan, fewest = 1) => sources(plan).length > 0 && variety(plan, fewest) >= fewest

/** One problem's numbers: `count` of them, none written the same, none equal unless the twin is meant. */
function makeNumbers(plan: ComparePlan, from: Source[], count: number, random: () => number): Num[] {
  const nums: Num[] = []
  const pick = () => from[Math.floor(random() * from.length)].pick(random)
  // An equal pair, sometimes: a fraction and its decimal, side by side.
  if (plan.equal && count >= 2 && random() < 0.4) {
    for (let tries = 0; tries < 40; tries++) {
      const n = pick()
      const twin = decimalTwin(n, plan)
      if (!twin || !plan.forms.decimal) continue
      const at = Math.floor(random() * (count - 1))
      const pair = random() < 0.5 ? [n, twin] : [twin, n]
      nums.length = 0
      for (let i = 0; i < count; i++) nums.push(null as unknown as Num)
      nums[at] = pair[0]
      nums[at + 1] = pair[1]
      break
    }
  }
  if (!nums.length) for (let i = 0; i < count; i++) nums.push(null as unknown as Num)
  for (let i = 0; i < count; i++) {
    if (nums[i]) continue
    const clash = (n: Num) => nums.some((m) => m && (plainNumber(m) === plainNumber(n) || compareNums(m, n) === 0))
    let n = pick()
    for (let tries = 0; tries < 80 && clash(n); tries++) n = pick()
    // A narrow plan can run out of different numbers: the problem is a number short then.
    if (!clash(n)) nums[i] = n
  }
  return nums.filter(Boolean)
}

/**
 * Which of a problem's numbers to compare: up to `want` pairs of the kinds asked for. Two
 * equal numbers come first, then pairs that bring in a number not compared yet.
 */
function choosePairs(nums: Num[], asked: Set<Pairing>, want: number, random: () => number): [number, number][] {
  const left: [number, number][] = []
  for (let a = 0; a < nums.length; a++) {
    for (let b = a + 1; b < nums.length; b++) {
      const [x, y] = [nums[a].form, nums[b].form].sort((p, q) => FORMS.indexOf(p) - FORMS.indexOf(q))
      if (asked.has(FORM_LETTERS[x] + FORM_LETTERS[y])) left.push([a, b])
    }
  }
  const picked: [number, number][] = []
  const used = new Set<number>()
  const worth = ([a, b]: [number, number]) =>
    (compareNums(nums[a], nums[b]) === 0 ? 3 : 0) + (used.has(a) ? 0 : 1) + (used.has(b) ? 0 : 1) + random() * 0.9
  while (picked.length < want && left.length) {
    const scores = left.map(worth)
    const [pair] = left.splice(scores.indexOf(Math.max(...scores)), 1)
    picked.push(pair)
    pair.forEach((n) => used.add(n))
  }
  return picked.sort((p, q) => p[0] - q[0] || p[1] - q[1])
}

/**
 * `count` problems from the plan, each with the plan's numbers per problem (at least
 * `fewest`). Each is written with its comparisons, unless one number is enough,
 * as it is when numbers aren't compared, or the plan asks for no comparisons. Empty when nothing fits.
 */
export function makeCompareRows(plan: ComparePlan, count: number, random: () => number = Math.random, fewest = 2): CompareRow[] {
  if (!comparePlanFits(plan, fewest)) return []
  const size = Math.max(fewest, Math.min(MAX_NUMBERS, plan.count))
  const asked = askedPairings(plan)
  const some = asked.length < pairingsOf(plan.forms).length
  const chosen = fewest > 1 && plan.comparisons !== 0
  const ids = new Set(asked.map(({ id }) => id))
  // Every number should be in a comparison, so only the types that are compared get made.
  const used = Object.fromEntries(FORMS.map((form) => [form, asked.some(({ a, b }) => a === form || b === form)]))
  const narrowed = { ...plan, forms: used as Record<Form, boolean> }
  const from = chosen && some && comparePlanFits(narrowed, fewest) ? narrowed : plan
  const pool = sources(from)

  const make = (): CompareRow => {
    if (!chosen) return writeRow(makeNumbers(from, pool, size, random))
    let best: { nums: Num[]; pairs: [number, number][]; score: number } | null = null
    // Numbers whose types can't make enough of the comparisons asked for are drawn again.
    for (let tries = 0; tries < 40; tries++) {
      const nums = makeNumbers(from, pool, size, random)
      const want = comparisonsFor(plan, nums.length)
      const pairs = choosePairs(nums, ids, want, random)
      const covered = new Set(pairs.flat()).size
      const score = pairs.length * 10 + covered
      if (!best || score > best.score) best = { nums, pairs, score }
      if (pairs.length === want && covered === Math.min(nums.length, want * 2)) break
    }
    const { nums, pairs } = best!
    return writeRow(nums, pairs.length ? pairs : coveringPairs(nums.length, random))
  }

  const rows: CompareRow[] = []
  for (let i = 0; i < count; i++) {
    let row = make()
    // Try a few times for a problem not made yet in this set.
    for (let tries = 0; tries < 10 && rows.some((r) => r.text === row.text); tries++) row = make()
    rows.push(row)
  }
  return rows
}
