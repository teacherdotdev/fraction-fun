<script lang="ts">
  // Comparing numbers' stage: one number line for the whole problem, with the wholes of
  // the number being built laid out over it from 0 (leftward for a negative number).
  // While the wholes are cut and shaded the line only runs from 0 to the wholes built so
  // far, with a tick under every cut; at Name it runs out to its full length. From Shade on,
  // a line down from the end of the shading meets it at the dot. Named numbers keep their
  // dot and label.
  // Where everything is comes from lib/compareScene: heights from the screen and the whole
  // problem, the rest from one scene that one clock moves between steps. This draws it, in
  // screen pixels, so outlines stay crisp at any zoom (docs/adr/0004).
  import FractionLine from './FractionLine.svelte'
  import FractionText from './FractionText.svelte'
  import { onDestroy, untrack, type Snippet } from 'svelte'
  import { stripWord, subWord } from '../lib/compare'
  import {
    boxTop,
    boxX,
    frameFor,
    labelTop,
    lineAlpha,
    markAlpha,
    labelWidth,
    moveLength,
    moveTo,
    PART,
    partsOf,
    rowsFor,
    sameScene,
    sceneAt,
    sceneFor,
    spotsFor,
    STEPPER,
    stripEnds,
    wholesOf,
    wholeTicks,
    xOf,
    type Current,
    type Focus,
    type Mark,
    type Scene,
    type Wholes,
  } from '../lib/compareScene'

  type Props = {
    from: number
    to: number
    color: string
    labels: boolean
    /** Every number of the problem, in order; and which are named already, so keep their dot and label. */
    marks: Mark[]
    plotted: number[]
    /** The number being built, or null between numbers. */
    current: Current | null
    /** Bars: ‹ › over each bar. */
    onCut?: (side: number, bar: number, delta: number) => void
    cutPulse?: Map<number, 'down' | 'up'>
    /** Shade: a tap on a strip, or a drag over it, counted outward from 0 (-1 when dragged back past the first). */
    onStrip?: (flat: number, how: 'tap' | 'drag') => void
    /** Hundredths and thousandths: the sub being worked (its ‹ › show while cutting). */
    sub?: { level: number; cutting: boolean } | null
    onSubCut?: (delta: number) => void
    subPulse?: 'down' | 'up' | null
    onSubStrip?: (strip: number, how: 'tap' | 'drag') => void
    /** A strip to pulse on the third hint: flat across bars, or a sub's strip. */
    pulseStrip?: { sub: boolean; strip: number } | null
    /** The end of the shading, as a value: the dot, with a line down through the wholes to it. */
    dot?: number | null
    focus: Focus
    /** Bars: a dashed + spot either side of the wholes, and × on each whole. Sides are 1, right of 0, and −1, left. */
    adding?: boolean
    /** Adding: whether there's a + left of 0 too, for a problem with a negative number. */
    bothSides?: boolean
    onAdd?: (side: number, count: number) => void
    /** The most wholes a side holds. With room for many, there's a +10 too. */
    room?: number
    onRemove?: (side: number, bar: number) => void
    pulseAdd?: number | null
    /** The +10 is the one to pulse. */
    pulseTen?: boolean
    pulseRemove?: number | null
    /** While the wholes are cut and shaded: the line only runs from 0 to the wholes built, with no dots or labels. */
    building?: boolean
    /** Compare: labels the student can tap, and the ones picked. */
    onLabel?: (n: number) => void
    onLabelDown?: (event: PointerEvent, n: number) => void
    picked?: Set<number>
    pulseLabels?: Set<number>
    /** Name: the box, drawn under the dot. */
    nameBox?: Snippet
  }

  let {
    from,
    to,
    color,
    labels,
    marks,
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
    dot = null,
    focus,
    adding = false,
    bothSides = true,
    onAdd,
    onRemove,
    pulseAdd = null,
    pulseTen = false,
    room = 0,
    pulseRemove = null,
    building = false,
    onLabel,
    onLabelDown,
    picked = new Set(),
    pulseLabels = new Set(),
    nameBox,
  }: Props = $props()

  let width = $state(0)
  let height = $state(0)
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches

  const range = (n: number) => Array.from({ length: n }, (_, i) => i)

  // ——— heights: the same for the whole problem ———
  const rows = $derived(rowsFor(marks, width, from, to))
  /** Some labels are lower than others. */
  const stacked = $derived(rows.labels.some((row) => row > 0))
  const layout = $derived(frameFor(height, marks, rows))

  // ——— the scene: one clock moves everything between steps ———
  const goal = $derived(sceneFor({ width, from, to, focus, current, building, adding, guide: dot !== null, plotted }))
  let scene = $state.raw<Scene>({ k: 1, cx: 0, from: 0, to: 0, alpha: {} })
  let heading: Scene | null = null
  let atWidth = 0
  let frame = 0

  $effect.pre(() => {
    const next = goal
    if (width) untrack(() => go(next))
  })
  onDestroy(() => cancelAnimationFrame(frame))

  function go(next: Scene) {
    // Shading and typing don't move the scene: a move under way carries on.
    if (heading && atWidth === width && sameScene(heading, next)) return
    cancelAnimationFrame(frame)
    const jump = !heading || atWidth !== width || reduceMotion
    heading = next
    atWidth = width
    if (jump) {
      scene = next
      return
    }
    const move = moveTo(scene, next)
    const began = performance.now()
    const tick = (now: number) => {
      const ms = Math.max(0, now - began)
      scene = sceneAt(move, ms)
      if (ms < moveLength(move)) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }

  /** A value on the line, in screen pixels. */
  const sx = (v: number) => xOf(scene, v, width)
  /** Kept a little past the view, so huge zooms never draw huge shapes. */
  const clip = (x: number) => Math.max(-40, Math.min(width + 40, x))
  const visible = (a: number, b: number) => Math.max(sx(a), sx(b)) > -40 && Math.min(sx(a), sx(b)) < width + 40
  const onScreen = (v: number) => sx(v) > -20 && sx(v) < width + 20
  const shows = (part: string) => scene.alpha[part] ?? 0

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

  /** The line where two wholes meet: thinner when they're tiny, except every tenth. */
  const joinWidth = (n: number) => (scene.k >= 20 ? 3 : n % 10 === 0 ? 2 : scene.k < 5 ? 0 : scene.k / 14)

  // ——— the wholes: the number being built, and any still fading out ———
  type Drawn = { current: Current; dot: number | null }
  /** Each number's wholes and dot as last seen, for while they fade out. */
  let last: Record<number, Drawn> = {}
  $effect.pre(() => {
    if (current) last[current.n] = { current, dot: dot ?? untrack(() => last[current.n]?.dot ?? null) }
  })
  const drawn = $derived(
    partsOf(scene, 'build').flatMap(([n, alpha]) => {
      const now = current?.n === n
      const d = now ? { current: current!, dot: dot ?? last[n]?.dot ?? null } : last[n]
      return d ? [{ wholes: wholesOf(d.current), dot: d.dot, alpha, now }] : []
    }),
  )

  const work = $derived(current ? wholesOf(current) : null)
  const sign = $derived(work?.sign ?? 1)
  const bars = $derived(work?.bars ?? [])
  /** Wholes put on the wrong side of 0, while adding. */
  const others = $derived(work?.others ?? [])
  const flatStart = $derived(work?.flatStart ?? [])
  /** The strips of the sub being worked, and the span they cover, for its ‹ ›. */
  const subStrips = $derived((sub && work?.subs[sub.level]?.strips) || [])
  const subTarget = $derived(subStrips.length ? [Math.min(...subStrips.map((s) => s.ends[0])), Math.max(...subStrips.map((s) => s.ends[1]))] : null)

  // ——— adding wholes: + spots, ‹ › and × ———
  type Whole = { side: number; b: number; d: number }
  const wholes: Whole[] = $derived([
    ...bars.map((d, b) => ({ side: sign, b, d })),
    ...others.map((d, b) => ({ side: -sign, b, d })),
  ])
  const spots = $derived(spotsFor(width))
  /** Wide enough for every whole to have its own ‹ ›; else only the one pointed at or used last. */
  const roomy = $derived(scene.k >= 170)
  /** The whole under the mouse, and the last one tapped, cut or added. */
  let hovered = $state<{ side: number; b: number } | null>(null)
  let chosen = $state<{ side: number; b: number } | null>(null)
  const same = (a: { side: number; b: number } | null, w: { side: number; b: number }) => a?.side === w.side && a.b === w.b
  const active = $derived(
    wholes.find((w) => same(hovered, w)) ??
      wholes.find((w) => w.side === sign && cutPulse.has(w.b)) ?? wholes.find((w) => same(chosen, w)) ?? wholes[bars.length - 1] ?? wholes[wholes.length - 1],
  )
  const sideName = (w: { side: number; b: number }) => `Whole ${w.b + 1}${w.side < 0 ? ' left of 0' : ''}`

  /** The whole at a point, counting the row of buttons over it. */
  function wholeAt(event: PointerEvent): { side: number; b: number } | null | 'keep' {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
    const y = event.clientY - rect.top
    if (y < layout.barsTop - STEPPER || y > layout.barsTop + layout.barH + 6) return null
    // One ‹ › reaches over its neighbors: moving to it keeps its own whole.
    if (y < layout.barsTop && !roomy) return 'keep'
    const v = scene.cx + (event.clientX - rect.left - width / 2) / scene.k
    if (v <= goal.from || v >= goal.to) return null
    return { side: v < 0 ? -1 : 1, b: Math.floor(Math.abs(v)) }
  }
  function point(event: PointerEvent) {
    if (!onRemove) return
    const at = wholeAt(event)
    if (at === 'keep') return
    if (event.pointerType === 'mouse') hovered = at
    else if (event.type === 'pointerdown' && at) chosen = at
  }

  function add(side: number, count = 1) {
    chosen = { side, b: Math.min(room, (side === sign ? bars : others).length + count) - 1 }
    onAdd?.(side, count)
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
  const ticks = $derived(wholeTicks(scene))
  /** Zoomed in on a strip: only its two ends are labeled. */
  const spanEnds = $derived(partsOf(scene, 'end'))

  const decimalText = (v: number) => {
    const t = (Math.round(Math.abs(v) * 1000) / 1000).toString()
    return `${v < 0 ? '−' : ''}${t}`
  }
  const wholeText = (v: number) => (v < 0 ? `−${-v}` : String(v))

  // ——— tapping and dragging ———
  let svg: SVGSVGElement | undefined = $state()
  let drag: { pointer: number; sub: boolean; last: number } | null = null

  function hit(clientX: number, clientY: number): { sub: boolean; strip: number } | null {
    if (!svg || !current) return null
    const rect = svg.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    if (y < layout.barsTop - 10 || y > layout.barsTop + layout.barH + 10) return null
    const v = scene.cx + (x - width / 2) / scene.k
    if (sub && !sub.cutting && onSubStrip) {
      const strip = subStrips.find((s) => v >= s.ends[0] && v <= s.ends[1])
      return strip ? { sub: true, strip: strip.k } : null
    }
    const dist = v * sign
    const b = Math.floor(dist)
    if (b < 0 || b >= bars.length) return null
    const s = Math.min(bars[b] - 1, Math.floor((dist - b) * bars[b]))
    return { sub: false, strip: flatStart[b] + s }
  }

  function down(event: PointerEvent) {
    const at = hit(event.clientX, event.clientY)
    if (!at) return
    if (at.sub ? !onSubStrip : !onStrip) return
    event.preventDefault()
    drag = { pointer: event.pointerId, sub: at.sub, last: at.strip }
    svg?.setPointerCapture(event.pointerId)
    if (at.sub) onSubStrip?.(at.strip, 'tap')
    else onStrip?.(at.strip, 'tap')
  }

  /** The strip a drag is over, however far above or below the bars it strays: -1 before the first, the last one past the end. */
  function dragStrip(clientX: number, inSub: boolean): number | null {
    if (!svg) return null
    const v = scene.cx + (clientX - svg.getBoundingClientRect().left - width / 2) / scene.k
    const dist = v * sign
    if (inSub) {
      if (!sub) return null
      return subStrips.filter((s) => dist >= Math.min(s.ends[0] * sign, s.ends[1] * sign)).length - 1
    }
    if (dist < 0) return -1
    const b = Math.min(bars.length - 1, Math.floor(dist))
    return flatStart[b] + Math.min(bars[b] - 1, Math.floor((dist - b) * bars[b]))
  }

  /** The end of the shading follows the drag, both ways. */
  function move(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointer) return
    const strip = dragStrip(event.clientX, drag.sub)
    if (strip === null || strip === drag.last) return
    drag.last = strip
    if (drag.sub) onSubStrip?.(strip, 'drag')
    else onStrip?.(strip, 'drag')
  }

  function up(event: PointerEvent) {
    if (drag?.pointer === event.pointerId) drag = null
  }

  const labelSize = (w: number, h: number) => Math.min(15, w * 0.36, h * 0.3)
  const picking = $derived(!!onStrip || !!onSubStrip)
</script>

<!-- A number's wholes, cut and shaded, with a tick on the line under every cut. -->
{#snippet wholesArt(w: Wholes, now: boolean)}
  {@const working = now ? sub : null}
  {#each w.bars as d, b (b)}
    {@const [a, c] = stripEnds(b, 0, 1, w.sign)}
    {#if visible(a, c)}
      {@const x1 = clip(sx(a))}
      {@const x2 = clip(sx(c))}
      <g class="bar">
        <rect class="bar-fill" x={x1} y={layout.barsTop} width={Math.max(0, x2 - x1)} height={layout.barH} />
        {#each range(d) as s (s)}
          {@const [p, q] = stripEnds(b, s, d, w.sign)}
          {@const flat = w.flatStart[b] + s}
          {#if visible(p, q)}
            {@const px = clip(sx(p))}
            {@const qx = clip(sx(q))}
            <rect
              class="strip"
              class:shaded={flat < w.shade}
              class:pulse={now && !!pulseStrip && !pulseStrip.sub && pulseStrip.strip === flat}
              x={px}
              y={layout.barsTop}
              width={Math.max(0, qx - px)}
              height={layout.barH}
              style={`--color: ${color}`}
            />
            {#if labels && !(working && s === w.shade - w.flatStart[b])}
              {@const size = labelSize(qx - px, layout.barH)}
              {#if size >= 9}
                <g class="strip-label"><FractionText x={(px + qx) / 2} y={layout.barsTop + layout.barH / 2} {size} text={d === 1 ? '1' : `1/${d}`} /></g>
              {/if}
            {/if}
            {#if s > 0}
              {@const edge = w.sign > 0 ? px : qx}
              <line class="strip-line" x1={edge} x2={edge} y1={layout.barsTop} y2={layout.barsTop + layout.barH} />
            {/if}
          {/if}
        {/each}
      </g>
    {/if}
  {/each}

  {#if w.others.length}
    {@const far = -w.sign * w.others.length}
    {@const x1 = sx(Math.min(0, far))}
    {@const x2 = sx(Math.max(0, far))}
    <rect class="bar-fill" x={x1} y={layout.barsTop} width={x2 - x1} height={layout.barH} />
    {#each w.others as d, b (b)}
      {#each range(d) as s (s)}
        {#if s > 0}
          {@const x = sx(-w.sign * (b + s / d))}
          <line class="strip-line" x1={x} x2={x} y1={layout.barsTop} y2={layout.barsTop + layout.barH} />
        {/if}
      {/each}
      {#if b > 0}
        <line class="outline join" x1={sx(-w.sign * b)} x2={sx(-w.sign * b)} y1={layout.barsTop} y2={layout.barsTop + layout.barH} style:stroke-width={joinWidth(b)} />
      {/if}
    {/each}
    <path class="outline" d={rowOutline(x1, x2, true, true)} />
  {/if}

  {#each w.subs as s (s.level)}
    {#each s.strips as strip (strip.k)}
      {#if visible(strip.ends[0], strip.ends[1])}
        {@const px = clip(sx(strip.ends[0]))}
        {@const qx = clip(sx(strip.ends[1]))}
        <rect
          class="strip sub"
          class:shaded={strip.shaded}
          class:pulse={now && !!pulseStrip && pulseStrip.sub && working?.level === s.level && pulseStrip.strip === strip.k}
          x={px}
          y={layout.barsTop}
          width={Math.max(0, qx - px)}
          height={layout.barH}
          style={`--color: ${color}`}
        />
        {#if strip.k > 0}
          {@const edge = w.sign > 0 ? px : qx}
          <line class="strip-line" x1={edge} x2={edge} y1={layout.barsTop} y2={layout.barsTop + layout.barH} />
        {/if}
        {#if labels && s.level === working?.level}
          {@const size = labelSize(qx - px, layout.barH)}
          {#if size >= 9}
            <g class="strip-label"><FractionText x={(px + qx) / 2} y={layout.barsTop + layout.barH / 2} {size} text={`1/${s.level === 0 ? 100 : 1000}`} /></g>
          {/if}
        {/if}
      {/if}
    {/each}
  {/each}

  <!-- The outlines on top. The wholes sit flush, as Dividing fractions' bars do: one
       outline round the row, rounded only at its ends, and one bold line where two
       wholes meet; then the sub's strip edges bold. -->
  {#if w.bars.length}
    {@const ends = [stripEnds(0, 0, 1, w.sign), stripEnds(w.bars.length - 1, 0, 1, w.sign)].flat()}
    {@const lo = Math.min(...ends)}
    {@const hi = Math.max(...ends)}
    {#if visible(lo, hi)}
      {@const x1 = sx(lo)}
      {@const x2 = sx(hi)}
      <path class="outline" d={rowOutline(Math.max(-40, x1), Math.min(width + 40, x2), x1 >= -40, x2 <= width + 40)} />
    {/if}
    {#each w.bars.slice(1) as _, j (j)}
      {@const v = w.sign * (j + 1)}
      {#if sx(v) > -10 && sx(v) < width + 10}
        <line class="outline join" x1={sx(v)} x2={sx(v)} y1={layout.barsTop} y2={layout.barsTop + layout.barH} style:stroke-width={joinWidth(j + 1)} />
      {/if}
    {/each}
  {/if}
  {#each w.subs.filter((x) => x.level === working?.level) as s (s.level)}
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
  {#each w.cuts as v, i (i)}
    {#if sx(v) > -10 && sx(v) < width + 10}
      <line class="tick cut" data-v={v} x1={sx(v)} x2={sx(v)} y1={layout.lineY - 7} y2={layout.lineY + 7} />
    {/if}
  {/each}
{/snippet}

<!-- Down from the dot to its label or box: to every label once any has to go lower than the first row. A whole's starts under its number on the line. -->
{#snippet leader(m: Mark, top: number, alpha: number)}
  {@const from = Number.isInteger(m.value) ? 32 : 11}
  {#if top > from}
    <div class="leader" style={`left: ${sx(m.value)}px; top: ${layout.lineY + from}px; height: ${top - from}px; opacity: ${alpha}`}></div>
  {/if}
{/snippet}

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
      {#if shows(PART.adding)}
        <line
          class="zero-line"
          x1={sx(0)}
          x2={sx(0)}
          y1={layout.barsTop - STEPPER}
          y2={layout.lineY + (wholes.length ? 0 : 8)}
          opacity={shows(PART.adding)}
        />
      {/if}
      {#each drawn as d (d.wholes.n)}
        <g class="build" opacity={d.alpha}>{@render wholesArt(d.wholes, d.now)}</g>
      {/each}

      <!-- With no wholes yet there's only 0, not a line: a stub there would look like a plus. -->
      <line class="line" x1={clip(sx(scene.from) - 14)} x2={clip(sx(scene.to) + 14)} y1={layout.lineY} y2={layout.lineY} opacity={lineAlpha(scene)} />
      {#each ticks as { v, alpha } (v)}
        {#if onScreen(v)}
          <line class="tick whole" class:zero={v === 0} data-v={v} x1={sx(v)} x2={sx(v)} y1={layout.lineY - 11} y2={layout.lineY + 11} opacity={alpha * lineAlpha(scene) * markAlpha(scene, 'ticks', v)} />
          <!-- Zoomed in on a strip, a whole keeps its label only if it's an end of the strip. -->
          <text class="tick-label" class:zero={v === 0} x={sx(v)} y={layout.lineY + 28} opacity={alpha * markAlpha(scene, 'labels', v) * (shows(PART.end(v)) ? 1 : 1 - shows(PART.span))}>{wholeText(v)}</text>
        {/if}
      {/each}
      {#each spanEnds as [v, alpha] (v)}
        {#if onScreen(v) && !ticks.some((t) => t.v === v)}
          <line class="tick whole" data-v={v} x1={sx(v)} x2={sx(v)} y1={layout.lineY - 11} y2={layout.lineY + 11} opacity={alpha} />
          <text class="tick-label" x={sx(v)} y={layout.lineY + 28} opacity={alpha}>{decimalText(v)}</text>
        {/if}
      {/each}

      <!-- The named numbers' dots: away while the wholes are worked. -->
      {#each marks as m (m.n)}
        {#if shows(PART.dot(m.n)) && onScreen(m.value)}
          <circle class="dot plotted" class:picked={picked.has(m.n)} cx={sx(m.value)} cy={layout.lineY} r="8" opacity={shows(PART.dot(m.n))} />
        {/if}
      {/each}

      <!-- The end of the shading carried down to the line: where they cross is the number. -->
      {#each drawn as d (d.wholes.n)}
        {#if d.dot !== null && shows(PART.guide)}
          <g opacity={Math.min(d.alpha, shows(PART.guide))}>
            <line class="guide" x1={sx(d.dot)} x2={sx(d.dot)} y1={layout.barsTop - 16} y2={layout.lineY + 14} />
            <circle class="dot current" cx={sx(d.dot)} cy={layout.lineY} r="10" />
          </g>
        {/if}
      {/each}
    </svg>

    <!-- ‹ › over each bar while building it. -->
    {#if shows(PART.adding) && current}
      {#each wholes as w (`${w.side}:${w.b}`)}
        {@const mid = sx(w.side * (w.b + 0.5))}
        {#if w === active || (roomy && mid >= 94 && mid <= width - 94)}
          {@const pulse = w.side === sign ? cutPulse.get(w.b) : undefined}
          <div class="stepper" style={`left: ${Math.max(94, Math.min(width - 94, mid))}px; top: ${layout.barsTop - STEPPER + 4}px; opacity: ${shows(PART.adding)}`}>
            <button type="button" class:pulse={pulse === 'down'} aria-label={`${sideName(w)}: fewer strips`} disabled={w.d <= 1} onclick={() => cutWhole(w, -1)}>‹</button>
            <span class="name">{w.d === 1 ? 'whole' : stripWord(w.d)}</span>
            <button type="button" class:pulse={pulse === 'up'} aria-label={`${sideName(w)}: more strips`} onclick={() => cutWhole(w, 1)}>›</button>
          </div>
        {/if}
      {/each}
    {/if}

    {#if shows(PART.adding) && current}
      <!-- × at a whole's upper right: on the one pointed at, or on a touch screen the one used last. -->
      {#if onRemove}
        {#each wholes as w (`${w.side}:${w.b}`)}
          {@const x1 = sx(w.side > 0 ? w.b : -w.b - 1)}
          {@const beside = scene.k >= 250}
          {@const pulse = pulseRemove === w.side && w.b === (w.side === sign ? bars : others).length - 1}
          <button
            type="button"
            class="remove"
            class:shown={same(hovered, w) || pulse}
            class:last={w === active && !hovered}
            class:pulse
            aria-label={`Remove ${sideName(w).toLowerCase()}`}
            style={`--shows: ${shows(PART.adding)}; left: ${beside ? x1 + scene.k - 16 : Math.max(x1 + scene.k / 2, x1 + scene.k - 19)}px; top: ${beside ? layout.barsTop - 24 : layout.barsTop + 19}px`}
            onclick={() => remove(w)}
          >
            <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 2 10 10M10 2 2 10" /></svg>
          </button>
        {/each}
      {/if}

      {#each bothSides ? [-1, 1] : [1] as side (side)}
        <!-- Wholes that run off this side stop short of its +. -->
        {#if side < 0 ? sx(scene.from) < spots.edge + spots.w : sx(scene.to) > width - spots.edge - spots.w}
          <div
            class="cover"
            class:right={side > 0}
            style={`opacity: ${shows(PART.adding)}; width: ${spots.edge + spots.w + spots.gap}px; top: ${layout.barsTop - 3}px; height: ${layout.lineY + 36 - layout.barsTop}px`}
          ></div>
        {/if}
        <button
          type="button"
          class="spot"
          class:pulse={pulseAdd === side && !(pulseTen && room > 11)}
          aria-label={side < 0 ? 'Add a whole left of 0' : 'Add a whole right of 0'}
          disabled={!onAdd}
          style={`opacity: ${shows(PART.adding)}; ${side < 0 ? 'left' : 'right'}: ${spots.edge}px; width: ${spots.w}px; top: ${layout.barsTop}px; height: ${layout.barH}px`}
          onclick={() => add(side)}>+</button
        >
        {#if room > 11}
          <button
            type="button"
            class="ten"
            class:pulse={pulseAdd === side && pulseTen}
            aria-label={side < 0 ? 'Add 10 wholes left of 0' : 'Add 10 wholes right of 0'}
            disabled={!onAdd}
            style={`opacity: ${shows(PART.adding)}; ${side < 0 ? 'left' : 'right'}: ${spots.edge}px; width: ${spots.w}px; top: ${layout.barsTop + layout.barH + 8}px`}
            onclick={() => add(side, 10)}>+10</button
          >
        {/if}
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

    <!-- Labels under the line: named numbers, each where its Name box was. -->
    {#each marks as m, i (m.n)}
      {@const alpha = shows(PART.dot(m.n))}
      {#if alpha && onScreen(m.value)}
        {#if stacked}{@render leader(m, labelTop(rows.labels[i]), alpha)}{/if}
        {@const at = `left: ${boxX(sx(m.value), labelWidth(m.text), width)}px; top: ${layout.lineY + labelTop(rows.labels[i])}px; opacity: ${alpha}`}
        {#if onLabel}
          <button
            type="button"
            class="label tappable"
            class:picked={picked.has(m.n)}
            class:pulse={pulseLabels.has(m.n)}
            style={at}
            aria-label={`Pick ${m.text}`}
            onpointerdown={(event) => onLabelDown?.(event, m.n)}
            onclick={() => onLabel(m.n)}><FractionLine text={m.text} /></button
          >
        {:else}
          <div class="label" class:picked={picked.has(m.n)} style={at}><FractionLine text={m.text} /></div>
        {/if}
      {/if}
    {/each}
    {#if nameBox && current}
      {@const i = marks.findIndex((m) => m.n === current.n)}
      {@const m = marks[i]}
      {@render leader(m, boxTop(rows.boxes[i]), 1)}
      <div class="name-box" style={`left: ${boxX(sx(m.value), m.box.w, width)}px; top: ${layout.lineY + boxTop(rows.boxes[i])}px`}>
        {@render nameBox()}
      </div>
    {/if}
  {/if}
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    overflow-x: clip;
  }

  svg {
    position: absolute;
    inset: 0;
    display: block;
    overflow: visible;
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
    fill: var(--color);
  }

  .strip.sub {
    fill: #fff;
  }

  .strip.sub.shaded {
    fill: var(--color);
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

  .guide {
    stroke: var(--accent);
    stroke-width: 3;
    stroke-linecap: round;
    pointer-events: none;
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
    stroke-opacity: 0.45;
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

  .cover {
    position: absolute;
    left: 0;
    background: linear-gradient(to left, transparent, var(--bg) 18px);
    pointer-events: none;
  }

  .cover.right {
    right: 0;
    left: auto;
    background: linear-gradient(to right, transparent, var(--bg) 18px);
  }

  .ten {
    position: absolute;
    z-index: 1;
    height: 36px;
    padding: 0;
    border: 2px solid #2b2b3a33;
    border-radius: 8px;
    background: #fff;
    color: var(--ink);
    font: 700 18px/1 var(--font);
    cursor: pointer;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  .ten:disabled {
    cursor: default;
  }

  @media (hover: hover) {
    .ten:not(:disabled):hover {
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
    background: #d9363e;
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
    background: #b3262d;
  }

  .remove.shown,
  .remove:focus-visible {
    opacity: var(--shows);
    pointer-events: auto;
  }

  /* No hovering on a touch screen: the whole used last shows its ×. */
  @media (hover: none) {
    .remove.last {
      opacity: var(--shows);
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
    --fraction-size: 14px;

    box-sizing: border-box;
    display: grid;
    place-items: center;
    /* The same with a fraction as without. */
    height: 38px;
    transform: translateX(-50%);
    margin: 0;
    padding: 0 10px;
    border: 2px solid transparent;
    border-radius: 999px;
    background: #fff;
    box-shadow: 0 2px 8px #2b2b3a1f;
    color: var(--ink);
    font: 700 18px/1.1 var(--font);
    white-space: nowrap;
  }

  .label.tappable {
    cursor: grab;
    /* So a finger drags the number, not the page. */
    touch-action: none;
    user-select: none;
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
