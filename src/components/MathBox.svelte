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
  import FractionKey from './FractionKey.svelte'
  import { mathPlugins, numberPlugins, toStrand, toText } from '../lib/mathStrand'

  type Props = {
    text: string
    label: string
    placeholder?: string
    invalid?: boolean
    /** Just one number, in a box only as wide as it needs. */
    number?: boolean
    /** The caret has come into the box. */
    onenter?: () => void
    ontext: (text: string) => void
    /** The caret has left the box. */
    onleave?: () => void
    /** Several lines were pasted. True when they were taken, so they don't go in the box. */
    onlines?: (text: string) => boolean
  }

  let { text, label, placeholder = '', invalid = false, number = false, ontext, onenter, onleave, onlines }: Props = $props()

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

<div class="math-box" class:invalid class:number class:blank={!value.length} onpastecapture={onpaste}
  onfocusin={onenter}
  onfocusout={onleave}
  bind:this={place}
>
  {#if live}
  <MathInput
    bind:value
    bind:input
    plugins={number ? numberPlugins : mathPlugins}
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
  {#if placeholder && !value.length}<span class="placeholder" aria-hidden="true"><FractionLine text={placeholder} /></span>{/if}
  {#if number}<span class="key"><FractionKey {input} /></span>{/if}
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
    /* As tall with a fraction as without. */
    min-height: 56px;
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

  .math-box.invalid :global([data-math-input]) {
    border-color: #d9363e;
  }

  .math-box :global([data-slot][data-empty]) {
    outline-style: solid;
  }

  /* Room between one comparison and the next. */
  .math-box :global([data-math-input] [data-spacing='punctuation']) {
    padding-inline: 0.12em 1.1em;
    color: var(--comma);
  }

  .math-box :global([data-math-input] [data-spacing='relation']) {
    color: var(--accent);
  }

  .number {
    width: fit-content;
    min-width: 84px;
  }

  @media (max-width: 500px) {
    .number {
      min-width: 60px;
    }
  }

  .number .drawn,
  .number :global([data-math-input]) {
    justify-content: center;
  }

  /* A touch screen's fraction key, under the box being typed in. */
  .key {
    --key-width: 64px;

    display: none;
    position: absolute;
    top: calc(100% + 6px);
    left: 50%;
    z-index: 5;
    transform: translateX(-50%);
    border-radius: 8px;
    box-shadow: 0 4px 14px #2b2b3a33;
  }

  .number:focus-within .key {
    display: block;
  }

  @media (hover: none) {
    .number .drawn,
    .number :global([data-math-input]) {
      padding-inline: 8px;
    }
  }

  .placeholder {
    position: absolute;
    top: 50%;
    left: 16px;
    z-index: 1;
    transform: translateY(-50%);
    color: var(--ink-soft);
    font: 500 16px/1 var(--font);
    opacity: 0.7;
    pointer-events: none;
    white-space: nowrap;
  }

  .number .placeholder {
    left: 50%;
    transform: translate(-50%, -50%);
  }
</style>
