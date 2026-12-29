<!-- A line of math to read, its fractions stacked: "1/2 < 0.75, 1 1/2". In the size and color of the text around it. -->
<script lang="ts">
  import { mathPieces } from '../lib/mathPieces'

  let { text }: { text: string } = $props()

  const pieces = $derived(mathPieces(text))
</script>

<span class="line" role="img" aria-label={text.replace(/-/g, '−')}>
  {#each pieces as piece, i (i)}
    {#if typeof piece === 'string'}<span class="text"
        >{#each piece.replace(/(\d) $/, '$1').replace(/-/g, '−').split(/([,;<>=])/) as part, n (n)}{#if n % 2}<span class={/[,;]/.test(part) ? 'comma' : 'sign'}>{part}</span>{:else}{part}{/if}{/each}</span
      >{:else}<span class="fraction"><span>{piece.top}</span><span class="under">{piece.bottom}</span></span>{/if}
  {/each}
</span>

<style>
  .line {
    display: inline-flex;
    flex-wrap: wrap;
    align-items: center;
    row-gap: 4px;
  }

  .text {
    white-space: pre;
  }

  /* Room between one comparison and the next, as in a math box. */
  .comma {
    margin-inline: 0.12em 0.85em;
    color: var(--comma);
  }

  .sign {
    color: var(--accent);
  }

  .fraction {
    display: inline-grid;
    justify-items: center;
    margin: 0 0.12em;
    font-size: var(--fraction-size, 0.88em);
    line-height: 1.12;
  }

  .fraction > span {
    min-height: 1.12em;
    padding: 0 0.15em;
  }

  .fraction .under {
    justify-self: stretch;
    text-align: center;
    border-top: 0.09em solid currentColor;
  }
</style>
