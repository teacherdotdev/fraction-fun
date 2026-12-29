<!--
  What each of the editor's settings does, in the ⓘ beside it: a small picture and a
  sentence or two. The editor itself says only a few words under a setting's name.
-->
<script lang="ts" module>
  export type Tip =
    | 'item' | 'colors' | 'stripLabels' | 'compare' | 'mode' | 'perStudent'
    | 'groups' | 'total' | 'unitFractions'
    | 'squareDenominator' | 'overlayDenominator' | 'unitFactors' | 'mixed' | 'wholes'
    | 'dividendWholes' | 'fractionPart' | 'divisorDenominator' | 'unitDivisors' | 'noLeftovers'
    | 'between' | 'strips' | 'places' | 'count' | 'equal' | 'comparisons' | 'pairings'
</script>

<script lang="ts">
  import FractionText from './FractionText.svelte'
  import type { Item } from '../lib/items'
  import type { KindName } from '../lib/kinds'
  import { BAR_COLOR, DEFAULT_COLORS, shades, type Colors } from '../lib/product'
  import AreaSquare from './AreaSquare.svelte'
  import BarPicture from './BarPicture.svelte'
  import Donut, { type LandedSprinkle } from './Donut.svelte'
  import InfoTip from './InfoTip.svelte'
  import MathText from './MathText.svelte'

  type Props = {
    tip: Tip
    name: string
    kind: KindName
    /** The activity's food, for pictures of it. */
    item?: Item
    /** A Multiplying fractions activity's colors. */
    colors?: Colors
  }

  let { tip, name, kind, item = 'donut', colors = DEFAULT_COLORS }: Props = $props()

  const mix = $derived(shades(colors))

  const TOPPINGS = ['#ff4d4d', '#ffb020', '#ffe14d', '#2fbf71', '#3d8bff', '#9b5cff']
  /** Twelve toppings on four groups. */
  const twelve: LandedSprinkle[] = Array.from({ length: 12 }, (_, n) => ({
    id: n,
    deal: n,
    group: n % 4,
    slot: Math.floor(n / 4),
    color: TOPPINGS[(n * 5) % TOPPINGS.length],
    rotation: (n * 53) % 180,
  }))

  /** Two students' first problems, for Randomize per student. */
  const STUDENTS: Record<KindName, [string, string]> = {
    fractionOfWhole: ['3/4 of 12', '2/3 of 15'],
    multiplying: ['2/3 × 1/4', '3/5 × 1/2'],
    dividing: ['2 ÷ 1/3', '3 ÷ 1/4'],
    comparing: ['1/2 < 0.7', '3/8 > 0.2'],
  }
</script>

<!-- A number line from −1 to 2, with a range marked on it or numbers placed on it. -->
{#snippet line(range: [number, number] | null, dots: [number, string][])}
  {@const x = (v: number) => 24 + (v + 1) * 56}
  <svg class="line" viewBox="0 -14 216 60">
    <line x1="8" y1="24" x2="208" y2="24" />
    {#if range}<line class="range" x1={x(range[0])} y1="24" x2={x(range[1])} y2="24" />{/if}
    {#each [-1, 0, 1, 2] as v (v)}
      <line x1={x(v)} y1="18" x2={x(v)} y2="30" />
      <text x={x(v)} y="43">{String(v).replace('-', '−')}</text>
    {/each}
    {#each dots as [v, text] (v)}
      <circle cx={x(v)} cy="24" r="5" />
      <g class="dot"><FractionText x={x(v)} y={2} size={12} {text} /></g>
    {/each}
  </svg>
{/snippet}

{#snippet bars(count: number, strips: number, shaded: number, group = 0)}
  <span class="bars" class:one={count === 1}><BarPicture bars={count} {strips} {shaded} {group} /></span>
{/snippet}

{#snippet food(sprinkles: LandedSprinkle[])}
  <span class="food"><Donut {item} groups={4} chopped {sprinkles} /></span>
{/snippet}

{#snippet square(columns: number)}
  <span class="square">
    <AreaSquare rows={3} shadedRows={[0, 1]} {columns} shadedColumns={columns ? [0] : []} overlaid={columns > 0} shades={mix} />
  </span>
{/snippet}

{#if tip === 'item'}
  <InfoTip {name}>
    The food every problem is worked on. Mixed takes the next one for each problem: donut, pizza, cookie, cake,
    watermelon, cheese.
  </InfoTip>
{:else if tip === 'colors'}
  <InfoTip {name}>
    {#snippet picture()}
      <span class="square big">
        <AreaSquare rows={3} shadedRows={[0, 1]} columns={4} shadedColumns={[0, 1, 2]} overlaid shades={mix} />
      </span>
      <span class="keys">
        <span><i style={`background: ${mix.card}`}></i>Square</span>
        <span><i style={`background: ${mix.overlay}`}></i>Overlay</span>
        <span><i style={`background: ${mix.overlap}`}></i>Both</span>
      </span>
    {/snippet}
    Pick the colors your class’s set uses. Where the see-through overlay covers a shaded strip, the two colors mix.
  </InfoTip>
{:else if tip === 'stripLabels'}
  <InfoTip {name}>
    {#snippet picture()}
      <svg class="labeled" viewBox="0 0 184 40">
        {#each [0, 1, 2, 3] as s (s)}
          <rect x={2 + s * 45} y="2" width="45" height="36" fill={s < 3 ? BAR_COLOR : '#fff'} />
          <FractionText x={24.5 + s * 45} y={20} size={13} text="1/4" />
        {/each}
        <rect class="edge" x="2" y="2" width="180" height="36" rx="3" />
      </svg>
    {/snippet}
    A faint fraction in each strip shows its size, like 1/4 in a whole cut into fourths.
  </InfoTip>
{:else if tip === 'compare'}
  <InfoTip {name}>
    {#snippet picture()}<MathText text="0.3 [&lt;] 7/8" />{/snippet}
    After plotting the numbers, students compare them two at a time. Off, they only build and plot them, and a problem
    can have just one number.
  </InfoTip>
{:else if tip === 'mode'}
  <InfoTip {name}>
    <b>Interactive:</b> students do each step themselves.<br />
    <b>Watch:</b> each press of the button plays the next step, for showing a problem to the class.
  </InfoTip>
{:else if tip === 'perStudent'}
  <InfoTip {name}>
    {#snippet picture()}
      <span class="students">
        {#each STUDENTS[kind] as text, i (i)}
          <span class="student"><small>Student {i + 1}</small><MathText {text} /></span>
        {/each}
      </span>
    {/snippet}
    Each student gets new problems, made from the randomization settings every time they open the link. Off, everyone
    gets the problems listed here, in this order.
  </InfoTip>
{:else if tip === 'groups'}
  <InfoTip {name}>
    {#snippet picture()}{@render food([])}<MathText text="3/[4] of 12" />{/snippet}
    How many equal groups the food is cut into.
  </InfoTip>
{:else if tip === 'total'}
  <InfoTip {name}>
    {#snippet picture()}{@render food(twelve)}<MathText text="3/4 of [12]" />{/snippet}
    How many toppings are shared out. Only totals that split evenly into the groups are used.
  </InfoTip>
{:else if tip === 'unitFractions'}
  <InfoTip {name}>
    {#snippet picture()}<MathText text="[1]/4 of 20" />{/snippet}
    The top number is always 1, so students find just one group.
  </InfoTip>
{:else if tip === 'squareDenominator'}
  <InfoTip {name}>
    {#snippet picture()}{@render square(0)}<MathText text="2/[3] × 1/4" />{/snippet}
    How many strips the squares are cut into. 1 makes whole numbers, with Mixed numbers on.
  </InfoTip>
{:else if tip === 'overlayDenominator'}
  <InfoTip {name}>
    {#snippet picture()}{@render square(4)}<MathText text="2/3 × 1/[4]" />{/snippet}
    How many strips the see-through overlay is cut into.
  </InfoTip>
{:else if tip === 'unitFactors'}
  <InfoTip {name}>
    {#snippet picture()}<MathText text="[1]/3 × [1]/4" />{/snippet}
    The top number of every fraction is 1. A mixed number’s fraction is too, like 2 ½.
  </InfoTip>
{:else if tip === 'mixed'}
  <InfoTip {name}>
    {#snippet picture()}<MathText text="[2] [1/3] × 1/4" />{/snippet}
    One of the two numbers is a mixed number: whole squares, then one more for its fraction.
  </InfoTip>
{:else if tip === 'wholes'}
  <InfoTip {name}>
    {#snippet picture()}<MathText text="[2] 1/3 × 1/4" />{/snippet}
    How many fully shaded squares come before the fraction.
  </InfoTip>
{:else if tip === 'dividendWholes'}
  <InfoTip {name}>
    {#snippet picture()}{@render bars(2, 1, 2)}<MathText text="[2] ÷ 1/4" />{/snippet}
    How many wholes are being divided. 0 makes fractions less than 1, with Fraction part on.
  </InfoTip>
{:else if tip === 'fractionPart'}
  <InfoTip {name}>
    {#snippet picture()}{@render bars(2, 2, 3)}<MathText text="1 [1/2] ÷ 1/4" />{/snippet}
    The number being divided has a fraction, not only wholes. It’s always one the divisor’s strips can show.
  </InfoTip>
{:else if tip === 'divisorDenominator'}
  <InfoTip {name}>
    {#snippet picture()}{@render bars(2, 4, 8)}<MathText text="2 ÷ 3/[4]" />{/snippet}
    How many strips each whole is cut into, to make groups the size of the divisor.
  </InfoTip>
{:else if tip === 'unitDivisors'}
  <InfoTip {name}>
    {#snippet picture()}{@render bars(2, 3, 6, 1)}<MathText text="2 ÷ [1/3] = 6" />{/snippet}
    Every divisor is one strip, so every answer is a whole number.
  </InfoTip>
{:else if tip === 'noLeftovers'}
  <InfoTip {name}>
    {#snippet picture()}{@render bars(2, 3, 6, 2)}<MathText text="2 ÷ 2/3 = [3]" />{/snippet}
    Divisors can be any fraction, but the groups always come out even, so there’s never a Leftover step. Unit fractions
    never leave any, so it stays on with them.
  </InfoTip>
{:else if tip === 'between'}
  <InfoTip {name}>
    {#snippet picture()}{@render line([-1, 1], [])}{/snippet}
    Every number is in this range. Start below 0 to include negative numbers.
  </InfoTip>
{:else if tip === 'strips'}
  <InfoTip {name}>
    {#snippet picture()}{@render bars(1, 4, 3)}<MathText text="3/[4]" />{/snippet}
    How many strips a whole is cut into.
  </InfoTip>
{:else if tip === 'places'}
  <InfoTip {name}>
    {#snippet picture()}
      <span class="places">
        {#each [['1', '0.3', 'tenths'], ['2', '0.27', 'hundredths'], ['3', '0.275', 'thousandths']] as [n, value, word] (n)}
          <span>{n}</span><b>{value}</b><span>{word}</span>
        {/each}
      </span>
    {/snippet}
    How many digits come after the decimal point.
  </InfoTip>
{:else if tip === 'count'}
  <InfoTip {name}>
    {#snippet picture()}{@render line(null, [[-0.5, '−1/2'], [0.25, '0.25'], [1.5, '1 1/2']])}{/snippet}
    Each problem’s numbers all go on one number line.
  </InfoTip>
{:else if tip === 'comparisons'}
  <InfoTip {name}>
    {#snippet picture()}<MathText text="1/2 [<] 0.7" /><MathText text="0.7 [<] 3" />{/snippet}
    How many times a problem asks for &lt;, = or &gt;. With none, students only plot the numbers.
  </InfoTip>
{:else if tip === 'pairings'}
  <InfoTip {name}>
    {#snippet picture()}<MathText text="1/2 [<] 0.7" />{/snippet}
    Which types of number get compared with each other. Turn off the ones you don’t want asked.
  </InfoTip>
{:else}
  <InfoTip {name}>
    {#snippet picture()}{@render bars(1, 2, 1)}<MathText text="1/2 [=] 0.5" />{/snippet}
    Some problems have two numbers that are equal but written differently. Decimals must be on.
  </InfoTip>
{/if}

<style>
  .line {
    width: 216px;
    height: 46px;
  }

  .line line {
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
  }

  .line .range {
    stroke: #ffd23f;
    stroke-width: 9;
  }

  .line circle {
    fill: var(--accent);
    stroke: #fff;
    stroke-width: 1.5;
  }

  .line text,
  .labeled text {
    fill: var(--ink);
    font: 700 12px/1 var(--font);
    text-anchor: middle;
  }

  .line .dot {
    fill: var(--accent);
  }

  .labeled {
    width: 184px;
    height: 40px;
    stroke: #2b2b3a80;
  }

  .labeled .edge {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.5;
  }

  .labeled text {
    stroke: none;
    opacity: 0.55;
  }

  .bars {
    width: 168px;
    height: 48px;
  }

  .bars.one {
    width: 100px;
    height: 40px;
  }

  .food {
    width: 88px;
    height: 88px;
    pointer-events: none;
  }

  .square {
    width: 72px;
    height: 72px;
  }

  .square.big {
    width: 88px;
    height: 88px;
  }

  .keys {
    display: flex;
    gap: 12px;
    font: 600 12.5px/1 var(--font);
  }

  .keys span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .keys i {
    width: 12px;
    height: 12px;
    border-radius: 3px;
    box-shadow: inset 0 0 0 1px #2b2b3a33;
  }

  .students {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .student {
    display: grid;
    justify-items: center;
    align-content: start;
    gap: 6px;
    padding: 8px 4px;
    border-radius: 8px;
    background: #fff;
  }

  .student small {
    color: var(--ink-soft);
    font: 600 11.5px/1 var(--font);
  }

  .places {
    display: grid;
    grid-template-columns: auto auto auto;
    gap: 6px 14px;
    font: 500 13.5px/1.2 var(--font);
  }
</style>
