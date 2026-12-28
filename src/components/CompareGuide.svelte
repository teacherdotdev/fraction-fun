<!--
  What the editor's Help button shows for Comparing numbers, which also opens by itself on a
  teacher's first one. Two slides: what students do, in pictures, and how what the teacher
  types decides it, with the same numbers written without signs and with them.
-->
<script lang="ts">
  import { onMount } from 'svelte'
  import type { CompareActivity } from '../lib/activity'
  import { formatNumber, lineRange, parseCompareRow, signFor, valueOf, type Comparing } from '../lib/compare'
  import { BAR_COLOR } from '../lib/product'
  import FractionLine from './FractionLine.svelte'

  type Props = {
    activity: CompareActivity
    /** Opened by itself, for a teacher's first activity of this kind. */
    first?: boolean
    onclose: () => void
  }

  let { activity, first = false, onclose }: Props = $props()

  const SLIDES = ['What students do', 'Tip: signs decide what students compare']

  const STEPS = [
    { title: 'Build each number', text: 'Students cut a bar into equal parts and shade them to show the number.' },
    { title: 'Graph each number', text: 'The end of the shading marks its point on the number line. Students type its name.' },
    { title: 'Compare the numbers', text: 'Students pick two points on the line, then choose <, = or >.' },
  ]

  /** The same numbers both times, one of each type. */
  const WAYS = [
    { name: 'Just plotting', text: '1/2, 0.5, 1 1/4, 2' },
    { name: 'Plotting and comparing', text: '1/2 = 0.5, 1 1/4 < 2' },
  ].map((way) => ({ ...way, problem: parseCompareRow(way, true)! }))

  let dialog: HTMLDialogElement
  let slide = $state(0)

  /** Where each number goes on the line, in rows so that close ones' names don't overlap. */
  function dots({ numbers }: Comparing) {
    const { from, to } = lineRange(numbers)
    const placed: { name: string; at: number; row: number }[] = []
    for (const n of [...numbers].sort((a, b) => valueOf(a) - valueOf(b))) {
      const at = ((valueOf(n) - from) / (to - from)) * 100
      let row = 0
      while (placed.some((other) => other.row === row && at - other.at < 15)) row++
      placed.push({ name: formatNumber(n), at, row })
    }
    return { from, to, placed, rows: Math.max(...placed.map(({ row }) => row)) + 1 }
  }

  function go(to: number) {
    if (to >= SLIDES.length) return onclose()
    slide = to
    dialog.focus()
  }

  onMount(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.showModal()
    // Not on its first button, which would look chosen.
    dialog.focus()
    return () => previous?.focus()
  })
</script>

<!-- 3/4 on a bar from 36 to 204, the ends of the line under it. -->
{#snippet bar(y: number)}
  <rect class="bare" x="36" {y} width="168" height="34" fill="#fff" />
  <rect class="bare" x="36" {y} width="126" height="34" fill={BAR_COLOR} />
  <path class="cut" d={`M78 ${y}v34M120 ${y}v34M162 ${y}v34`} />
  <rect x="36" {y} width="168" height="34" rx="2" />
{/snippet}

{#snippet line(y: number)}
  <path d={`M24 ${y}H216M36 ${y - 6}v12M204 ${y - 6}v12`} />
  <text class="end" x="36" y={y + 21}>0</text>
  <text class="end" x="204" y={y + 21}>1</text>
{/snippet}

{#snippet fraction(x: number, y: number, top: string, bottom: string)}
  <text {x} {y}>{top}</text>
  <path class="over" d={`M${x - 7} ${y + 4.5}h14`} />
  <text {x} y={y + 19}>{bottom}</text>
{/snippet}

{#snippet picture(step: number)}
  <svg viewBox="0 0 240 150" aria-hidden="true">
    {#if step === 0}
      {@render fraction(120, 31, '3', '4')}
      {@render bar(76)}
    {:else if step === 1}
      {@render bar(14)}
      {@render line(82)}
      <path class="guide" d="M162 14V82" />
      <circle class="dot" cx="162" cy="82" r="6" />
      <rect class="name" x="145" y="97" width="34" height="46" rx="7" />
      {@render fraction(162, 115, '3', '4')}
    {:else}
      {@render fraction(78, 27, '1', '2')}
      <rect class="sign" x="104" y="16" width="32" height="32" rx="8" />
      <path class="less" d="M126 24L114 32L126 40" />
      {@render fraction(162, 27, '3', '4')}
      {@render line(108)}
      <circle class="dot" cx="120" cy="108" r="6" />
      <circle class="dot" cx="162" cy="108" r="6" />
      <g class="small">
        {@render fraction(120, 76, '1', '2')}
        {@render fraction(162, 76, '3', '4')}
      </g>
    {/if}
  </svg>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  aria-labelledby="guide-title"
  tabindex="-1"
  oncancel={(event) => {
    event.preventDefault()
    onclose()
  }}
  onpointerdown={(event) => {
    if (event.target === dialog) onclose()
  }}
>
  <section class="card">
    <header>
      <h2 id="guide-title">{SLIDES[slide]}</h2>
      <button type="button" class="close" aria-label="Close help" onclick={onclose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </header>

    {#key slide}
      <div class="body">
        {#if slide === 0}
          <ol class="steps">
            {#each STEPS as { title, text }, i (i)}
              <li>
                <div class="picture">{@render picture(i)}</div>
                <h3><b>{i + 1}</b>{title}</h3>
                <p>{text}</p>
              </li>
            {/each}
          </ol>
        {:else}
          <div class="ways">
            {#each WAYS as { name, text, problem } (name)}
              {@const line = dots(problem)}
              <section class="way" aria-label={name}>
                <h3>{name}</h3>
                <div>
                  <h4>You type</h4>
                  <div class="typed"><FractionLine {text} /></div>
                </div>
                <div>
                  <h4>Students plot</h4>
                  <div class="number-line" style:--rows={line.rows}>
                    <span class="end" style:left="0">{line.from}</span>
                    <span class="end" style:left="100%">{line.to}</span>
                    {#each line.placed as dot (dot.name)}
                      <span class="dot" style:left={`${dot.at}%`}></span>
                      <span class="name" style:left={`${dot.at}%`} style:--row={dot.row}><FractionLine text={dot.name} /></span>
                    {/each}
                  </div>
                </div>
                <div>
                  <h4>Students compare</h4>
                  <div class="pairs">
                    {#each problem.comparisons.map((chain) => chain.map((n) => problem.numbers[n])) as [a, b] (formatNumber(a))}
                      <span class="pair"><FractionLine text={formatNumber(a)} /><i>{signFor(a, b)}</i><FractionLine text={formatNumber(b)} /></span>
                    {:else}
                      <span class="nothing">Nothing</span>
                    {/each}
                  </div>
                </div>
              </section>
            {/each}
          </div>
          <ul>
            <li><span><FractionLine text="1/2 < 0.75, 2" /></span> does both: students compare the first two and only plot the 2.</li>
            <li><span><FractionLine text="1/2 < 0.75 < 2" /></span> is one longer comparison, which students build all at once.</li>
          </ul>
        {/if}
        {#if !activity.compare}
          <p>Compare numbers is off in this activity’s settings, so here students only plot the numbers.</p>
        {/if}
      </div>
    {/key}

    <footer>
      <span class="count">{slide + 1} of {SLIDES.length}{first && slide ? '. Press Help to see this again.' : ''}</span>
      {#if slide}<button type="button" class="btn-ghost" onclick={() => go(slide - 1)}>Back</button>{/if}
      <button type="button" class="btn-primary" onclick={() => go(slide + 1)}>{slide === SLIDES.length - 1 ? 'Got it' : 'Next'}</button>
    </footer>
  </section>
</dialog>

<style>
  dialog {
    position: fixed;
    inset: 0;
    box-sizing: border-box;
    width: 100vw;
    max-width: none;
    height: 100dvh;
    max-height: none;
    margin: 0;
    padding: 20px;
    border: none;
    background: none;
    color: var(--ink);
    outline: none;
  }

  dialog[open] {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    place-items: center;
  }

  dialog::backdrop {
    background: #2b2b3a80;
  }

  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 16px 14px 8px 24px;
  }

  h2 {
    margin: 0;
    font: 700 21px/1.25 var(--font);
  }

  .close {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--ink-soft);
    cursor: pointer;
  }

  .close:hover {
    background: #2b2b3a12;
    color: var(--ink);
  }

  .close svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
  }

  .number-line {
    position: relative;
    height: 30px;
    margin: calc(var(--rows) * 36px) 16px 4px;
    font: 600 16px/1 var(--font);
  }

  .number-line::before {
    content: '';
    position: absolute;
    top: 4px;
    right: -10px;
    left: -10px;
    border-top: 2px solid var(--ink);
  }

  .number-line > span {
    position: absolute;
    transform: translateX(-50%);
  }

  .number-line .end {
    top: 14px;
    color: var(--ink-soft);
    font-size: 13px;
  }

  .number-line .end::before {
    content: '';
    position: absolute;
    top: -15px;
    left: 50%;
    height: 12px;
    border-left: 2px solid var(--ink);
  }

  .number-line .dot {
    top: -1px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: var(--accent);
  }

  .number-line .name {
    bottom: calc(36px + var(--row) * 36px);
  }

  footer {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 16px 24px 20px;
  }

  .count {
    margin-right: auto;
    color: var(--ink-soft);
    font: 500 14px/1 var(--font);
  }

  .card {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    box-sizing: border-box;
    width: min(900px, 100%);
    max-height: 100%;
    border-radius: 18px;
    background: #fff;
    box-shadow: 0 16px 48px #2b2b3a40;
  }

  /* As tall for one slide as the other, so the buttons stay put. */
  .body {
    display: grid;
    align-content: safe center;
    gap: 16px;
    box-sizing: border-box;
    min-height: min(478px, 100dvh - 180px);
    padding: 6px 24px 4px;
    overflow-y: auto;
  }

  p {
    margin: 0;
    color: var(--ink-soft);
    font: 400 15px/1.45 var(--font-text);
  }

  h3 {
    display: flex;
    align-items: center;
    gap: 9px;
    margin: 0;
    font: 700 17px/1.25 var(--font);
  }

  h4 {
    margin: 0 0 6px;
    color: var(--ink-soft);
    font: 500 13px/1.3 var(--font);
  }

  .steps,
  .ways {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 20px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .steps li {
    display: grid;
    align-content: start;
    gap: 8px;
  }

  .picture {
    margin-bottom: 6px;
    padding: 18px 8px;
    border-radius: 14px;
    background: var(--bg);
  }

  .steps b {
    display: grid;
    flex: none;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    background: var(--ink);
    color: #fff;
    font-size: 14px;
  }

  .picture svg {
    display: block;
    width: 100%;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .picture .bare,
  .picture .dot,
  .picture .sign,
  .picture text {
    stroke: none;
  }

  .picture .cut,
  .picture .over {
    stroke-width: 1.8;
    stroke-linecap: butt;
  }

  .picture .guide {
    stroke: var(--accent);
  }

  .picture .dot {
    fill: var(--accent);
  }

  .picture .name {
    fill: #fff;
    stroke-width: 2;
  }

  .picture .sign {
    fill: #ffd23f;
  }

  .picture .less {
    stroke-width: 3.2;
  }

  .picture text {
    fill: var(--ink);
    font: 700 16px/1 var(--font);
    text-anchor: middle;
  }

  .picture .end {
    fill: var(--ink-soft);
    font-size: 13px;
  }

  .ways {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 16px;
  }

  .way {
    display: grid;
    align-content: start;
    gap: 16px;
    padding: 18px 20px;
    border-radius: 14px;
    background: var(--bg);
  }

  .typed {
    display: flex;
    align-items: center;
    box-sizing: border-box;
    min-height: 54px;
    padding: 4px 14px;
    border: 2px solid #2b2b3a1f;
    border-radius: 12px;
    background: #fff;
    font: 600 19px/1.2 var(--font);
  }

  .pairs {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-height: 46px;
  }

  .pair {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    box-sizing: border-box;
    min-height: 46px;
    padding: 4px 14px;
    border-radius: 10px;
    background: #fff;
    font: 600 18px/1 var(--font);
  }

  .pair i {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 7px;
    background: #ffd23f;
    font-style: normal;
  }

  .nothing {
    font: 600 17px/1 var(--font);
  }

  ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
    color: var(--ink-soft);
    font: 400 15px/1.45 var(--font-text);
  }

  ul span {
    display: inline-block;
    vertical-align: middle;
    color: var(--ink);
    font: 600 16px/1.2 var(--font);
  }

  @media (max-width: 700px) {
    dialog {
      padding: 10px;
    }

    header {
      padding-left: 16px;
    }

    .body {
      padding-inline: 16px;
    }

    .steps,
    .ways {
      grid-template-columns: minmax(0, 1fr);
    }

    .picture svg {
      max-width: 240px;
      margin: 0 auto;
    }

    footer {
      padding: 12px 16px 16px;
    }
  }
</style>
