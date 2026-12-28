// Comparing numbers' drawing as numbers: where everything on the number line is, at rest and
// at every moment between two steps. The component only draws what this says (docs/adr/0004).
//
// Two rules keep it still:
// - Heights come from the screen and the whole problem, never from the step (`frameFor`).
// - Everything that changes from step to step is one `Scene`, moved by one clock (`sceneAt`):
//   the camera, the line's ends, and how much of each part shows. A part that comes or goes
//   fades in its place on the line; it never moves by itself.

import type { Build, Num } from './compare'

/** Where the camera looks: the whole line, the wholes being added (too many to fit: the outer end of `side`, or `bar` on it), the last whole, or a sub's strip (from 0, unsigned). */
export type Focus = { kind: 'line' } | { kind: 'wholes'; side?: number; bar?: number | null } | { kind: 'last'; minWhole: number } | { kind: 'span'; from: number; size: number }

/** A number of the problem as the line shows it, with the size of the box it's typed in at Name. */
export type Mark = { n: number; value: number; text: string; box: BoxSize }
export type BoxSize = { w: number; h: number; rows: number }

/** The number being built. */
export type Current = { n: number; negative: boolean; build: Build }

export const MARGIN = 28
/** The lane of ‹ › over the wholes. */
export const STEPPER = 46
const LABEL_ROW = 44
/** From the line down to the first row of labels, and a label's height. */
const LABELS = 34
const LABEL_H = 38
/** The thinnest strip, in pixels, worth keeping the wholes' size for at Shade. */
const TAPPABLE = 17
/** The narrowest whole, in pixels, while wholes are worked: more than fit run off the screen. */
const READABLE = 24

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

// ——— heights: the same for the whole problem ———

/** The Name box for a number: a fraction's is tall, so it covers two rows of labels, and on a touch screen has a key beside it. */
export function boxSize(num: Num, touch = false): BoxSize {
  const key = touch ? 50 : 0
  if (num.form === 'mixed') return { w: 132 + key, h: 80, rows: 2 }
  if (num.form === 'fraction') return { w: 120 + key, h: 80, rows: 2 }
  return { w: 120, h: 54, rows: 1 }
}

/** Pixels per whole and the value in the middle, with the whole line in view. */
export const homeCamera = (width: number, from: number, to: number) => ({
  k: Math.max(1, (width - 2 * MARGIN) / Math.max(1, to - from)),
  cx: (from + to) / 2,
})

/** A label's width, about: a fraction is as wide as the longer of its two numbers. */
export const labelWidth = (text: string) =>
  24 + 9 * text.replace(/(\d+)\/(\d+)/, (_, top: string, bottom: string) => (top.length > bottom.length ? top : bottom)).length
/** The middle of a Name box or a label, kept on screen. */
export const boxX = (x: number, w: number, width: number) => Math.max(w / 2 + 4, Math.min(width - w / 2 - 4, x))

/**
 * The rows under the line for a whole problem: the one each number is labeled in, and the one
 * its Name box starts in. Labels are all in the first row, unless they'd overlap there. A box
 * goes in the first row where it's clear of the labels of the numbers named before it.
 */
export function rowsFor(marks: Mark[], width: number, from: number, to: number): { labels: number[]; boxes: number[] } {
  const { k, cx } = homeCamera(width, from, to)
  const span = (value: number, w: number) => ({ x: boxX((value - cx) * k + width / 2, w, width), w })
  const near = (a: { x: number; w: number }, b: { x: number; w: number }) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 6
  const at = marks.map((m) => span(m.value, labelWidth(m.text)))
  const labels: number[] = []
  const boxes: number[] = []
  marks.forEach((m, i) => {
    /** The first row clear, in it and the next few, of the labels before this one. */
    const clear = (place: { x: number; w: number }, tall: number) => {
      let row = 0
      while (labels.slice(0, i).some((other, j) => other >= row && other < row + tall && near(place, at[j]))) row++
      return row
    }
    const box = clear(span(m.value, m.box.w), m.box.rows)
    labels.push(clear(at[i], 1))
    boxes.push(box)
  })
  return { labels, boxes }
}

/** From the line down to a label, or to the Name box, in a row. */
export const labelTop = (row: number) => LABELS + row * LABEL_ROW
export const boxTop = (row: number) => (row === 0 ? 16 : labelTop(row) - 6)

export type Frame = { barsTop: number; barH: number; lineY: number }

/** Where the wholes and the line sit, with room for every label and Name box the problem will need. */
export function frameFor(height: number, marks: Mark[], rows: { labels: number[]; boxes: number[] }): Frame {
  const below = Math.max(96, ...marks.map((m, i) => Math.max(labelTop(rows.labels[i]) + LABEL_H, boxTop(rows.boxes[i]) + m.box.h)))
  const barH = Math.max(34, Math.min(90, height - STEPPER - 16 - below))
  const barsTop = Math.max(0, (height - STEPPER - barH - 16 - below) / 2) + STEPPER
  return { barsTop, barH, lineY: barsTop + barH + 16 }
}

// ——— the scene ———

/** Pixels per whole, the value in the middle, the line's ends, and how much of each part shows (0 to 1; absent is 0). */
export type Scene = { k: number; cx: number; from: number; to: number; alpha: Record<string, number> }

/** The + spots sit in the margins either side of the wholes, always the same size. */
export const spotsFor = (width: number) =>
  width < 600 ? { edge: 4, w: 52, gap: 18 } : { edge: MARGIN, w: Math.min(200, width * 0.16), gap: 22 }

/** The room between the two + spots. */
function wholesRoom(width: number) {
  const { edge, w, gap } = spotsFor(width)
  return Math.max(1, width - 2 * (edge + w + gap))
}

/** How big `count` wholes are between the two + spots. */
const wholesK = (count: number, width: number) => Math.max(1, wholesRoom(width) / Math.max(1, count))

/** How big a whole cut into `d` is when they don't all fit: wide enough to tap its strips. */
const cutK = (d: number, width: number) => Math.min(wholesRoom(width), Math.max(READABLE, d > 1 ? TAPPABLE * d : 0))

/** The parts that come and go, by name. */
export const PART = {
  build: (n: number) => `build:${n}`,
  dot: (n: number) => `dot:${n}`,
  /** A labeled end of the strip zoomed in on. */
  end: (v: number) => `end:${Math.round(v * 10000) / 10000}`,
  /** The + spots, ‹ › and × at Bars. */
  adding: 'adding',
  /** The dot at the end of the shading, and the line down to it. */
  guide: 'guide',
  /** Zoomed in on a strip: whole labels away. */
  span: 'span',
  /** The labels, or the ticks, of the wholes that are multiples of this. */
  labels: (every: number) => `labels:${every}`,
  ticks: (every: number) => `ticks:${every}`,
}

/** Which wholes are marked when there isn't room for all: each of these is a multiple of the one before. */
const EVERY = [1, 5, 10, 50, 100]

/** How much a whole's label, or its tick, shows. 0's always do. */
export const markAlpha = (s: Scene, kind: 'labels' | 'ticks', v: number) =>
  v === 0 ? 1 : Math.max(...EVERY.map((every) => (v % every === 0 ? (s.alpha[PART[kind](every)] ?? 0) : 0)))

/** The keys of one kind of part showing at all: [the number after the colon, its alpha]. */
export function partsOf(scene: Scene, kind: 'build' | 'dot' | 'end'): [number, number][] {
  const out: [number, number][] = []
  for (const [key, a] of Object.entries(scene.alpha)) if (a > 0 && key.startsWith(`${kind}:`)) out.push([Number(key.slice(kind.length + 1)), a])
  return out
}

export type Setting = {
  width: number
  from: number
  to: number
  focus: Focus
  current: Current | null
  /** While the wholes are cut and shaded: the line only runs from 0 to the wholes built, without the other numbers' dots. */
  building: boolean
  adding: boolean
  guide: boolean
  /** The numbers already named. */
  plotted: number[]
}

/** The scene a step rests at. */
export function sceneFor(s: Setting): Scene {
  const sign = s.current?.negative ? -1 : 1
  const count = s.current?.build.bars.length ?? 0
  const other = s.current?.build.other?.length ?? 0
  const ends = !s.building || !s.current ? { from: s.from, to: s.to } : sign > 0 ? { from: -other, to: count } : { from: -count, to: other }

  const alpha: Record<string, number> = {}
  if (s.current) alpha[PART.build(s.current.n)] = 1
  if (s.adding) alpha[PART.adding] = 1
  if (s.guide) alpha[PART.guide] = 1
  if (!s.building) for (const n of s.plotted) alpha[PART.dot(n)] = 1
  if (s.focus.kind === 'span' && s.current) {
    alpha[PART.span] = 1
    alpha[PART.end(sign * s.focus.from)] = 1
    alpha[PART.end(sign * (s.focus.from + s.focus.size))] = 1
  }

  const camera = () => {
    if (!s.current) return homeCamera(s.width, s.from, s.to)
    // Every whole, either side of 0, fills the room between the two + spots. The left one's
    // room is kept even when it isn't there, so the wholes are in the middle.
    if (s.focus.kind === 'wholes' && wholesK(ends.to - ends.from, s.width) < READABLE) {
      // Too many to fit: the outer end of the side being worked, or the whole being cut.
      const { side = 1, bar = null } = s.focus
      const wholes = (side === sign ? s.current.build.bars : s.current.build.other) ?? []
      const k = cutK(wholes[bar ?? wholes.length - 1] ?? 1, s.width)
      const half = wholesRoom(s.width) / 2 / k
      const cx = side > 0 ? ends.to - half : ends.from + half
      const at = bar === null ? cx : side * (bar + 0.5)
      return { k, cx: Math.abs(at - cx) > half ? at : cx }
    }
    if (s.focus.kind === 'wholes') return { k: wholesK(ends.to - ends.from, s.width), cx: (ends.from + ends.to) / 2 }
    if (s.focus.kind === 'last') {
      // The same size as while they were added, now in the middle; or the last one, zoomed in
      // on, when its strips would be too thin to tap.
      const k = wholesK(count, s.width)
      const cuts = Math.max(...s.current.build.bars)
      if (k < READABLE) {
        const size = cutK(cuts, s.width)
        const near = size >= TAPPABLE * cuts ? size : Math.min(s.focus.minWhole, s.width - 2 * MARGIN)
        return { k: near, cx: sign * Math.max(count / 2, count - (s.width / 2 - MARGIN) / near) }
      }
      if (k >= TAPPABLE * cuts) return { k, cx: (sign * count) / 2 }
      return { k: Math.min(s.focus.minWhole, s.width - 2 * MARGIN), cx: sign * (count - 0.5) }
    }
    if (s.focus.kind === 'span') return { k: (s.width * 0.62) / s.focus.size, cx: sign * (s.focus.from + s.focus.size / 2) }
    return homeCamera(s.width, s.from, s.to)
  }
  const view = camera()
  // As many labels as fit, all by the same rule: the widest one sets it for the whole problem.
  const widest = Math.max(...[s.from, s.to].map((v) => String(v).length))
  for (const every of EVERY) {
    if (every * view.k >= 11 * widest + 6 || every === 100) alpha[PART.labels(every)] = 1
    if (every * view.k >= 5 || every === 100) alpha[PART.ticks(every)] = 1
  }
  return { ...view, ...ends, alpha }
}

/** Whether two scenes rest at the same place, so a move already on its way there carries on. */
export function sameScene(a: Scene, b: Scene): boolean {
  if (a.k !== b.k || a.cx !== b.cx || a.from !== b.from || a.to !== b.to) return false
  const keys = new Set([...Object.keys(a.alpha), ...Object.keys(b.alpha)])
  return [...keys].every((key) => (a.alpha[key] ?? 0) === (b.alpha[key] ?? 0))
}

// ——— from one scene to the next ———

/** One move: from what's on screen now to where the next step rests, in milliseconds. */
export type Move = { start: Scene; goal: Scene; lead: number; ms: number; quick: boolean }

/** How long the + spots take to fade before the wholes move to the middle. */
export const SPOTS_FADE = 250
const MOVE_MS = 850
/** Adding a whole: quicker, so the next can go straight on. */
const ADD_MS = 350
/** Nothing to move, only parts to fade. */
const FADE_MS = 350

export function moveTo(start: Scene, goal: Scene): Move {
  const spots = start.alpha[PART.adding] ?? 0
  const adding = goal.alpha[PART.adding] ?? 0
  const quick = spots > 0 && adding > 0
  const still =
    Math.abs(start.k / goal.k - 1) < 1e-6 && [start.cx - goal.cx, start.from - goal.from, start.to - goal.to].every((d) => Math.abs(d) * goal.k < 0.5)
  return { start, goal, quick, lead: spots > 0 && !adding ? SPOTS_FADE : 0, ms: quick ? ADD_MS : still ? FADE_MS : MOVE_MS }
}

export const moveLength = (m: Move) => m.lead + m.ms

const clamp01 = (t: number) => Math.max(0, Math.min(1, t))
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const easeOut = (t: number) => 1 - (1 - t) ** 3

/** When a part fades, as shares of the move. A zoom in clears the old parts first; a zoom out brings the other numbers back as they come into place. */
function fadeWindow(key: string, coming: boolean, m: Move): [number, number] {
  if (key === PART.adding && !coming && m.lead) return [-m.lead / m.ms, 0]
  if (m.ms === FADE_MS) return [0, 1]
  if (key.startsWith('build:') || key === PART.guide) return [0, 0.6]
  return coming ? [0.5, 1] : [0, 0.4]
}

/** The scene `ms` milliseconds into a move: exactly the start at 0, exactly the goal at its end. */
export function sceneAt(m: Move, ms: number): Scene {
  if (ms >= moveLength(m)) return m.goal
  const { start, goal } = m
  const t = (ms - m.lead) / m.ms
  const e = (m.quick ? easeOut : easeInOut)(clamp01(t))
  // Zoom in log space, so it feels even. The middle and the line's ends go with the view's
  // width, so every point on the line crosses the screen one way, without doubling back.
  const k = Math.exp(Math.log(start.k) + (Math.log(goal.k) - Math.log(start.k)) * e)
  const wa = 1 / start.k
  const wb = 1 / goal.k
  const f = Math.abs(start.k / goal.k - 1) < 1e-6 ? e : (1 / k - wa) / (wb - wa)
  const mix = (a: number, b: number) => a + (b - a) * f

  const alpha: Record<string, number> = {}
  for (const key of new Set([...Object.keys(start.alpha), ...Object.keys(goal.alpha)])) {
    const a = start.alpha[key] ?? 0
    const b = goal.alpha[key] ?? 0
    const [t0, t1] = fadeWindow(key, b > a, m)
    const now = a + (b - a) * clamp01((t - t0) / (t1 - t0))
    if (now > 0 || b > 0) alpha[key] = now
  }
  return { k, cx: mix(start.cx, goal.cx), from: mix(start.from, goal.from), to: mix(start.to, goal.to), alpha }
}

/** A value on the line, in pixels across a view this wide. */
export const xOf = (s: Scene, v: number, width: number) => (v - s.cx) * s.k + width / 2

/** How much of the line shows: none while its ends meet at 0, where a stub would look like a plus. */
export const lineAlpha = (s: Scene) => clamp01(((s.to - s.from) * s.k) / 40)

/** The whole numbers marked on the line, each fading over the 40px, or the whole if that's less, past an end that's drawing in or out. */
export function wholeTicks(s: Scene): { v: number; alpha: number }[] {
  const reach = Math.min(1, 40 / s.k)
  const first = Math.ceil(s.from - reach)
  const last = Math.floor(s.to + reach)
  return range(Math.max(0, last - first + 1))
    .map((i) => first + i || 0)
    .map((v) => ({ v, alpha: clamp01(1 - (Math.max(s.from - v, v - s.to, 0)) / reach) }))
    .filter((tick) => tick.alpha > 0)
}

// ——— a number's wholes ———

export type Strip = { k: number; ends: [number, number]; shaded: boolean; d: number }

/** Strip `s` of whole `b` cut into `d`, as values: the first strip is the one by 0. */
export function stripEnds(b: number, s: number, d: number, side: number): [number, number] {
  const near = b + s / d
  const far = b + (s + 1) / d
  return side > 0 ? [near, far] : [-far, -near]
}

/** The strips of a sub: the strip after the shading, cut again, `level` cuts deep. */
export function subStrips(current: Current, level: number): Strip[] {
  const { build } = current
  const sign = current.negative ? -1 : 1
  let b = 0
  let left = build.shade
  while (b < build.bars.length && left >= build.bars[b]) {
    left -= build.bars[b]
    b++
  }
  if (b >= build.bars.length) return []
  let near = b + left / build.bars[b]
  let size = 1 / build.bars[b]
  for (let i = 0; i < level; i++) {
    const s = build.subs[i]
    size /= s.denominator
    near += s.shade * size
  }
  const s = build.subs[level]
  const d = s?.denominator ?? 1
  return range(d).map((k) => {
    const a = near + (k * size) / d
    const c = near + ((k + 1) * size) / d
    return { k, ends: (sign > 0 ? [a, c] : [-c, -a]) as [number, number], shaded: k < (s?.shade ?? 0), d }
  })
}

/** A number's wholes, ready to draw: its bars, the ones on the wrong side of 0, its subs, and a tick under every cut. */
export function wholesOf(current: Current) {
  const sign = current.negative ? -1 : 1
  const { bars, other: others = [], shade } = current.build
  const flatStart = bars.map((_, i) => bars.slice(0, i).reduce((a, b) => a + b, 0))
  const subs = current.build.subs.map((_, level) => ({ level, strips: subStrips(current, level) }))
  const near = sign > 0 ? 0 : 1
  const cuts = [
    ...bars.flatMap((d, b) => range(d).slice(1).map((s) => stripEnds(b, s, d, sign)[near])),
    ...others.flatMap((d, b) => range(d).slice(1).map((s) => -sign * (b + s / d))),
    ...subs.flatMap((s) => s.strips.slice(1).map((strip) => strip.ends[near])),
  ]
  return { n: current.n, sign, bars, others, shade, flatStart, subs, cuts }
}
export type Wholes = ReturnType<typeof wholesOf>
