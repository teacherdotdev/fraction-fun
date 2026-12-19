<script lang="ts">
  // Comparing numbers' island: "Where is 2/3?" full screen as each number begins, then
  // pinned top-middle while it's built; "Compare 1/4 and 2/3!" for each comparison; and
  // at the answer, every number in the problem. Fractions are stacked, as on paper.
  import { onMount } from 'svelte'
  import { formatNumber, type Num } from '../lib/compare'
  import type { IslandMode } from './Island.svelte'

  type Props = {
    /** Words and numbers, in order: ["Where is", 2/3, "?"]. */
    parts: (string | Num)[]
    mode: IslandMode
    /** Changes whenever the question does, so its words arrive again. */
    key: string
  }

  let { parts, mode, key }: Props = $props()

  let width = $state(innerWidth)
  let height = $state(innerHeight)
  let ready = $state(false)

  const short = $derived(height <= 720)
  /** How wide the question is, in ems: words by their letters, stacked fractions by their widest number. */
  const em = (text: string) => text.length * 0.56
  const length = $derived(
    1.4 +
      parts.reduce((sum, p) => {
        const gap = 0.25
        if (typeof p === 'string') return sum + em(p) + gap
        const minus = p.negative ? 0.5 : 0
        if (p.form === 'decimal' || p.form === 'whole') return sum + minus + em(formatNumber(p).replace('−', '')) + gap
        const stacked = em(String(Math.max(p.numerator, p.denominator))) * 0.75 + 0.1
        return sum + minus + (p.form === 'mixed' ? em(String(p.whole)) + 0.08 : 0) + stacked + gap
      }, 0),
  )
  /** The room across the top: on a phone, clear of the buttons in the corners. */
  const room = $derived(width < 560 ? width - 140 : width * 0.8)
  const fullSize = $derived(Math.min((width - 32) / length, height * 0.13, 110))
  const scale = $derived(mode === 'full' ? 1 : Math.min(short ? 34 : 44, room / length) / fullSize)
  const said = $derived(parts.map((p) => (typeof p === 'string' ? p : formatNumber(p))).join(' ').replace(/ ([?!])/g, '$1'))

  onMount(() => {
    const show = () => (ready = true)
    document.fonts?.ready.then(show)
    const fallback = setTimeout(show, 1200)
    return () => clearTimeout(fallback)
  })
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

{#snippet number(n: Num)}
  <span class="number">
    {#if n.negative}<span class="minus">−</span>{/if}
    {#if n.form === 'decimal' || n.form === 'whole'}
      <span>{formatNumber(n).replace('−', '')}</span>
    {:else}
      {#if n.form === 'mixed'}<span>{n.whole}</span>{/if}
      <span class="fraction">
        <span>{n.numerator}</span>
        <span class="bar"></span>
        <span>{n.denominator}</span>
      </span>
    {/if}
  </span>
{/snippet}

{#key key}
  <h1 class="island {mode}" class:ready style={`font-size: ${fullSize}px; --scale: ${scale}`} aria-label={said}>
    {#each parts as part, i (i)}
      <span class="word" class:mark={part === '?' || part === '!'} style={`--i: ${i}`} aria-hidden="true">
        {#if typeof part === 'string'}{part}{:else}{@render number(part)}{/if}
      </span>
    {/each}
  </h1>
{/key}

<style>
  .island {
    position: fixed;
    left: 50%;
    top: 42%;
    z-index: 5;
    margin: 0;
    padding: 0.12em 0.7em;
    border-radius: 999px;
    white-space: nowrap;
    font-family: var(--font);
    font-weight: 700;
    line-height: 1.15;
    color: var(--ink);
    display: flex;
    align-items: center;
    gap: 0.25em;
    opacity: 0;
    transform: translate(-50%, -50%) scale(var(--scale));
    transition:
      top 0.6s cubic-bezier(0.65, 0, 0.35, 1),
      transform 0.6s cubic-bezier(0.65, 0, 0.35, 1),
      background-color 0.4s,
      box-shadow 0.4s,
      opacity 0.3s;
  }

  .ready {
    opacity: 1;
  }

  .ready.full .word {
    animation: word-in 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
    animation-delay: calc(var(--i) * 110ms + 150ms);
  }

  @keyframes word-in {
    from {
      opacity: 0;
      transform: translateY(-0.6em) scale(0.6);
    }
  }

  .pinned,
  .answer {
    top: 114px;
    background: #fff;
    box-shadow: 0 0.25em 1em #2b2b3a1f;
  }

  .answer {
    top: 150px;
  }

  .word {
    display: inline-flex;
    align-items: center;
  }

  .mark {
    margin-left: -0.2em;
  }

  .number {
    display: inline-flex;
    align-items: center;
    gap: 0.08em;
  }

  .minus {
    margin-right: 0.04em;
  }

  .fraction {
    display: inline-grid;
    justify-items: center;
    font-size: 0.6em;
    line-height: 1;
  }

  .pinned .fraction,
  .answer .fraction {
    font-size: 0.75em;
  }

  .bar {
    width: 100%;
    min-width: 0.9em;
    height: 0.1em;
    margin: 0.06em 0;
    background: currentColor;
  }

  @media (max-height: 720px) {
    .pinned {
      top: 68px;
    }

    .answer {
      top: 100px;
    }
  }

  @media (max-height: 720px) and (max-width: 560px) {
    .pinned {
      top: 86px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ready.full .word {
      animation: none;
    }
  }
</style>
