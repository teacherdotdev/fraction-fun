<script lang="ts">
  // Comparing numbers' island: the whole problem, "Place and compare these numbers: 1/2
  // 1.17 0.2", full screen as the problem begins, then pinned top-middle through every step.
  // The number being built is lit up, numbers already placed look done, and during a
  // comparison its two numbers are lit. Fractions are stacked, as on paper. When it won't
  // fit on one line at a readable size (a phone), the numbers go under the words.
  import { onMount } from 'svelte'
  import { formatNumber, type Num } from '../lib/compare'
  import type { IslandMode } from './Island.svelte'

  type Props = {
    /** "Place these numbers:" or "Place and compare these numbers:". */
    words: string
    numbers: Num[]
    mode: IslandMode
    /** The numbers lit up: the one being built, or the two being compared. */
    lit?: number[]
    /** The numbers already placed. */
    done?: number[]
  }

  let { words, numbers, mode, lit = [], done = [] }: Props = $props()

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
  const GAP = 0.55
  const numbersLength = $derived(numbers.reduce((sum, p, i) => sum + numberLength(p) + (i ? GAP : 0), 0))
  /** On two lines, the words are smaller and split in two near the middle; the numbers stay big. */
  const WORDS_SMALL = 0.6
  const wordLines = $derived.by(() => {
    const cuts = [...words.matchAll(/ /g)].map((m) => m.index!)
    if (!cuts.length) return [words]
    const at = cuts.reduce((best, c) => (Math.abs(c - words.length / 2) < Math.abs(best - words.length / 2) ? c : best))
    return [words.slice(0, at), words.slice(at + 1)]
  })
  const oneLine = $derived(1.4 + em(words) + 0.3 + numbersLength)
  const twoLines = $derived(1.4 + Math.max(...wordLines.map((l) => em(l) * WORDS_SMALL), numbersLength))
  /** The room across the top: on a phone, clear of the buttons in the corners. */
  const room = $derived(width < 560 ? width - 140 : width * 0.8)
  const pinnedSize = $derived(short ? 34 : 44)
  /** Two lines when one line would shrink the pinned island below a readable size. */
  const stacked = $derived(room / oneLine < 26)
  const length = $derived(stacked ? twoLines : oneLine)
  const fullSize = $derived(Math.min((width - 32) / length, height * 0.13, 110))
  const scale = $derived(mode === 'full' ? 1 : Math.min(pinnedSize, room / length) / fullSize)
  const said = $derived(`${words} ${numbers.map(formatNumber).join(', ')}`)

  onMount(() => {
    const show = () => (ready = true)
    document.fonts?.ready.then(show)
    const fallback = setTimeout(show, 1200)
    return () => clearTimeout(fallback)
  })
</script>

<svelte:window bind:innerWidth={width} bind:innerHeight={height} />

{#snippet number(n: Num)}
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
{/snippet}

<h1 class="island {mode}" class:ready class:stacked style={`font-size: ${fullSize}px; --scale: ${scale}`} aria-label={said}>
  <span class="words" aria-hidden="true">
    {#if stacked}{#each wordLines as line, i (i)}<span class="line">{line}</span>{/each}{:else}{words}{/if}
  </span>
  <span class="numbers" aria-hidden="true">
    {#each numbers as n, i (i)}
      <span class="number" class:lit={lit.includes(i)} class:done={done.includes(i) && !lit.includes(i)} style={`--i: ${i + 1}`}>
        {@render number(n)}
      </span>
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

  /* On a phone: the words, then the numbers under them. */
  .stacked {
    flex-direction: column;
    gap: 0.08em;
    padding: 0.2em 0.6em 0.25em;
    border-radius: 0.5em;
  }

  .stacked .words {
    display: grid;
    justify-items: center;
    font-size: 0.6em;
    line-height: 1.1;
  }

  .numbers {
    display: inline-flex;
    align-items: center;
    gap: 0.55em;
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
