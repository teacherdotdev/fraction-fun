<script lang="ts">
  // Comparing numbers' island: the whole problem. Full screen as the problem begins, it's
  // "Place and compare these numbers" with the numbers centered under it, "1/2, 1.17, 0.2";
  // pinned top-middle after that, just the numbers. The number being built is lit up,
  // numbers already placed look done, and during a comparison its two numbers are lit.
  // Fractions are stacked, as on paper.
  import { onMount } from 'svelte'
  import { formatNumber, type Num } from '../lib/compare'
  import { decimalSegments, type DecimalPart } from '../lib/compareSteps'
  import type { IslandMode } from './Island.svelte'

  type Props = {
    /** "Place these numbers:" or "Place and compare these numbers:". */
    words: string
    numbers: Num[]
    mode: IslandMode
    /** The numbers lit up: the one being built, or the two being compared. */
    lit?: number[]
    /** A decimal built place by place: just this part of number `n` is lit (its wholes, or one digit). */
    part?: { n: number; part: DecimalPart } | null
    /** The numbers already placed. */
    done?: number[]
  }

  let { words, numbers, mode, lit = [], done = [], part = null }: Props = $props()

  let width = $state(innerWidth)
  let height = $state(innerHeight)
  let ready = $state(false)

  const short = $derived(height <= 720)
  /** How wide text is, in ems: words by their letters, stacked fractions by their widest number. */
  const em = (text: string) => text.length * 0.56
  const numberLength = (p: Num) => {
    const minus = p.negative ? 0.5 : 0
    if (p.form === 'decimal' || p.form === 'whole') return minus + em(formatNumber(p).replace('−', ''))
    const stacked = em(String(Math.max(p.numerator, p.denominator))) * 0.75 + 0.1
    return minus + (p.form === 'mixed' ? em(String(p.whole)) + 0.08 : 0) + stacked
  }
  /** A comma and the space after it. */
  const COMMA = 0.55
  const numbersLength = $derived(numbers.reduce((sum, p, i) => sum + numberLength(p) + (i ? COMMA : 0), 0))
  /** The sentence over the numbers, a little smaller; split near the middle when one line would be too small. */
  const WORDS = 0.8
  const halves = $derived.by(() => {
    const cuts = [...words.matchAll(/ /g)].map((m) => m.index!)
    if (!cuts.length) return [words]
    const at = cuts.reduce((best, c) => (Math.abs(c - words.length / 2) < Math.abs(best - words.length / 2) ? c : best))
    return [words.slice(0, at), words.slice(at + 1)]
  })
  const fullLength = (lines: string[]) => 1.4 + Math.max(...lines.map((l) => em(l) * WORDS), numbersLength)
  const split = $derived((width - 32) / fullLength([words]) < 40)
  const wordLines = $derived(split ? halves : [words])
  const fullSize = $derived(Math.min((width - 32) / fullLength(wordLines), height * 0.13, 110))
  /** Pinned: just the numbers, in the room across the top (on a phone, clear of the corner buttons). */
  const room = $derived(width < 560 ? width - 170 : width * 0.8)
  const pinnedSize = $derived(short ? 34 : 44)
  const scale = $derived(mode === 'full' ? 1 : Math.min(pinnedSize, room / (1.4 + numbersLength)) / fullSize)
  const said = $derived(`${words} ${numbers.map(formatNumber).join(', ')}`)

  onMount(() => {
    const show = () => (ready = true)
    document.fonts?.ready.then(show)
    const fallback = setTimeout(show, 1200)
    return () => clearTimeout(fallback)
  })
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

{#snippet number(n: Num, only: DecimalPart | null)}
  {#if n.negative}<span class="minus">−</span>{/if}
  {#if n.form === 'decimal' && only !== null}
    <span>{#each decimalSegments(formatNumber(n).replace('−', ''), only) as seg, k (k)}<span class:digit-lit={seg.lit}>{seg.text}</span>{/each}</span>
  {:else if n.form === 'decimal' || n.form === 'whole'}
    <span>{formatNumber(n).replace('−', '')}</span>
  {:else}
    {#if n.form === 'mixed'}<span>{n.whole}</span>{/if}
    <span class="fraction">
      <span>{n.numerator}</span>
      <span class="bar"></span>
      <span>{n.denominator}</span>
    </span>
  {/if}
{/snippet}

<h1 class="island {mode}" class:ready style={`font-size: ${fullSize}px; --scale: ${scale}`} aria-label={said}>
  {#if mode === 'full'}
    <span class="words" aria-hidden="true">
      {#each wordLines as line, i (i)}<span>{line}</span>{/each}
    </span>
  {/if}
  <span class="numbers" aria-hidden="true">
    {#each numbers as n, i (i)}
      <span class="number" class:lit={lit.includes(i) && part?.n !== i} class:done={done.includes(i) && !lit.includes(i)} style={`--i: ${i + 1}`}>
        {@render number(n, part?.n === i ? part.part : null)}
      </span>{#if i < numbers.length - 1}<span class="comma">,</span>{/if}
    {/each}
  </span>
</h1>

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
    gap: 0.3em;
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

  .ready.full .words,
  .ready.full .number {
    animation: word-in 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
    animation-delay: calc(var(--i, 0) * 110ms + 150ms);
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

  /* Full screen: the sentence, then the numbers centered under it. */
  .full {
    flex-direction: column;
    gap: 0.15em;
  }

  .words {
    display: grid;
    justify-items: center;
    font-size: 0.8em;
    line-height: 1.1;
  }

  .numbers {
    display: inline-flex;
    align-items: center;
  }

  /* Outside the highlight, and quiet. */
  .comma {
    margin: 0 0.32em 0 -0.1em;
    color: var(--ink-soft);
    transform: translateY(0.1em);
  }

  .number {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0.08em;
    padding: 0 0.1em;
    border-radius: 0.2em;
    transition:
      background-color 0.3s,
      box-shadow 0.3s,
      color 0.3s,
      transform 0.3s;
  }

  /* As Dividing fractions' island lights up the part that matters. */
  .lit {
    background: #ffd23f;
    box-shadow:
      0.1em 0 0 #ffd23f,
      -0.1em 0 0 #ffd23f;
    transform: scale(1.12);
  }

  /* Clear of a highlight on either side. */
  .lit + .comma {
    margin-left: 0.12em;
  }

  .comma:has(+ .lit) {
    margin-right: 0.45em;
  }

  /* A decimal built place by place: just the digit being built. */
  .digit-lit {
    display: inline-block;
    padding: 0 0.04em;
    border-radius: 0.15em;
    background: #ffd23f;
    box-shadow:
      0.06em 0 0 #ffd23f,
      -0.06em 0 0 #ffd23f;
  }

  /* Placed already: muted, with a small tick. */
  .done {
    color: var(--ink-soft);
  }

  .done::after {
    content: '✓';
    position: absolute;
    top: -0.35em;
    right: -0.45em;
    color: var(--go);
    font-size: 0.45em;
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
    .ready.full .words,
    .ready.full .number {
      animation: none;
    }
  }
</style>
