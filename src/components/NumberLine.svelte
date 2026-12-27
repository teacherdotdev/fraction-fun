<script lang="ts" module>
  /** A number already named: its dot and label stay on the line. */
  export type Plotted = { n: number; value: number; text: string }

  /** Where the camera looks: the whole line, the last bar, or a sub's strip (from 0, unsigned). */
  export type Focus = { kind: 'line' } | { kind: 'wholes' } | { kind: 'last'; minWhole: number } | { kind: 'span'; from: number; size: number }
</script>

<script lang="ts">
  // Comparing numbers' stage: one number line for the whole problem, with the wholes of
  // the number being built laid out over it from 0 (leftward for a negative number).
  // While the wholes are cut and shaded the line only runs from 0 to the wholes built so
  // far, with a tick under every cut; at Place it runs out to its full length, and a right tap where the shading
  // stops makes the dot hop there one strip at a time. Named numbers keep their dot and
  // label. The camera can zoom into the last whole (strips too thin to tap on a phone) or
  // into a tenth or hundredth being cut again; it draws everything in screen pixels, so
  // outlines stay crisp at any zoom.
  import { untrack, type Snippet } from 'svelte'
  import { fade } from 'svelte/transition'
  import { stripWord, subWord, type Build } from '../lib/compare'

  type Props = {
    from: number
    to: number
    colour: string
    labels: boolean
    plotted: Plotted[]
    /** The number being built, or null between numbers. */
    current: { n: number; negative: boolean; build: Build } | null
    /** Bars: ‹ › over each bar. */
    onCut?: (side: number, bar: number, delta: number) => void
    cutPulse?: Map<number, 'down' | 'up'>
    /** Shade: a tap (or drag) on a strip, counted outward from 0. */
    onStrip?: (flat: number, how: 'tap' | 'drag', on: boolean) => void
    /** Hundredths and thousandths: the sub being worked (its ‹ › show while cutting). */
    sub?: { level: number; cutting: boolean } | null
    onSubCut?: (delta: number) => void
    subPulse?: 'down' | 'up' | null
    onSubStrip?: (strip: number, how: 'tap' | 'drag', on: boolean) => void
    /** A strip to pulse on the third hint: flat across bars, or a sub's strip. */
    pulseStrip?: { sub: boolean; strip: number } | null
    /** Every place the dot can stop, in order, and where it is now: it hops between them. */
    stops: number[]
    dotAt: number
    focus: Focus
    /** Bars: a dashed + spot either side of the wholes, and × on each whole. Sides are 1, right of 0, and −1, left. */
    adding?: boolean
    /** Adding: whether there's a + left of 0 too, for a problem with a negative number. */
    bothSides?: boolean
    onAdd?: (side: number) => void
    onRemove?: (side: number, bar: number) => void
    pulseAdd?: number | null
    pulseRemove?: number | null
    /** While the wholes are cut and shaded: the line only runs from 0 to the wholes built, with no dots or labels. */
    building?: boolean
    /** Place: a tap on the line, snapped to the nearest tick in reach. */
    onPlace?: (value: number) => void
    /** Place's third hint: the tick to tap. */
    pulseTick?: number | null
    /** Compare: labels the student can tap, and the ones picked. */
    onLabel?: (n: number) => void
    picked?: Set<number>
    pulseLabels?: Set<number>
    /** Name: the box, drawn under the dot. */
    nameBox?: Snippet
    nameWidth?: number
  }

  let {
    from,
    to,
    colour,
    labels,
    plotted,
    current,
    onCut,
    cutPulse = new Map(),
    onStrip,
    sub = null,
    onSubCut,
    subPulse = null,
    onSubStrip,
    pulseStrip = null,
    stops,
    dotAt,
    focus,
    adding = false,
    bothSides = true,
    onAdd,
    onRemove,
    pulseAdd = null,
    pulseRemove = null,
    building = false,
    onPlace,
    pulseTick = null,
    onLabel,
    picked = new Set(),
    pulseLabels = new Set(),
    nameBox,
    nameWidth = 120,
  }: Props = $props()

  let width = $state(0)
  let height = $state(0)
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  const EDGE = 3
  const MARGIN = 28
  const STEPPER = 46
  const LABEL_ROW = 36
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)

  // ——— the camera ———
  /** How long the + spots take to fade, in ms. */
  const SPOTS_FADE = 250
  /** Pixels per whole and the value in the middle of the view. */
  const home = $derived({ k: Math.max(1, (width - 2 * MARGIN) / Math.max(1, to - from)), cx: (from + to) / 2 })

  const sign = $derived(current?.negative ? -1 : 1)

  /** The thinnest strip, in pixels, worth keeping the wholes' size for at Shade. */
  const TAPPABLE = 17
  /** The space the + spots leave for the wholes, and so how big `count` of them are. */
  const addingRoom = $derived.by(() => {
    const right = spots.edge + spots.w + spots.gap
    const left = bothSides ? right : Math.max(spots.edge, 20)
    return { left, k: (count: number) => Math.max(1, (width - left - right) / Math.max(1, count)) }
  })

  const target = $derived.by(() => {
    if (!width) return home
    const view = (k: number, cx: number) => {
      // Never show past the line's ends more than a margin.
      const half = width / 2 / k
      const lo = from - MARGIN / k
      const hi = to + MARGIN / k
      const c = hi - lo <= 2 * half ? (from + to) / 2 : Math.min(hi - half, Math.max(lo + half, cx))
      return { k, cx: c }
    }
    if (!current) return home
    const bars = current.build.bars
    if (focus.kind === 'wholes') {
      // Every whole, either side of 0, fills the room between the two + spots.
      // With no + on the left, they start from the view's left edge.
      const count = ends.to - ends.from
      const k = addingRoom.k(count)
      if (!count && bothSides) return { k, cx: 0 }
      return { k, cx: ends.from + (width / 2 - addingRoom.left) / k }
    }
    if (focus.kind === 'last' && building) {
      // The same size as while they were added, now in the middle; or the last one, zoomed
      // in on, when its strips would be too thin to tap.
      const k = addingRoom.k(bars.length)
      if (k >= TAPPABLE * Math.max(...bars)) return { k, cx: (sign * bars.length) / 2 }
      return { k: Math.min(focus.minWhole, width - 2 * MARGIN), cx: sign * (bars.length - 0.5) }
    }
    if (focus.kind === 'last') {
      if (home.k >= focus.minWhole) return home
      const k = Math.min(focus.minWhole, width - 2 * MARGIN)
      const mid = sign * (bars.length - 0.5)
      return view(k, mid)
    }
    if (focus.kind === 'span') {
      const k = (width * 0.62) / focus.size
      return { k, cx: sign * (focus.from + focus.size / 2) }
    }
    return home
  })

  let cam = $state({ k: 1, cx: 0 })
  let camReady = false
  let frame = 0
  let wasAdding = false

  $effect(() => {
    const goal = target
    if (!width) return
    const nowAdding = untrack(() => adding)
    const leaving = wasAdding && !nowAdding
    wasAdding = nowAdding
    if (!camReady || reduceMotion) {
      camReady = true
      cam = { ...goal }
      return
    }
    // Read without tracking: the frames below write it.
    const start = untrack(() => ({ ...cam }))
    if (Math.abs(start.k - goal.k) < 0.01 && Math.abs(start.cx - goal.cx) * goal.k < 0.5) {
      cam = { ...goal }
      return
    }
    // Quicker while adding wholes, so the next can go straight on. After the last, the +
    // spots fade out first, then the wholes move to the middle.
    const began = performance.now() + (leaving ? SPOTS_FADE : 0)
    const ms = nowAdding ? 350 : 850
    cancelAnimationFrame(frame)
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
    const step = (now: number) => {
      const t = Math.max(0, Math.min(1, (now - began) / ms))
      const e = ease(t)
      // Zoom in log space, so it feels even; the middle follows the screen, not the value.
      const k = Math.exp(Math.log(start.k) + (Math.log(goal.k) - Math.log(start.k)) * e)
      const wa = 1 / start.k
      const wb = 1 / goal.k
      const w = 1 / k
      const f = Math.abs(wb - wa) < 1e-12 ? e : (w - wa) / (wb - wa)
      cam = { k, cx: start.cx + (goal.cx - start.cx) * f }
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  })

  /** A value on the line, in screen pixels. */
  const sx = (v: number) => (v - cam.cx) * cam.k + width / 2
  /** Kept a little past the view, so huge zooms never draw huge shapes. */
  const clip = (x: number) => Math.max(-40, Math.min(width + 40, x))
  const visible = (a: number, b: number) => Math.max(sx(a), sx(b)) > -40 && Math.min(sx(a), sx(b)) < width + 40

  // ——— the layout, top to bottom ———
  /** Labels below the line, in rows so none overlap; the name box first, under its dot. */
  const labelLayout = $derived.by(() => {
    type Item = { n: number; x: number; w: number; row: number; box: boolean }
    const items: Item[] = []
    const rows: { a: number; b: number }[][] = []
    const place = (item: Item, fixed?: number) => {
      let row = fixed ?? 0
      if (fixed === undefined) {
        while ((rows[row] ?? []).some((r) => item.x - item.w / 2 < r.b + 6 && item.x + item.w / 2 > r.a - 6)) row++
      }
      ;(rows[row] ??= []).push({ a: item.x - item.w / 2, b: item.x + item.w / 2 })
      item.row = row
      items.push(item)
    }
    if (nameBox && current) place({ n: -1, x: sx(stops[dotAt] ?? 0), w: nameWidth, row: 0, box: true }, 0)
    for (const p of [...plotted].sort((a, b) => a.value - b.value)) {
      place({ n: p.n, x: sx(p.value), w: 16 + 11 * p.text.length, row: 0, box: false })
    }
    return { items, rows: rows.length }
  })

  const layout = $derived.by(() => {
    // Room for the name box always, so the bars keep still when it appears.
    const nameH = current ? 96 : 0
    const labelRows = Math.max(1, labelLayout.rows)
    const below = 30 + Math.max(nameH, labelRows * LABEL_ROW)
    const lane = STEPPER
    const barH = Math.max(34, Math.min(90, height - lane - 16 - below - 16))
    const total = lane + barH + 16 + below
    const top = Math.max(0, (height - total) / 2)
    const barsTop = top + lane
    const lineY = barsTop + barH + 16
    return { barH, barsTop, lineY, labelsTop: lineY + 34 }
  })

  // ——— the number being built ———
  /** Bar `b`'s ends as values on the line: [0, 1] for the first, [−1, 0] going left. */
  const barEnds = (b: number, side = sign) => (side > 0 ? [b, b + 1] : [-(b + 1), -b])

  /** The row of wholes' outline from x1 to x2, its corners rounded only at an end that's on screen. */
  function rowOutline(x1: number, x2: number, roundLeft: boolean, roundRight: boolean) {
    const y1 = layout.barsTop
    const y2 = layout.barsTop + layout.barH
    const l = roundLeft ? Math.min(6, (x2 - x1) / 2) : 0
    const r = roundRight ? Math.min(6, (x2 - x1) / 2) : 0
    return [
      `M${x1 + l},${y1}`,
      `H${x2 - r}`,
      r ? `A${r},${r} 0 0 1 ${x2},${y1 + r}` : '',
      `V${y2 - r}`,
      r ? `A${r},${r} 0 0 1 ${x2 - r},${y2}` : '',
      `H${x1 + l}`,
      l ? `A${l},${l} 0 0 1 ${x1},${y2 - l}` : '',
      `V${y1 + l}`,
      l ? `A${l},${l} 0 0 1 ${x1 + l},${y1}` : '',
      'Z',
    ].join(' ')
  }

  /** Strip `s` of a bar cut into `d`, as values: the first strip is the one by 0. */
  function stripEnds(b: number, s: number, d: number, side = sign): [number, number] {
    const near = b + s / d
    const far = b + (s + 1) / d
    return side > 0 ? [near, far] : [-far, -near]
  }

  const bars = $derived(current?.build.bars ?? [])
  /** Wholes put on the wrong side of 0, while adding. */
  const others = $derived(current?.build.other ?? [])
  const flatStart = $derived(bars.reduce<number[]>((out, d, i) => [...out, (out[i - 1] ?? 0) + (bars[i - 1] ?? 0)], []))

  /** The sub's strips, as values, with which are shaded. */
  function subStrips(level: number) {
    if (!current) return []
    const build = current.build
    const at = build.shade
    let b = 0
    let left = at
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

  /** Every sub drawn so far: the one being worked and the ones before it. */
  const subs = $derived(current ? current.build.subs.map((_, level) => ({ level, strips: subStrips(level) })) : [])
  /** The span the sub being cut covers, as values: for its ‹ ›. */
  const subTarget = $derived.by(() => {
    if (!current || !sub) return null
    const strips = subStrips(sub.level)
    if (strips.length) return [Math.min(...strips.map((s) => s.ends[0])), Math.max(...strips.map((s) => s.ends[1]))]
    return null
  })

  // ——— adding wholes: + spots, ‹ › and × ———
  type Whole = { side: number; b: number; d: number }
  const wholes: Whole[] = $derived([
    ...bars.map((d, b) => ({ side: sign, b, d })),
    ...others.map((d, b) => ({ side: -sign, b, d })),
  ])
  /** The + spots sit at the view's edges, so they stay put as wholes are added. */
  const spots = $derived(
    width < 600 ? { edge: 4, w: 52, gap: 18 } : { edge: MARGIN, w: Math.min(200, width * 0.16), gap: 22 },
  )
  /** Wide enough for every whole to have its own ‹ ›; else only the one pointed at or used last. */
  const roomy = $derived(cam.k >= 170)
  /** The whole under the mouse, and the last one tapped, cut or added. */
  let hovered = $state<{ side: number; b: number } | null>(null)
  let chosen = $state<{ side: number; b: number } | null>(null)
  const same = (a: { side: number; b: number } | null, w: { side: number; b: number }) => a?.side === w.side && a.b === w.b
  const active = $derived(
    wholes.find((w) => same(hovered, w)) ?? wholes.find((w) => same(chosen, w)) ?? wholes[bars.length - 1] ?? wholes[wholes.length - 1],
  )
  const sideName = (w: { side: number; b: number }) => `Whole ${w.b + 1}${w.side < 0 ? ' left of 0' : ''}`

  /** The whole at a point, counting the row of buttons over it. */
  function wholeAt(event: PointerEvent): { side: number; b: number } | null | 'keep' {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const y = event.clientY - rect.top
    if (y < layout.barsTop - STEPPER || y > layout.barsTop + layout.barH + 6) return null
    // One ‹ › reaches over its neighbours: moving to it keeps its own whole.
    if (y < layout.barsTop && !roomy) return 'keep'
    const v = cam.cx + (event.clientX - rect.left - width / 2) / cam.k
    if (v <= ends.from || v >= ends.to) return null
    return { side: v < 0 ? -1 : 1, b: Math.floor(Math.abs(v)) }
  }
  function point(event: PointerEvent) {
    if (!onRemove) return
    const at = wholeAt(event)
    if (at === 'keep') return
    if (event.pointerType === 'mouse') hovered = at
    else if (event.type === 'pointerdown' && at) chosen = at
  }

  function add(side: number) {
    chosen = { side, b: side === sign ? bars.length : others.length }
    onAdd?.(side)
  }
  function cutWhole(w: Whole, delta: number) {
    chosen = { side: w.side, b: w.b }
    onCut?.(w.side, w.b, delta)
  }
  function remove(w: Whole) {
    hovered = null
    chosen = w.b > 0 ? { side: w.side, b: w.b - 1 } : null
    onRemove?.(w.side, w.b)
  }

  // ——— ticks and their labels ———
  /** The line's ends: the whole problem's, or, while building, 0 and the wholes built so far. */
  const ends = $derived.by(() => {
    if (!building || !current) return { from, to }
    const n = current.build.bars.length
    const m = current.build.other?.length ?? 0
    return sign > 0 ? { from: -m, to: n } : { from: -n, to: m }
  })
  const wholeTicks = $derived(range(ends.to - ends.from + 1).map((i) => ends.from + i))

  /** Ticks under cuts: every strip edge of every bar, then of each sub. */
  const cutTicks = $derived.by(() => {
    const out: number[] = []
    bars.forEach((d, b) => {
      for (let s = 1; s < d; s++) out.push(stripEnds(b, s, d)[sign > 0 ? 0 : 1])
    })
    others.forEach((d, b) => {
      for (let s = 1; s < d; s++) out.push(-sign * (b + s / d))
    })
    for (const s of subs) for (const strip of s.strips.slice(1)) out.push(sign > 0 ? strip.ends[0] : strip.ends[1])
    return out
  })

  /** Zoomed into a sub's span: only its two ends are labelled. */
  const spanEnds = $derived.by(() => {
    if (focus.kind !== 'span' || !current) return null
    const a = sign * focus.from
    const b = sign * (focus.from + focus.size)
    return [Math.min(a, b), Math.max(a, b)]
  })

  const decimalText = (v: number) => {
    const t = (Math.round(Math.abs(v) * 1000) / 1000).toString()
    return `${v < 0 ? '−' : ''}${t}`
  }
  const wholeText = (v: number) => (v < 0 ? `−${-v}` : String(v))

  // ——— the dot ———
  /** Where the dot is drawn, and how high in its hop. */
  let dot = $state({ x: 0, lift: 0 })
  let hopFrame = 0
  let shownAt = -1
  let shownStops = ''

  $effect(() => {
    const list = stops
    const at = dotAt
    // The same stops come back as a new list whenever the shading changes; only new
    // places (a new number or level) make the dot jump straight there.
    const key = list.join(',')
    if (key !== shownStops || shownAt < 0 || reduceMotion) {
      shownStops = key
      shownAt = at
      cancelAnimationFrame(hopFrame)
      dot = { x: list[at] ?? 0, lift: 0 }
      return
    }
    if (at === shownAt) return
    const path: number[] = []
    const dir = at > shownAt ? 1 : -1
    for (let i = shownAt + dir; i !== at + dir; i += dir) path.push(i)
    let fromX = untrack(() => dot.x)
    let index = 0
    const per = Math.max(90, 220 - path.length * 12)
    let began = performance.now()
    cancelAnimationFrame(hopFrame)
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / per)
      const toX = list[path[index]] ?? 0
      dot = { x: fromX + (toX - fromX) * t, lift: Math.sin(Math.PI * t) }
      if (t >= 1) {
        shownAt = path[index]
        fromX = toX
        index++
        began = now
        if (index >= path.length) {
          dot = { x: toX, lift: 0 }
          return
        }
      }
      hopFrame = requestAnimationFrame(step)
    }
    hopFrame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(hopFrame)
  })

  /** A hop's height: half a strip on screen, never more than 28px. */
  const hopHeight = $derived(Math.min(28, Math.max(10, ((stops[1] ?? 0) - (stops[0] ?? 0)) * cam.k * 0.4)))

  // ——— tapping and dragging ———
  let svg: SVGSVGElement | undefined = $state()
  let drag: { pointer: number; on: boolean; sub: boolean; last: number } | null = null

  function hit(clientX: number, clientY: number): { sub: boolean; strip: number } | null {
    if (!svg || !current) return null
    const rect = svg.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    if (y < layout.barsTop - 10 || y > layout.barsTop + layout.barH + 10) return null
    const v = cam.cx + (x - width / 2) / cam.k
    if (sub && !sub.cutting && onSubStrip) {
      const strip = subStrips(sub.level).find((s) => v >= s.ends[0] && v <= s.ends[1])
      return strip ? { sub: true, strip: strip.k } : null
    }
    const dist = v * sign
    const b = Math.floor(dist)
    if (b < 0 || b >= bars.length) return null
    const s = Math.min(bars[b] - 1, Math.floor((dist - b) * bars[b]))
    return { sub: false, strip: flatStart[b] + s }
  }

  const shadedFlat = (flat: number) => (current ? flat < current.build.shade : false)
  const shadedSub = (k: number) => (current && sub ? k < (current.build.subs[sub.level]?.shade ?? 0) : false)

  /** Place: the tick nearest a tap on the line, if one is close enough; else where it landed. */
  function placeAt(clientX: number, clientY: number): number | null {
    if (!svg) return null
    const rect = svg.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    if (y < layout.lineY - 34 || y > layout.lineY + 44) return null
    const ticks = [...wholeTicks, ...cutTicks, ...(spanEnds ?? [])].filter((v) => sx(v) > -10 && sx(v) < width + 10)
    let best: number | null = null
    for (const v of ticks) if (best === null || Math.abs(sx(v) - x) < Math.abs(sx(best) - x)) best = v
    if (best !== null && Math.abs(sx(best) - x) <= 22) return best
    return cam.cx + (x - width / 2) / cam.k
  }

  function down(event: PointerEvent) {
    if (onPlace) {
      const v = placeAt(event.clientX, event.clientY)
      if (v === null) return
      event.preventDefault()
      return onPlace(v)
    }
    const at = hit(event.clientX, event.clientY)
    if (!at) return
    if (at.sub ? !onSubStrip : !onStrip) return
    event.preventDefault()
    const on = at.sub ? !shadedSub(at.strip) : !shadedFlat(at.strip)
    drag = { pointer: event.pointerId, on, sub: at.sub, last: at.strip }
    svg?.setPointerCapture(event.pointerId)
    if (at.sub) onSubStrip?.(at.strip, 'tap', on)
    else onStrip?.(at.strip, 'tap', on)
  }

  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return
    const at = hit(event.clientX, event.clientY)
    if (!at || at.sub !== drag.sub || at.strip === drag.last) return
    drag.last = at.strip
    if (at.sub) onSubStrip?.(at.strip, 'drag', drag.on)
    else onStrip?.(at.strip, 'drag', drag.on)
  }

  function up(event: PointerEvent) {
    if (drag?.pointer === event.pointerId) drag = null
  }

  const labelSize = (w: number, h: number) => Math.min(15, w * 0.36, h * 0.3)
  const picking = $derived(!!onStrip || !!onSubStrip || !!onPlace)
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="stage"
  bind:clientWidth={width}
  bind:clientHeight={height}
  onpointermove={point}
  onpointerdown={point}
  onpointerleave={() => (hovered = null)}
>
  {#if width && height}
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <svg
      bind:this={svg}
      class:picking
      {width}
      {height}
      viewBox={`0 0 ${width} ${height}`}
      onpointerdown={down}
      onpointermove={move}
      onpointerup={up}
      onpointercancel={up}
    >
      {#if adding}
        <line
          class="zero-line"
          x1={sx(0)}
          x2={sx(0)}
          y1={layout.barsTop - STEPPER}
          y2={layout.lineY + (wholes.length ? 0 : 8)}
          transition:fade={{ duration: 200 }}
        />
      {/if}
      {#if current}
        {#key current.n}
          <g class="build" in:fade={{ duration: 400, delay: 150 }} out:fade={{ duration: 450 }}>
            {#each bars as d, b (b)}
              {@const [a, c] = barEnds(b)}
              {#if visible(a, c)}
                {@const x1 = clip(sx(a))}
                {@const x2 = clip(sx(c))}
                <g class="bar">
                  <rect class="bar-fill" x={x1} y={layout.barsTop} width={Math.max(0, x2 - x1)} height={layout.barH} />
                  {#each range(d) as s (s)}
                    {@const [p, q] = stripEnds(b, s, d)}
                    {@const flat = flatStart[b] + s}
                    {#if visible(p, q)}
                      {@const px = clip(sx(p))}
                      {@const qx = clip(sx(q))}
                      <rect
                        class="strip"
                        class:shaded={shadedFlat(flat)}
                        class:pulse={!!pulseStrip && !pulseStrip.sub && pulseStrip.strip === flat}
                        x={px}
                        y={layout.barsTop}
                        width={Math.max(0, qx - px)}
                        height={layout.barH}
                        style={`--colour: ${colour}`}
                      />
                      {#if labels && !(sub && s === (current.build.shade - flatStart[b]))}
                        {@const size = labelSize(qx - px, layout.barH)}
                        {#if size >= 9}
                          <text class="strip-label" x={(px + qx) / 2} y={layout.barsTop + layout.barH / 2} font-size={size}
                            >{d === 1 ? '1' : `1/${d}`}</text
                          >
                        {/if}
                      {/if}
                      {#if s > 0}
                        {@const edge = sign > 0 ? px : qx}
                        <line class="strip-line" x1={edge} x2={edge} y1={layout.barsTop} y2={layout.barsTop + layout.barH} />
                      {/if}
                    {/if}
                  {/each}
                </g>
              {/if}
            {/each}

            {#if others.length}
              {@const far = -sign * others.length}
              {@const x1 = sx(Math.min(0, far))}
              {@const x2 = sx(Math.max(0, far))}
              <rect class="bar-fill" x={x1} y={layout.barsTop} width={x2 - x1} height={layout.barH} />
              {#each others as d, b (b)}
                {#each range(d) as s (s)}
                  {#if s > 0}
                    {@const x = sx(-sign * (b + s / d))}
                    <line class="strip-line" x1={x} x2={x} y1={layout.barsTop} y2={layout.barsTop + layout.barH} />
                  {/if}
                {/each}
                {#if b > 0}
                  <line class="outline join" x1={sx(-sign * b)} x2={sx(-sign * b)} y1={layout.barsTop} y2={layout.barsTop + layout.barH} />
                {/if}
              {/each}
              <path class="outline" d={rowOutline(x1, x2, true, true)} />
            {/if}

            {#each subs as s (s.level)}
              {#each s.strips as strip (strip.k)}
                {#if visible(strip.ends[0], strip.ends[1])}
                  {@const px = clip(sx(strip.ends[0]))}
                  {@const qx = clip(sx(strip.ends[1]))}
                  <rect
                    class="strip sub"
                    class:shaded={strip.shaded}
                    class:pulse={!!pulseStrip && pulseStrip.sub && sub?.level === s.level && pulseStrip.strip === strip.k}
                    x={px}
                    y={layout.barsTop}
                    width={Math.max(0, qx - px)}
                    height={layout.barH}
                    style={`--colour: ${colour}`}
                  />
                  {#if strip.k > 0}
                    {@const edge = sign > 0 ? px : qx}
                    <line class="strip-line" x1={edge} x2={edge} y1={layout.barsTop} y2={layout.barsTop + layout.barH} />
                  {/if}
                  {#if labels && s.level === (sub?.level ?? -1)}
                    {@const size = labelSize(qx - px, layout.barH)}
                    {#if size >= 9}
                      <text class="strip-label" x={(px + qx) / 2} y={layout.barsTop + layout.barH / 2} font-size={size}
                        >1/{s.level === 0 ? 100 : 1000}</text
                      >
                    {/if}
                  {/if}
                {/if}
              {/each}
            {/each}

            <!-- The outlines on top. The wholes sit flush, as Dividing fractions' bars do: one
                 outline round the row, rounded only at its ends, and one bold line where two
                 wholes meet; then the sub's strip edges bold. -->
            {#if bars.length}
              {@const ends = [barEnds(0), barEnds(bars.length - 1)].flat()}
              {@const lo = Math.min(...ends)}
              {@const hi = Math.max(...ends)}
              {#if visible(lo, hi)}
                {@const x1 = sx(lo)}
                {@const x2 = sx(hi)}
                <path class="outline" d={rowOutline(Math.max(-40, x1), Math.min(width + 40, x2), x1 >= -40, x2 <= width + 40)} />
              {/if}
              {#each bars.slice(1) as _, j (j)}
                {@const v = sign * (j + 1)}
                {#if sx(v) > -10 && sx(v) < width + 10}
                  <line class="outline join" x1={sx(v)} x2={sx(v)} y1={layout.barsTop} y2={layout.barsTop + layout.barH} />
                {/if}
              {/each}
            {/if}
            {#each subs.filter((x) => x.level === sub?.level) as s (s.level)}
              {#if s.strips.length}
                {@const a = s.strips[0].ends[0]}
                {@const c = s.strips[s.strips.length - 1].ends[1]}
                {@const lo = Math.min(a, c, ...s.strips.map((t) => t.ends[0]))}
                {@const hi = Math.max(a, c, ...s.strips.map((t) => t.ends[1]))}
                {#if visible(lo, hi)}
                  <rect
                    class="outline sub-outline"
                    x={clip(sx(lo))}
                    y={layout.barsTop}
                    width={Math.max(0, clip(sx(hi)) - clip(sx(lo)))}
                    height={layout.barH}
                  />
                {/if}
              {/if}
            {/each}

            <!-- Every cut is a tick on the line below it, as it's made. -->
            {#each cutTicks as v, i (i)}
              {#if sx(v) > -10 && sx(v) < width + 10}
                <line class="tick cut" data-v={v} x1={sx(v)} x2={sx(v)} y1={layout.lineY - 7} y2={layout.lineY + 7} />
              {/if}
            {/each}
          </g>
        {/key}
      {/if}

      <!-- With no wholes yet there's only 0, not a line: a stub there would look like a plus. -->
      {#if ends.to > ends.from}
      <line class="line" x1={clip(sx(ends.from) - 14)} x2={clip(sx(ends.to) + 14)} y1={layout.lineY} y2={layout.lineY} />
      {/if}
      {#each wholeTicks as v (v)}
        {#if sx(v) > -20 && sx(v) < width + 20}
          {#if ends.to > ends.from}<line class="tick whole" class:zero={v === 0} data-v={v} x1={sx(v)} x2={sx(v)} y1={layout.lineY - 11} y2={layout.lineY + 11} />{/if}
          {#if !spanEnds}
            <text class="tick-label" class:zero={v === 0} x={sx(v)} y={layout.lineY + 28}>{wholeText(v)}</text>
          {/if}
        {/if}
      {/each}
      {#if spanEnds}
        {#each spanEnds as v, i (i)}
          <line class="tick whole" data-v={v} x1={sx(v)} x2={sx(v)} y1={layout.lineY - 11} y2={layout.lineY + 11} />
          <text class="tick-label" x={sx(v)} y={layout.lineY + 28}>{Number.isInteger(Math.round(v * 1000) / 1000) ? wholeText(Math.round(v)) : decimalText(v)}</text>
        {/each}
      {/if}

      <!-- The dots, away while the wholes are worked. Named numbers' dots stay after that. -->
      <g class="dots" class:away={building}>
      {#each plotted as p (p.n)}
        {#if sx(p.value) > -20 && sx(p.value) < width + 20}
          <circle class="dot plotted" class:picked={picked.has(p.n)} cx={sx(p.value)} cy={layout.lineY} r="8" />
        {/if}
      {/each}

      {#if pulseTick !== null && sx(pulseTick) > -10 && sx(pulseTick) < width + 10}
        <line class="tick pulse" x1={sx(pulseTick)} x2={sx(pulseTick)} y1={layout.lineY - 14} y2={layout.lineY + 14} />
      {/if}

      {#if current}
        <circle class="dot current" cx={sx(dot.x)} cy={layout.lineY - dot.lift * hopHeight} r="10" />
      {/if}
      </g>
    </svg>

    <!-- ‹ › over each bar while building it. -->
    {#if onCut && current}
      {#each wholes as w (`${w.side}:${w.b}`)}
        {#if roomy || w === active}
          {@const mid = sx(w.side * (w.b + 0.5))}
          {@const pulse = w.side === sign ? cutPulse.get(w.b) : undefined}
          <div class="stepper" style={`left: ${Math.max(76, Math.min(width - 76, mid))}px; top: ${layout.barsTop - STEPPER + 4}px`}>
            <button type="button" class:pulse={pulse === 'down'} aria-label={`${sideName(w)}: fewer strips`} disabled={w.d <= 1} onclick={() => cutWhole(w, -1)}>‹</button>
            <span class="name">{w.d === 1 ? 'whole' : stripWord(w.d)}</span>
            <button type="button" class:pulse={pulse === 'up'} aria-label={`${sideName(w)}: more strips`} onclick={() => cutWhole(w, 1)}>›</button>
          </div>
        {/if}
      {/each}
    {/if}

    {#if adding && current}
      <!-- × at a whole's upper right: on the one pointed at, or on a touch screen the one used last. -->
      {#if onRemove}
        {#each wholes as w (`${w.side}:${w.b}`)}
          {@const x1 = sx(w.side > 0 ? w.b : -w.b - 1)}
          {@const beside = cam.k >= 250}
          {@const pulse = pulseRemove === w.side && w.b === (w.side === sign ? bars : others).length - 1}
          <button
            type="button"
            class="remove"
            class:shown={same(hovered, w) || pulse}
            class:last={w === active && !hovered}
            class:pulse
            aria-label={`Remove ${sideName(w).toLowerCase()}`}
            style={`left: ${beside ? x1 + cam.k - 16 : Math.max(x1 + cam.k / 2, x1 + cam.k - 19)}px; top: ${beside ? layout.barsTop - 24 : layout.barsTop + 19}px`}
            onclick={() => remove(w)}
          >
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2 10 10M10 2 2 10" /></svg>
          </button>
        {/each}
      {/if}

      {#each bothSides ? [-1, 1] : [1] as side (side)}
        <button
          type="button"
          class="spot"
          class:pulse={pulseAdd === side}
          aria-label={side < 0 ? 'Add a whole left of 0' : 'Add a whole right of 0'}
          disabled={!onAdd}
          style={`${side < 0 ? 'left' : 'right'}: ${spots.edge}px; width: ${wholes.length ? spots.w : bothSides ? width / 2 - spots.edge - spots.gap : width - spots.edge - spots.gap - Math.max(spots.edge, 20)}px; top: ${layout.barsTop}px; height: ${layout.barH}px`}
          onclick={() => add(side)}
          transition:fade={{ duration: reduceMotion ? 0 : SPOTS_FADE }}>+</button
        >
      {/each}
    {/if}

    <!-- The sub's own ‹ ›, over the strip it cuts. -->
    {#if sub?.cutting && onSubCut && subTarget && current}
      {@const den = current.build.subs[sub.level]?.denominator ?? 1}
      {@const mid = Math.max(70, Math.min(width - 70, (sx(subTarget[0]) + sx(subTarget[1])) / 2))}
      <div class="stepper" style={`left: ${mid}px; top: ${layout.barsTop - STEPPER + 4}px`}>
        <button type="button" class:pulse={subPulse === 'down'} aria-label="Fewer strips" disabled={den <= 1} onclick={() => onSubCut?.(-1)}>‹</button>
        <span class="name">{den === 1 ? (sub.level === 0 ? 'tenth' : 'hundredth') : den === 10 ? subWord(sub.level) : `${den} strips`}</span>
        <button type="button" class:pulse={subPulse === 'up'} aria-label="More strips" onclick={() => onSubCut?.(1)}>›</button>
      </div>
    {/if}

    <!-- Labels under the line: named numbers, and the name box under the dot. -->
    <div class="labels" class:away={building}>
    {#each labelLayout.items as item (item.n)}
      {@const y = layout.labelsTop + item.row * LABEL_ROW}
      {#if item.box}
        <div class="name-box" style={`left: ${Math.max(item.w / 2 + 4, Math.min(width - item.w / 2 - 4, item.x))}px; top: ${layout.lineY + 16}px`}>
          {@render nameBox?.()}
        </div>
      {:else}
        {@const p = plotted.find((q) => q.n === item.n)!}
        {#if item.row > 0}
          <div class="leader" style={`left: ${item.x}px; top: ${layout.lineY + 10}px; height: ${y - layout.lineY - 10}px`}></div>
        {/if}
        {#if onLabel}
          <button
            type="button"
            class="label tappable"
            class:picked={picked.has(p.n)}
            class:pulse={pulseLabels.has(p.n)}
            style={`left: ${item.x}px; top: ${y}px`}
            aria-label={`Pick ${p.text}`}
            onclick={() => onLabel(p.n)}>{p.text}</button
          >
        {:else}
          <div class="label" class:picked={picked.has(p.n)} style={`left: ${item.x}px; top: ${y}px`}>{p.text}</div>
        {/if}
      {/if}
    {/each}
    </div>
  {/if}
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    overflow: hidden;
  }

  svg {
    position: absolute;
    inset: 0;
    display: block;
    overflow: visible;
  }

  /* The dots and labels come in at Place. */
  .dots,
  .labels {
    transition:
      transform 0.45s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.35s;
  }

  .dots.away,
  .labels.away {
    opacity: 0;
    transform: translateY(36px);
    pointer-events: none;
  }

  .labels {
    position: absolute;
    inset: 0;
    pointer-events: none;
  }

  .labels > :global(*) {
    pointer-events: auto;
  }

  .tick.pulse {
    stroke: #ffd23f;
    stroke-width: 6;
    stroke-linecap: round;
    animation: tick-pulse 1s ease-in-out infinite;
  }

  @keyframes tick-pulse {
    50% {
      opacity: 0.35;
    }
  }

  svg.picking {
    touch-action: none;
    cursor: pointer;
  }

  .bar-fill {
    fill: #fff;
  }

  .strip {
    fill: transparent;
    transition: fill 0.15s;
  }

  .strip.shaded {
    fill: var(--colour);
  }

  .strip.sub {
    fill: #fff;
  }

  .strip.sub.shaded {
    fill: var(--colour);
  }

  .strip.pulse {
    animation: strip-pulse 1s ease-in-out infinite;
  }

  @keyframes strip-pulse {
    50% {
      fill: #ffd23f;
    }
  }

  .strip-line {
    stroke: color-mix(in srgb, var(--ink) 38%, transparent);
    stroke-width: 1.5;
  }

  .outline {
    fill: none;
    stroke: var(--ink);
    stroke-width: 3;
    pointer-events: none;
  }

  .sub-outline {
    stroke: var(--accent);
    stroke-width: 3;
  }

  .strip-label {
    fill: var(--ink);
    opacity: 0.32;
    font-family: var(--font);
    font-weight: 700;
    text-anchor: middle;
    dominant-baseline: central;
    pointer-events: none;
    user-select: none;
  }

  .line {
    stroke: var(--ink);
    stroke-width: 3;
    stroke-linecap: round;
  }

  .tick {
    stroke: var(--ink);
    stroke-linecap: round;
  }

  .tick.whole {
    stroke-width: 3;
  }

  .tick.cut {
    stroke-width: 2;
    opacity: 0.6;
  }

  .tick-label {
    fill: var(--ink);
    font: 700 17px var(--font);
    text-anchor: middle;
    user-select: none;
  }

  .tick-label.zero,
  .tick.zero {
    font-weight: 800;
  }

  .dot {
    stroke: #fff;
    stroke-width: 3;
  }

  .dot.current {
    fill: var(--accent);
    filter: drop-shadow(0 2px 3px #2b2b3a40);
  }

  .dot.plotted {
    fill: var(--ink);
    transition: fill 0.2s;
  }

  .dot.plotted.picked {
    fill: var(--go);
  }

  .zero-line {
    stroke: var(--ink);
    stroke-width: 2;
    stroke-dasharray: 6 7;
    stroke-linecap: round;
    opacity: 0.45;
  }

  /* Where the next whole goes, on either side of 0. */
  .spot {
    position: absolute;
    z-index: 1;
    display: grid;
    place-items: center;
    padding: 0 0 4px;
    border: 3px dashed #2b2b3a66;
    border-radius: 8px;
    background: var(--bg);
    color: var(--ink);
    font: 700 36px/1 var(--font);
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    transition:
      width 0.3s,
      border-color 0.15s,
      color 0.15s;
  }

  .spot:disabled {
    cursor: default;
  }

  @media (hover: hover) {
    .spot:not(:disabled):hover {
      border-color: var(--accent);
      color: var(--accent);
    }
  }

  .remove {
    position: absolute;
    z-index: 3;
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: var(--ink);
    transform: translate(-50%, -50%);
    opacity: 0;
    pointer-events: none;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .remove svg {
    position: static;
    stroke: #fff;
    stroke-width: 2.4;
    stroke-linecap: round;
  }

  .remove:hover {
    background: #d9363e;
  }

  .remove.shown,
  .remove:focus-visible {
    opacity: 1;
    pointer-events: auto;
  }

  /* No hovering on a touch screen: the whole used last shows its ×. */
  @media (hover: none) {
    .remove.last {
      opacity: 1;
      pointer-events: auto;
    }
  }

  .spot.pulse,
  .remove.pulse {
    animation: spot-pulse 1s ease-in-out infinite;
  }

  @keyframes spot-pulse {
    50% {
      box-shadow: 0 0 0 6px #ffd23f;
    }
  }

  .stepper {
    position: absolute;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    z-index: 2;
  }

  .stepper button {
    width: 34px;
    height: 34px;
    flex: none;
    border: none;
    border-radius: 50%;
    background: var(--ink);
    color: #fff;
    font: 700 26px/1 var(--font);
    padding: 0 0 3px;
    box-shadow: 0 3px 0 #00000033;
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .stepper button:active {
    transform: translateY(2px);
    box-shadow: 0 1px 0 #00000033;
  }

  .stepper button:disabled {
    visibility: hidden;
  }

  .stepper button.pulse {
    animation: button-pulse 1s ease-in-out infinite;
  }

  @keyframes button-pulse {
    50% {
      transform: scale(1.18);
      box-shadow: 0 0 0 6px #ffd23f;
    }
  }

  .stepper .name {
    width: 6.2em;
    text-align: center;
    font: 700 17px/1 var(--font);
    color: var(--ink);
    white-space: nowrap;
  }

  .label {
    position: absolute;
    z-index: 1;
    transform: translateX(-50%);
    margin: 0;
    padding: 4px 10px;
    border: 2px solid transparent;
    border-radius: 999px;
    background: #fff;
    box-shadow: 0 2px 8px #2b2b3a1f;
    color: var(--ink);
    font: 700 18px/1.1 var(--font);
    white-space: nowrap;
    animation: label-in 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .label.tappable {
    cursor: pointer;
    touch-action: manipulation;
    border-color: #2b2b3a26;
  }

  .label.picked {
    background: var(--go);
    color: #fff;
    border-color: var(--go);
  }

  .label.pulse {
    animation: label-pulse 1s ease-in-out infinite;
  }

  @keyframes label-pulse {
    50% {
      box-shadow: 0 0 0 6px #ffd23f;
    }
  }

  @keyframes label-in {
    from {
      transform: translateX(-50%) scale(0.6);
      opacity: 0;
    }
  }

  /* Behind every chip, so a label pushed down a row never has a line across the one above. */
  .leader {
    position: absolute;
    z-index: 0;
    width: 0;
    border-left: 2px dotted #2b2b3a55;
  }

  .name-box {
    position: absolute;
    transform: translateX(-50%);
    z-index: 3;
  }

  @media (prefers-reduced-motion: reduce) {
    .dots,
    .labels {
      transition: none;
    }

    .label,
    .label.pulse,
    .strip.pulse,
    .stepper button.pulse,
    .spot.pulse,
    .remove.pulse {
      animation: none;
    }

    .spot {
      transition: none;
    }
  }
</style>
