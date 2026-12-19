<script lang="ts">
  // The editor: one activity's title, problem settings, problems, item (or for
  // Multiplying fractions, its card and overlay colours; for Dividing fractions, its bar
  // colour) and mode, and its student link. Every change is saved as it happens. Changing a setting or pressing
  // New problems makes a new set, asking first if the problems were edited by hand;
  // How many adds problems to the end or takes them off the end.
  import { tick } from 'svelte'
  import AreaSquare from '../components/AreaSquare.svelte'
  import BarPicture from '../components/BarPicture.svelte'
  import Donut, { type LandedSprinkle } from '../components/Donut.svelte'
  import Modal from '../components/Modal.svelte'
  import Page from '../components/Page.svelte'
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
    COLOUR_NAMES,
    COLOURS,
    formatFactor,
    parseRow,
    productIssues,
    productOf,
    shades,
    type Colour,
    type ProductRow,
  } from '../lib/product'
  import { PRODUCT_DENOMINATOR_LIMITS, WHOLE_CARD_LIMITS, type ProductPlan } from '../lib/productPlan'
  import { divisionIssues, parseDivisionRow, quotientFactor } from '../lib/division'
  import { DIVIDEND_WHOLE_LIMITS, DIVISOR_DENOMINATOR_LIMITS } from '../lib/divisionPlan'
  import { comparisonText, compareIssues, MAX_NUMBERS, pairsFor, parseCompareRow, type CompareRow, type Form, type Pairs } from '../lib/compare'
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
  /** The kinds drawn on bars, with a bar colour and strip labels. */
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

  function setForm(form: Form, on: boolean) {
    if (!ca) return
    setComparePlan({ forms: { ...ca.plan.forms, [form]: on } })
  }

  function setCompareRange(key: 'denominators' | 'places' | 'between', from: number, to: number) {
    const limits = key === 'denominators' ? COMPARE_DENOMINATOR_LIMITS : key === 'places' ? PLACES_LIMITS : BETWEEN_LIMITS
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

  function setLabels(on: boolean) {
    if (!barred) return
    barred.labels = on
    save()
  }

  function setNumber(row: number, at: number, text: string) {
    if (!ca) return
    ca.problems[row].numbers[at] = text
    ca.edited = true
    save()
  }

  function addNumber(row: number) {
    if (!ca || ca.problems[row].numbers.length >= MAX_NUMBERS) return
    ca.problems[row].numbers.push('')
    ca.edited = true
    save()
  }

  function removeNumber(row: number, at: number) {
    if (!ca) return
    const r = ca.problems[row]
    r.numbers.splice(at, 1)
    // Chosen pairs keep pointing at the same numbers.
    if (Array.isArray(r.pairs)) {
      r.pairs = r.pairs.filter(([a, b]) => a !== at && b !== at).map(([a, b]) => [a > at ? a - 1 : a, b > at ? b - 1 : b] as [number, number])
    }
    ca.edited = true
    save()
  }

  function setPairs(row: number, choice: string) {
    if (!ca) return
    const r = ca.problems[row]
    r.pairs = choice === 'all' ? 'all' : choice === 'choose' ? pairsFor(r.pairs, r.numbers.length) : 'next'
    ca.edited = true
    save()
  }

  function togglePair(row: number, pair: [number, number], on: boolean) {
    if (!ca) return
    const r = ca.problems[row]
    const now = pairsFor(r.pairs, r.numbers.length).filter(([a, b]) => a !== pair[0] || b !== pair[1])
    r.pairs = on ? [...now, pair].sort((x, y) => x[0] - y[0] || x[1] - y[1]) : now
    ca.edited = true
    save()
  }

  const allPairs = (count: number) => pairsFor('all', count)
  const pairsChoice = (pairs: Pairs) => (pairs === 'next' ? 'next' : pairs === 'all' ? 'all' : 'choose')

  /** The row's comparisons written out: "1/4 < 2/3 · 2/3 > 0.5". */
  function comparisons(row: CompareRow): string {
    if (!ca) return ''
    const p = parseCompareRow(row, ca.compare)
    if (!p) return ''
    return p.pairs.map(([i, j]) => comparisonText(p.numbers[i], p.numbers[j])).join(' · ')
  }

  const pairName = (row: CompareRow, [i, j]: [number, number]) => `${row.numbers[i] || '?'} and ${row.numbers[j] || '?'}`.replace(/-/g, '−')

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

  function setBarColour(colour: Colour) {
    if (!barred) return
    barred.colour = colour
    save()
  }

  function setColour(which: 'card' | 'overlay', colour: Colour) {
    if (!pa) return
    pa.colours = { ...pa.colours, [which]: colour }
    save()
  }

  // A few toppings on each item's picture, so a pizza reads as pepperoni pizza.
  const COLORS = ['#ff4d4d', '#ffb020', '#ffe14d', '#2fbf71', '#3d8bff', '#9b5cff']
  const sample: LandedSprinkle[] = Array.from({ length: 8 }, (_, n) => ({
    id: n,
    deal: n,
    group: 0,
    slot: n,
    color: COLORS[(n * 5) % COLORS.length],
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

{#snippet rangeRow(name: string, set: (from: number, to: number) => void, range: Range, limits: Range, help: string)}
  <div class="range-row" role="group" aria-label={name}>
    <span class="range-name">{name}</span>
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
    <span class="range-help">{help}</span>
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
      <aside class="card settings" aria-labelledby="settings-title">
        <h2 id="settings-title">Settings</h2>

        <!-- What the problems are: changing one makes a new set. -->
        <div class="group">
          {#key resetKey}
            {#if fa}
              {@render rangeRow(
                'Denominator',
                (from, to) => setRange('denominators', from, to),
                fa.plan.denominators,
                DENOMINATOR_LIMITS,
                `How many equal groups, ${DENOMINATOR_LIMITS[0]} to ${DENOMINATOR_LIMITS[1]}.`,
              )}
              {@render rangeRow(
                'Total',
                (from, to) => setRange('wholes', from, to),
                fa.plan.wholes,
                WHOLE_LIMITS,
                `What’s shared, up to ${WHOLE_LIMITS[1]}. Only totals that split evenly are used.`,
              )}
            {:else if pa}
              {@render rangeRow(
                'Square denominator',
                (from, to) => setProductRange('cardDenominators', from, to),
                pa.plan.cardDenominators,
                PRODUCT_DENOMINATOR_LIMITS,
                `How many strips the squares are cut into, ${PRODUCT_DENOMINATOR_LIMITS[0]} to ${PRODUCT_DENOMINATOR_LIMITS[1]}.`,
              )}
              {@render rangeRow(
                'Overlay denominator',
                (from, to) => setProductRange('overlayDenominators', from, to),
                pa.plan.overlayDenominators,
                PRODUCT_DENOMINATOR_LIMITS,
                `How many strips the overlay is cut into, ${PRODUCT_DENOMINATOR_LIMITS[0]} to ${PRODUCT_DENOMINATOR_LIMITS[1]}.`,
              )}
            {:else if da}
              {@render rangeRow(
                'Dividend wholes',
                (from, to) => setDivisionRange('wholes', from, to),
                da.plan.wholes,
                DIVIDEND_WHOLE_LIMITS,
                `How many wholes the dividend has, ${DIVIDEND_WHOLE_LIMITS[0]} to ${DIVIDEND_WHOLE_LIMITS[1]}. 0 makes fractions, with Fraction part on.`,
              )}
              <label class="switch-row">
                <input
                  type="checkbox"
                  role="switch"
                  checked={da.plan.fraction}
                  onchange={(event) => setDivisionSwitch('fraction', event.currentTarget.checked)}
                />
                <span class="switch" aria-hidden="true"></span>
                <span class="switch-text">
                  <strong>Fraction part</strong>
                  The dividend has a fraction part, like 1 ½ or ¾, not only wholes. It’s always one the divisor’s
                  strips can show.
                </span>
              </label>
              {@render rangeRow(
                'Divisor denominator',
                (from, to) => setDivisionRange('divisorDenominators', from, to),
                da.plan.divisorDenominators,
                DIVISOR_DENOMINATOR_LIMITS,
                `How many strips each whole is cut into for the divisor, ${DIVISOR_DENOMINATOR_LIMITS[0]} to ${DIVISOR_DENOMINATOR_LIMITS[1]}.`,
              )}
            {:else if ca}
              <fieldset class="forms">
                <legend>Numbers</legend>
                <div class="form-boxes">
                  {#each FORMS as form (form)}
                    <label class="form-box" class:on={ca.plan.forms[form]}>
                      <input type="checkbox" checked={ca.plan.forms[form]} onchange={(event) => setForm(form, event.currentTarget.checked)} />
                      {FORM_LABELS[form]}
                    </label>
                  {/each}
                </div>
              </fieldset>
              {@render rangeRow(
                'Denominator',
                (from, to) => setCompareRange('denominators', from, to),
                ca.plan.denominators,
                COMPARE_DENOMINATOR_LIMITS,
                `How many strips a whole is cut into for a fraction or mixed number, ${COMPARE_DENOMINATOR_LIMITS[0]} to ${COMPARE_DENOMINATOR_LIMITS[1]}.`,
              )}
              {@render rangeRow(
                'Decimal places',
                (from, to) => setCompareRange('places', from, to),
                ca.plan.places,
                PLACES_LIMITS,
                'Tenths, hundredths or thousandths: 1 to 3 places.',
              )}
              {@render rangeRow(
                'Numbers between',
                (from, to) => setCompareRange('between', from, to),
                ca.plan.between,
                BETWEEN_LIMITS,
                'Every number is in this range, −10 to 10. Below 0 makes negative numbers.',
              )}
              <div class="range-row">
                <label class="range-name" for="numbers-per-problem">Numbers per problem</label>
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
                <span class="range-help">{fewestNumbers(ca.compare)} to {MAX_NUMBERS}, all on one number line.</span>
              </div>
              <label class="switch-row">
                <input
                  type="checkbox"
                  role="switch"
                  checked={ca.plan.equal}
                  onchange={(event) => setComparePlan({ equal: event.currentTarget.checked })}
                />
                <span class="switch" aria-hidden="true"></span>
                <span class="switch-text">
                  <strong>Include equal pairs</strong>
                  Some problems compare two numbers that are equal but written differently, like ½ and 0.5. Needs
                  Decimals on.
                </span>
              </label>
              <label class="switch-row">
                <input
                  type="checkbox"
                  role="switch"
                  checked={ca.compare}
                  onchange={(event) => setCompare(event.currentTarget.checked)}
                />
                <span class="switch" aria-hidden="true"></span>
                <span class="switch-text">
                  <strong>Compare numbers</strong>
                  After plotting, students compare numbers two at a time with &lt;, = or &gt;. Off, they only build and
                  plot them, and a problem can have just one number.
                </span>
              </label>
            {/if}
            {#if !ca}
            <label class="switch-row">
              <input
                type="checkbox"
                role="switch"
                checked={'unitOnly' in activity.plan && activity.plan.unitOnly}
                onchange={(event) => setUnitOnly(event.currentTarget.checked)}
              />
              <span class="switch" aria-hidden="true"></span>
              <span class="switch-text">
                <strong>Unit fractions only</strong>
                {#if da}
                  Every divisor is a unit fraction, like ÷ ⅓ or ÷ ¼, so every quotient is a whole number.
                {:else if pa}
                  Every numerator is 1: ⅓ × ¼, 2 ½ × ⅓.
                {:else}
                  Every numerator is 1: ¼ of 20, ⅓ of 12.
                {/if}
              </span>
              {#if da}
                <span class="picture-card" aria-hidden="true">
                  <span class="picture"><BarPicture bars={2} strips={3} shaded={6} group={1} colour={COLOURS[da.colour].hex} /></span>
                  <span class="picture-label">2 ÷ ⅓ = 6</span>
                </span>
              {/if}
            </label>
            {/if}
            {#if da}
              <label class="switch-row" class:off={da.plan.unitOnly}>
                <input
                  type="checkbox"
                  role="switch"
                  checked={da.plan.noLeftovers || da.plan.unitOnly}
                  disabled={da.plan.unitOnly}
                  onchange={(event) => setDivisionSwitch('noLeftovers', event.currentTarget.checked)}
                />
                <span class="switch" aria-hidden="true"></span>
                <span class="switch-text">
                  <strong>No leftovers</strong>
                  {#if da.plan.unitOnly}
                    Unit fractions never leave any. Turn off Unit fractions only for divisors like ⅔ that still divide
                    evenly.
                  {:else}
                    Any divisor, but every quotient is a whole number, like 2 ÷ ⅔ = 3, so there’s never a Leftover step.
                  {/if}
                </span>
                <span class="picture-card" aria-hidden="true">
                  <span class="picture"><BarPicture bars={2} strips={3} shaded={6} group={2} colour={COLOURS[da.colour].hex} /></span>
                  <span class="picture-label">2 ÷ ⅔ = 3</span>
                </span>
              </label>
            {/if}
            {#if pa}
              <label class="switch-row">
                <input
                  type="checkbox"
                  role="switch"
                  checked={pa.plan.mixed}
                  onchange={(event) => setMixed(event.currentTarget.checked)}
                />
                <span class="switch" aria-hidden="true"></span>
                <span class="switch-text">
                  <strong>Mixed numbers</strong>
                  The squares are a mixed number, like 2 ⅓: wholes and one more square for its fraction. Square denominator 1
                  makes whole numbers, like 3.
                </span>
              </label>
              {#if pa.plan.mixed}
                {@render rangeRow(
                  'Wholes',
                  (from, to) => setProductRange('wholeCards', from, to),
                  pa.plan.wholeCards,
                  WHOLE_CARD_LIMITS,
                  `How many fully shaded wholes come before the fraction, ${WHOLE_CARD_LIMITS[0]} to ${WHOLE_CARD_LIMITS[1]}.`,
                )}
              {/if}
            {/if}
          {/key}
          {#if nothingFits}
            <p class="note" role="status">No problems fit these settings. These are the problems from before.</p>
          {/if}
        </div>

        <!-- How students work them. -->
        {#if fa}
        <fieldset class="group choice">
          <legend>Item</legend>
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
          {#if fa.item === 'mixed'}
            <p class="help">Each problem is on the next food in turn: donut, pizza, cookie, cake, watermelon, cheese.</p>
          {/if}
        </fieldset>
        {:else if pa}
          {@const mix = shades(pa.colours)}
          {#each [['card', 'Square colour'], ['overlay', 'Overlay colour']] as const as [which, name] (which)}
            <fieldset class="group choice">
              <legend>{name}</legend>
              <div class="swatches">
                {#each COLOUR_NAMES as colour (colour)}
                  <label class="swatch" class:on={pa.colours[which] === colour} title={COLOURS[colour].label}>
                    <input
                      type="radio"
                      name={which}
                      value={colour}
                      checked={pa.colours[which] === colour}
                      onchange={() => setColour(which, colour)}
                    />
                    <span class="chip" style={`background: ${COLOURS[colour].hex}`} aria-hidden="true"></span>
                    <span class="visually-hidden">{COLOURS[colour].label}</span>
                  </label>
                {/each}
              </div>
            </fieldset>
          {/each}
          <div class="group preview">
            <span class="thumb big" aria-hidden="true">
              <AreaSquare rows={3} shadedRows={[0, 1]} columns={4} shadedColumns={[0, 1, 2]} overlaid shades={mix} />
            </span>
            <p class="help">
              <span class="key" style={`background: ${mix.card}`}></span> Square
              <span class="key" style={`background: ${mix.overlay}`}></span> Overlay
              <span class="key" style={`background: ${mix.overlap}`}></span> Overlap, the two mixed. Pick the colours your
              class’s set uses.
            </p>
          </div>
        {:else if barred}
          <fieldset class="group choice">
            <legend>Bar colour</legend>
            <div class="swatches">
              {#each COLOUR_NAMES as colour (colour)}
                <label class="swatch" class:on={barred.colour === colour} title={COLOURS[colour].label}>
                  <input
                    type="radio"
                    name="bar"
                    value={colour}
                    checked={barred.colour === colour}
                    onchange={() => setBarColour(colour)}
                  />
                  <span class="chip" style={`background: ${COLOURS[colour].hex}`} aria-hidden="true"></span>
                  <span class="visually-hidden">{COLOURS[colour].label}</span>
                </label>
              {/each}
            </div>
            <label class="switch-row">
              <input type="checkbox" role="switch" checked={barred.labels} onchange={(event) => setLabels(event.currentTarget.checked)} />
              <span class="switch" aria-hidden="true"></span>
              <span class="switch-text">
                <strong>Strip labels</strong>
                A faint fraction in each strip, like ¼ in a whole cut into fourths.
              </span>
            </label>
          </fieldset>
        {/if}

        <fieldset class="group choice">
          <legend>Mode</legend>
          <div class="modes">
            <label class="mode" class:on={activity.mode === 'interactive'}>
              <input type="radio" name="mode" value="interactive" bind:group={activity.mode} onchange={save} />
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L4.3 15.3a1.6 1.6 0 0 1 2.5-2L9 15.5"
                />
              </svg>
              <span><strong>Interactive</strong>Students do each step</span>
            </label>
            <label class="mode" class:on={activity.mode === 'watch'}>
              <input type="radio" name="mode" value="watch" bind:group={activity.mode} onchange={save} />
              <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M10 8.5v7l6-3.5z" class="fill" /></svg>
              <span><strong>Watch</strong>Each press plays a step</span>
            </label>
          </div>
        </fieldset>

        <label class="switch-row">
          <input type="checkbox" role="switch" bind:checked={activity.perStudent} onchange={save} />
          <span class="switch" aria-hidden="true"></span>
          <span class="switch-text">
            <strong>Randomize per student</strong>
            Each student gets their own {activity.problems.length}
            {activity.problems.length === 1 ? 'problem' : 'problems'}, made fresh from these settings every time
            they open the link. Off, everyone works the problems here, in this order.
          </span>
        </label>
      </aside>

      <section class="card problems" aria-labelledby="problems-title">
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
          </div>
        </div>
        {#if activity.perStudent}
          <p class="help">Each student gets a set like this one, made fresh from the settings.</p>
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
              <li class="row" class:faulty={issues.length > 0}>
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
              {@const fewest = fewestNumbers(ca.compare)}
              <li class="row" class:faulty={issues.length > 0}>
                <span class="n" aria-hidden="true">{i + 1}</span>
                <span class="sentence numbers" role="group" aria-label={`Problem ${i + 1}`}>
                  {#each row.numbers as text, k (k)}
                    {@const bad = issues.some((issue) => issue.index === k)}
                    <span class="number-box">
                      <input
                        class="num factor"
                        class:invalid={bad}
                        type="text"
                        autocomplete="off"
                        spellcheck="false"
                        placeholder={['1/4', '2/3', '0.5', '1 1/2'][k]}
                        aria-label={`Problem ${i + 1}: number ${k + 1}`}
                        aria-invalid={bad ? 'true' : undefined}
                        value={text}
                        oninput={(event) => setNumber(i, k, event.currentTarget.value)}
                      />
                      {#if row.numbers.length > fewest}
                        <button type="button" class="drop" aria-label={`Take number ${k + 1} out of problem ${i + 1}`} onclick={() => removeNumber(i, k)}>
                          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                        </button>
                      {/if}
                    </span>
                  {/each}
                  {#if row.numbers.length < MAX_NUMBERS}
                    <button type="button" class="more" aria-label={`Add a number to problem ${i + 1}`} onclick={() => addNumber(i)}>
                      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                    </button>
                  {/if}
                </span>
                <span class="answer">
                  {#if !issues.length && ca.compare}<strong>{comparisons(row)}</strong>{/if}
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
                {#if ca.compare && row.numbers.length > 2}
                  <div class="pairs">
                    <label class="pairs-pick">
                      Compare
                      <select value={pairsChoice(row.pairs)} onchange={(event) => setPairs(i, event.currentTarget.value)}>
                        <option value="next">Each with the next</option>
                        <option value="all">Every pair</option>
                        <option value="choose">Choose pairs</option>
                      </select>
                    </label>
                    {#if Array.isArray(row.pairs)}
                      {@const chosen = pairsFor(row.pairs, row.numbers.length)}
                      {#each allPairs(row.numbers.length) as pair (pair.join())}
                        <label class="pair">
                          <input
                            type="checkbox"
                            checked={chosen.some(([a, b]) => a === pair[0] && b === pair[1])}
                            onchange={(event) => togglePair(i, pair, event.currentTarget.checked)}
                          />
                          {pairName(row, pair)}
                        </label>
                      {/each}
                    {/if}
                  </div>
                {/if}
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
    grid-template-columns: minmax(0, 380px) minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }

  @media (max-width: 900px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /* Side by side, Settings and Problems each scroll on their own, each as tall as the
     window leaves room for under the title, so the page itself never has to scroll. */
  @media (min-width: 901px) {
    .layout > .card {
      max-height: var(--room, none);
      overflow-y: auto;
      overscroll-behavior: contain;
      align-content: start;
    }
  }

  .card {
    display: grid;
    gap: 18px;
    padding: 22px;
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

  .range-row {
    display: grid;
    grid-template-columns: auto 1fr;
    align-items: center;
    gap: 4px 12px;
  }

  .range-name,
  legend {
    padding: 0;
    font: 700 15px/1.25 var(--font);
  }

  legend {
    margin-bottom: 10px;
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

  .range-help,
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
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 12px;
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

  /* A small worked example beside a switch, as Digit Drills' Regrouping cards show one. */
  .picture-card {
    flex: none;
    display: grid;
    justify-items: center;
    gap: 4px;
    width: 96px;
    padding: 8px 6px 6px;
    border: 1.5px solid #2b2b3a1f;
    border-radius: 10px;
    background: #fff;
  }

  .picture {
    width: 84px;
    height: 30px;
  }

  .picture-label {
    color: var(--ink-soft);
    font: 600 12px/1.2 var(--font-text);
    white-space: nowrap;
  }

  .switch-row.off {
    cursor: default;
  }

  .switch-row.off .switch {
    opacity: 0.55;
  }

  .switch-text {
    flex: 1;
    display: grid;
    gap: 2px;
    color: var(--ink-soft);
    font: 400 13px/1.45 var(--font-text);
  }

  .switch-text strong {
    color: var(--ink);
    font: 700 15px/1.25 var(--font);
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
    padding: 8px 4px;
    font: 600 14px/1.2 var(--font);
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
    background: #1f7ae00f;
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
    gap: 10px;
    padding: 10px 12px;
  }

  .mode svg {
    flex: none;
    width: 28px;
    height: 28px;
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

  .mode span {
    display: grid;
    gap: 2px;
    font: 400 12.5px/1.35 var(--font-text);
  }

  .mode strong {
    color: var(--ink);
    font: 700 15px/1.2 var(--font);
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

  .numbers {
    flex-wrap: wrap;
  }

  .number-box {
    position: relative;
    display: inline-flex;
  }

  .number-box .drop {
    position: absolute;
    top: -8px;
    right: -8px;
    width: 20px;
    height: 20px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 4px #2b2b3a33;
    color: var(--ink-soft);
    cursor: pointer;
    opacity: 0;
    display: grid;
    place-items: center;
  }

  .number-box:hover .drop,
  .number-box:focus-within .drop,
  .drop:focus-visible {
    opacity: 1;
  }

  @media (hover: none) {
    .number-box .drop {
      opacity: 1;
    }
  }

  .drop svg,
  .more svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.6;
    stroke-linecap: round;
  }

  .more {
    width: 32px;
    height: 32px;
    border: 2px dashed #2b2b3a33;
    border-radius: 8px;
    background: none;
    color: var(--go);
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  .more:hover {
    border-color: var(--go);
  }

  .pairs {
    grid-column: 2 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
    color: var(--ink-soft);
    font: 400 14px/1.3 var(--font-text);
  }

  .pairs-pick {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .pairs select {
    padding: 4px 8px;
    border: 2px solid #2b2b3a1f;
    border-radius: 8px;
    background: #fff;
    color: var(--ink);
    font: inherit;
  }

  .pair {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--ink);
  }

  .forms {
    margin: 0;
    padding: 0;
    border: none;
    display: grid;
    gap: 8px;
  }

  .form-boxes {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .form-box {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 12px;
    border: 2px solid #2b2b3a1f;
    border-radius: 999px;
    font: 600 15px/1.2 var(--font);
    cursor: pointer;
  }

  .form-box.on {
    border-color: var(--go);
    background: #1f7ae00f;
  }

  .num.factor {
    width: 96px;
    font-size: 17px;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .swatch {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 2px solid transparent;
    border-radius: 50%;
    cursor: pointer;
  }

  .swatch .chip {
    width: 32px;
    height: 32px;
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

  .preview {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .thumb.big {
    flex: none;
    width: 76px;
    height: 76px;
  }

  .key {
    display: inline-block;
    width: 12px;
    height: 12px;
    margin: 0 2px 0 6px;
    border-radius: 3px;
    vertical-align: -1px;
    box-shadow: inset 0 0 0 1px #2b2b3a33;
  }

  .key:first-child {
    margin-left: 0;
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
    .card {
      padding: 16px;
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

    .modes {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
