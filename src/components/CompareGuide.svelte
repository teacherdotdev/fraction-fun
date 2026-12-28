<!--
  The walkthrough behind the editor's Help button for Comparing numbers, which also opens by
  itself on a teacher's first one: a real problem to
  play as a student, what a list of numbers does that comparisons don't, on a line the
  teacher can change, and then where everything is on the editor's own screen. Nothing in it
  touches the teacher's problems.
-->
<script lang="ts">
  import { onMount, tick } from 'svelte'
  import { studentLink, type CompareActivity } from '../lib/activity'
  import { compareIssues, formatNumber, lineRange, parseCompareRow, tidyRow, valueOf, type Comparing } from '../lib/compare'
  import { newSeed, seeded } from '../lib/random'
  import FractionLine from './FractionLine.svelte'
  import MathBox from './MathBox.svelte'

  type Props = {
    activity: CompareActivity
    /** Opened by itself, for a teacher's first activity of this kind. */
    first?: boolean
    onclose: () => void
  }

  let { activity, first = false, onclose }: Props = $props()

  type Step = {
    title: string
    /** What it points at on the editor's screen; in the middle of the window without one. */
    at?: string
  }

  const STEPS: Step[] = [
    { title: 'Be the student' },
    { title: 'Choose what students compare' },
    { title: 'Your problems', at: '.problems .sheet-scroll' },
    { title: 'Add many at once', at: '.problems .sheet-foot' },
    { title: 'Activity settings', at: '.summary-part:has(.facts)' },
    { title: 'Share it', at: '.topbar .actions' },
  ]

  const EXAMPLES = [
    { text: '1, 2, 3, 4', name: 'Just numbers' },
    { text: '1 < 2 < 3 < 4', name: 'Comparisons' },
    { text: '1 < 4, 2, 3', name: 'Some of each' },
  ]

  let dialog: HTMLDialogElement
  let step = $state(0)
  const now = $derived(STEPS[step])

  // ——— playing it ———

  /** The problem being played. */
  let played = $state('1/2 < 2')
  let link = $state('')

  $effect(() => {
    const one: CompareActivity = { ...activity, title: '', mode: 'interactive', perStudent: false, compare: true, problems: [{ text: played }] }
    let stale = false
    studentLink(location.origin, one).then((made) => {
      if (!stale) link = `${made}&embed=1`
    })
    return () => (stale = true)
  })

  // ——— writing it ———

  let text = $state(EXAMPLES[0].text)
  /** A sign that was put right when the caret left the box. */
  let fixed = $state(false)
  /** Which random comparisons two students got. */
  let seed = $state(newSeed())

  const issues = $derived(compareIssues({ text }, true))
  const written = $derived(/[<>=]/.test(text))
  /** Two students' copies of the problem: the same one twice when its comparisons are written. */
  const students = $derived.by(() => {
    const first = parseCompareRow({ text }, true, seeded(seed))
    if (!first || written) return first ? [first] : []
    // Another student's is different whenever it can be.
    let second = first
    for (let i = 1; i < 30 && String(second.pairs) === String(first.pairs); i++) {
      second = parseCompareRow({ text }, true, seeded(seed + i))!
    }
    return [first, second]
  })

  function choose(example: string) {
    text = example
    fixed = false
  }

  function tidy() {
    const row = tidyRow({ text })
    const signs = (line: string) => line.replace(/[^<>=]/g, '')
    fixed = signs(row.text) !== signs(text)
    text = row.text
  }

  function playThis() {
    played = text
    step = 0
  }

  /** Where each number goes on the line, in rows so that close ones' names don't overlap. */
  function dots({ numbers }: Comparing) {
    const { from, to } = lineRange(numbers)
    const placed: { name: string; at: number; row: number }[] = []
    for (const n of [...numbers].sort((a, b) => valueOf(a) - valueOf(b))) {
      const at = ((valueOf(n) - from) / (to - from)) * 100
      let row = 0
      while (placed.some((other) => other.row === row && at - other.at < 9)) row++
      placed.push({ name: formatNumber(n), at, row })
    }
    return { from, to, placed, rows: Math.max(...placed.map(({ row }) => row)) + 1 }
  }

  // ——— pointing things out ———

  let spot = $state<{ x: number; y: number; w: number; h: number } | null>(null)
  let card: HTMLElement | undefined = $state()
  let place = $state('')

  /** Rings what the step is about and puts the card beside it, wherever there's room. */
  async function point() {
    const target = now.at ? document.querySelector<HTMLElement>(now.at) : null
    if (!target) {
      spot = null
      place = ''
      return
    }
    // The bar stays over the top of the page as it scrolls.
    const bar = document.querySelector('.topbar')
    const under = bar && !bar.contains(target) ? bar.getBoundingClientRect().bottom : 0
    const before = target.getBoundingClientRect()
    if (before.top < under || before.bottom > innerHeight) target.scrollIntoView({ block: before.height > innerHeight / 2 ? 'start' : 'center' })
    const r = target.getBoundingClientRect()
    const top = Math.max(under + 6, r.top - 6)
    const bottom = Math.min(innerHeight - 6, r.bottom + 6)
    const left = Math.max(6, r.left - 6)
    const right = Math.min(innerWidth - 6, r.right + 6)
    spot = { x: left, y: top, w: right - left, h: bottom - top }
    await tick()
    if (!card) return
    const { offsetWidth: w, offsetHeight: h } = card
    const within = (v: number, size: number, room: number) => Math.max(12, Math.min(v, room - size - 12))
    const gap = 14
    let [x, y] = [within(left, w, innerWidth), within(innerHeight, h, innerHeight)]
    if (bottom + gap + h < innerHeight - 12) y = bottom + gap
    else if (top - gap - h > 12) y = top - gap - h
    else if (right + gap + w < innerWidth - 12) [x, y] = [right + gap, within(top, h, innerHeight)]
    else if (left - gap - w > 12) [x, y] = [left - gap - w, within(top, h, innerHeight)]
    place = `left: ${x}px; top: ${y}px`
  }

  $effect(() => {
    void step
    card?.querySelector('.body')?.scrollTo(0, 0)
    point()
  })

  function go(by: number) {
    if (step + by >= STEPS.length) return onclose()
    step += by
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

<svelte:window onresize={point} />

{#snippet compares(pairs: Comparing['pairs'], numbers: Comparing['numbers'])}
  <span class="pairs">
    {#each pairs as [a, b] (`${a} ${b}`)}
      <span class="pair"><FractionLine text={formatNumber(numbers[a])} /><i></i><FractionLine text={formatNumber(numbers[b])} /></span>
    {/each}
  </span>
{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  class:touring={!!spot}
  aria-labelledby="guide-title"
  tabindex="-1"
  oncancel={(event) => {
    event.preventDefault()
    onclose()
  }}
  onpointerdown={(event) => {
    if (event.target === dialog && !spot) onclose()
  }}
>
  {#if spot}
    <div class="spot" style:left={`${spot.x}px`} style:top={`${spot.y}px`} style:width={`${spot.w}px`} style:height={`${spot.h}px`}></div>
  {/if}
  <section class="card" class:small={!!spot} style={place} bind:this={card}>
    <header>
      <h2 id="guide-title">{now.title}</h2>
      <button type="button" class="close" aria-label="Close help" onclick={onclose}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </header>

    <div class="body">
      {#if step === 0}
        {#if first}<p>Welcome! Here’s how Comparing numbers works and how to set one up, in a few quick steps.</p>{/if}
        <p>
          This is a real problem, as students see it. They build each number with bars, name its place on the number line,
          then compare the numbers. Try it!
        </p>
        {#if link}
          {#key link}<iframe class="play" src={link} title="The activity, to try"></iframe>{/key}
        {/if}
      {:else if step === 1}
        <p>Every number you write goes on the number line. The signs say which numbers students compare.</p>
        <div class="examples">
          {#each EXAMPLES as example (example.text)}
            <button type="button" class="example" aria-pressed={text === example.text} onclick={() => choose(example.text)}>
              <small>{example.name}</small>
              <FractionLine text={example.text} />
            </button>
          {/each}
        </div>
        <div class="line-box">
          <span class="label">Or change it yourself</span>
          <MathBox
            {text}
            label="A problem to try out"
            placeholder="1/2 < 0.75, 2"
            ontext={(typed) => {
              text = typed
              fixed = false
            }}
            onleave={tidy}
          />
          {#if fixed}<p class="note">We fixed the sign. It only says which two numbers to compare, so it doesn’t have to be right.</p>{/if}
        </div>
        <div class="result" aria-live="polite">
          {#if students.length}
            {@const line = dots(students[0])}
            <h3>Students place</h3>
            <div class="number-line" style:--rows={line.rows}>
              <span class="end" style:left="0">{String(line.from).replace('-', '−')}</span>
              <span class="end" style:left="100%">{String(line.to).replace('-', '−')}</span>
              {#each line.placed as dot (dot.name)}
                <span class="dot" style:left={`${dot.at}%`}></span>
                <span class="name" style:left={`${dot.at}%`} style:--row={dot.row}><FractionLine text={dot.name} /></span>
              {/each}
            </div>
            <h3>Then they compare</h3>
            {#if written}
              <div class="student"><b>Every student</b>{@render compares(students[0].pairs, students[0].numbers)}</div>
              <p class="why">The comparisons you wrote, and no others. A number with no sign beside it is only placed.</p>
            {:else}
              {#each students as { pairs, numbers }, i (i)}
                <div class="student"><b>Student {i + 1}</b>{@render compares(pairs, numbers)}</div>
              {/each}
              <p class="why">
                {#if students[0].numbers.length > 2}
                  With no signs, each student gets random pairs, just enough to use every number.
                  <button type="button" class="link" onclick={() => (seed = newSeed())}>Pick again</button>
                {:else}
                  With no signs, students get random pairs. Two numbers make only one.
                {/if}
              </p>
            {/if}
            {#if !activity.compare}
              <p class="why">Compare numbers is off in this activity’s settings, so here students only place the numbers.</p>
            {/if}
          {:else}
            <p class="why">{issues[0]?.message}</p>
          {/if}
        </div>
        <button type="button" class="btn-ghost" disabled={!students.length} onclick={playThis}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" /></svg>
          Play this one
        </button>
      {:else if step === 2}
        {#if activity.perStudent}
          <p>Each student gets their own problems, made from the settings on the left. These are an example.</p>
          <p>To write the problems yourself, turn off <b>Randomize per student</b> in Settings.</p>
        {:else}
          <p>Each row is one problem. Type numbers and comparisons with commas between them, and press <kbd>Enter</kbd> for the next one.</p>
          <p>Drag the dots to change the order. A red triangle marks something students will skip: point at it to see why.</p>
        {/if}
      {:else if step === 3}
        {#if activity.perStudent}
          <p><b>Randomize</b> shows another example of what a student might get.</p>
        {:else}
          <p>
            <b>Add bulk</b> makes problems for you: pick fractions, decimals and more, and how many. To have them made with
            comparisons already written, open <b>Advanced settings</b>.
          </p>
          <p><b>Import</b> takes a spreadsheet or a list, one problem per line.</p>
        {/if}
      {:else if step === 4}
        <p>
          <b>Edit</b> changes how the whole activity works: label the strips, leave out comparing, give each student different
          problems, or play the steps yourself in front of the class.
        </p>
      {:else}
        <p><b>Try it</b> opens the activity the way students get it.</p>
        <p>When it’s ready, <b>Copy student link</b> or show the <b>QR code</b>. If you change a problem later, copy the link again.</p>
        {#if first}<p>To see this again, press <b>Help</b> beside Activity instructions.</p>{/if}
      {/if}
    </div>

    <footer>
      <span class="count">{step + 1} of {STEPS.length}</span>
      {#if step > 0}<button type="button" class="btn-ghost" onclick={() => go(-1)}>Back</button>
      {:else if first}<button type="button" class="btn-ghost" onclick={onclose}>Skip</button>{/if}
      <button type="button" class="btn-primary" onclick={() => go(1)}>{step === STEPS.length - 1 ? 'Done' : 'Next'}</button>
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

  /* The ring's own shadow darkens the rest of the screen. */
  .touring::backdrop {
    background: none;
  }

  .spot {
    position: fixed;
    border-radius: 14px;
    box-shadow:
      0 0 0 3px #ffd23f,
      0 0 0 200vmax #2b2b3a80;
    pointer-events: none;
  }

  .card {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr) auto;
    box-sizing: border-box;
    width: min(860px, 100%);
    max-height: 100%;
    border-radius: 18px;
    background: #fff;
    box-shadow: 0 16px 48px #2b2b3a40;
  }

  .small {
    position: fixed;
    width: min(400px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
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

  h3 {
    margin: 0;
    font: 600 14px/1.3 var(--font);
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

  .body {
    display: grid;
    grid-auto-rows: max-content;
    align-content: start;
    justify-items: start;
    gap: 14px;
    padding: 0 24px 4px;
    overflow-y: auto;
  }

  p {
    margin: 0;
    font: 400 15px/1.5 var(--font-text);
  }

  kbd {
    padding: 1px 5px;
    border: 1px solid #2b2b3a26;
    border-radius: 5px;
    font: inherit;
    font-size: 13px;
  }

  .play {
    box-sizing: border-box;
    width: 100%;
    height: min(520px, 100dvh - 250px);
    border: 1px solid #2b2b3a1f;
    border-radius: 14px;
    background: var(--bg);
  }

  .examples {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
    width: 100%;
  }

  .example {
    display: grid;
    justify-items: start;
    gap: 6px;
    padding: 12px 14px;
    border: 2px solid #2b2b3a1f;
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
    font: 600 18px/1.2 var(--font);
    text-align: left;
    cursor: pointer;
  }

  .example:hover {
    border-color: #2b2b3a40;
  }

  .example[aria-pressed='true'] {
    border-color: var(--go);
  }

  .example small,
  .label {
    color: var(--ink-soft);
    font: 500 13px/1.3 var(--font);
  }

  .line-box {
    display: grid;
    gap: 6px;
    width: 100%;
  }

  .note,
  .why {
    color: var(--ink-soft);
    font-size: 14px;
  }

  .result {
    display: grid;
    gap: 10px;
    box-sizing: border-box;
    width: 100%;
    min-height: 250px;
    align-content: start;
    padding: 16px 20px;
    border-radius: 14px;
    background: var(--bg);
  }

  .number-line {
    position: relative;
    height: 30px;
    margin: calc(var(--rows) * 32px) 16px 4px;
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
    bottom: calc(36px + var(--row) * 32px);
  }

  .student {
    display: grid;
    grid-template-columns: 110px minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    font: 500 14px/1.3 var(--font);
  }

  .student b {
    font-weight: 500;
  }

  .pairs {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .pair {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 40px;
    box-sizing: border-box;
    padding: 4px 12px;
    border-radius: 10px;
    background: #fff;
    font: 600 17px/1 var(--font);
  }

  /* The sign students choose. */
  .pair i {
    width: 18px;
    height: 18px;
    border-radius: 5px;
    background: #ffd23f;
  }

  .link {
    padding: 0;
    border: none;
    background: none;
    color: var(--go);
    font: 600 14px/1.5 var(--font);
    cursor: pointer;
  }

  .link:hover {
    text-decoration: underline;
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

  @media (max-width: 600px) {
    dialog {
      padding: 10px;
    }

    header {
      padding-left: 16px;
    }

    .body {
      padding-inline: 16px;
    }

    footer {
      padding: 12px 16px 16px;
    }

    .play {
      height: max(300px, 100dvh - 340px);
    }

    .examples {
      grid-template-columns: minmax(0, 1fr);
    }

    .student {
      grid-template-columns: minmax(0, 1fr);
      gap: 4px;
    }
  }
</style>
