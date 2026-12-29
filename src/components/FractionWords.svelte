<!-- A sentence with its fractions stacked: "Plot 1/2, 1 1/4 on a number line". It wraps like any text. -->
<script lang="ts">
  let { text }: { text: string } = $props()

  /** Words, then a fraction or mixed number, then words… */
  const pieces = $derived(text.split(/(−?(?:\d+ )?\d+\/\d+)/))
  const parts = (number: string) => /^(−?(?:\d+(?= ))?) ?(\d+)\/(\d+)$/.exec(number)!.slice(1)
</script>

{#each pieces as piece, i (i)}{#if i % 2}{@const [whole, top, bottom] = parts(piece)}<span class="number" role="img" aria-label={piece}
      >{whole}<span class="fraction"><span>{top}</span><span class="under">{bottom}</span></span></span
    >{:else}{piece}{/if}{/each}

<style>
  .number {
    white-space: nowrap;
  }

  .fraction {
    display: inline-grid;
    justify-items: center;
    /* Negative where a fraction shouldn't make its line taller. */
    margin: var(--fraction-room, 0) 0.12em;
    font-size: var(--fraction-size, 0.88em);
    line-height: 1.12;
    vertical-align: middle;
  }

  .fraction > span {
    padding: 0 0.15em;
  }

  .fraction .under {
    justify-self: stretch;
    text-align: center;
    border-top: 0.09em solid currentColor;
  }
</style>
