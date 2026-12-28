<!--
  A problem written small, its fractions stacked: "2/3 × 1/4". What's in square brackets
  is highlighted, as the island highlights a number for students: "2/[3] × 1/4".
-->
<script lang="ts">
  let { text }: { text: string } = $props()

  type Bit = { text: string; lit: boolean }
  type Token = { top: Bit; bottom?: Bit; lit: boolean }

  const bit = (s: string): Bit => ({ text: s.replace(/[[\]]/g, ''), lit: /^\[.*\]$/.test(s) })

  const tokens = $derived(
    text.split(' ').map((word): Token => {
      const whole = bit(word)
      const [top, bottom] = (whole.lit ? whole.text : word).split('/')
      return { top: bit(top), bottom: bottom === undefined ? undefined : bit(bottom), lit: whole.lit }
    }),
  )
</script>

<span class="math">
  {#each tokens as t, i (i)}
    {#if t.bottom}
      <span class="frac" class:lit={t.lit}>
        <span class:lit={t.top.lit}>{t.top.text}</span>
        <span class="bar"></span>
        <span class:lit={t.bottom.lit}>{t.bottom.text}</span>
      </span>
    {:else}
      <span class:lit={t.lit}>{t.top.text}</span>
    {/if}
  {/each}
</span>

<style>
  .math {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--ink);
    font: 700 18px/1.15 var(--font);
    white-space: nowrap;
  }

  .math span {
    padding: 0 4px;
    border-radius: 5px;
  }

  .math .frac {
    display: inline-grid;
    justify-items: center;
    gap: 2px;
    padding: 1px 2px;
    font-size: 16px;
  }

  .math .bar {
    width: 100%;
    height: 2px;
    padding: 0;
    background: var(--ink);
  }

  .math .lit {
    background: #ffd23f;
  }
</style>
