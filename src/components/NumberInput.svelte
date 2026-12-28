<!--
  One number, typed: "3", "0.25", "-1 1/2", with a real fraction as it's made. On a touch
  screen a fraction has a key of its own, as "/" is hard to find on those keyboards.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte'
  import { MathInput } from '@bamboo-math/input-svelte'
  import type { Input } from '@bamboo-math/input/dom'
  import '@bamboo-math/input/dom/base.css'
  import '@bamboo-math/input/dom/fractions.css'
  import '@bamboo-math/input/dom/spacing.css'
  import FractionKey from './FractionKey.svelte'
  import { numberPlugins, toStrand, toText } from '../lib/mathStrand'

  type Props = {
    text: string
    label: string
    /** The number may be a fraction, so its key shows on a touch screen. */
    fraction?: boolean
    ontext: (text: string) => void
    onenter: () => void
  }

  let { text, label, fraction = false, ontext, onenter }: Props = $props()

  let value = $state.raw(untrack(() => toStrand(text)))
  let input: Input | undefined = $state.raw()

  onMount(() => {
    const timer = setTimeout(() => input?.focus(), 50)
    return () => clearTimeout(timer)
  })

  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) onenter()
  }
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="number" onkeydowncapture={onkeydown}>
  <MathInput bind:value bind:input plugins={numberPlugins} grammar={null} aria-label={label} onchange={(state) => ontext(toText(state.root))} />
</div>
{#if fraction}<FractionKey {input} />{/if}

<style>
  .number {
    display: contents;
  }

  .number :global([data-math-input]) {
    --math-input-caret-width: 2px;
    --math-input-range-color: #cfe3fb;
    --math-input-range-text-color: var(--ink);

    box-sizing: border-box;
    align-items: center;
    justify-content: safe center;
    width: 100%;
    height: 100%;
    padding: 2px 8px;
    border: 2px solid #2b2b3a33;
    border-radius: 8px;
    background: #fff;
    color: var(--ink);
    font: 700 22px/1.1 var(--font);
  }

  .number :global([data-math-input]:focus-within) {
    outline: none;
    border-color: var(--go);
  }

  .number :global([data-slot][data-empty]) {
    outline-style: solid;
  }
</style>
