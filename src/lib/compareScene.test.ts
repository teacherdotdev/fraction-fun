import { describe, expect, it } from 'vitest'
import { formatNumber, parseNumber, valueOf } from './compare'
import { boxSize, frameFor, labelRows, moveLength, moveTo, PART, sameScene, sceneAt, sceneFor, wholeTicks, xOf, type Mark, type Scene, type Setting } from './compareScene'

const marksOf = (text: string): Mark[] =>
  text.split(', ').map((t, n) => {
    const x = parseNumber(t)!
    return { n, value: valueOf(x), text: formatNumber(x), box: boxSize(x) }
  })

const W = 1248
const base: Setting = { width: W, from: -1, to: 3, focus: { kind: 'line' }, current: null, building: false, adding: false, guide: false, plotted: [0] }
const one = { bars: [1], shade: 0, subs: [] }
const question = sceneFor(base)
const bars = sceneFor({ ...base, focus: { kind: 'wholes' }, current: { n: 1, negative: false, build: one }, building: true, adding: true })
const shade = sceneFor({ ...base, focus: { kind: 'last', minWhole: 260 }, current: { n: 1, negative: false, build: { ...one, bars: [10] } }, building: true, guide: true })
const span = sceneFor({ ...base, focus: { kind: 'span', from: 0.2, size: 0.1 }, current: { n: 1, negative: false, build: { ...one, bars: [10] } }, building: true, guide: true })
const name = sceneFor({ ...base, current: { n: 1, negative: false, build: { ...one, bars: [10] } }, guide: true })
const steps: [string, Scene, Scene][] = [
  ['Question to Bars', question, bars],
  ['Bars to Shade', bars, shade],
  ['Shade to a cut tenth', shade, span],
  ['a cut tenth to Name', span, name],
  ['Name to the next Question', name, question],
]

describe('a move between steps', () => {
  it.each(steps)('%s starts at what is on screen and ends exactly at rest', (_, a, b) => {
    const m = moveTo(a, b)
    const start = sceneAt(m, 0)
    expect(start.k).toBeCloseTo(a.k, 6)
    expect(xOf(start, a.from, W)).toBeCloseTo(xOf(a, a.from, W), 4)
    for (const [key, alpha] of Object.entries(a.alpha)) expect(start.alpha[key]).toBeCloseTo(alpha)
    expect(sceneAt(m, moveLength(m))).toBe(b)
  })

  it.each(steps)('%s has no jump between frames, and nothing doubles back', (_, a, b) => {
    const m = moveTo(a, b)
    const frames = Array.from({ length: Math.ceil(moveLength(m) / 4) + 1 }, (_, i) => sceneAt(m, i * 4))
    // Every value still on screen, in step with the frame before.
    for (const v of [-1, 0, 0.2, 0.3, 1]) {
      const xs = frames.map((s) => xOf(s, v, W))
      const way = Math.sign(xs[xs.length - 1] - xs[0])
      xs.slice(1).forEach((x, i) => {
        if (Math.min(x, xs[i]) < 0 || Math.max(x, xs[i]) > W) return
        expect(Math.abs(x - xs[i])).toBeLessThan(40)
        expect((x - xs[i]) * way).toBeGreaterThan(-0.01)
      })
    }
    frames.slice(1).forEach((s, i) => {
      for (const key of new Set([...Object.keys(s.alpha), ...Object.keys(frames[i].alpha)]))
        expect(Math.abs((s.alpha[key] ?? 0) - (frames[i].alpha[key] ?? 0))).toBeLessThan(0.05)
    })
  })

  it('carries on from what is on screen when the next step comes early', () => {
    const half = sceneAt(moveTo(question, bars), 400)
    const next = sceneAt(moveTo(half, shade), 0)
    expect(next.k).toBeCloseTo(half.k, 6)
    expect(next.cx).toBeCloseTo(half.cx, 6)
    expect(next.alpha[PART.build(1)]).toBeCloseTo(half.alpha[PART.build(1)])
  })

  it('fades the + spots before the wholes move', () => {
    const m = moveTo(bars, shade)
    expect(sceneAt(m, 240).cx).toBe(bars.cx)
    expect(sceneAt(m, 240).k).toBeCloseTo(bars.k, 6)
    expect(sceneAt(m, 250).alpha[PART.adding] ?? 0).toBeCloseTo(0)
  })

  it('knows a goal it is already going to', () => {
    expect(sameScene(shade, { ...shade, alpha: { ...shade.alpha } })).toBe(true)
    expect(sameScene(shade, span)).toBe(false)
  })
})

describe('the line', () => {
  it('drops whole ticks as its ends draw in past them', () => {
    expect(wholeTicks(question).map((t) => t.v)).toEqual([-1, 0, 1, 2, 3])
    expect(wholeTicks(bars)).toEqual([{ v: 0, alpha: 1 }, { v: 1, alpha: 1 }])
    const mid = wholeTicks(sceneAt(moveTo(question, bars), 425))
    expect(mid.every((t) => t.alpha > 0 && t.alpha <= 1)).toBe(true)
  })
})

describe('heights', () => {
  it('gives equal numbers a row each, the first staying under its dot', () => {
    expect(labelRows(marksOf('0.25, 1/4, 4/7'), W, 0, 1)).toEqual([0, 1, 0])
  })

  it('puts a tall fraction box clear of labels in both rows it covers', () => {
    const rows = labelRows(marksOf('0.5, 0.51, 1/2'), W, 0, 1)
    expect(rows).toEqual([0, 1, 2])
  })

  it('leaves room under the line for the lowest box', () => {
    const marks = marksOf('0.25, 1/4')
    const rows = labelRows(marks, W, 0, 1)
    const f = frameFor(300, marks, rows)
    expect(f.lineY + 64 + marks[1].box.h).toBeLessThanOrEqual(300.01)
    expect(f.barH).toBeGreaterThanOrEqual(34)
  })
})
