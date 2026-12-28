<!--
  A box for a line of numbers and comparisons, with real fractions as they're typed: a
  bamboo-math input that takes and gives plain text, "1 1/2 < 2, 0.5".
-->
<script lang="ts" module>
  type Box = { focus: (all: boolean) => void; inFraction: (key: string) => boolean }

  /** Every math box on the page, by its element. */
  const boxes = new WeakMap<Element, Box>()

  /** Puts the caret at the end of a math box, or selects everything in it. */
  export const focusMathBox = (box: Element, all = false) => boxes.get(box)?.focus(all)

  /** Whether ↑ or ↓ goes between the top and bottom of the fraction the caret is in. */
  export const movesInFraction = (box: Element, key: string) => boxes.get(box)?.inFraction(key) ?? false
</script>

<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { MathInput } from '@bamboo-math/input-svelte'
  import type { Input } from '@bamboo-math/input/dom'
  import '@bamboo-math/input/dom/base.css'
  import '@bamboo-math/input/dom/fractions.css'
  import '@bamboo-math/input/dom/spacing.css'
  import FractionLine from './FractionLine.svelte'
  import type { RowPlan } from '../lib/compare'
  import { mathPlugins, toStrand, toText } from '../lib/mathStrand'

  type Props = {
    text: string
    label: string
    placeholder?: string
    invalid?: boolean
    /** What it means, in words, shown beside it while the caret is in it. */
    plan?: RowPlan | null
    ontext: (text: string) => void
    /** The caret has left the box. */
    onleave?: () => void
    /** Several lines were pasted. True when they were taken, so they don't go in the box. */
    onlines?: (text: string) => boolean
  }

  let { text, label, placeholder = '', invalid = false, plan = null, ontext, onleave, onlines }: Props = $props()

  /** The text the box last gave or was given: any other is a change from outside. */
  let known = untrack(() => text)
  let value = $state.raw(untrack(() => toStrand(text)))
  let input: Input | undefined = $state.raw()

  $effect(() => {
    if (text === known) return
    known = text
    value = toStrand(text)
  })

  /**
   * A real input only once it's been on screen: a set can have a thousand problems. Until
   * then the same math is only drawn.
   */
  let live = $state(false)
  let focused = $state(false)
  let place: HTMLElement | undefined = $state()
  $effect(() => {
    if (live || !place) return
    const options: IntersectionObserverInit & { scrollMargin?: string } = { rootMargin: '400px', scrollMargin: '400px' }
    const watcher = new IntersectionObserver((seen) => {
      if (seen.some(({ isIntersecting }) => isIntersecting)) live = true
    }, options)
    watcher.observe(place)
    return () => watcher.disconnect()
  })

  $effect(() => {
    if (!place) return
    boxes.set(place, {
      focus: async (all) => {
        live = true
        await tick()
        input?.focus()
        input?.act((tx) => {
          const end = { path: [], gap: tx.state.root.length }
          tx.select(all ? { anchor: { path: [], gap: 0 }, head: end } : end)
        })
      },
      inFraction: (key) => {
        const slot = input?.state.selection.head.path[0]?.slot
        return slot === (key === 'ArrowDown' ? 'numerator' : 'denominator')
      },
    })
  })

  function onpaste(event: ClipboardEvent) {
    const pasted = event.clipboardData?.getData('text/plain') ?? ''
    if (pasted.trim().split(/[\r\n]+/).length < 2 || !onlines?.(pasted)) return
    event.preventDefault()
    event.stopPropagation()
  }
</script>

<div class="math-box" class:invalid class:blank={!value.length} data-placeholder={placeholder} onpastecapture={onpaste} class:planned={focused && plan}
  onfocusin={() => (focused = true)}
  onfocusout={() => {
    focused = false
    onleave?.()
  }}
  bind:this={place}
>
  {#if live}
  <MathInput
    bind:value
    bind:input
    plugins={mathPlugins}
    grammar={null}
    aria-label={label}
    onchange={(state) => {
      known = toText(state.root)
      ontext(known)
    }}
  />
  {:else}
    <div class="drawn"><FractionLine {text} /></div>
  {/if}
  {#if focused && plan}
    <div class="plan">
      {#if plan.plot}<p>{plan.plot}</p>{/if}
      {#if plan.compares.length}
        <ol>
          {#each plan.compares as compare, i (i)}<li>{compare}</li>{/each}
        </ol>
      {/if}
      {#if plan.left}<p class="left">{plan.left}</p>{/if}
    </div>
  {/if}
</div>

<style>
  .math-box {
    position: relative;
    min-width: 0;
  }

  .math-box :global([data-math-input]) {
    --math-input-caret-width: 2px;
    --math-input-range-color: #cfe3fb;
    --math-input-range-text-color: var(--ink);
  }

  .drawn,
  .math-box :global([data-math-input]) {
    display: flex;
    box-sizing: border-box;
    align-items: center;
    width: 100%;
    min-height: 50px;
    padding: 4px 12px;
    border: 2px solid #2b2b3a1f;
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
    font: 600 18px/1.2 var(--font);
  }

  .math-box :global([data-math-input]:focus-within) {
    outline: none;
    border-color: var(--go);
  }

  .math-box {
    --plan: min(260px, 50%);
  }

  /* The box makes room for its plan beside it. */
  .planned :global([data-math-input]) {
    width: calc(100% - var(--plan));
  }

  /* A long one hangs over what's below, so no problem moves. */
  .plan {
    position: absolute;
    /* Into the row's padding, as the words need the height more than the box does. */
    top: -8px;
    right: 0;
    z-index: 2;
    display: grid;
    align-content: center;
    box-sizing: border-box;
    width: var(--plan);
    min-height: calc(100% + 16px);
    padding-left: 14px;
    border-radius: 0 0 12px 12px;
    background: var(--bg);
    color: var(--ink-soft);
    font: 400 12.5px/15.5px var(--font-text);
    pointer-events: none;
  }

  .plan p,
  .plan ol {
    margin: 0;
  }

  .plan .left {
    color: #b3261e;
  }

  .plan ol {
    padding-left: 17px;
  }

  /* No room beside the text: under the box. */
  @container (max-width: 500px) {
    .planned :global([data-math-input]) {
      width: 100%;
    }

    .plan {
      top: calc(100% + 4px);
      width: 100%;
      min-height: 0;
      padding: 8px 12px;
      border: 1px solid #2b2b3a26;
      border-radius: 12px;
      background: #fff;
      box-shadow: 0 8px 24px #2b2b3a26;
    }
  }

  .math-box.invalid :global([data-math-input]) {
    border-color: #d9363e;
  }

  .math-box :global([data-slot][data-empty]) {
    outline-style: solid;
  }

  .blank::before {
    content: attr(data-placeholder);
    position: absolute;
    top: 50%;
    left: 16px;
    z-index: 1;
    transform: translateY(-50%);
    color: var(--ink-soft);
    font: 500 16px/1 var(--font);
    opacity: 0.7;
    pointer-events: none;
  }
</style>
