<script lang="ts">
  // The editor: one activity's title, its activity settings (how students work it: the
  // item or colors, the mode…), its problems and its student link. The randomization
  // settings, which make the problems, slide out beside them from the gear next to New
  // problems. Every change is saved as it happens. Changing a randomization setting or
  // pressing New problems makes a new set, asking first if the problems were edited by
  // hand; How many adds problems to the end or takes them off the end.
  import { tick } from 'svelte'
  import { slide } from 'svelte/transition'
  import Donut, { type LandedSprinkle } from '../components/Donut.svelte'
  import Modal from '../components/Modal.svelte'
  import Page from '../components/Page.svelte'
  import SettingTip, { type Tip } from '../components/SettingTip.svelte'
  import { getActivity, saveActivity, snapshot } from '../lib/activities.svelte'
  import {
    addProblems,
    displayTitle,
    fits,
    isReady,
    remakeProblems,
    studentLink,
    type ItemChoice,
  } from '../lib/activity'
  import { ITEM_WORDS, ITEMS } from '../lib/items'
  import { kind } from '../lib/kinds'
  import { DENOMINATOR_LIMITS, fitRange, MAX_PROBLEMS, WHOLE_LIMITS, type Range } from '../lib/plan'
  import { answerOf, isValidProblem, problemIssues, type Problem, type ProblemField } from '../lib/problem'
  import {
    asMixed,
    COLOR_NAMES,
    COLORS,
    formatFactor,
    parseRow,
    productIssues,
    productOf,
    type Color,
    type ProductRow,
  } from '../lib/product'
  import { PRODUCT_DENOMINATOR_LIMITS, WHOLE_CARD_LIMITS, type ProductPlan } from '../lib/productPlan'
  import { divisionIssues, parseDivisionRow, quotientFactor } from '../lib/division'
  import { DIVIDEND_WHOLE_LIMITS, DIVISOR_DENOMINATOR_LIMITS } from '../lib/divisionPlan'
  import { compareIssues, MAX_NUMBERS, orderText, parseCompareRow, rowNumbers, splitNumbers, type CompareRow, type Form } from '../lib/compare'
  import {
    BETWEEN_LIMITS,
    COMPARE_DENOMINATOR_LIMITS,
    fewestNumbers,
    FORMS,
    PLACES_LIMITS,
    type ComparePlan,
  } from '../lib/comparePlan'

  let { id }: { id: string } = $props()

  // svelte-ignore state_referenced_locally
  const activity = getActivity(id)
  // An activity never changes kind, so each kind's view of it is fixed.
  const fa = activity?.kind === 'fractionOfWhole' ? activity : undefined
  const pa = activity?.kind === 'multiplying' ? activity : undefined
  const da = activity?.kind === 'dividing' ? activity : undefined
  const ca = activity?.kind === 'comparing' ? activity : undefined
  /** The kinds drawn on bars, with strip labels. */
  const barred = da ?? ca

  // ——— saving and the student link ———

  let link = $state('')
  let copied = $state(false)
  let copyTimer = 0
  const ready = $derived(activity ? isReady(activity) : false)

  function save() {
    copied = false
    if (activity) saveActivity(activity.id)
  }

  // The link is remade whenever anything in the activity changes.
  $effect(() => {
    if (!activity) return
    const current = snapshot(activity)
    if (!isReady(current)) {
      link = ''
      return
    }
    let stale = false
    studentLink(location.origin, current).then((made) => {
      if (!stale) link = made
    })
    return () => (stale = true)
  })

  async function copyLink() {
    if (!link) return
    try {
      await navigator.clipboard.writeText(link)
      copied = true
      clearTimeout(copyTimer)
      copyTimer = setTimeout(() => (copied = false), 2500)
    } catch {
      copied = false
    }
  }

  // ——— making the set from the settings ———

  /** Bumped to put the range boxes back to the plan when a change is kept from happening. */
  let resetKey = $state(0)
  let pendingReplace = $state<(() => void) | null>(null)
  /** Shown when the settings allow no problems at all. */
  let nothingFits = $state(false)
  /** The randomization panel, slid out to the right of the problems. */
  let panelOpen = $state(false)

  /** Runs a change that makes a new set, asking first when there are hand edits to lose. */
  function replacing(change: () => void) {
    if (activity?.edited) pendingReplace = change
    else change()
  }

  function confirmReplace() {
    pendingReplace?.()
    pendingReplace = null
  }

  function keepProblems() {
    pendingReplace = null
    resetKey += 1
  }

  /** Changes the settings, then makes a new set from them, the same size as now. */
  function remake(change: () => void = () => {}) {
    if (!activity) return
    change()
    nothingFits = !fits(activity)
    if (!nothingFits) {
      remakeProblems(activity, activity.problems.length || 1)
      activity.edited = false
    }
    save()
  }

  /** A settings change that makes a new set, asking first if there are hand edits. */
  function changeSettings(change: () => void) {
    replacing(() => remake(change))
    resetKey += 1
  }

  function setRange(key: 'denominators' | 'wholes', from: number, to: number) {
    if (!fa) return
    const range = fitRange([from, to], key === 'denominators' ? DENOMINATOR_LIMITS : WHOLE_LIMITS)
    changeSettings(() => (fa.plan = { ...fa.plan, [key]: range }))
  }

  type ProductRangeKey = 'cardDenominators' | 'overlayDenominators' | 'wholeCards'

  function setProductRange(key: ProductRangeKey, from: number, to: number) {
    if (!pa) return
    const range = fitRange([from, to], key === 'wholeCards' ? WHOLE_CARD_LIMITS : PRODUCT_DENOMINATOR_LIMITS)
    changeSettings(() => (pa.plan = { ...pa.plan, [key]: range }))
  }

  function setDivisionRange(key: 'wholes' | 'divisorDenominators', from: number, to: number) {
    if (!da) return
    const range = fitRange([from, to], key === 'wholes' ? DIVIDEND_WHOLE_LIMITS : DIVISOR_DENOMINATOR_LIMITS)
    changeSettings(() => (da.plan = { ...da.plan, [key]: range }))
  }

  function setDivisionSwitch(key: 'fraction' | 'noLeftovers', on: boolean) {
    if (!da) return
    changeSettings(() => (da.plan = { ...da.plan, [key]: on }))
  }

  function setUnitOnly(on: boolean) {
    if (!activity || activity.kind === 'comparing') return
    changeSettings(() => (activity.plan = { ...activity.plan, unitOnly: on } as typeof activity.plan))
  }

  // ——— Comparing numbers ———

  const FORM_LABELS: Record<Form, string> = {
    fraction: 'Fractions',
    mixed: 'Mixed numbers',
    whole: 'Whole numbers',
    decimal: 'Decimals',
  }

  function setComparePlan(change: Partial<ComparePlan>) {
    if (!ca) return
    changeSettings(() => (ca.plan = { ...ca.plan, ...change }))
  }

  /** How long a number type's settings take to open: at once with reduced motion. */
  const slideTime = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180)

  function setForm(form: Form, on: boolean) {
    if (!ca) return
    setComparePlan({ forms: { ...ca.plan.forms, [form]: on } })
  }

  function setCompareRange(key: 'denominators' | 'mixedDenominators' | 'places' | 'between', from: number, to: number) {
    const limits = key === 'places' ? PLACES_LIMITS : key === 'between' ? BETWEEN_LIMITS : COMPARE_DENOMINATOR_LIMITS
    setComparePlan({ [key]: fitRange([from, to], limits) })
  }

  function setNumberCount(n: number) {
    if (!ca || !Number.isFinite(n)) return
    const count = Math.min(MAX_NUMBERS, Math.max(fewestNumbers(ca.compare), Math.round(n)))
    setComparePlan({ count })
  }

  /** Compare numbers: no new set, but a problem must then have two numbers. */
  function setCompare(on: boolean) {
    if (!ca) return
    ca.compare = on
    if (on && ca.plan.count < 2) ca.plan = { ...ca.plan, count: 2 }
    resetKey += 1
    save()
  }

  function setPerStudent(on: boolean) {
    if (!activity) return
    activity.perStudent = on
    save()
  }

  function setLabels(on: boolean) {
    if (!barred) return
    barred.labels = on
    save()
  }

  // Each row's list exactly as typed, so the box doesn't rewrite itself under the cursor;
  // a row made or loaded shows its numbers joined with ", ".
  const typed = new WeakMap<CompareRow, string>()
  function rowText(row: CompareRow) {
    // Read the numbers every time, so a suggestion taken (or a new set) redraws the box.
    const joined = rowNumbers(row).join(', ')
    return typed.get(row) ?? joined
  }

  function setRowText(row: number, text: string) {
    if (!ca) return
    const r = ca.problems[row]
    r.numbers = splitNumbers(text)
    typed.set(r, text)
    ca.edited = true
    save()
  }

  /** A suggestion taken: the number replaced, and the list written out fresh. */
  function setNumber(row: number, at: number, text: string) {
    if (!ca) return
    const r = ca.problems[row]
    r.numbers = rowNumbers(r).map((t, k) => (k === at ? text : t))
    typed.delete(r)
    ca.edited = true
    save()
  }

  /** The row's answer key: its numbers in order, "0.2 < 1/2 < 1.17". */
  function answerKey(row: CompareRow): string {
    if (!ca) return ''
    const p = parseCompareRow(row, ca.compare)
    return p ? orderText(p.numbers) : ''
  }

  function setMixed(on: boolean) {
    if (!pa) return
    changeSettings(() => (pa.plan = { ...pa.plan, mixed: on }))
  }

  function setCount(n: number) {
    if (!activity || !Number.isFinite(n)) return
    const count = Math.min(MAX_PROBLEMS, Math.max(1, Math.round(n)))
    const now = activity.problems.length
    if (count > now) addProblems(activity, count - now)
    else activity.problems.splice(count)
    resetKey += 1
    save()
  }

  // ——— the problems, by hand ———

  const FIELDS: ProblemField[] = ['numerator', 'denominator', 'whole']

  function setField(index: number, field: ProblemField, text: string) {
    if (!fa) return
    fa.problems[index][field] = text.trim() === '' ? NaN : Number(text)
    fa.edited = true
    save()
  }

  function useWhole(index: number, whole: number) {
    if (!fa) return
    fa.problems[index].whole = whole
    fa.edited = true
    save()
  }

  /** A Multiplying or Dividing fractions row's side, as typed: "2 1/3", "3" or "2/3". */
  function setSide(index: number, side: keyof ProductRow, text: string) {
    const rowed = pa ?? da
    if (!rowed) return
    rowed.problems[index][side] = text
    rowed.edited = true
    save()
  }

  /** The quotient as the row's answer: "2 2/3". */
  function quotientAnswer(row: ProductRow): string {
    const p = parseDivisionRow(row)
    return p ? formatFactor(quotientFactor(p)) : ''
  }

  /** The product as the row's answer: "21/12 = 1 9/12". */
  function productAnswer(row: ProductRow): string {
    const p = parseRow(row)
    if (!p) return ''
    const { numerator, denominator } = productOf(p)
    const mixed = asMixed(numerator, denominator)
    return `${numerator}/${denominator}${mixed ? ` = ${mixed}` : ''}`
  }

  let rows: HTMLOListElement | undefined = $state()

  async function add() {
    if (!activity || activity.problems.length >= MAX_PROBLEMS) return
    addProblems(activity, 1)
    activity.edited = true
    save()
    await tick()
    rows?.querySelector<HTMLInputElement>('li:last-of-type input')?.focus()
  }

  function remove(index: number) {
    if (!activity || activity.problems.length <= 1) return
    activity.problems.splice(index, 1)
    activity.edited = true
    save()
  }

  const shown = (n: number) => (Number.isFinite(n) ? String(n) : '')

  // ——— item and mode ———

  const CHOICES: ItemChoice[] = [...ITEMS, 'mixed']
  const label = (choice: ItemChoice) => (choice === 'mixed' ? 'Mixed' : ITEM_WORDS[choice].label)

  function setItem(choice: ItemChoice) {
    if (!fa) return
    fa.item = choice
    save()
  }

  function setColor(which: 'card' | 'overlay', color: Color) {
    if (!pa) return
    pa.colors = { ...pa.colors, [which]: color }
    save()
  }

  // A few toppings on each item's picture, so a pizza reads as pepperoni pizza.
  const TOPPING_COLORS = ['#ff4d4d', '#ffb020', '#ffe14d', '#2fbf71', '#3d8bff', '#9b5cff']
  const sample: LandedSprinkle[] = Array.from({ length: 8 }, (_, n) => ({
    id: n,
    deal: n,
    group: 0,
    slot: n,
    color: TOPPING_COLORS[(n * 5) % TOPPING_COLORS.length],
    rotation: (n * 53) % 180,
  }))

  const issuesFor = (problem: Problem) => problemIssues(problem)

  /** Sets --room on the two columns: the window's height below where they start. */
  function fitToWindow(node: HTMLElement) {
    const fit = () => {
      const scroller = node.closest('.scroller')
      const top = node.getBoundingClientRect().top + (scroller?.scrollTop ?? 0)
      node.style.setProperty('--room', `${Math.max(320, window.innerHeight - top - 24)}px`)
    }
    fit()
    const watch = new ResizeObserver(fit)
    if (node.parentElement) watch.observe(node.parentElement)
    window.addEventListener('resize', fit)
    return {
      destroy() {
        watch.disconnect()
        window.removeEventListener('resize', fit)
      },
    }
  }
</script>

<!-- What each number type allows, written small: ½ stacked, 1½, 3, 0.5. -->
{#snippet formGlyph(form: Form)}
  <span class="glyph" aria-hidden="true">
    {#if form === 'whole'}3{:else if form === 'decimal'}0.5{:else}
      {#if form === 'mixed'}<span class="glyph-whole">1</span>{/if}<span class="glyph-frac"><span>1</span><span>2</span></span>
    {/if}
  </span>
{/snippet}

{#snippet noFit()}
  {#if nothingFits}
    <p class="note" role="status">No problems fit these settings. These are the problems from before.</p>
  {/if}
{/snippet}

<!-- A setting's name with its ⓘ; the few words under it are the caller's. -->
{#snippet info(tip: Tip, name: string)}
  {#if activity}
    <SettingTip
      {tip}
      {name}
      kind={activity.kind}
      item={fa && fa.item !== 'mixed' ? fa.item : 'donut'}
      colors={pa?.colors}
    />
  {/if}
{/snippet}

{#snippet rangeRow(tip: Tip, name: string, set: (from: number, to: number) => void, range: Range, limits: Range)}
  {@const last = name.lastIndexOf(' ') + 1}
  <div class="range-row" role="group" aria-label={name}>
    <span class="setting-text">
      <span class="setting-name">
        {name.slice(0, last)}<span class="with-info">{name.slice(last)}{@render info(tip, name)}</span>
      </span>
      <span class="short">{limits.join(' to ').replace('-', '−')}</span>
    </span>
    <span class="range-boxes">
      <input
        class="box"
        type="number"
        inputmode="numeric"
        min={limits[0]}
        max={limits[1]}
        aria-label={`${name}, from`}
        value={range[0]}
        onchange={(event) => set(Number(event.currentTarget.value), range[1])}
      />
      <span class="to">to</span>
      <input
        class="box"
        type="number"
        inputmode="numeric"
        min={limits[0]}
        max={limits[1]}
        aria-label={`${name}, to`}
        value={range[1]}
        onchange={(event) => set(range[0], Number(event.currentTarget.value))}
      />
    </span>
  </div>
{/snippet}

{#snippet switchRow(tip: Tip, name: string, short: string, on: boolean, set: (on: boolean) => void, disabled = false)}
  <div class="switch-row" class:off={disabled}>
    <label class="switch-box">
      <input
        id={`setting-${tip}`}
        type="checkbox"
        role="switch"
        checked={on}
        {disabled}
        onchange={(event) => set(event.currentTarget.checked)}
      />
      <span class="switch" aria-hidden="true"></span>
    </label>
    <span class="setting-text">
      <span class="setting-name"><label for={`setting-${tip}`}>{name}</label>{@render info(tip, name)}</span>
      <span class="short">{short}</span>
    </span>
  </div>
{/snippet}

{#if !activity}
  <Page title="Activity · Fraction Fun">
    <a class="back-text" href="/">← Your activities</a>
    <h1 class="missing">This activity isn’t saved in this browser</h1>
    <p class="lede">
      Activities are kept in the browser they were made in. Restore a backup from
      <a href="/settings">Settings</a> to bring them here.
    </p>
  </Page>
{:else}
  <Page title={`${displayTitle(activity)} · Fraction Fun`} wide>
    <header class="top">
      <a class="back-icon" href="/" aria-label="Your activities">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
      </a>
      <input
        class="title"
        type="text"
        placeholder={kind(activity.kind).title}
        aria-label="Title"
        maxlength="80"
        bind:value={activity.title}
        oninput={save}
      />
      <div class="top-actions">
        <button type="button" class="btn-ghost" disabled={!link} onclick={() => window.open(link, '_blank', 'noopener')}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
          Try it
        </button>
        <button type="button" class="btn-primary" disabled={!link} onclick={copyLink}>
          {#if copied}
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
            Copied
          {:else}
            <svg viewBox="0 0 24 24" aria-hidden="true"
              ><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg
            >
            Copy student link
          {/if}
        </button>
      </div>
    </header>
    {#if !ready}
      <p class="no-link" role="status">Fix the problems marked below to get a student link.</p>
    {/if}

    <div class="layout" use:fitToWindow>
      <!-- How students work the problems, whatever the problems are. -->
      <aside class="settings" aria-labelledby="settings-title">
        <h2 id="settings-title">Activity settings</h2>

        {#if fa}
        <fieldset class="group choice">
          <legend>Item{@render info('item', 'Item')}</legend>
          <div class="items">
            {#each CHOICES as choice (choice)}
              <label class="item" class:on={fa.item === choice}>
                <input
                  type="radio"
                  name="item"
                  value={choice}
                  checked={fa.item === choice}
                  onchange={() => setItem(choice)}
                />
                {#if choice === 'mixed'}
                  <span class="thumb mixed" aria-hidden="true">
                    {#each ['pizza', 'cookie', 'donut'] as const as it (it)}
                      <span class="mini"><Donut item={it} groups={1} chopped sprinkles={sample} /></span>
                    {/each}
                  </span>
                {:else}
                  <span class="thumb" aria-hidden="true"><Donut item={choice} groups={1} chopped sprinkles={sample} /></span>
                {/if}
                {label(choice)}
              </label>
            {/each}
          </div>
        </fieldset>
        {:else if pa}
          {#each [['card', 'Square color'], ['overlay', 'Overlay color']] as const as [which, name] (which)}
            <fieldset class="group choice">
              <legend>{name}{@render info('colors', name)}</legend>
              <div class="swatches">
                {#each COLOR_NAMES as color (color)}
                  <label class="swatch" class:on={pa.colors[which] === color} title={COLORS[color].label}>
                    <input
                      type="radio"
                      name={which}
                      value={color}
                      checked={pa.colors[which] === color}
                      onchange={() => setColor(which, color)}
                    />
                    <span class="chip" style={`background: ${COLORS[color].hex}`} aria-hidden="true"></span>
                    <span class="visually-hidden">{COLORS[color].label}</span>
                  </label>
                {/each}
              </div>
            </fieldset>
          {/each}
        {:else if barred}
          <div class="group">
            {@render switchRow('stripLabels', 'Strip labels', 'Show each strip’s fraction.', barred.labels, setLabels)}
            {#if ca}
              {@render switchRow('compare', 'Compare numbers', 'Finish with <, = or >.', ca.compare, setCompare)}
            {/if}
          </div>
        {/if}

        <fieldset class="group choice">
          <legend>Mode{@render info('mode', 'Mode')}</legend>
          <div class="modes">
            <label class="mode" class:on={activity.mode === 'interactive'}>
              <input type="radio" name="mode" value="interactive" bind:group={activity.mode} onchange={save} />
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L4.3 15.3a1.6 1.6 0 0 1 2.5-2L9 15.5"
                />
              </svg>
              Interactive
            </label>
            <label class="mode" class:on={activity.mode === 'watch'}>
              <input type="radio" name="mode" value="watch" bind:group={activity.mode} onchange={save} />
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M10 8.5v7l6-3.5z" class="fill" /></svg>
              Watch
            </label>
          </div>
        </fieldset>

        {@render switchRow(
          'perStudent',
          'Randomize per student',
          'Different problems for each.',
          activity.perStudent,
          setPerStudent,
        )}
      </aside>

      <div class="workspace-slot" class:open={panelOpen}>
        <div class="card workspace">
          <section class="problems" aria-labelledby="problems-title">
            <div class="problems-head">
              <h2 id="problems-title">Problems</h2>
              <div class="make">
                <label class="count">
                  How many
                  {#key resetKey}
                    <input
                      class="box"
                      type="number"
                      inputmode="numeric"
                      min="1"
                      max={MAX_PROBLEMS}
                      value={activity.problems.length}
                      onchange={(event) => setCount(Number(event.currentTarget.value))}
                    />
                  {/key}
                </label>
                <div class="split">
                  <button type="button" class="btn-ghost" onclick={() => replacing(() => remake())}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"
                      ><rect x="4" y="4" width="16" height="16" rx="3" /><circle cx="9" cy="9" r="1" class="dot" /><circle
                        cx="15"
                        cy="15"
                        r="1"
                        class="dot"
                      /><circle cx="15" cy="9" r="1" class="dot" /><circle cx="9" cy="15" r="1" class="dot" /></svg
                    >
                    New problems
                  </button>
                  <button
                    type="button"
                    class="btn-ghost gear"
                    aria-label="Randomization settings"
                    title="Randomization settings"
                    aria-expanded={panelOpen}
                    aria-controls="randomization"
                    onclick={() => (panelOpen = !panelOpen)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="12" r="3" />
                      <path
                        d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
            {#if !panelOpen}{@render noFit()}{/if}
            {#if activity.perStudent}
              <p class="help">Each student gets a set like this one, made fresh from the randomization settings.</p>
            {/if}

            <ol class="rows" bind:this={rows}>
              {#if fa}
              {#each fa.problems as problem, i (i)}
                {@const issues = issuesFor(problem)}
                <li class="row" class:faulty={issues.length > 0}>
                  <span class="n" aria-hidden="true">{i + 1}</span>
                  <span class="sentence" role="group" aria-label={`Problem ${i + 1}`}>
                    <span>What is</span>
                    <span class="frac">
                      {@render field(i, problem, 'numerator', 'Numerator', issues)}
                      <span class="bar" aria-hidden="true"></span>
                      {@render field(i, problem, 'denominator', 'Denominator', issues)}
                    </span>
                    <span>of</span>
                    {@render field(i, problem, 'whole', 'Total', issues)}
                    <span>?</span>
                  </span>
                  <span class="answer">
                    {#if isValidProblem(problem)}= <strong>{answerOf(problem)}</strong>{/if}
                  </span>
                  <button
                    type="button"
                    class="remove"
                    aria-label={`Remove problem ${i + 1}`}
                    disabled={fa.problems.length <= 1}
                    onclick={() => remove(i)}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                  </button>
                  {#if issues.length}
                    <div class="issues" role="alert">
                      {#each issues as issue (issue.field + issue.message)}
                        <p class="issue">
                          {issue.message}
                          {#if issue.suggestions?.length}
                            Try
                            {#each issue.suggestions as suggestion, s (suggestion)}
                              {#if s > 0}{' or '}{/if}<button type="button" class="suggestion" onclick={() => useWhole(i, suggestion)}
                                >{suggestion}</button
                              >
                            {/each}
                          {/if}
                        </p>
                      {/each}
                    </div>
                  {/if}
                </li>
              {/each}
              {:else if pa}
                {#each pa.problems as row, i (i)}
                  {@const issues = productIssues(row)}
                  <li class="row product-row" class:faulty={issues.length > 0}>
                    <span class="n" aria-hidden="true">{i + 1}</span>
                    <span class="sentence" role="group" aria-label={`Problem ${i + 1}`}>
                      <span>What is</span>
                      {@render side(i, row, 'a', 'First number', issues)}
                      <span>×</span>
                      {@render side(i, row, 'b', 'Second number', issues)}
                      <span>?</span>
                    </span>
                    <span class="answer">
                      {#if !issues.length}= <strong>{productAnswer(row)}</strong>{/if}
                    </span>
                    <button
                      type="button"
                      class="remove"
                      aria-label={`Remove problem ${i + 1}`}
                      disabled={pa.problems.length <= 1}
                      onclick={() => remove(i)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                    </button>
                    {#if issues.length}
                      <div class="issues" role="alert">
                        {#each issues as issue (issue.side + issue.message)}
                          <p class="issue">
                            {issue.message}
                            {#if issue.suggestion && issue.side !== 'both'}
                              {@const fix = issue.suggestion}
                              {@const where = issue.side}
                              Try <button type="button" class="suggestion" onclick={() => setSide(i, where, fix)}>{fix}</button>
                            {/if}
                          </p>
                        {/each}
                      </div>
                    {/if}
                  </li>
                {/each}
              {:else if da}
                {#each da.problems as row, i (i)}
                  {@const issues = divisionIssues(row)}
                  <li class="row" class:faulty={issues.length > 0}>
                    <span class="n" aria-hidden="true">{i + 1}</span>
                    <span class="sentence" role="group" aria-label={`Problem ${i + 1}`}>
                      <span>What is</span>
                      {@render side(i, row, 'a', 'Dividend', issues, '2')}
                      <span>÷</span>
                      {@render side(i, row, 'b', 'Divisor', issues, '3/4')}
                      <span>?</span>
                    </span>
                    <span class="answer">
                      {#if !issues.length}= <strong>{quotientAnswer(row)}</strong>{/if}
                    </span>
                    <button
                      type="button"
                      class="remove"
                      aria-label={`Remove problem ${i + 1}`}
                      disabled={da.problems.length <= 1}
                      onclick={() => remove(i)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                    </button>
                    {#if issues.length}
                      <div class="issues" role="alert">
                        {#each issues as issue (issue.side + issue.message)}
                          <p class="issue">
                            {issue.message}
                            {#if issue.suggestion && issue.side !== 'both'}
                              {@const fix = issue.suggestion}
                              {@const where = issue.side}
                              Try <button type="button" class="suggestion" onclick={() => setSide(i, where, fix)}>{fix}</button>
                            {/if}
                          </p>
                        {/each}
                      </div>
                    {/if}
                  </li>
                {/each}
              {:else if ca}
                {#each ca.problems as row, i (i)}
                  {@const issues = compareIssues(row, ca.compare)}
                  <li class="row compare-row" class:faulty={issues.length > 0}>
                    <span class="n" aria-hidden="true">{i + 1}</span>
                    <input
                      class="list"
                      class:invalid={issues.length > 0}
                      type="text"
                      autocomplete="off"
                      spellcheck="false"
                      placeholder="1/2, 1.17, 0.2"
                      aria-label={`Problem ${i + 1}: numbers, separated by commas`}
                      aria-invalid={issues.length ? 'true' : undefined}
                      value={rowText(row)}
                      oninput={(event) => setRowText(i, event.currentTarget.value)}
                    />
                    <span class="answer">
                      {#if !issues.length && ca.compare}<strong>{answerKey(row)}</strong>{/if}
                    </span>
                    <button
                      type="button"
                      class="remove"
                      aria-label={`Remove problem ${i + 1}`}
                      disabled={ca.problems.length <= 1}
                      onclick={() => remove(i)}
                    >
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                    </button>
                    {#if issues.length}
                      <div class="issues" role="alert">
                        {#each issues as issue, n (n)}
                          <p class="issue">
                            {issue.message}
                            {#if issue.suggestion && issue.index !== null}
                              {@const fix = issue.suggestion}
                              {@const at = issue.index}
                              Try <button type="button" class="suggestion" onclick={() => setNumber(i, at, fix)}>{fix.replace('-', '−')}</button>
                            {/if}
                          </p>
                        {/each}
                      </div>
                    {/if}
                  </li>
                {/each}
              {/if}
            </ol>
            {#if activity.problems.length < MAX_PROBLEMS}
              <button type="button" class="add" onclick={add}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                Add a problem
              </button>
            {/if}
          </section>

          <!-- What New problems makes: it slides out of the card's right side. -->
          <aside id="randomization" class="panel" aria-labelledby="randomization-title" inert={!panelOpen}>
            <div class="panel-inner">
              <h2 id="randomization-title">Randomization settings</h2>
              <p class="help">Changing one makes new problems.</p>
              <!-- What the problems are: changing one makes a new set. -->
              <div class="group last">
                {#key resetKey}
                  {#if fa}
                    {@render rangeRow('groups', 'Denominator', (from, to) => setRange('denominators', from, to), fa.plan.denominators, DENOMINATOR_LIMITS)}
                    {@render rangeRow('total', 'Total', (from, to) => setRange('wholes', from, to), fa.plan.wholes, WHOLE_LIMITS)}
                    {@render switchRow('unitFractions', 'Unit fractions only', 'Like ¼ of 20.', fa.plan.unitOnly, setUnitOnly)}
                  {:else if pa}
                    {@render rangeRow('squareDenominator', 'Square denominator', (from, to) => setProductRange('cardDenominators', from, to), pa.plan.cardDenominators, PRODUCT_DENOMINATOR_LIMITS)}
                    {@render rangeRow('overlayDenominator', 'Overlay denominator', (from, to) => setProductRange('overlayDenominators', from, to), pa.plan.overlayDenominators, PRODUCT_DENOMINATOR_LIMITS)}
                    {@render switchRow('unitFactors', 'Unit fractions only', 'Like ⅓ × ¼.', pa.plan.unitOnly, setUnitOnly)}
                    {@render switchRow('mixed', 'Mixed numbers', 'Like 2 ⅓ × ¼.', pa.plan.mixed, setMixed)}
                    {#if pa.plan.mixed}
                      {@render rangeRow('wholes', 'Wholes', (from, to) => setProductRange('wholeCards', from, to), pa.plan.wholeCards, WHOLE_CARD_LIMITS)}
                    {/if}
                  {:else if da}
                    {@render rangeRow('dividendWholes', 'Dividend wholes', (from, to) => setDivisionRange('wholes', from, to), da.plan.wholes, DIVIDEND_WHOLE_LIMITS)}
                    {@render switchRow('fractionPart', 'Fraction part', 'Like 1 ½ ÷ ¼.', da.plan.fraction, (on) => setDivisionSwitch('fraction', on))}
                    {@render rangeRow('divisorDenominator', 'Divisor denominator', (from, to) => setDivisionRange('divisorDenominators', from, to), da.plan.divisorDenominators, DIVISOR_DENOMINATOR_LIMITS)}
                    {@render switchRow('unitDivisors', 'Unit fractions only', 'Like 2 ÷ ⅓.', da.plan.unitOnly, setUnitOnly)}
                    {@render switchRow(
                      'noLeftovers',
                      'No leftovers',
                      da.plan.unitOnly ? 'Always on with unit fractions.' : 'Like 2 ÷ ⅔ = 3.',
                      da.plan.noLeftovers || da.plan.unitOnly,
                      (on) => setDivisionSwitch('noLeftovers', on),
                      da.plan.unitOnly,
                    )}
                  {:else if ca}
                    <section class="forms" aria-labelledby="numbers-heading">
                      <h3 id="numbers-heading">Numbers</h3>
                      {@render rangeRow('between', 'Numbers between', (from, to) => setCompareRange('between', from, to), ca.plan.between, BETWEEN_LIMITS)}
                      {#each FORMS as form (form)}
                        {@const on = ca.plan.forms[form]}
                        <div class="form-type" class:on role="group" aria-label={FORM_LABELS[form]}>
                          <h4>
                            <label class="form-head">
                              <input type="checkbox" checked={on} onchange={(event) => setForm(form, event.currentTarget.checked)} />
                              {@render formGlyph(form)}
                              {FORM_LABELS[form]}
                            </label>
                          </h4>
                          <!-- Whole numbers have no settings of their own. -->
                          {#if on && form !== 'whole'}
                            <div class="form-settings" transition:slide={{ duration: slideTime() }}>
                              {#if form === 'decimal'}
                                {@render rangeRow('places', 'Decimal places', (from, to) => setCompareRange('places', from, to), ca.plan.places, PLACES_LIMITS)}
                              {:else}
                                {@const key = form === 'mixed' ? 'mixedDenominators' : 'denominators'}
                                {@render rangeRow('strips', 'Denominator', (from, to) => setCompareRange(key, from, to), ca.plan[key], COMPARE_DENOMINATOR_LIMITS)}
                              {/if}
                            </div>
                          {/if}
                        </div>
                      {/each}
                    </section>
                    <h3>Every problem</h3>
                    <div class="range-row">
                      <span class="setting-text">
                        <span class="setting-name">
                          <label for="numbers-per-problem">Numbers per problem</label>{@render info('count', 'Numbers per problem')}
                        </span>
                        <span class="short">{fewestNumbers(ca.compare)} to {MAX_NUMBERS}</span>
                      </span>
                      <span class="range-boxes">
                        <input
                          id="numbers-per-problem"
                          class="box"
                          type="number"
                          inputmode="numeric"
                          min={fewestNumbers(ca.compare)}
                          max={MAX_NUMBERS}
                          value={ca.plan.count}
                          onchange={(event) => setNumberCount(Number(event.currentTarget.value))}
                        />
                      </span>
                    </div>
                    {@render switchRow(
                      'equal',
                      'Include equal pairs',
                      ca.plan.forms.decimal ? 'Like ½ and 0.5.' : 'Needs Decimals on.',
                      ca.plan.equal,
                      (on) => setComparePlan({ equal: on }),
                    )}
                  {/if}
                {/key}
                {@render noFit()}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  </Page>

  {#if pendingReplace}
    <Modal title="Replace your problems?" closeLabel="Keep my problems" onclose={keepProblems}>
      <p>This will replace your problems, including the changes you made by hand.</p>
      <div class="dialog-actions">
        <button type="button" class="btn-ghost" onclick={keepProblems}>Keep my problems</button>
        <button type="button" class="btn-primary" onclick={confirmReplace}>Replace them</button>
      </div>
    </Modal>
  {/if}
{/if}

{#snippet side(index: number, row: ProductRow, name: keyof ProductRow, label: string, issues: { side: string }[], example = '2/3')}
  {@const bad = issues.some((issue) => issue.side === name || issue.side === 'both')}
  <input
    class="num factor"
    class:invalid={bad}
    type="text"
    inputmode="text"
    autocomplete="off"
    spellcheck="false"
    placeholder={example}
    aria-label={`Problem ${index + 1}: ${label}`}
    aria-invalid={bad ? 'true' : undefined}
    value={row[name]}
    oninput={(event) => setSide(index, name, event.currentTarget.value)}
  />
{/snippet}

{#snippet field(index: number, problem: Problem, name: ProblemField, label: string, issues: { field: ProblemField }[])}
  {@const bad = issues.some((issue) => issue.field === name)}
  <input
    class="num"
    class:invalid={bad}
    type="number"
    inputmode="numeric"
    step="1"
    aria-label={`Problem ${index + 1}: ${label}`}
    aria-invalid={bad ? 'true' : undefined}
    value={shown(problem[name])}
    oninput={(event) => setField(index, name, event.currentTarget.value)}
  />
{/snippet}

<style>
  .back-text {
    color: var(--go);
    font: 600 15px/1.2 var(--font);
    text-decoration: none;
  }

  .missing {
    margin: 0;
    font: 800 clamp(24px, 4vw, 30px) / 1.15 var(--font);
  }

  .lede {
    margin: 0;
    color: var(--ink-soft);
    font: 400 16px/1.5 var(--font-text);
  }

  .lede a {
    color: var(--go);
  }

  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  .back-icon {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    color: var(--go);
  }

  .back-icon:hover {
    background: #1f7ae014;
  }

  .back-icon svg {
    width: 26px;
    height: 26px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .title {
    flex: 1 1 260px;
    min-width: 0;
    padding: 6px 12px;
    border: 2px solid transparent;
    border-radius: 14px;
    background: transparent;
    color: var(--ink);
    font: 800 clamp(22px, 3.4vw, 28px) / 1.2 var(--font);
  }

  .title::placeholder {
    color: var(--ink);
    opacity: 0.5;
  }

  .title:hover {
    border-color: #2b2b3a1f;
  }

  .title:focus {
    outline: none;
    border-color: var(--go);
    background: #fff;
  }

  .top-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .no-link {
    margin: -8px 0 0;
    color: #a3261f;
    font: 400 15px/1.45 var(--font-text);
  }

  .layout {
    display: grid;
    grid-template-columns: minmax(0, 310px) minmax(0, 1fr);
    gap: 28px;
    align-items: start;
  }

  @media (max-width: 900px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .settings,
  .problems,
  .panel-inner {
    display: grid;
    gap: 18px;
    align-content: start;
  }

  .settings {
    padding-top: 22px;
  }

  .problems,
  .panel-inner {
    padding: 22px;
  }

  /* The problems, and the randomization panel that slides out of their right side, in one
     card. Opening it, the card grows into the empty margin beside the page as far as there
     is room, and the problems give up the rest; nothing to the left moves. */
  .workspace-slot {
    --panel: 360px;
    container-type: inline-size;
    transition: margin-right 0.22s ease-out;
  }

  .workspace-slot.open {
    margin-right: calc(-1 * clamp(0px, (100vw - 1120px) / 2, var(--panel)));
  }

  .workspace {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 0px;
    overflow: hidden;
    transition: grid-template-columns 0.22s ease-out;
  }

  .open .workspace {
    grid-template-columns: minmax(0, 1fr) var(--panel);
  }

  .problems {
    container-type: inline-size;
    border-right: 1px solid transparent;
  }

  .open .problems {
    border-right-color: #2b2b3a26;
  }

  /* Its height opens with its width, so a panel taller than the problems doesn't make the
     card jump. */
  .panel {
    min-width: 0;
    max-height: 0;
    overflow: hidden;
    visibility: hidden;
    transition:
      max-height 0.22s ease-out,
      visibility 0.22s;
  }

  .open .panel {
    max-height: var(--room, 1200px);
    overflow-y: auto;
    visibility: visible;
  }

  .panel-inner {
    box-sizing: border-box;
    width: var(--panel);
  }

  .panel .box {
    width: 54px;
    height: 38px;
  }

  /* No room beside the problems: the panel opens under the buttons' row, above the
     problems, and the card scrolls as one. */
  @container (max-width: 739px) {
    .workspace,
    .open .workspace {
      grid-template-columns: minmax(0, 1fr);
      gap: 18px;
      padding: 22px;
    }

    /* Not a container any more, so what's inside measures the card. */
    .problems {
      display: contents;
      container-type: normal;
    }

    .problems > :global(*) {
      order: 2;
    }

    .problems > .problems-head {
      order: 0;
    }

    .panel {
      display: none;
      order: 1;
    }

    .open .panel {
      display: block;
      max-height: none;
      border: 1px solid #2b2b3a26;
      border-radius: 10px;
    }

    .panel-inner {
      width: auto;
      padding: 16px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .workspace-slot,
    .workspace,
    .panel {
      transition: none;
    }
  }

  /* Side by side, the settings, the problems and the panel each scroll on their own. The
     card is always as tall as the window leaves room for under the title, however few
     problems there are, so the page never has to scroll. */
  @media (min-width: 901px) {
    .settings,
    .problems,
    .panel {
      overscroll-behavior: contain;
    }

    /* Room for focus rings, which scrolling would cut off. */
    .settings {
      max-height: var(--room, none);
      margin: 0 -6px;
      padding: 0 6px 6px;
      overflow-y: auto;
    }

    .settings h2 {
      position: sticky;
      top: 0;
      z-index: 1;
      margin: 0 -6px -8px;
      padding: 22px 6px 8px;
      background: var(--bg);
    }

    .workspace {
      box-sizing: border-box;
      height: var(--room, auto);
      grid-template-rows: minmax(0, 1fr);
    }

    .problems {
      overflow-y: auto;
    }

    .panel,
    .open .panel {
      max-height: none;
    }

    @container (max-width: 739px) {
      .workspace {
        grid-template-rows: none;
        align-content: start;
        overflow-y: auto;
        overscroll-behavior: contain;
      }
    }
  }

  .card {
    border: 1px solid #2b2b3a1f;
    border-radius: 12px;
    background: #fff;
  }

  h2 {
    margin: 0;
    font: 800 19px/1.2 var(--font);
  }

  .group {
    display: grid;
    gap: 14px;
    margin: 0;
    padding: 0 0 18px;
    border: none;
    border-bottom: 2px solid #2b2b3a0f;
  }

  .group.last {
    padding-bottom: 0;
    border-bottom: none;
  }

  .range-row {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
    gap: 10px;
  }

  /* A setting's name and ⓘ, and a few words under them. */
  .setting-text {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  /* The ⓘ never wraps to a line of its own. */
  .with-info {
    white-space: nowrap;
  }

  .setting-name label {
    cursor: pointer;
  }

  .short {
    color: var(--ink-soft);
    font: 400 13px/1.35 var(--font-text);
  }

  .setting-name,
  legend {
    padding: 0;
    font: 700 15px/1.25 var(--font);
  }

  legend {
    margin-bottom: 8px;
  }

  .range-boxes {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }

  .to {
    color: var(--ink-soft);
    font: 500 14px/1 var(--font-text);
  }

  .help {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--ink-soft);
    font: 400 13px/1.45 var(--font-text);
  }

  .note {
    margin: 0;
    padding: 8px 12px;
    border-radius: 12px;
    background: #fff1d6;
    font: 400 14px/1.45 var(--font-text);
  }

  .box {
    width: 68px;
    height: 42px;
    border: 2px solid #2b2b3a26;
    border-radius: 12px;
    background: var(--bg);
    color: var(--ink);
    text-align: center;
    font: 600 17px/1 var(--font);
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .box:focus,
  .num:focus {
    outline: none;
    border-style: solid;
    border-color: var(--go);
    background: #fff;
  }

  .box::-webkit-inner-spin-button,
  .box::-webkit-outer-spin-button,
  .num::-webkit-inner-spin-button,
  .num::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  /* A checkbox drawn as a switch. */
  .switch-row {
    display: flex;
    align-items: flex-start;
    gap: 12px;
  }

  .switch-box {
    position: relative;
    display: flex;
    flex: none;
    cursor: pointer;
  }

  .switch-row input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .switch {
    flex: none;
    position: relative;
    width: 46px;
    height: 28px;
    margin-top: 1px;
    border-radius: 999px;
    background: #2b2b3a33;
    transition: background-color 0.15s;
  }

  .switch::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px #0003;
    transition: transform 0.15s;
  }

  .switch-row input:checked + .switch {
    background: var(--go);
  }

  .switch-row input:checked + .switch::after {
    transform: translateX(18px);
  }

  .switch-row input:focus-visible + .switch {
    outline: 3px solid #ffd23f;
    outline-offset: 2px;
  }

  .switch-row.off label {
    cursor: default;
  }

  .switch-row.off .switch {
    opacity: 0.55;
  }

  /* Radios are visually replaced by the cards around them. */
  .choice input[type='radio'] {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  .items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(92px, 1fr));
    gap: 8px;
  }

  .item,
  .mode {
    border: 1px solid #2b2b3a26;
    border-radius: 10px;
    background: #fff;
    color: var(--ink-soft);
    cursor: pointer;
    transition:
      border-color 0.15s,
      background-color 0.15s;
  }

  .item {
    display: grid;
    justify-items: center;
    gap: 4px;
    padding: 8px 2px;
    font: 600 13px/1.2 var(--font);
  }

  .thumb {
    width: 52px;
    height: 52px;
    pointer-events: none;
  }

  .thumb.mixed {
    position: relative;
  }

  .mini {
    position: absolute;
    width: 32px;
    height: 32px;
  }

  .mini:nth-child(1) {
    left: 0;
    top: 2px;
  }

  .mini:nth-child(2) {
    right: 0;
    top: 2px;
  }

  .mini:nth-child(3) {
    left: 10px;
    bottom: 0;
  }

  .item:hover,
  .mode:hover {
    border-color: #2b2b3a40;
  }

  .item.on,
  .mode.on {
    border-color: var(--go);
    background: #eff6fe;
    color: var(--ink);
  }

  .item:has(input:focus-visible),
  .mode:has(input:focus-visible) {
    outline: 3px solid #ffd23f;
    outline-offset: 2px;
  }

  .modes {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  .mode {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 7px;
    padding: 8px;
    font: 600 15px/1.2 var(--font);
  }

  .mode svg {
    flex: none;
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mode .fill {
    fill: currentColor;
  }

  .mode.on svg {
    color: var(--go);
  }

  .problems-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .make {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
  }

  /* New problems and its settings: one button in two parts. */
  .split {
    display: flex;
  }

  .split .btn-ghost:first-child {
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
  }

  .split .gear {
    margin-left: -1px;
    padding-inline: 11px;
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
  }

  .split .gear[aria-expanded='true'] {
    background: #1f7ae014;
    color: var(--go);
  }

  .count {
    display: flex;
    align-items: center;
    gap: 8px;
    font: 600 14px/1 var(--font);
  }

  .make .btn-ghost .dot {
    fill: currentColor;
    stroke: none;
  }

  .rows {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto 36px;
    align-items: center;
    gap: 6px 12px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--bg);
  }

  .row.faulty {
    background: #fff4f4;
  }

  .n {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: 50%;
    background: #fff;
    color: var(--ink-soft);
    font: 600 13px/1 var(--font);
  }

  .sentence {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    font: 600 18px/1 var(--font);
  }

  .frac {
    display: inline-grid;
    justify-items: center;
    gap: 4px;
  }

  .frac .bar {
    width: 100%;
    height: 3px;
    border-radius: 2px;
    background: var(--ink);
  }

  .num {
    width: 58px;
    height: 42px;
    border: 2px dashed #2b2b3a40;
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
    text-align: center;
    font: 600 17px/1 var(--font);
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .frac .num {
    width: 50px;
    height: 34px;
    font-size: 16px;
  }

  .num.invalid {
    border-style: solid;
    border-color: #d9363e;
  }

  .answer {
    color: var(--ink-soft);
    font: 700 17px/1 var(--font);
    white-space: nowrap;
  }

  .answer strong {
    color: var(--accent);
  }

  .remove {
    display: grid;
    place-items: center;
    width: 34px;
    height: 34px;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--ink-soft);
  }

  .remove:hover:not(:disabled) {
    background: #fff;
    color: #c62d35;
  }

  .remove:disabled {
    opacity: 0.25;
    cursor: not-allowed;
  }

  .remove svg,
  .add svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
  }

  .issues {
    grid-column: 2 / -1;
    display: grid;
    gap: 6px;
  }

  .issue {
    margin: 0;
    color: var(--ink);
    font: 400 14px/1.5 var(--font-text);
  }

  .suggestion {
    padding: 1px 10px;
    margin: 0 2px;
    border: 2px solid var(--go);
    border-radius: 999px;
    background: #fff;
    color: var(--go);
    font: 600 14px/1.3 var(--font);
  }

  .suggestion:hover {
    background: var(--go);
    color: #fff;
  }

  .add {
    justify-self: start;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 10px 16px;
    border: 1.5px dashed #2b2b3a40;
    border-radius: 10px;
    background: none;
    color: var(--ink-soft);
    font: 600 15px/1 var(--font);
  }

  .add:hover {
    border-color: var(--go);
    color: var(--go);
  }

  /* Comparing numbers: one comma-separated list per problem, the answer key beside it. */
  .list {
    width: 100%;
    min-width: 0;
    height: 42px;
    padding: 0 12px;
    border: 2px dashed #2b2b3a40;
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
    font: 600 17px/1 var(--font);
  }

  /* The answer keys in one column, so the lists line up. */
  .compare-row {
    grid-template-columns: 32px minmax(0, 1fr) 14em 36px;
  }

  .compare-row .answer {
    white-space: normal;
    line-height: 1.25;
  }

  .list.invalid {
    border-style: solid;
    border-color: #d9363e;
  }

  .forms {
    margin: 0;
    padding: 0;
    border: none;
    display: grid;
    gap: 8px;
  }

  h3,
  h4 {
    margin: 0;
    font: 700 16px/1.25 var(--font);
  }

  /* One number type: its checkbox and name, and, while it's on, its own settings below. */
  .form-type {
    border: 2px solid #2b2b3a1f;
    border-radius: 12px;
  }

  .form-type.on {
    border-color: var(--go);
  }

  .form-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px 12px;
    font: 600 15px/1.2 var(--font);
    cursor: pointer;
  }

  .form-settings {
    padding: 4px 12px 12px;
  }

  .glyph {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 1px;
    min-width: 24px;
    height: 26px;
    color: var(--ink-soft);
    font: 700 14px/1 var(--font-text);
    font-variant-numeric: tabular-nums;
  }

  .glyph-whole {
    font-size: 15px;
  }

  .glyph-frac {
    display: inline-grid;
    justify-items: center;
    font-size: 11px;
    line-height: 1;
  }

  .glyph-frac span:first-child {
    padding: 0 1px 1px;
    border-bottom: 1.5px solid currentColor;
  }

  .glyph-frac span:last-child {
    padding-top: 1px;
  }

  .form-type.on .glyph {
    color: var(--go);
  }

  .num.factor {
    width: 96px;
    font-size: 17px;
  }

  /* With the panel open, a product's long answer ("85/36 = 2 13/36") goes under it. */
  @container (max-width: 640px) {
    .product-row {
      grid-template-columns: 32px minmax(0, 1fr) 36px;
    }

    .product-row .answer {
      grid-column: 2;
      grid-row: 2;
    }
  }

  /* With the panel open on a small laptop, the other long answers do too. */
  @container (max-width: 500px) {
    .sentence {
      font-size: 16px;
      gap: 6px;
    }

    .num.factor {
      width: 84px;
    }

    .compare-row,
    .row:has(.factor) {
      grid-template-columns: 32px minmax(0, 1fr) 36px;
    }

    .compare-row .answer,
    .row:has(.factor) .answer {
      grid-column: 2;
      grid-row: 2;
    }

    .row .answer:empty {
      display: none;
    }
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    margin-left: -4px;
  }

  .swatch {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 2px solid transparent;
    border-radius: 50%;
    cursor: pointer;
  }

  .swatch .chip {
    width: 26px;
    height: 26px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 1.5px #2b2b3a33;
  }

  .swatch.on {
    border-color: var(--ink);
  }

  .swatch:has(input:focus-visible) {
    outline: 3px solid #ffd23f;
    outline-offset: 2px;
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .dialog-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 10px;
    margin-top: 16px;
  }

  @media (max-width: 520px) {
    .workspace-slot .workspace {
      padding: 16px;
    }

    .panel .box {
      width: 50px;
    }

    .row {
      grid-template-columns: minmax(0, 1fr) auto 32px;
      padding: 10px;
    }

    .n {
      display: none;
    }

    .issues {
      grid-column: 1 / -1;
    }

    .sentence {
      font-size: 16px;
      gap: 6px;
    }

    .compare-row,
    .row:has(.factor) {
      grid-template-columns: minmax(0, 1fr) 32px;
    }

    .compare-row .answer,
    .row:has(.factor) .answer {
      grid-column: 1 / -1;
      grid-row: 2;
      white-space: normal;
      line-height: 1.3;
    }

    .modes {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
