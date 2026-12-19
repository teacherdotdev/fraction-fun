// An activity, and its two forms (docs/adr/0003). The student link carries the whole
// activity in one `?a=` param: JSON with short keys, compressed with the browser's own
// CompressionStream, lightly scrambled so the answers aren't readable at a glance (this
// is not security), and base64url-encoded behind a format letter and version ("F1…").
// Later versions must keep reading older links. The teacher's own copy is kept in browser
// storage in the same compact form, uncompressed, and read back through the same checks.
// Old one-problem links (`?n=1&d=4&of=20&item=pizza&mode=watch`) open as an activity too.

import { ITEMS, itemFromParams, type Item } from './items'
import { kind, type KindName } from './kinds'
import { DEFAULT_PLAN, MAX_PROBLEMS, parsePlan, makeProblems, planFits, storePlan, SET_SIZE, type Plan } from './plan'
import { isValidProblem, modeFromParams, problemFromParams, type Mode, type Problem } from './problem'
import { DEFAULT_COLOURS, isColour, parseRow, type Colour, type Colours, type Product, type ProductRow } from './product'
import { parseDivisionRow, type Division, type DivisionRow } from './division'
import { parseCompareRow, type CompareRow, type Comparing, type Pairs } from './compare'
import {
  comparePlanFits,
  DEFAULT_COMPARE_PLAN,
  fewestNumbers,
  makeCompareRows,
  parseComparePlan,
  storeComparePlan,
  type ComparePlan,
} from './comparePlan'
import {
  DEFAULT_DIVISION_PLAN,
  divisionPlanFits,
  makeDivisionRows,
  parseDivisionPlan,
  storeDivisionPlan,
  type DivisionPlan,
} from './divisionPlan'
import {
  DEFAULT_PRODUCT_PLAN,
  makeProductRows,
  parseProductPlan,
  productPlanFits,
  storeProductPlan,
  type ProductPlan,
} from './productPlan'

/** One item for every problem, or Mixed: each problem on the next item in turn. */
export type ItemChoice = Item | 'mixed'

/** What every activity has, whatever its kind. */
type Shared = {
  /** As the teacher typed it; empty until they give one. */
  title: string
  mode: Mode
  /** Randomize per student: a fresh set from the plan, every time the link opens. */
  perStudent: boolean
}

/** A Fraction of a whole activity. */
export type FractionActivity = Shared & {
  kind: 'fractionOfWhole'
  /**
   * The problem set. In the teacher's copy a row may not be a problem yet (a number
   * missing or out of range) while they type; a student link has only real problems.
   */
  problems: Problem[]
  item: ItemChoice
  /** The problem settings the set is made from. */
  plan: Plan
}

/** A Multiplying fractions activity. */
export type ProductActivity = Shared & {
  kind: 'multiplying'
  /** Each problem's two factors as written ("2 1/3", "3/4"); a row may not parse yet while it's typed. */
  problems: ProductRow[]
  colours: Colours
  plan: ProductPlan
}

/** A Dividing fractions activity. */
export type DivisionActivity = Shared & {
  kind: 'dividing'
  /** Each problem's dividend and divisor as written ("1 1/2", "3/4"); a row may not parse yet while it's typed. */
  problems: DivisionRow[]
  /** The bars' shade. */
  colour: Colour
  /** Strip labels: the faint fraction in each strip. On to start with. */
  labels: boolean
  plan: DivisionPlan
}

/** A Comparing numbers activity. */
export type CompareActivity = Shared & {
  kind: 'comparing'
  /** Each problem's numbers as written ("2/3", "-1 1/2", "0.25") and its pairs; a row may not parse yet while it's typed. */
  problems: CompareRow[]
  /** The bars' shade. */
  colour: Colour
  /** Strip labels: off to start with. */
  labels: boolean
  /** Compare numbers: each problem's comparisons. On to start with; off, students only build and plot. */
  compare: boolean
  plan: ComparePlan
}

/** The bar colour a Dividing fractions activity starts with. */
export const DEFAULT_BAR_COLOUR: Colour = 'blue'

/** An activity: a kind, its problem set, and how it's worked. */
export type Activity = FractionActivity | ProductActivity | DivisionActivity | CompareActivity

/** Strip labels start on in Dividing fractions and off in Comparing numbers. */
export const DEFAULT_LABELS: Record<'dividing' | 'comparing', boolean> = { dividing: true, comparing: false }

/** A new activity of a kind, with a fresh set from the default settings. */
export function newActivity(kindName: KindName, random: () => number = Math.random): Activity {
  const shared: Shared = { title: '', mode: 'interactive', perStudent: false }
  if (kindName === 'comparing') {
    return {
      ...shared,
      kind: 'comparing',
      problems: makeCompareRows(DEFAULT_COMPARE_PLAN, SET_SIZE, random),
      colour: DEFAULT_BAR_COLOUR,
      labels: DEFAULT_LABELS.comparing,
      compare: true,
      plan: structuredClone(DEFAULT_COMPARE_PLAN),
    }
  }
  if (kindName === 'dividing') {
    return {
      ...shared,
      kind: 'dividing',
      problems: makeDivisionRows(DEFAULT_DIVISION_PLAN, SET_SIZE, random),
      colour: DEFAULT_BAR_COLOUR,
      labels: DEFAULT_LABELS.dividing,
      plan: { ...DEFAULT_DIVISION_PLAN },
    }
  }
  if (kindName === 'multiplying') {
    return {
      ...shared,
      kind: 'multiplying',
      problems: makeProductRows(DEFAULT_PRODUCT_PLAN, SET_SIZE, random),
      colours: { ...DEFAULT_COLOURS },
      plan: { ...DEFAULT_PRODUCT_PLAN },
    }
  }
  return {
    ...shared,
    kind: 'fractionOfWhole',
    problems: makeProblems(DEFAULT_PLAN, SET_SIZE, random),
    item: 'donut',
    plan: { ...DEFAULT_PLAN },
  }
}

/** What an activity is called: its title, or its kind's name if it has none. */
export const displayTitle = (activity: Pick<Activity, 'title' | 'kind'>) =>
  activity.title.trim() || kind(activity.kind).title

/** The item problem `index` (from 0) is worked on: Mixed goes donut, pizza, cookie… and round again. */
export const itemFor = (choice: ItemChoice, index: number): Item =>
  choice === 'mixed' ? ITEMS[index % ITEMS.length] : choice

/** True when a row in the activity's set is a real problem. */
export function isProblem(activity: Activity, index: number): boolean {
  if (activity.kind === 'comparing') return parseCompareRow(activity.problems[index], activity.compare) !== null
  if (activity.kind === 'dividing') return parseDivisionRow(activity.problems[index]) !== null
  return activity.kind === 'multiplying'
    ? parseRow(activity.problems[index]) !== null
    : isValidProblem(activity.problems[index])
}

/** True when every problem is a real one, so the activity can have a student link. */
export const isReady = (activity: Activity) =>
  activity.problems.length > 0 && activity.problems.every((_, i) => isProblem(activity, i))

/** True when the activity's settings allow at least one problem. */
export const fits = (activity: Activity) =>
  activity.kind === 'comparing'
    ? comparePlanFits(activity.plan, fewestNumbers(activity.compare))
    : activity.kind === 'dividing'
    ? divisionPlanFits(activity.plan)
    : activity.kind === 'multiplying'
      ? productPlanFits(activity.plan)
      : planFits(activity.plan)

/**
 * Replaces the activity's problems with `count` fresh ones from its settings. Returns
 * false (and changes nothing) when the settings allow none.
 */
export function remakeProblems(activity: Activity, count: number, random: () => number = Math.random): boolean {
  if (activity.kind === 'comparing') {
    const made = makeCompareRows(activity.plan, count, random, fewestNumbers(activity.compare))
    if (made.length) activity.problems = made
    return made.length > 0
  }
  if (activity.kind === 'dividing') {
    const made = makeDivisionRows(activity.plan, count, random)
    if (made.length) activity.problems = made
    return made.length > 0
  }
  if (activity.kind === 'multiplying') {
    const made = makeProductRows(activity.plan, count, random)
    if (made.length) activity.problems = made
    return made.length > 0
  }
  const made = makeProblems(activity.plan, count, random)
  if (made.length) activity.problems = made
  return made.length > 0
}

/** Adds `count` fresh problems to the end of the set, or a blank row if the settings allow none. */
export function addProblems(activity: Activity, count: number, random: () => number = Math.random) {
  if (activity.kind === 'comparing') {
    const made = makeCompareRows(activity.plan, count, random, fewestNumbers(activity.compare))
    activity.problems.push(...(made.length ? made : [{ numbers: ['', ''], pairs: 'next' as Pairs }]))
  } else if (activity.kind === 'dividing') {
    const made = makeDivisionRows(activity.plan, count, random)
    activity.problems.push(...(made.length ? made : [{ a: '', b: '' }]))
  } else if (activity.kind === 'multiplying') {
    const made = makeProductRows(activity.plan, count, random)
    activity.problems.push(...(made.length ? made : [{ a: '', b: '' }]))
  } else {
    const made = makeProblems(activity.plan, count, random)
    activity.problems.push(...(made.length ? made : [{ numerator: NaN, denominator: NaN, whole: NaN }]))
  }
}

/**
 * The problems a student works: the activity's own, or with Randomize per student, a
 * fresh set of the same size from the plan.
 */
export function studentProblems(activity: FractionActivity, random?: () => number): Problem[]
export function studentProblems(activity: ProductActivity, random?: () => number): Product[]
export function studentProblems(activity: DivisionActivity, random?: () => number): Division[]
export function studentProblems(activity: CompareActivity, random?: () => number): Comparing[]
export function studentProblems(
  activity: Activity,
  random: () => number = Math.random,
): Problem[] | Product[] | Division[] | Comparing[] {
  const size = activity.problems.length || SET_SIZE
  if (activity.kind === 'comparing') {
    const parse = (row: CompareRow) => parseCompareRow(row, activity.compare)
    const own = activity.problems.map(parse).filter((p): p is Comparing => p !== null)
    if (!activity.perStudent) return own
    const fresh = makeCompareRows(activity.plan, size, random, fewestNumbers(activity.compare))
      .map(parse)
      .filter((p): p is Comparing => p !== null)
    return fresh.length ? fresh : own
  }
  if (activity.kind === 'dividing') {
    const own = activity.problems.map(parseDivisionRow).filter((p): p is Division => p !== null)
    if (!activity.perStudent) return own
    const fresh = makeDivisionRows(activity.plan, size, random)
      .map(parseDivisionRow)
      .filter((p): p is Division => p !== null)
    return fresh.length ? fresh : own
  }
  if (activity.kind === 'multiplying') {
    const own = activity.problems.map(parseRow).filter((p): p is Product => p !== null)
    if (!activity.perStudent) return own
    const fresh = makeProductRows(activity.plan, size, random).map(parseRow).filter((p): p is Product => p !== null)
    return fresh.length ? fresh : own
  }
  if (!activity.perStudent) return activity.problems
  const fresh = makeProblems(activity.plan, size, random)
  return fresh.length ? fresh : activity.problems
}

// ——— the compact form ———

export type StoredActivity = {
  /**
   * The kind's letter: "m" for Multiplying fractions, "d" for Dividing fractions, "c" for
   * Comparing numbers; Fraction of a whole has none, as the first kind.
   */
  t?: string
  /** The title. */
  n: string
  /**
   * The problems. Fraction of a whole: [numerator, denominator, whole], null for a number
   * not typed yet. Multiplying fractions: the two factors as written, ["2 1/3", "3/4"].
   * Dividing fractions: the dividend and divisor as written, ["1 1/2", "3/4"].
   * Comparing numbers: the numbers as written, then the pairs when they aren't each with
   * the next: [["1/4", "2/3", "0.5"], "a"] for every pair, or [[...], [[0, 2]]] for chosen ones.
   */
  p: unknown[][]
  /** Fraction of a whole's item, or "mixed"; a donut when it's missing. */
  i?: string
  /**
   * Multiplying fractions' card and overlay colours, blue and yellow when it's missing;
   * Dividing fractions' and Comparing numbers' bar colour, blue when it's missing.
   */
  c?: string[]
  /** Strip labels, 1 or 0, only when they differ from the kind's start (on for Dividing, off for Comparing). */
  s?: number
  /** Comparing numbers: 0 with Compare numbers off. */
  q?: number
  /** "w" for Watch; Interactive when it's missing. */
  m?: string
  /** 1 for Randomize per student. */
  r?: number
  /** The problem settings: always in the teacher's copy, in a link only with Randomize per student. */
  g?: Record<string, unknown>
}

const KIND_LETTERS: Partial<Record<KindName, string>> = { multiplying: 'm', dividing: 'd', comparing: 'c' }

const asNumber = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : NaN)

export function toStored(activity: Activity): StoredActivity {
  const stored: StoredActivity = { n: activity.title, p: [] }
  const letter = KIND_LETTERS[activity.kind]
  if (letter) stored.t = letter
  if (activity.kind === 'comparing') {
    stored.p = activity.problems.map(({ numbers, pairs }) => (pairs === 'next' ? [numbers] : [numbers, pairs === 'all' ? 'a' : pairs]))
    stored.g = storeComparePlan(activity.plan)
    if (activity.colour !== DEFAULT_BAR_COLOUR) stored.c = [activity.colour]
    if (activity.labels !== DEFAULT_LABELS.comparing) stored.s = activity.labels ? 1 : 0
    if (!activity.compare) stored.q = 0
  } else if (activity.kind === 'dividing') {
    stored.p = activity.problems.map(({ a, b }) => [a, b])
    stored.g = storeDivisionPlan(activity.plan)
    if (activity.colour !== DEFAULT_BAR_COLOUR) stored.c = [activity.colour]
    if (activity.labels !== DEFAULT_LABELS.dividing) stored.s = activity.labels ? 1 : 0
  } else if (activity.kind === 'multiplying') {
    stored.p = activity.problems.map(({ a, b }) => [a, b])
    stored.g = storeProductPlan(activity.plan)
    const { card, overlay } = activity.colours
    if (card !== DEFAULT_COLOURS.card || overlay !== DEFAULT_COLOURS.overlay) stored.c = [card, overlay]
  } else {
    stored.p = activity.problems.map(({ numerator, denominator, whole }) =>
      [numerator, denominator, whole].map((n) => (Number.isFinite(n) ? n : null)),
    )
    stored.g = storePlan(activity.plan)
    if (activity.item !== 'donut') stored.i = activity.item
  }
  if (activity.mode === 'watch') stored.m = 'w'
  if (activity.perStudent) stored.r = 1
  return stored
}

/**
 * An activity read back from storage or a link, or null if it doesn't make sense. A
 * student's copy keeps only real problems; the teacher's keeps rows still being typed.
 */
export function fromStored(data: unknown, { forStudent = false } = {}): Activity | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  // A kind letter this version doesn't know is from a newer one: nothing to show.
  const kindName: KindName | undefined =
    d.t === undefined
      ? 'fractionOfWhole'
      : (Object.keys(KIND_LETTERS) as KindName[]).find((k) => KIND_LETTERS[k] === d.t)
  if (!kindName) return null
  const rows = (Array.isArray(d.p) ? d.p : []).filter(Array.isArray) as unknown[][]
  const shared: Shared = {
    title: typeof d.n === 'string' ? d.n : '',
    mode: d.m === 'w' ? 'watch' : 'interactive',
    perStudent: d.r === 1,
  }
  if (kindName === 'comparing') {
    const compare = d.q !== 0
    const problems: CompareRow[] = rows
      .map(([numbers, pairs]) => ({
        numbers: (Array.isArray(numbers) ? numbers : []).map((n) => (typeof n === 'string' ? n : '')).slice(0, 4),
        pairs: readPairs(pairs),
      }))
      .filter((row) => !forStudent || parseCompareRow(row, compare) !== null)
      .slice(0, MAX_PROBLEMS)
    if (forStudent && !problems.length) return null
    const [colour] = Array.isArray(d.c) ? d.c : []
    return {
      ...shared,
      kind: 'comparing',
      problems,
      colour: isColour(colour) ? colour : DEFAULT_BAR_COLOUR,
      labels: d.s === undefined ? DEFAULT_LABELS.comparing : d.s === 1,
      compare,
      plan: d.g ? parseComparePlan(d.g) : structuredClone(DEFAULT_COMPARE_PLAN),
    }
  }
  if (kindName === 'dividing') {
    const problems: DivisionRow[] = rows
      .map(([a, b]) => ({ a: typeof a === 'string' ? a : '', b: typeof b === 'string' ? b : '' }))
      .filter((row) => !forStudent || parseDivisionRow(row) !== null)
      .slice(0, MAX_PROBLEMS)
    if (forStudent && !problems.length) return null
    const [colour] = Array.isArray(d.c) ? d.c : []
    return {
      ...shared,
      kind: 'dividing',
      problems,
      colour: isColour(colour) ? colour : DEFAULT_BAR_COLOUR,
      labels: d.s === undefined ? DEFAULT_LABELS.dividing : d.s === 1,
      plan: d.g ? parseDivisionPlan(d.g) : { ...DEFAULT_DIVISION_PLAN },
    }
  }
  if (kindName === 'multiplying') {
    const problems: ProductRow[] = rows
      .map(([a, b]) => ({ a: typeof a === 'string' ? a : '', b: typeof b === 'string' ? b : '' }))
      .filter((row) => !forStudent || parseRow(row) !== null)
      .slice(0, MAX_PROBLEMS)
    if (forStudent && !problems.length) return null
    const [card, overlay] = Array.isArray(d.c) ? d.c : []
    return {
      ...shared,
      kind: 'multiplying',
      problems,
      colours: {
        card: isColour(card) ? card : DEFAULT_COLOURS.card,
        overlay: isColour(overlay) ? overlay : DEFAULT_COLOURS.overlay,
      },
      plan: d.g ? parseProductPlan(d.g) : { ...DEFAULT_PRODUCT_PLAN },
    }
  }
  const problems: Problem[] = rows
    .map(([numerator, denominator, whole]) => ({
      numerator: asNumber(numerator),
      denominator: asNumber(denominator),
      whole: asNumber(whole),
    }))
    .filter((p) => !forStudent || isValidProblem(p))
    .slice(0, MAX_PROBLEMS)
  if (forStudent && !problems.length) return null
  const item = d.i === 'mixed' ? 'mixed' : ITEMS.find((it) => it === d.i) ?? 'donut'
  return {
    ...shared,
    kind: 'fractionOfWhole',
    problems,
    item,
    plan: d.g ? parsePlan(d.g) : { ...DEFAULT_PLAN },
  }
}

/** A Comparing numbers row's pairs read back: "a" for every pair, a list of chosen pairs, or each with the next. */
function readPairs(value: unknown): Pairs {
  if (value === 'a') return 'all'
  if (!Array.isArray(value)) return 'next'
  return value
    .filter((pair): pair is [number, number] => Array.isArray(pair) && pair.length === 2 && pair.every((i) => Number.isInteger(i) && i >= 0 && i < 4))
    .map(([a, b]) => [a, b] as [number, number])
}

/** The student link's copy: the plan only when each student gets their own problems. */
function forLink(activity: Activity): StoredActivity {
  const stored = toStored(activity)
  if (!activity.perStudent) delete stored.g
  return stored
}

// ——— old one-problem links ———

const OLD_PARAMS = ['n', 'd', 'of', 'item', 'mode']

/** True for a link from before activities: `/?n=1&d=4&of=20` and its `item` and `mode`. */
export const isOldLink = (params: URLSearchParams) => OLD_PARAMS.some((key) => params.has(key))

/** An old link as an activity of one problem, read exactly as it always was. */
export function fromOldLink(params: URLSearchParams): FractionActivity {
  return {
    kind: 'fractionOfWhole',
    title: '',
    problems: [problemFromParams(params)],
    item: itemFromParams(params),
    mode: modeFromParams(params),
    perStudent: false,
    plan: { ...DEFAULT_PLAN },
  }
}

// ——— the student link ———

export const encodeStudent = (activity: Activity) => pack(forLink(activity))

export async function decodeStudent(text: string): Promise<Activity | null> {
  return fromStored(await unpack(text), { forStudent: true })
}

export async function studentLink(origin: string, activity: Activity): Promise<string> {
  return `${origin}/activity?a=${await encodeStudent(activity)}`
}

const FORMAT = 'F'
const VERSION = '1'

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

/** XOR with a fixed pseudo-random stream. Running it twice gives the input back. */
function scramble(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length)
  let state = 0x0f4ac7
  for (let i = 0; i < bytes.length; i++) {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0
    out[i] = bytes[i] ^ (state >>> 24)
  }
  return out
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

async function pack(data: unknown): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(data))
  const compressed = await pipe(json, new CompressionStream('deflate-raw'))
  return FORMAT + VERSION + toBase64Url(scramble(compressed))
}

async function unpack(text: string): Promise<Record<string, unknown> | null> {
  if (text[0] !== FORMAT || text[1] !== VERSION) return null
  try {
    const compressed = scramble(fromBase64Url(text.slice(2)))
    const json = await pipe(compressed, new DecompressionStream('deflate-raw'))
    const data = JSON.parse(new TextDecoder().decode(json))
    return data && typeof data === 'object' ? data : null
  } catch {
    return null
  }
}
