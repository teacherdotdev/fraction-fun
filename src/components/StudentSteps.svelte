<!--
  What a student does in the activity, each step with a small picture, so a teacher can
  see it without trying it. The words are in studentSteps.ts.
-->
<script lang="ts">
  import type { Activity } from '../lib/activity'
  import { BAR_COLOR, DEFAULT_COLORS, shades } from '../lib/product'
  import { studentSteps, type StepPicture } from '../lib/studentSteps'

  let { activity }: { activity: Activity } = $props()

  const steps = $derived(studentSteps(activity))
  const mix = $derived(shades(activity.kind === 'multiplying' ? activity.colors : DEFAULT_COLORS))

  /** A quarter of a circle in the middle of the picture, turned `q` quarters. */
  const QUARTER = 'M0 0V-17A17 17 0 0 1 17 0Z'
  const TOPPINGS = [[4.5, -11.5], [8, -7], [12, -3.5]]
</script>

{#snippet food(filled: number[], topped: number[])}
  <g transform="translate(28 20)">
    {#each [0, 1, 2, 3] as q (q)}
      {@const on = filled.includes(q)}
      <g transform={`rotate(${q * 90}) translate(1 -1)`} class:faint={!on}>
        <path d={QUARTER} fill={on ? '#ffd9a0' : '#fff'} />
        {#if topped.includes(q)}
          {#each TOPPINGS as [x, y] (x)}<circle class="topping" cx={x} cy={y} r="1.7" />{/each}
        {/if}
      </g>
    {/each}
  </g>
{/snippet}

<!-- A 30-wide square cut into three rows, the overlay's three columns, or both. -->
{#snippet square(x: number, y: number, rows: boolean, columns: boolean)}
  <g transform={`translate(${x} ${y})`}>
    {#if rows}
      <rect class="bare" width="30" height="30" fill="#fff" />
      <rect class="bare" y="10" width="30" height="20" fill={mix.card} />
    {/if}
    {#if columns}
      <rect class="bare" width="20" height="30" fill={mix.overlay} opacity={rows ? 1 : 0.85} />
      {#if rows}<rect class="bare" y="10" width="20" height="20" fill={mix.overlap} />{/if}
    {/if}
    {#if rows}<path class="cut" d="M0 10H30M0 20H30" />{/if}
    {#if columns}<path class="cut" d="M10 0V30M20 0V30" />{/if}
    <rect class="edge" width="30" height="30" rx="1.5" />
  </g>
{/snippet}

{#snippet bar(x: number, y: number, width: number, strips: number, shaded: number, height = 12)}
  <rect class="bare" {x} {y} {width} {height} fill="#fff" />
  <rect class="bare" {x} {y} width={(width * shaded) / strips} {height} fill={BAR_COLOR} />
  {#each { length: strips - 1 } as _, i (i)}
    <path class="cut" d={`M${x + (width * (i + 1)) / strips} ${y}v${height}`} />
  {/each}
  <rect class="edge" {x} {y} {width} {height} rx="1.5" />
{/snippet}

{#snippet line()}
  <path d="M3 30H53M6 26.5V33.5M50 26.5V33.5" />
{/snippet}

{#snippet picture(name: StepPicture)}
  <svg viewBox="0 0 56 40" aria-hidden="true">
    {#if name === 'cutFood'}
      {@render food([0, 1, 2, 3], [])}
    {:else if name === 'shareToppings'}
      {@render food([0, 1, 2, 3], [0, 1, 2, 3])}
    {:else if name === 'countGroup'}
      {@render food([0], [0])}
    {:else if name === 'pickGroups'}
      {@render food([0, 1, 2], [0, 1, 2])}
    {:else if name === 'shadeSquare'}
      {@render square(13, 5, true, false)}
    {:else if name === 'shadeOverlay'}
      {@render square(13, 5, false, true)}
    {:else if name === 'slide'}
      <g transform="translate(0 7) scale(.8)">{@render square(2, 1, true, false)}</g>
      <g transform="translate(0 7) scale(.8)" opacity=".85">{@render square(38, 1, false, true)}</g>
      <path class="arrow" d="M37 35.5H20M24 31.5L20 35.5L24 39.5" />
    {:else if name === 'countCells'}
      {@render square(13, 5, true, true)}
    {:else if name === 'buildDividend'}
      {@render bar(5, 5, 46, 1, 1)}
      {@render bar(5, 23, 46, 1, 1)}
    {:else if name === 'cutStrips'}
      {@render bar(5, 5, 46, 4, 4)}
      {@render bar(5, 23, 46, 4, 4)}
    {:else if name === 'makeGroups'}
      {@render bar(4, 6, 48, 4, 4)}
      <path class="arrow" d="M5.5 22v3.5H26.5V22M29.5 22v3.5H50.5V22" />
      <text x="16" y="37">1</text>
      <text x="40" y="37">2</text>
    {:else if name === 'leftover'}
      {@render bar(4, 5, 48, 4, 4)}
      <path class="arrow" d="M5.5 21v3.5H38.5V21" />
      <rect class="spot" x="40" y="5" width="12" height="12" />
      <text class="accent" x="46" y="32">?</text>
    {:else if name === 'cutWholes'}
      {@render line()}
      {@render bar(6, 9, 44, 4, 0)}
    {:else if name === 'shadeToDot'}
      {@render line()}
      {@render bar(6, 6, 44, 4, 3)}
      <path class="guide" d="M39 6V30" />
      <circle class="dot" cx="39" cy="30" r="3.6" />
    {:else if name === 'nameDot'}
      <path d="M3 10H53M6 6.5V13.5M50 6.5V13.5" />
      <circle class="dot" cx="39" cy="10" r="3.6" />
      <rect class="box" x="26" y="19" width="26" height="17" rx="4" />
      <text x="39" y="31.5">3/4</text>
    {:else}
      <path d="M3 32H53M6 28.5V35.5M50 28.5V35.5" />
      <circle class="dot" cx="14" cy="32" r="3.6" />
      <circle class="dot" cx="42" cy="32" r="3.6" />
      <rect class="sign" x="18" y="4" width="20" height="20" rx="5" />
      <path d="M32 9L24 14L32 19" />
    {/if}
  </svg>
{/snippet}

<ol>
  {#each steps as step (step.picture)}
    <li>{@render picture(step.picture)}<span>{step.text}</span></li>
  {/each}
</ol>

<style>
  ol {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    grid-template-columns: 56px minmax(0, 1fr);
    align-items: center;
    gap: 12px;
    font: 500 14px/1.35 var(--font-text);
  }

  svg {
    width: 56px;
    height: 40px;
    fill: none;
    stroke: var(--ink);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .faint {
    opacity: 0.35;
  }

  .topping,
  .dot {
    fill: var(--accent);
    stroke: none;
  }

  .bare {
    stroke: none;
  }

  .cut {
    stroke-width: 1;
    stroke-linecap: butt;
  }

  .arrow,
  .guide {
    stroke: var(--accent);
    stroke-width: 1.8;
  }

  .spot {
    stroke: var(--accent);
    stroke-width: 2.5;
  }

  .box {
    fill: #fff;
  }

  .sign {
    fill: #ffd23f;
    stroke: none;
  }

  text {
    fill: var(--ink);
    stroke: none;
    font: 700 11px/1 var(--font);
    text-anchor: middle;
  }

  .accent {
    fill: var(--accent);
  }

  @media (max-width: 1100px) {
    ol {
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 12px 24px;
      width: 100%;
    }
  }
</style>
