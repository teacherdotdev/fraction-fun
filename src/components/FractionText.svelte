<!-- "1/4", "−1/2" or "1 1/2" in a drawing (SVG), its fraction stacked, centered on a point. In the fill of what it's in. -->
<script lang="ts">
  type Props = { text: string; x: number; y: number; size: number }

  let { text, x, y, size }: Props = $props()

  const parts = $derived.by(() => {
    const [, whole, top, bottom] = /^(\D?(?:\d+(?= ))?) ?(\d+)\/(\d+)$/.exec(text) ?? []
    return top ? { whole, top, bottom } : null
  })
  /** About a digit's width. */
  const digit = $derived(size * 0.6)
  const bar = $derived(parts ? Math.max(parts.top.length, parts.bottom.length) * digit + size * 0.2 : 0)
  const before = $derived(parts?.whole ? parts.whole.length * digit + size * 0.15 : 0)
  const mid = $derived(x + before / 2)
</script>

<g font-size={size} text-anchor="middle" dominant-baseline="central" role="img" aria-label={text}>
  {#if parts}
    {#if parts.whole}<text x={mid - bar / 2 - before / 2} {y}>{parts.whole}</text>{/if}
    <text x={mid} y={y - size * 0.56}>{parts.top}</text>
    <rect x={mid - bar / 2} y={y - size * 0.045} width={bar} height={size * 0.09} />
    <text x={mid} y={y + size * 0.62}>{parts.bottom}</text>
  {:else}
    <text {x} {y}>{text}</text>
  {/if}
</g>

<style>
  text {
    font-size: inherit;
    text-anchor: inherit;
    dominant-baseline: inherit;
  }
</style>
