<!-- Makes a fraction in a math input, for a touch screen: "/" is hard to find on its keyboard. -->
<script lang="ts">
  import type { Input } from '@bamboo-math/input/dom'
  import { overBar } from '../lib/mathStrand'

  let { input }: { input: Input | undefined } = $props()
</script>

<!-- Pressing it leaves the caret, and the keyboard, where they are. -->
<button
  type="button"
  tabindex="-1"
  aria-label="Fraction"
  onpointerdown={(event) => event.preventDefault()}
  onclick={() => {
    input?.act(overBar)
    input?.focus()
  }}
>
  <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="2.5" width="8" height="6.5" rx="1.5" /><path d="M5 12h14" /><rect x="8" y="15" width="8" height="6.5" rx="1.5" /></svg>
</button>

<style>
  button {
    display: none;
    flex: none;
    box-sizing: border-box;
    place-items: center;
    width: var(--key-width, 44px);
    height: 44px;
    padding: 0;
    border: 2px solid #2b2b3a33;
    border-radius: 8px;
    background: #fff;
    color: var(--ink);
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
  }

  @media (hover: none) {
    button {
      display: grid;
    }
  }

  svg {
    width: 26px;
    height: 26px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
  }
</style>
