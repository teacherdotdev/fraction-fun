<script lang="ts">
  // The editor: a bar across the top (back, the title, sharing), a summary of the activity on
  // the left, and its problems on a sheet in the middle. Add bulk slides a panel in from
  // the left, over the summary, and turns into Insert where it is: the panel's settings make
  // problems, which show in the sheet, highlighted, and only
  // join the set when they're inserted. With Randomize per student on, the same panel holds
  // the settings every student's problems are made from, and the sheet shows an example of
  // them in place of the teacher's own problems, which are kept.
  // Every change is saved as it happens.
  import { tick, untrack, type Snippet } from 'svelte'
  import { IMPORT_EXAMPLES, isAiInstructions, readProblems } from '../lib/importProblems'
  import { MediaQuery } from 'svelte/reactivity'
  import { slide } from 'svelte/transition'
  import Donut, { type LandedSprinkle } from '../components/Donut.svelte'
  import ImportDialog from '../components/ImportDialog.svelte'
  import Modal from '../components/Modal.svelte'
  import Page from '../components/Page.svelte'
  import QrDialog from '../components/QrDialog.svelte'
  import StudentSteps from '../components/StudentSteps.svelte'
  import SettingTip, { type Tip } from '../components/SettingTip.svelte'
  import { getActivity, saveActivity, snapshot, takeGuide } from '../lib/activities.svelte'
  import {
    addProblems,
    displayTitle,
    insertProblems,
    blankProblem,
    isBlank,
    isReady,
    madeProblems,
    studentLink,
    type Activity,
    type ItemChoice,
  } from '../lib/activity'
  import { ITEM_WORDS, ITEMS } from '../lib/items'
  import { kind } from '../lib/kinds'
  import { fromSnapshot, toSnapshot, UndoHistory } from '../lib/undo'
  import { DENOMINATOR_LIMITS, fitRange, MAX_PROBLEMS, SET_SIZE, WHOLE_LIMITS, type Range } from '../lib/plan'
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
  import { compareIssues, MAX_NUMBERS, rowComparisons, replaceNumber, rowPlan, parseCompareRow, tidyRow, type CompareRow, type Form } from '../lib/compare'
  import CompareGuide from '../components/CompareGuide.svelte'
  import FractionLine from '../components/FractionLine.svelte'
  import FractionWords from '../components/FractionWords.svelte'
  import InfoTip from '../components/InfoTip.svelte'
  import MathBox, { focusMathBox, movesInFraction } from '../components/MathBox.svelte'
  import {
    BETWEEN_LIMITS,
    askedPairings,
    COMPARE_DENOMINATOR_LIMITS,
    comparisonsFor,
    fewestNumbers,
    FORMS,
    mostComparisons,
    pairingsOf,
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

  /** Saves a change, as a step to undo. Changes in the same group in a row are one step. */
  function save(group?: string) {
    copied = false
    if (!activity) return
    saveActivity(activity.id)
    history.change(current(), group)
  }

  // ——— undo and redo ———

  /** The activity as undo keeps it: without the empty problem that goes away if it's left. */
  function current(): string {
    if (!activity) return ''
    const kept = snapshot(activity)
    const at = blank && isBlank(blank) ? (activity.problems as Row[]).indexOf(blank) : -1
    if (at >= 0) kept.problems.splice(at, 1)
    return toSnapshot(kept)
  }

  /** Puts the activity back as it was, touching only the problems that differ. */
  async function restore(text: string) {
    if (!activity) return
    const { problems: next, ...rest } = fromSnapshot(text) as Activity
    const before = snapshot(activity)
    const old = before.problems.map(toSnapshot)
    const wanted = (next as unknown[]).map(toSnapshot)
    let from = 0
    while (from < old.length && from < wanted.length && old[from] === wanted[from]) from += 1
    let end = 0
    while (end < old.length - from && end < wanted.length - from && old[old.length - 1 - end] === wanted[wanted.length - 1 - end]) end += 1
    const changed = from < old.length - end || from < wanted.length - end
    const inside = !!rows?.contains(document.activeElement)

    moving = true
    blank = null
    typing = null
    spare = []
    importNote = ''
    const problems = activity.problems as Row[]
    const both = Math.min(old.length, wanted.length) - end
    for (let i = from; i < both; i += 1) Object.assign(problems[i], next[i])
    problems.splice(Math.max(from, both), old.length - end - Math.max(from, both), ...(next as Row[]).slice(Math.max(from, both), wanted.length - end))
    Object.assign(activity, rest)
    saveActivity(activity.id)
    copied = false
    const { problems: _, title: _title, ...settings } = before
    const { title: _next, ...restored } = rest
    if (toSnapshot(settings) !== toSnapshot(restored)) {
      if (activity.perStudent !== before.perStudent) panelOpen = activity.perStudent
      resetKey += 1
      remake()
    } else if (activity.perStudent || made.length > room) remake()
    await tick()
    moving = false
    if (!changed || activity.perStudent) return
    const at = Math.min(from, problems.length - 1)
    if (inside && at >= 0) {
      typing = problems[at]
      focusBox(boxesIn(at)[0])
    }
    rows?.children[at]?.scrollIntoView({ block: 'nearest' })
  }

  /** ⌘Z and ⇧⌘Z, or Ctrl+Z and Ctrl+Y, for every change to the activity. */
  function undoKey(event: KeyboardEvent) {
    if (!activity || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) return
    const key = event.key.toLowerCase()
    const redo = (key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey && !event.shiftKey)
    if (key !== 'z' && !redo) return
    if (document.querySelector('dialog[open], [role="dialog"]')) return
    // The panel's number boxes aren't part of the activity until they're left.
    const target = event.target as Element
    if (target.matches('input:not([type=checkbox], [type=radio]), textarea') && !target.closest('.rows, .title')) return
    event.preventDefault()
    event.stopPropagation()
    if (drag || moving) return
    // An empty problem just added is the newest thing to take back.
    if (!redo && blank && isBlank(blank)) {
      const at = (activity.problems as Row[]).indexOf(blank)
      if (at > 0) return focusBox(boxesIn(at - 1).at(-1))
    }
    const text = redo ? history.redo() : history.undo()
    if (text !== undefined) restore(text)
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

  // ——— making problems from the settings ———

  /** Bumped to put the range boxes back to the plan after a change. */
  let resetKey = $state(0)
  let showQr = $state(false)
  let showSettings = $state(false)
  /** The walkthrough: by itself the first time, then from Help. */
  const firstTime = untrack(() => !!activity && takeGuide(activity))
  let showGuide = $state(firstTime)
  let askRemoveAll = $state(false)

  type Row = Activity['problems'][number]

  /**
   * Problems made from the settings that aren't in the set: the ones Insert would add, or an
   * example of what each student gets with Randomize per student on.
   */
  let made: Row[] = $state.raw([])
  /** Set when the settings allow no problems at all. */
  let nothingFits = $state(false)
  /** How many problems to add at once. */
  let addCount = $state(SET_SIZE)

  /** The panel over the summary: Add problems, or the randomization settings. */
  let panelOpen = $state(untrack(() => !!activity?.perStudent))
  let panelButton: HTMLButtonElement | undefined = $state()
  let scroller: HTMLElement | undefined = $state()

  const room = $derived(activity ? MAX_PROBLEMS - activity.problems.length : 0)

  /** Makes the problems the panel is showing, afresh. */
  function remake() {
    if (!activity) return
    const count = activity.perStudent ? activity.problems.length : panelOpen ? Math.min(addCount, room) : 0
    made = count ? madeProblems(activity, count) : []
    nothingFits = count > 0 && !made.length
  }

  untrack(remake)

  /** Shows new problems at the end of the sheet, ready to insert. */
  async function preview() {
    remake()
    await tick()
    if (!narrow.current) scroller?.scrollTo({ top: scroller.scrollHeight })
  }

  async function openPanel() {
    panelOpen = true
    importNote = ''
    if (!activity?.perStudent) await preview()
    // Under the sheet it slides open first, or there's nothing to scroll to yet. Beside it,
    // the sheet is narrower afterwards, and its rows may be taller.
    setTimeout(() => {
      if (narrow.current) document.querySelector('.make')?.scrollIntoView()
      else if (made.length && !activity?.perStudent) scroller?.scrollTo({ top: scroller.scrollHeight })
    }, slideTime() + 90)
  }

  /** Closing it leaves the set as it was: problems not inserted are gone. */
  function closePanel() {
    panelOpen = false
    remake()
    // Not scrolled to: on a phone the panel is under the problems, far from its button.
    panelButton?.focus({ preventScroll: true })
  }

  /** Adds the problems the panel is showing, and closes it. */
  function insert() {
    if (!activity || !made.length) return
    insertProblems(activity, made)
    importNote = `Added ${made.length} problem${made.length === 1 ? '' : 's'}.`
    spare = []
    closePanel()
    save()
  }

  /** A change to the settings, which shows new problems made from them. The set itself stays. */
  function changeSettings(change: () => void) {
    change()
    if (activity?.perStudent) remake()
    else preview()
    resetKey += 1
    save()
  }

  /** More or fewer to add: the problems already showing stay, and only the end changes. */
  async function setAddCount(n: number) {
    if (!activity) return
    addCount = Math.min(Math.max(1, room), Math.max(1, n))
    const count = Math.min(addCount, room)
    if (count <= made.length) made = made.slice(0, count)
    else {
      const seen = new Set(made.map((row) => JSON.stringify(row)))
      const more = madeProblems(activity, count)
      const fresh = more.filter((row) => !seen.has(JSON.stringify(row)))
      // Settings that allow only a few problems have to repeat some.
      made = [...made, ...fresh, ...more].slice(0, count)
      nothingFits = !made.length
    }
    await tick()
    if (!narrow.current) scroller?.scrollTo({ top: scroller.scrollHeight })
  }

  function typeAddCount(box: HTMLInputElement) {
    const n = Math.round(Number(box.value))
    if (box.value.trim() !== '' && Number.isFinite(n)) setAddCount(n)
    box.value = String(addCount)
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

  /** No room for the panel beside the sheet. The same width as in the styles. */
  const narrow = new MediaQuery('max-width: 1180px')

  /** How long settings take to open under their switch: at once with reduced motion. */
  const slideTime = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180)

  /** The number types whose settings are showing. Turning a type on doesn't open it. */
  const openForms: Record<Form, boolean> = $state({ fraction: false, mixed: false, whole: false, decimal: false })

  /** Whether the settings under Advanced settings are showing. */
  let advancedOpen = $state(false)

  function setForm(form: Form, on: boolean) {
    if (!ca) return
    setComparePlan({ forms: { ...ca.plan.forms, [form]: on } })
  }

  function setCompareRange(key: 'denominators' | 'mixedDenominators' | 'places' | 'between', from: number, to: number) {
    const limits = key === 'places' ? PLACES_LIMITS : key === 'between' ? BETWEEN_LIMITS : COMPARE_DENOMINATOR_LIMITS
    const range = fitRange([from, to], limits)
    setComparePlan({ [key]: range })
  }

  function setNumberCount(n: number) {
    if (!ca || !Number.isFinite(n)) return
    const count = Math.min(MAX_NUMBERS, Math.max(fewestNumbers(ca.compare, ca.plan), Math.round(n)))
    // How many comparisons there can be depends on how many numbers there are.
    setComparePlan({ count, comparisons: ca.plan.comparisons === 0 ? 0 : null })
  }

  const FORM_WORDS: Record<Form, [one: string, two: string]> = {
    fraction: ['Fraction', 'Two fractions'],
    mixed: ['Mixed number', 'Two mixed numbers'],
    whole: ['Whole number', 'Two whole numbers'],
    decimal: ['Decimal', 'Two decimals'],
  }

  /** "Two fractions", "Fraction & decimal". */
  const pairingLabel = (a: Form, b: Form) =>
    a === b ? FORM_WORDS[a][1] : `${FORM_WORDS[a][0]} & ${FORM_WORDS[b][0].toLowerCase()}`

  function setComparisons(n: number) {
    if (!ca) return
    const most = mostComparisons(ca.plan.count)
    setComparePlan({ comparisons: Number.isFinite(n) ? Math.min(most, Math.max(0, Math.round(n))) : null })
  }

  function setPairing(id: string, on: boolean) {
    if (!ca) return
    const asked = askedPairings(ca.plan).map((pairing) => pairing.id)
    const next = on ? [...asked, id] : asked.filter((other) => other !== id)
    setComparePlan({ skipped: pairingsOf(ca.plan.forms).map((pairing) => pairing.id).filter((other) => !next.includes(other)) })
  }

  /** Compare numbers: no new set, but ones made from the settings then have at least two numbers. */
  function setCompare(on: boolean) {
    if (!ca) return
    ca.compare = on
    if (on && ca.plan.comparisons !== 0 && ca.plan.count < 2) ca.plan = { ...ca.plan, count: 2 }
    remake()
    resetKey += 1
    save()
  }

  /** The teacher's own problems are kept while it's on. */
  function setPerStudent(on: boolean) {
    if (!activity) return
    activity.perStudent = on
    if (on && !activity.problems.length) addProblems(activity, SET_SIZE)
    // The panel's settings make every student's problems now, or go back to adding some.
    panelOpen = on
    scroller?.scrollTo({ top: 0 })
    remake()
    save()
  }

  function setLabels(on: boolean) {
    if (!barred) return
    barred.labels = on
    save()
  }

  /** The problem as typed; its answers and what's wrong with it follow along. */
  function setRowText(row: number, text: string) {
    if (!ca) return
    ca.problems[row].text = text
    save(`problem ${row}`)
  }

  /** Once the caret leaves a problem: its spaces evened out and its signs right. */
  function tidyProblem(row: number) {
    const r = ca?.problems[row]
    if (!r) return
    const { text } = tidyRow(r)
    if (text === r.text) return
    r.text = text
    saveActivity(activity!.id)
    // Not a step of its own.
    history.amend(current())
  }

  /** Several lines pasted into a problem's box are problems of their own. */
  function pasteLines(text: string): boolean {
    if (!activity || !readProblems(activity.kind, text).problems.length) return false
    importNote = importText(text, 'what you pasted') || importNote
    return true
  }

  function setMixed(on: boolean) {
    if (!pa) return
    changeSettings(() => (pa.plan = { ...pa.plan, mixed: on }))
  }

  // ——— the problems, by hand ———

  function setField(index: number, field: ProblemField, text: string) {
    if (!fa) return
    fa.problems[index][field] = text.trim() === '' ? NaN : Number(text)
    save(`problem ${index} ${field}`)
  }

  /** Fractions as typed, half made or not a fraction at all: a problem only has its numbers. */
  const wrote = new WeakMap<Problem, string>()

  function readFraction(text: string) {
    const [, top, bottom] = /^\s*(\d*)(?:\/(\d*))?\s*$/.exec(text) ?? []
    return { numerator: top ? Number(top) : NaN, denominator: bottom ? Number(bottom) : NaN }
  }

  function fractionText(problem: Problem): string {
    const { numerator, denominator } = problem
    const typed = wrote.get(problem)
    if (typed !== undefined) {
      const read = readFraction(typed)
      if (Object.is(read.numerator, numerator) && Object.is(read.denominator, denominator)) return typed
    }
    if (Number.isNaN(numerator) && Number.isNaN(denominator)) return ''
    return `${shown(numerator)}${Number.isNaN(denominator) ? '' : `/${denominator}`}`
  }

  function setFraction(index: number, text: string) {
    if (!fa) return
    wrote.set(fa.problems[index], text)
    Object.assign(fa.problems[index], readFraction(text))
    save(`problem ${index} fraction`)
  }

  function useWhole(index: number, whole: number) {
    if (!fa) return
    fa.problems[index].whole = whole
    save()
  }

  /** A Multiplying or Dividing fractions row's side, as typed: "2 1/3", "3" or "2/3". */
  function setSide(index: number, side: keyof ProductRow, text: string) {
    const rowed = pa ?? da
    if (!rowed) return
    rowed.problems[index][side] = text
    save(`problem ${index} ${side}`)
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

  /** Problems a smaller count took off the end, in order: a bigger one brings them back. */
  let spare: unknown[] = []

  /** Makes the set this many problems, new ones made from the settings. */
  function setCount(count: number) {
    if (!activity) return
    const problems = activity.problems as unknown[]
    const size = Math.min(MAX_PROBLEMS, Math.max(1, Math.round(count)))
    if (size === problems.length) return
    if (size < problems.length) spare = [...problems.splice(size), ...spare]
    else {
      problems.push(...spare.splice(0, size - problems.length))
      if (size > problems.length) addProblems(activity, size - problems.length)
    }
    if (activity.perStudent) remake()
    save()
  }

  /** The count as typed; the box goes back to the real one if that isn't a number it can be. */
  function typeCount(box: HTMLInputElement) {
    if (box.value.trim() !== '') setCount(Number(box.value))
    box.value = String(activity?.problems.length)
  }

  function stepCount(box: HTMLInputElement, by: number) {
    setCount((box.value.trim() === '' ? (activity?.problems.length ?? 1) : Number(box.value)) + by)
    box.value = String(activity?.problems.length)
  }

  /** Write your own: a fresh one, ready to type over. */
  async function add() {
    if (!activity || !room) return
    spare = []
    importNote = ''
    addProblems(activity, 1)
    save()
    await tick()
    focusBox(boxesIn(activity.problems.length - 1)[0], true)
  }

  // ——— writing them with the keyboard ———

  /** An empty problem Enter or ↓ added, which goes away if it's left empty. */
  let blank: Row | null = null

  const history = new UndoHistory(current())

  /** What's typed in in a problem: its boxes in order. */
  const boxesIn = (index: number) => [...(rows?.children[index]?.querySelectorAll<HTMLElement>('.sentence input, .math-box') ?? [])]

  function focusBox(box: HTMLElement | undefined, all = false) {
    if (!box) return
    if (!(box instanceof HTMLInputElement)) return focusMathBox(box, all)
    box.focus()
    box.select()
  }

  async function addBlank(at: number) {
    if (!activity || !room) return
    const problems = activity.problems as Row[]
    spare = []
    importNote = ''
    problems.splice(at, 0, blankProblem(activity))
    typing = blank = problems[at]
    await tick()
    focusBox(boxesIn(at)[0])
  }

  /**
   * Enter goes on to the next empty box, or the next problem, or a new one after the last. ↑ and ↓ go to the box
   * above or below, and ↓ from the last problem to a new one. With Alt they move the problem.
   */
  function typeKey(event: KeyboardEvent) {
    if (!activity || event.isComposing || event.ctrlKey || event.metaKey || event.shiftKey) return
    const box = (event.target as Element).closest<HTMLElement>('.sentence input, .math-box')
    if (!box) return
    const index = [...rows!.children].indexOf(box.closest('.row')!)
    const own = boxesIn(index)
    const at = own.indexOf(box)
    const { key } = event
    const problems = activity.problems as Row[]
    const last = index === problems.length - 1
    const take = () => {
      event.preventDefault()
      event.stopPropagation()
    }

    if (event.altKey) {
      if (key !== 'ArrowUp' && key !== 'ArrowDown') return
      take()
      stepProblem(index, key === 'ArrowUp' ? -1 : 1, () => boxesIn(index + (key === 'ArrowUp' ? -1 : 1))[at])
    } else if (key === 'Enter') {
      take()
      const empty = own.slice(at + 1).find((next) => (next instanceof HTMLInputElement ? !next.value.trim() : next.matches('.blank')))
      if (empty) focusBox(empty)
      else if (!last) focusBox(boxesIn(index + 1)[0])
      else if (!isBlank(problems[index])) addBlank(index + 1)
    } else if (key === 'Escape' && problems[index] === blank && isBlank(blank)) {
      take()
      if (index) focusBox(boxesIn(index - 1)[0])
      else box.querySelector('textarea')?.blur()
    } else if (key === 'ArrowUp' || key === 'ArrowDown') {
      if (box.matches('.math-box') && movesInFraction(box, key)) return
      take()
      const down = key === 'ArrowDown'
      if (down && last) {
        if (!isBlank(problems[index])) addBlank(index + 1)
      } else focusBox(boxesIn(index + (down ? 1 : -1))[at])
    }
  }

  /** From the title on to the first problem. */
  function titleKey(event: KeyboardEvent) {
    if ((event.key !== 'Enter' && event.key !== 'ArrowDown') || event.isComposing || !activity || activity.perStudent) return
    event.preventDefault()
    if (activity.problems.length) focusBox(boxesIn(0)[0])
    else addBlank(0)
  }

  // ——— what's wrong with them ———

  /** The problem being typed: nothing's wrong with it until the caret leaves it. */
  let typing: Row | null = $state.raw(null)

  let pressed = false

  /** The Comparing numbers problem the caret is in, whose steps show under it. */
  let planned: Row | null = $state.raw(null)
  let planning: AbortController | undefined

  /** After a click has landed, as problems below move when the steps come and go. */
  function showPlan(row: Row | null) {
    planning?.abort()
    if (!pressed) {
      planned = row
      return
    }
    const done = (planning = new AbortController())
    const show = () => {
      done.abort()
      // One problem's steps close as the next one's open, never first one and then the other.
      setTimeout(() => {
        if (planning === done) planned = row
      })
    }
    addEventListener('pointerup', show, { signal: done.signal })
    addEventListener('pointercancel', show, { signal: done.signal })
  }

  /** Keeps a problem in view as its steps are added under it. */
  function reveal(node: HTMLElement) {
    const size = new ResizeObserver(() => {
      if (node.closest('.row')?.contains(document.activeElement)) node.closest('.row')!.scrollIntoView({ block: 'nearest' })
    })
    size.observe(node)
    return { destroy: () => size.disconnect() }
  }

  /** The caret left a problem's boxes, not just one for another. */
  function leaveRow(event: FocusEvent) {
    // Not when it's the window that was left, or the problem is on the move.
    if (moving || !document.hasFocus()) return
    const from = (event.target as Element).closest('.row')
    const to = event.relatedTarget as Element | null
    const same = !!to && to.closest('.row') === from
    if (same && to.closest('.sentence, .math-box')) return
    const left = (activity!.problems as Row[])[[...rows!.children].indexOf(from!)]
    const going = !same && !!left && left === blank && isBlank(left)
    if (typing === left && !going) typing = null
    if (same || !left || left !== blank) return
    blank = null
    if (!going) return
    const drop = () => {
      const at = (activity!.problems as Row[]).indexOf(left)
      if (at < 0 || !isBlank(left)) return
      // Gone back to in the meantime.
      if (rows?.children[at]?.contains(document.activeElement)) {
        typing = blank = left
        return
      }
      activity!.problems.splice(at, 1)
      save()
    }
    // Left with a click: what's under the pointer stays there until the click has landed.
    if (pressed) addEventListener('pointerup', () => setTimeout(drop), { once: true })
    else drop()
  }

  // ——— putting them in order ———

  /** The problem being dragged: where it is in the set now, and how far it's drawn from there. */
  let drag: { index: number; y: number } | null = $state(null)

  function moveProblem(from: number, to: number) {
    const problems = activity!.problems as unknown[]
    problems.splice(to, 0, ...problems.splice(from, 1))
    importNote = ''
  }

  /** Drags a problem by its handle: it follows the pointer, and the others make way as it passes them. */
  function startDrag(event: PointerEvent, start: number) {
    if (!activity || !rows || drag || event.button || activity.problems.length < 2) return
    const list = rows
    const row = (index: number) => list.children[index] as HTMLElement
    let pointer = event.clientY
    const grabbed = pointer - row(start).getBoundingClientRect().top
    drag = { index: start, y: 0 }

    let moving = false
    const follow = async () => {
      if (moving) return
      // One place at a time, measured afresh, as problems aren't all as tall.
      while (drag) {
        const { index } = drag
        const self = row(index)
        const home = self.getBoundingClientRect().top - drag.y
        const top = pointer - grabbed
        const middle = top + self.offsetHeight / 2
        const above = index > 0 ? row(index - 1).getBoundingClientRect() : null
        const below = index < activity!.problems.length - 1 ? row(index + 1).getBoundingClientRect() : null
        const to = above && middle < above.top + above.height / 2 ? index - 1 : below && middle > below.top + below.height / 2 ? index + 1 : index
        if (to === index) {
          drag.y = top - home
          return
        }
        moveProblem(index, to)
        drag = { index: to, y: 0 }
        moving = true
        await tick()
        moving = false
      }
    }

    // Near the top or bottom of what's in view, the problems scroll by.
    const pane = scroller && scroller.scrollHeight > scroller.clientHeight ? scroller : null
    let frame = 0
    const scroll = () => {
      const { top, bottom } = pane?.getBoundingClientRect() ?? { top: 64, bottom: innerHeight }
      const by = pointer < top + 48 ? pointer - top - 48 : pointer > bottom - 48 ? pointer - bottom + 48 : 0
      if (by) {
        ;(pane ?? window).scrollBy(0, Math.max(-16, Math.min(16, by / 3)))
        follow()
      }
      frame = requestAnimationFrame(scroll)
    }
    frame = requestAnimationFrame(scroll)

    const done = new AbortController()
    const end = () => {
      done.abort()
      cancelAnimationFrame(frame)
      if (!drag) return
      const { index } = drag
      drag = null
      if (index !== start) save()
    }
    const { signal } = done
    addEventListener('pointermove', (move) => {
      if (move.pointerId !== event.pointerId) return
      pointer = move.clientY
      follow()
    }, { signal })
    addEventListener('pointerup', (up) => up.pointerId === event.pointerId && end(), { signal })
    addEventListener('pointercancel', (up) => up.pointerId === event.pointerId && end(), { signal })
    addEventListener('keydown', (key) => {
      if (key.key !== 'Escape' || !drag) return
      moveProblem(drag.index, start)
      drag = { index: start, y: 0 }
      end()
    }, { signal })
  }

  let moving = false

  /** Moves a problem up or down a place from the keyboard, and the focus with it. */
  async function stepProblem(index: number, by: number, focused: () => HTMLElement | null | undefined) {
    const to = index + by
    if (drag || !activity || to < 0 || to >= activity.problems.length) return
    moving = true
    moveProblem(index, to)
    save()
    await tick()
    const box = focused()
    if (box?.matches('.grip')) box.focus()
    else if (box) focusBox(box)
    moving = false
  }

  /** ↑ and ↓ on a handle move its problem. */
  function keyMove(event: KeyboardEvent, index: number) {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
    if (!by) return
    event.preventDefault()
    stepProblem(index, by, () => rows?.children[index + by]?.querySelector<HTMLElement>('.grip'))
  }

  // ——— importing ———

  /** What the last import or paste did, in place of the hint. */
  let importNote = $state('')
  let showImport = $state(false)

  /** Adds the problems written in some text to the end of the set. Says what's wrong when it can't add any. */
  function importText(text: string, from: string): string {
    if (!activity) return ''
    if (isAiInstructions(text)) return 'Those are the instructions. Give them to an AI assistant, then paste its answer here.'
    const { problems, skipped } = readProblems(activity.kind, text)
    const before = activity.problems.length
    insertProblems(activity, problems)
    const added = activity.problems.length - before
    if (!added) {
      return problems.length
        ? `The set is full at ${MAX_PROBLEMS} problems.`
        : `No problems found in ${from}. Write one per line, like ${IMPORT_EXAMPLES[activity.kind]}.`
    }
    const lost = problems.length - added
    importNote = [
      `Added ${added} problem${added === 1 ? '' : 's'}.`,
      ...(lost ? [`${lost} didn’t fit.`] : []),
      ...(skipped.length ? [`Skipped ${skipped.length} line${skipped.length === 1 ? '' : 's'} that ${skipped.length === 1 ? 'isn’t a problem' : 'aren’t problems'}.`] : []),
    ].join(' ')
    spare = []
    save()
    tick().then(() => rows?.children[before]?.scrollIntoView({ block: 'nearest' }))
    return ''
  }

  /**
   * Pasting problems anywhere on the page adds them. Text pasted into a box goes in the box,
   * unless it's a list of problems, and the title keeps whatever is pasted into it.
   */
  function onpaste(event: ClipboardEvent) {
    if (!activity || activity.perStudent || document.querySelector('dialog[open], [role="dialog"]')) return
    const text = event.clipboardData?.getData('text/plain') ?? ''
    const box = (event.target as Element | null)?.closest?.('input, textarea')
    if (!text.trim() || box?.closest('.topbar')) return
    if (box) {
      const several = text.trim().split(/[\r\n]+/).length > 1
      if (!several || !readProblems(activity.kind, text).problems.length) return
    }
    event.preventDefault()
    const wrong = importText(text, 'what you pasted')
    if (wrong) importNote = wrong
  }

  function remove(index: number) {
    if (!activity) return
    activity.problems.splice(index, 1)
    importNote = ''
    save()
  }

  /** The panel stays open if it is, with the same new problems, or all it asks for if they didn't all fit. */
  function removeAll() {
    if (!activity) return
    activity.problems = []
    if (panelOpen && made.length < addCount) remake()
    spare = []
    importNote = ''
    askRemoveAll = false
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

  // ——— the summary ———

  const ICONS = {
    different: 'M4 7h3l9 10h4M17.5 14.5L20 17l-2.5 2.5M4 17h3l2.5-2.8M13 9.8L16 7h4M17.5 4.5L20 7l-2.5 2.5',
    same: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19.5a6 6 0 0 1 12 0M16 5.3a3 3 0 0 1 0 5.4M18 14.2a6 6 0 0 1 3 5.3',
    item: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    colors: 'M4 4h11v11H4zM9 9h11v11H9z',
    labels: 'M4 5h7.5l8.5 8.5-6.5 6.5L4 11.5zM8 9h.01',
    compare: 'M9 6l-6 6 6 6M15 6l6 6-6 6',
    interactive:
      'M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L4.3 15.3a1.6 1.6 0 0 1 2.5-2L9 15.5',
    watch: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8.5v7l6-3.5z',
  }

  const countText = $derived.by(() => {
    const count = activity?.problems.length ?? 0
    return `${count} problem${count === 1 ? '' : 's'}${activity?.perStudent ? ' for each student' : ''}`
  })

  /** Whether any problem has students compare its numbers. */
  const comparing = $derived.by(() => {
    if (!ca?.compare) return false
    return ca.perStudent ? ca.plan.comparisons !== 0 : ca.problems.some((row) => rowComparisons(row)?.length)
  })

  /** Each of the activity's settings as a sentence. */
  const facts = $derived.by(() => {
    if (!activity) return []
    const out: { icon: keyof typeof ICONS; text: string }[] = [
      activity.perStudent
        ? { icon: 'different', text: 'Every student gets different problems' }
        : { icon: 'same', text: 'Every student gets the same problems' },
    ]
    if (fa) {
      const text = fa.item === 'mixed' ? 'Each problem uses a different food' : `Every problem uses a ${label(fa.item).toLowerCase()}`
      out.push({ icon: 'item', text })
    }
    if (pa) {
      const [square, overlay] = [pa.colors.card, pa.colors.overlay].map((color) => COLORS[color].label.toLowerCase())
      out.push({ icon: 'colors', text: `Squares are ${square} and overlays are ${overlay}` })
    }
    if (barred) out.push({ icon: 'labels', text: barred.labels ? 'Strips are labeled with their fractions' : 'Strips aren’t labeled' })
    if (ca) {
      out.push({
        icon: 'compare',
        text: comparing
          ? 'Students compare the numbers with <, = or >'
          : ca.compare
            ? 'Students only plot the numbers'
            : 'Students place numbers without comparing them',
      })
    }
    out.push(
      activity.mode === 'watch'
        ? { icon: 'watch', text: 'Students watch each step play' }
        : { icon: 'interactive', text: 'Students work each step themselves' },
    )
    return out
  })
</script>

<svelte:window {onpaste} onkeydowncapture={undoKey} onpointerdowncapture={() => (pressed = true)} onpointerupcapture={() => (pressed = false)} onpointercancelcapture={() => (pressed = false)} />

<!-- What each number type allows, written small: ½ stacked, 1½, 3, 0.5. -->
{#snippet formGlyph(form: Form)}
  <span class="glyph" aria-hidden="true">
    {#if form === 'whole'}3{:else if form === 'decimal'}0.5{:else}
      {#if form === 'mixed'}<span class="glyph-whole">1</span>{/if}<span class="glyph-frac"><span>1</span><span>2</span></span>
    {/if}
  </span>
{/snippet}

{#snippet gear()}
  <svg viewBox="0 0 24 24" aria-hidden="true"
      ><circle cx="12" cy="12" r="3" /><path
        d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
      /></svg
    >
{/snippet}

{#snippet dice()}
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <path d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01" />
  </svg>
{/snippet}

{#snippet noFit()}
  {#if nothingFits}
    <p class="note" role="status">No problems fit these settings.</p>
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

<!-- How many problems, in the bar and in the activity settings. -->
{#snippet countBox(id: string)}
  {#if activity}
    <span class="count">
      <input
        {id}
        class="box"
        type="number"
        inputmode="numeric"
        min="1"
        max={MAX_PROBLEMS}
        value={activity.problems.length}
        onfocus={(event) => event.currentTarget.select()}
        onchange={(event) => typeCount(event.currentTarget)}
        onkeydown={(event) => {
          if (event.key === 'Enter') typeCount(event.currentTarget)
          const by = event.key === 'ArrowUp' ? 1 : event.key === 'ArrowDown' ? -1 : 0
          if (!by) return
          event.preventDefault()
          stepCount(event.currentTarget, by)
        }}
      />
      <!-- Only while the box is selected, and pressing one keeps it selected. The keyboard has ↑ and ↓. -->
      {#each [1, -1] as by (by)}
        <button
          type="button"
          class="arrow"
          class:down={by < 0}
          tabindex="-1"
          aria-hidden="true"
          onpointerdown={(event) => event.preventDefault()}
          onmousedown={(event) => event.preventDefault()}
          onclick={(event) => stepCount(event.currentTarget.parentElement!.querySelector('input')!, by)}
        >
          <svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6" /></svg>
        </button>
      {/each}
    </span>
  {/if}
{/snippet}

<!-- A problem's place in the set, and the handle to change it. A warning takes the number's place when something's wrong. -->
{#snippet place(i: number, issues: { message: string }[], fixes: Snippet)}
  <span class="lead">
    <button
      type="button"
      class="grip"
      title="Drag to reorder"
      aria-label={`Move problem ${i + 1}: drag, or press the up and down arrow keys`}
      disabled={(activity?.problems.length ?? 0) < 2}
      onpointerdown={(event) => startDrag(event, i)}
      onkeydown={(event) => keyMove(event, i)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" /></svg>
    </button>
    {#if issues.length}
      <InfoTip name={`Problem ${i + 1}`} warning={issues.map(({ message }) => message).join(' ')}>{@render fixes()}</InfoTip>
    {:else}
      <span class="n" aria-hidden="true">{i + 1}</span>
    {/if}
  </span>
{/snippet}

<!-- A problem made from the settings that isn't in the set: as it would look there, but not editable. -->
{#snippet madeRow(row: Row, n: number)}
  <li class="row made" class:compare-row={!!ca} class:product-row={!!pa}>
    <span class="lead"><span class="grip"></span><span class="n" aria-hidden="true">{n}</span></span>
    {#if ca}
      {@const compared = row as CompareRow}
      <span class="list fixed"><FractionLine text={compared.text} /></span>
    {:else if fa}
      {@const problem = row as Problem}
      <span class="sentence">
        <span>What is</span>
        <span class="num factor fixed"><FractionLine text={`${problem.numerator}/${problem.denominator}`} /></span>
        <span>of</span>
        <span class="num fixed">{problem.whole}</span>
        <span>?</span>
      </span>
      <span class="answer">= <strong>{answerOf(problem)}</strong></span>
    {:else}
      {@const sides = row as ProductRow}
      <span class="sentence">
        <span>What is</span>
        <span class="num factor fixed"><FractionLine text={sides.a} /></span>
        <span>{pa ? '×' : '÷'}</span>
        <span class="num factor fixed"><FractionLine text={sides.b} /></span>
        <span>?</span>
      </span>
      <span class="answer">= <strong><FractionWords text={pa ? productAnswer(sides) : quotientAnswer(sides)} /></strong></span>
    {/if}
  </li>
{/snippet}

<!-- What teachers change most: the kinds of numbers and their denominators. Comparing numbers' own number types go over these. -->
{#snippet mainSettings()}
  {#if activity}
    {#if fa}
      {@render rangeRow('groups', 'Denominator', (from, to) => setRange('denominators', from, to), fa.plan.denominators, DENOMINATOR_LIMITS)}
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
      {@render rangeRow('divisorDenominator', 'Divisor denominator', (from, to) => setDivisionRange('divisorDenominators', from, to), da.plan.divisorDenominators, DIVISOR_DENOMINATOR_LIMITS)}
      {@render switchRow('unitDivisors', 'Unit fractions only', 'Like 2 ÷ ⅓.', da.plan.unitOnly, setUnitOnly)}
      {@render switchRow('fractionPart', 'Fraction part', 'Like 1 ½ ÷ ¼.', da.plan.fraction, (on) => setDivisionSwitch('fraction', on))}
    {:else if ca}
      <div class="range-row">
        <span class="setting-text">
          <span class="setting-name">
            <label for="numbers-per-problem">Numbers per problem</label>{@render info('count', 'Numbers per problem')}
          </span>
          <span class="short">{fewestNumbers(ca.compare, ca.plan)} to {MAX_NUMBERS}</span>
        </span>
        <span class="range-boxes">
          <input
            id="numbers-per-problem"
            class="box"
            type="number"
            inputmode="numeric"
            min={fewestNumbers(ca.compare, ca.plan)}
            max={MAX_NUMBERS}
            value={ca.plan.count}
            onchange={(event) => setNumberCount(Number(event.currentTarget.value))}
          />
        </span>
      </div>
      {#if ca.compare}
        <div class="range-row">
          <span class="setting-text">
            <span class="setting-name">
              <label for="comparisons">Comparisons per problem</label>{@render info('comparisons', 'Comparisons per problem')}
            </span>
            <span class="short">{ca.plan.comparisons === 0 ? 'None: students only plot.' : `0 to ${mostComparisons(ca.plan.count)}`}</span>
          </span>
          <span class="range-boxes">
            <input
              id="comparisons"
              class="box"
              type="number"
              inputmode="numeric"
              min="0"
              max={mostComparisons(ca.plan.count)}
              value={comparisonsFor(ca.plan, ca.plan.count)}
              onchange={(event) => setComparisons(Number(event.currentTarget.value))}
            />
          </span>
        </div>
      {/if}
    {/if}
  {/if}
{/snippet}

<!-- The rest, under Advanced settings. Multiplying fractions has none. -->
{#snippet moreSettings()}
  {#if activity}
    {#if fa}
      {@render rangeRow('total', 'Total', (from, to) => setRange('wholes', from, to), fa.plan.wholes, WHOLE_LIMITS)}
    {:else if da}
      {@render rangeRow('dividendWholes', 'Dividend wholes', (from, to) => setDivisionRange('wholes', from, to), da.plan.wholes, DIVIDEND_WHOLE_LIMITS)}
      {@render switchRow(
        'noLeftovers',
        'No leftovers',
        da.plan.unitOnly ? 'Always on with unit fractions.' : 'Like 2 ÷ ⅔ = 3.',
        da.plan.noLeftovers || da.plan.unitOnly,
        (on) => setDivisionSwitch('noLeftovers', on),
        da.plan.unitOnly,
      )}
    {:else if ca}
      {@render rangeRow('between', 'Numbers between', (from, to) => setCompareRange('between', from, to), ca.plan.between, BETWEEN_LIMITS)}
      {@render switchRow(
        'equal',
        'Include equal pairs',
        ca.plan.forms.decimal ? 'Like ½ and 0.5.' : 'Needs Decimals on.',
        ca.plan.equal,
        (on) => setComparePlan({ equal: on }),
      )}
      {#if ca.compare && ca.plan.comparisons !== 0}
        {@const kinds = pairingsOf(ca.plan.forms)}
        {@const asked = askedPairings(ca.plan).map(({ id }) => id)}
        <fieldset class="pairings">
          <legend>What to compare{@render info('pairings', 'What to compare')}</legend>
          {#each kinds as { id, a, b } (id)}
            {@const on = asked.includes(id)}
            <label class="pairing" class:on>
              <!-- A problem has to compare something, so the last one stays on. -->
              <input
                type="checkbox"
                checked={on}
                disabled={on && asked.length === 1}
                onchange={(event) => setPairing(id, event.currentTarget.checked)}
              />
              {pairingLabel(a, b)}
            </label>
          {/each}
        </fieldset>
      {/if}
    {/if}
  {/if}
{/snippet}

<!-- What the problems are made from. -->
{#snippet randomization()}
  {#if activity}
    <div class="make-head">
      <h2 id="panel-title">{activity.perStudent ? 'Randomization settings' : 'Add problems'}</h2>
      <button type="button" class="close" aria-label="Close" onclick={closePanel}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
    {#if activity.perStudent}
      <p class="help">Every student’s problems are made from these.</p>
    {/if}
    {#if ca}
      {#key resetKey}
      <section class="forms" aria-label="Number types">
        {#each FORMS as form (form)}
          {@const on = ca.plan.forms[form]}
          <div class="form-type" class:on role="group" aria-label={FORM_LABELS[form]}>
            <div class="form-top">
              <h4>
                <label class="form-head">
                  <input type="checkbox" checked={on} onchange={(event) => setForm(form, event.currentTarget.checked)} />
                  {@render formGlyph(form)}
                  {FORM_LABELS[form]}
                </label>
              </h4>
              <button
                type="button"
                class="form-open"
                aria-label={`${FORM_LABELS[form]} settings`}
                aria-expanded={openForms[form]}
                onclick={() => (openForms[form] = !openForms[form])}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6" /></svg>
              </button>
            </div>
            {#if openForms[form]}
              <div class="form-settings" transition:slide={{ duration: slideTime() }}>
                {#if form === 'decimal'}
                  {@render rangeRow('places', 'Decimal places', (from, to) => setCompareRange('places', from, to), ca.plan.places, PLACES_LIMITS)}
                {:else if form === 'whole'}
                  <!-- They have no settings of their own. -->
                  <p class="help">Any from {ca.plan.between.join(' to ').replaceAll('-', '−')}, set in Advanced settings.</p>
                {:else}
                  {@const key = form === 'mixed' ? 'mixedDenominators' : 'denominators'}
                  {@render rangeRow('strips', 'Denominator', (from, to) => setCompareRange(key, from, to), ca.plan[key], COMPARE_DENOMINATOR_LIMITS)}
                {/if}
              </div>
            {/if}
          </div>
        {/each}
      </section>
      {/key}
    {/if}
    <div class="group last main">{#key resetKey}{@render mainSettings()}{/key}</div>
    {#if !activity.perStudent}
      <div class="add-many">
        <label for="add-count">How many to add</label>
        <div class="stepper">
          <button type="button" aria-label="One fewer" disabled={addCount <= 1} onclick={() => setAddCount(addCount - 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" /></svg>
          </button>
          <input
            id="add-count"
            type="number"
            inputmode="numeric"
            min="1"
            max={room}
            value={addCount}
            onfocus={(event) => event.currentTarget.select()}
            onchange={(event) => typeAddCount(event.currentTarget)}
          />
          <button type="button" aria-label="One more" disabled={addCount >= room} onclick={() => setAddCount(addCount + 1)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>
      </div>
    {/if}
    {#if !pa}
      <div class="advanced">
        <button
          type="button"
          class="advanced-open"
          aria-expanded={advancedOpen}
          aria-controls="advanced-settings"
          onclick={() => (advancedOpen = !advancedOpen)}
        >
          Advanced settings
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
        </button>
        {#if advancedOpen}
          <div id="advanced-settings" class="group last" transition:slide={{ duration: slideTime() }}>
            {#key resetKey}{@render moreSettings()}{/key}
          </div>
        {/if}
      </div>
    {/if}
    {#if nothingFits || activity.perStudent}
      <div class="make-foot">
        {#if nothingFits}
          {@render noFit()}
        {:else}
          <p class="help">The problems shown are an example.</p>
          <button type="button" class="btn-ghost dice" onclick={remake}>{@render dice()}Show another</button>
        {/if}
      </div>
    {/if}
  {/if}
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
  <Page title={`${displayTitle(activity)} · Fraction Fun`}>
    {#snippet bar()}
      <header class="topbar">
        <a class="back" href="/">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
          <span class="label">Activities</span>
        </a>
        <input
          class="title"
          type="text"
          placeholder={kind(activity.kind).title}
          aria-label="Title"
          maxlength="80"
          bind:value={activity.title}
          oninput={() => save('title')}
          onkeydown={titleKey}
        />
        <div class="actions">
          <button type="button" class="btn-ghost" title="Activity settings" aria-haspopup="dialog" onclick={() => (showSettings = true)}>
            {@render gear()}
            <span class="label">Settings</span>
          </button>
          <button type="button" class="btn-ghost" title="Try it" disabled={!link} onclick={() => window.open(link, '_blank', 'noopener')}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
            <span class="label">Try it</span>
          </button>
          <button type="button" class="btn-ghost" title="QR code" disabled={!link} onclick={() => (showQr = true)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"
              ><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.5v2.5M20 14v6h-6M20 14h-.5" /></svg
            >
            <span class="label">QR code</span>
          </button>
          <button type="button" class="btn-primary" disabled={!link} title={link ? undefined : 'There are no problems students can use yet'} onclick={copyLink}>
            {#if copied}
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
              Copied
            {:else}
              <svg viewBox="0 0 24 24" aria-hidden="true"
                ><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg
              >
              <span>Copy <span class="label">student</span> link</span>
            {/if}
          </button>
        </div>
      </header>
    {/snippet}

    <div class="work" class:open={panelOpen}>
      <section class="summary" aria-label="About this activity" inert={panelOpen && !narrow.current}>
        <div class="summary-part">
          <div class="summary-head">
            <h2>Activity instructions</h2>
            {#if ca}
              <button type="button" class="edit" aria-label="Help with Comparing numbers" aria-haspopup="dialog" onclick={() => (showGuide = true)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M9.3 9.4a2.8 2.8 0 1 1 4 2.6c-.9.4-1.3 1-1.3 1.9M12 17v.1" /></svg>
                Help
              </button>
            {/if}
          </div>
          <StudentSteps {activity} />
        </div>
        <div class="summary-part">
        <div class="summary-head">
          <h2>Activity settings</h2>
          <button type="button" class="edit" aria-label="Edit settings" aria-haspopup="dialog" onclick={() => (showSettings = true)}>
            {@render gear()}
            Edit
          </button>
        </div>
        <ul class="facts">
          {#each facts as fact (fact.icon)}
            <li class="fact">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[fact.icon]} /></svg>
              {fact.text}
            </li>
          {/each}
        </ul>
        </div>
      </section>

      <!-- Slides in from the window's left edge, over the summary. -->
      {#if !narrow.current}
        <aside class="drawer" aria-labelledby="panel-title" inert={!panelOpen}>
          <div class="make">{@render randomization()}</div>
        </aside>
      {/if}

      <section class="card problems" aria-labelledby="problems-title">
        <div class="sheet-head">
          <h2 id="problems-title">Problem Set</h2>
          <span class="count">{countText}</span>
          {#if !activity.perStudent && activity.problems.length}
            <button type="button" class="btn-ghost" aria-haspopup="dialog" onclick={() => (askRemoveAll = true)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></svg>
              Clear
            </button>
          {/if}
        </div>
        <div class="sheet-scroll" bind:this={scroller}>
        {#if activity.perStudent}
          <p class="example">
            Each student gets their own problems. These are an example.
            {#if !nothingFits}Your own problems come back when Randomize per student is off.{/if}
          </p>
          <ol class="rows examples">
            {#each made as row, i (i)}{@render madeRow(row, i + 1)}{/each}
          </ol>
        {:else}
        {#if !activity.problems.length && !made.length}
          <button type="button" class="empty" onclick={openPanel}>
            <span class="plus"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></span>
            <strong>Add your first problems</strong>
            <span>Choose what they’re like and insert a few at once.</span>
          </button>
        {/if}
        <ol class="rows" bind:this={rows} onfocusout={leaveRow} onkeydowncapture={typeKey}>
          {#if fa}
          {#each fa.problems as problem, i (problem)}
            {@const issues = issuesFor(problem)}
            {@const shown = typing === problem ? [] : issues}
            <li class="row" class:faulty={shown.length > 0} class:dragged={drag?.index === i} style:translate={drag?.index === i ? `0 ${drag.y}px` : null}>
              {#snippet fixes()}
              {#each shown as issue (issue.field + issue.message)}
                <p class="issue">
                  <FractionWords text={issue.message} />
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
                <p class="issue skip">Students skip this problem.</p>
              {/snippet}
              {@render place(i, shown, fixes)}
              <span class="sentence" role="group" aria-label={`Problem ${i + 1}`}>
                <span>What is</span>
                <MathBox
                  number
                  text={fractionText(problem)}
                  label={`Problem ${i + 1}: Fraction`}
                  placeholder="3/4"
                  invalid={shown.some(({ field }) => field !== 'whole')}
                  ontext={(text) => {
                    typing = problem
                    setFraction(i, text)
                  }}
                  onlines={pasteLines}
                />
                <span>of</span>
                {@render field(i, problem, 'whole', 'Total', shown)}
                <span>?</span>
              </span>
              <span class="answer">
                {#if isValidProblem(problem)}= <strong>{answerOf(problem)}</strong>{/if}
              </span>
              <button
                type="button"
                class="remove"
                aria-label={`Remove problem ${i + 1}`}
                onclick={() => remove(i)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
              </button>
            </li>
          {/each}
          {:else if pa}
            {#each pa.problems as row, i (row)}
              {@const issues = productIssues(row)}
              {@const shown = typing === row ? [] : issues}
              <li class="row product-row" class:faulty={shown.length > 0} class:dragged={drag?.index === i} style:translate={drag?.index === i ? `0 ${drag.y}px` : null}>
                {#snippet fixes()}
                {#each shown as issue (issue.side + issue.message)}
                  <p class="issue">
                    <FractionWords text={issue.message} />
                    {#if issue.suggestion && issue.side !== 'both'}
                      {@const fix = issue.suggestion}
                      {@const where = issue.side}
                      Try <button type="button" class="suggestion" onclick={() => setSide(i, where, fix)}><FractionWords text={fix} /></button>
                    {/if}
                  </p>
                {/each}
                  <p class="issue skip">Students skip this problem.</p>
                {/snippet}
                {@render place(i, shown, fixes)}
                <span class="sentence" role="group" aria-label={`Problem ${i + 1}`}>
                  <span>What is</span>
                  {@render side(i, row, 'a', 'First number', shown)}
                  <span>×</span>
                  {@render side(i, row, 'b', 'Second number', shown)}
                  <span>?</span>
                </span>
                <span class="answer">
                  {#if !issues.length}= <strong><FractionWords text={productAnswer(row)} /></strong>{/if}
                </span>
                <button
                  type="button"
                  class="remove"
                  aria-label={`Remove problem ${i + 1}`}
                  onclick={() => remove(i)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                </button>
              </li>
            {/each}
          {:else if da}
            {#each da.problems as row, i (row)}
              {@const issues = divisionIssues(row)}
              {@const shown = typing === row ? [] : issues}
              <li class="row" class:faulty={shown.length > 0} class:dragged={drag?.index === i} style:translate={drag?.index === i ? `0 ${drag.y}px` : null}>
                {#snippet fixes()}
                {#each shown as issue (issue.side + issue.message)}
                  <p class="issue">
                    <FractionWords text={issue.message} />
                    {#if issue.suggestion && issue.side !== 'both'}
                      {@const fix = issue.suggestion}
                      {@const where = issue.side}
                      Try <button type="button" class="suggestion" onclick={() => setSide(i, where, fix)}><FractionWords text={fix} /></button>
                    {/if}
                  </p>
                {/each}
                  <p class="issue skip">Students skip this problem.</p>
                {/snippet}
                {@render place(i, shown, fixes)}
                <span class="sentence" role="group" aria-label={`Problem ${i + 1}`}>
                  <span>What is</span>
                  {@render side(i, row, 'a', 'Dividend', shown, '2')}
                  <span>÷</span>
                  {@render side(i, row, 'b', 'Divisor', shown, '3/4')}
                  <span>?</span>
                </span>
                <span class="answer">
                  {#if !issues.length}= <strong><FractionWords text={quotientAnswer(row)} /></strong>{/if}
                </span>
                <button
                  type="button"
                  class="remove"
                  aria-label={`Remove problem ${i + 1}`}
                  onclick={() => remove(i)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                </button>
              </li>
            {/each}
          {:else if ca}
            {#each ca.problems as row, i (row)}
              {@const issues = compareIssues(row)}
              {@const shown = typing === row ? [] : issues}
              <li class="row compare-row" class:faulty={shown.length > 0} class:dragged={drag?.index === i} style:translate={drag?.index === i ? `0 ${drag.y}px` : null}>
                {#snippet fixes()}
                {#each shown as issue, n (n)}
                  <p class="issue">
                    <FractionWords text={issue.message} />
                    {#if issue.suggestion && issue.number}
                      {@const fix = issue.suggestion}
                      {@const from = issue.number}
                      Try <button type="button" class="suggestion" onclick={() => setRowText(i, replaceNumber(row, from, fix).text)}><FractionWords text={fix.replace('-', '−')} /></button>
                    {/if}
                  </p>
                {/each}
                  <p class="issue skip">{parseCompareRow(row, ca.compare) ? 'Students skip that part.' : 'Students skip this problem.'}</p>
                {/snippet}
                {@render place(i, shown, fixes)}
                <MathBox
                  text={row.text}
                  label={`Problem ${i + 1}: numbers and comparisons, separated by commas`}
                  placeholder={IMPORT_EXAMPLES.comparing}
                  invalid={shown.length > 0}
                  onenter={() => showPlan(row)}
                  ontext={(text) => {
                    typing = row
                    setRowText(i, text)
                  }}
                  onleave={() => {
                    tidyProblem(i)
                    if (document.hasFocus()) showPlan(null)
                  }}
                  onlines={pasteLines}
                />
                <button
                  type="button"
                  class="remove"
                  aria-label={`Remove problem ${i + 1}`}
                  onclick={() => remove(i)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17" /></svg>
                </button>
                {#if planned === row}
                  {@const plan = rowPlan(row, ca.compare, typing === row)}
                  {#if plan}
                    <div class="plan" use:reveal transition:slide|global={{ duration: slideTime() }}>
                      {#if plan.plot}<p><FractionWords text={plan.plot} /></p>{/if}
                      {#if plan.compares.length}
                        <ol>
                          {#each plan.compares as compare, n (n)}<li><FractionWords text={compare} /></li>{/each}
                        </ol>
                      {/if}
                      {#each plan.left as left (left)}<p class="left"><FractionWords text={left} /></p>{/each}
                    </div>
                  {/if}
                {/if}
              </li>
            {/each}
          {/if}
          <!-- What Insert would add. -->
          {#each made as row, i (i)}{@render madeRow(row, activity.problems.length + i + 1)}{/each}
        </ol>
        {#if !made.length}
          <button type="button" class="quiet write" disabled={!room} onclick={add}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            Write your own
          </button>
        {/if}
        {/if}
        </div>
        <!-- No room beside the sheet: the panel opens under the problems, where it adds them. -->
        {#if narrow.current && panelOpen}
          <div class="make inside" transition:slide={{ duration: slideTime() }}>{@render randomization()}</div>
        {/if}
        <div class="sheet-foot">
          {#if activity.perStudent}
            <button type="button" class="btn-ghost" aria-expanded={panelOpen} bind:this={panelButton} onclick={() => (panelOpen ? closePanel() : openPanel())}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="3" /><circle cx="8" cy="17" r="3" /></svg>
              Randomization settings
            </button>
          {:else}
            <!--
              Add bulk turns into Insert, so the mouse can stay where it is.
              The second click of a double click on Add bulk neither inserts nor cancels.
            -->
            <button
              type="button"
              class="btn-primary"
              disabled={panelOpen ? !made.length : !room}
              bind:this={panelButton}
              onclick={(event) => {
                if (event.detail > 1) return
                if (panelOpen) insert()
                else openPanel()
              }}
            >
              {#if panelOpen}
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7" /></svg>
                Insert {made.length || addCount} problem{(made.length || addCount) === 1 ? '' : 's'}
              {:else}
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                Add bulk
              {/if}
            </button>
            {#if panelOpen}
              <!-- Other problems from the same settings. -->
              <button type="button" class="btn-ghost dice" disabled={!made.length} onclick={preview}>
                {@render dice()}
                Randomize
              </button>
              <button type="button" class="btn-ghost" onclick={(event) => event.detail > 1 || closePanel()}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                Cancel
              </button>
            {:else}
              <button type="button" class="btn-ghost" disabled={!room} aria-haspopup="dialog" onclick={() => (showImport = true)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"
                  ><path d="M12 13v8M8 17l4-4 4 4M4 14.9A7 7 0 1 1 15.7 8h1.8a4.5 4.5 0 0 1 2.5 8.2" /></svg
                >
                Import
              </button>
            {/if}
            <p role="status">{importNote || (panelOpen ? '' : `or paste problems, one per line, like ${IMPORT_EXAMPLES[activity.kind]}`)}</p>
          {/if}
        </div>
      </section>
    </div>

    <!-- How students work the problems, whatever the problems are. -->
    {#if showSettings}
      <Modal title="Activity settings" closeLabel="Close settings" onclose={() => (showSettings = false)}>
        <div class="settings">
          <div class="group">
            {@render switchRow(
              'perStudent',
              'Randomize per student',
              'Different problems for each.',
              activity.perStudent,
              setPerStudent,
            )}
            <div class="count-row">
              <label class="setting-name" for="setting-count">Problems per student</label>
              {@render countBox('setting-count')}
            </div>
          </div>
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
                <input type="radio" name="mode" value="interactive" bind:group={activity.mode} onchange={() => save()} />
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M9 11V5.5a1.5 1.5 0 0 1 3 0V11m0-1.5a1.5 1.5 0 0 1 3 0V11m0-.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.6a6 6 0 0 1-4.9-2.6L4.3 15.3a1.6 1.6 0 0 1 2.5-2L9 15.5"
                  />
                </svg>
                Interactive
              </label>
              <label class="mode" class:on={activity.mode === 'watch'}>
                <input type="radio" name="mode" value="watch" bind:group={activity.mode} onchange={() => save()} />
                <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" /><path d="M10 8.5v7l6-3.5z" class="fill" /></svg>
                Watch
              </label>
            </div>
          </fieldset>
        </div>
        <div class="dialog-actions">
          <button type="button" class="btn-primary" onclick={() => (showSettings = false)}>Done</button>
        </div>
      </Modal>
    {/if}

    {#if showQr && link}
      <QrDialog {link} title={displayTitle(activity)} onclose={() => (showQr = false)} />
    {/if}

    {#if showImport}
      <ImportDialog
        kind={activity.kind}
        compare={comparing}
        onimport={importText}
        onclose={() => (showImport = false)}
      />
    {/if}

    {#if askRemoveAll}
      <Modal title="Remove every problem?" closeLabel="Keep my problems" onclose={() => (askRemoveAll = false)}>
        <p>This takes all {activity.problems.length} problems out of the set. You can undo it until you leave this page.</p>
        <div class="dialog-actions">
          <button type="button" class="btn-ghost" onclick={() => (askRemoveAll = false)}>Keep my problems</button>
          <button type="button" class="btn-primary" onclick={removeAll}>Remove them</button>
        </div>
      </Modal>
    {/if}
    {#if showGuide && ca}<CompareGuide activity={ca} first={firstTime} onclose={() => (showGuide = false)} />{/if}
  </Page>
{/if}

{#snippet side(index: number, row: ProductRow, name: keyof ProductRow, label: string, issues: { side: string }[], example = '2/3')}
  <MathBox
    number
    text={row[name]}
    label={`Problem ${index + 1}: ${label}`}
    placeholder={example}
    invalid={issues.some((issue) => issue.side === name || issue.side === 'both')}
    ontext={(text) => {
      typing = row
      setSide(index, name, text)
    }}
    onlines={pasteLines}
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
    oninput={(event) => {
      typing = problem
      setField(index, name, event.currentTarget.value)
    }}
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

  /* Across the top, staying put as the page scrolls. */
  .topbar {
    position: sticky;
    top: 0;
    z-index: 10;
    display: flex;
    align-items: center;
    gap: 12px;
    box-sizing: border-box;
    min-height: 64px;
    padding: 10px 24px;
    border-bottom: 1px solid #2b2b3a1f;
    background: #fffdf9;
  }

  .back {
    flex: none;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 10px 8px 4px;
    border-radius: 10px;
    color: var(--go);
    font: 600 15px/1 var(--font);
    text-decoration: none;
  }

  .back:hover {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .back svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .title {
    flex: 1 1 200px;
    min-width: 0;
    box-sizing: border-box;
    padding: 6px 10px;
    border: 1px solid transparent;
    border-radius: 10px;
    background: transparent;
    color: var(--ink);
    font: 700 20px/1.2 var(--font);
    text-overflow: ellipsis;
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

  .actions {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .actions .btn-ghost {
    padding-inline: 12px;
  }


  /*
    The summary and the sheet, in the middle of the window together. The panel covers the
    summary, and where that isn't enough room the sheet's left side moves in: its right side
    stays put.
  */
  .work {
    /* The summary is 268px without the space before it, and the sheet 780px at most. */
    --side: max(28px, (100vw - 1048px) / 2);
    --left: calc(268px + var(--side));
    --drawer: clamp(364px, var(--left) - 28px, 440px);
    display: grid;
    grid-template-columns: var(--left) minmax(0, 1fr) var(--side);
    align-items: start;
    transition: grid-template-columns 0.25s ease-out;
  }

  .work.open {
    grid-template-columns: max(var(--left), var(--drawer) + 28px) minmax(0, 1fr) var(--side);
  }

  .work > * {
    grid-row: 1;
  }

  .problems {
    grid-column: 2;
  }

  .summary {
    display: grid;
    gap: 16px;
    grid-column: 1;
    justify-self: end;
    justify-items: start;
    box-sizing: border-box;
    width: 296px;
    max-height: calc(100dvh - 64px - 60px);
    padding: 44px 20px 12px 28px;
    overflow-y: auto;
    transition:
      opacity 0.2s,
      visibility 0.2s;
  }

  /* Out of sight behind the panel, which can be narrower than the space it's in. */
  .open .summary {
    opacity: 0;
    visibility: hidden;
  }

  .summary h2 {
    margin: 0;
    font: 800 17px/1.3 var(--font);
  }

  /* Clear of the bar when Help scrolls to them. */
  .summary-part,
  .sheet-scroll,
  .sheet-foot {
    scroll-margin-top: 120px;
  }

  .summary-part {
    display: grid;
    gap: 12px;
    width: 100%;
  }

  .summary-part + .summary-part {
    padding-top: 16px;
    border-top: 1px solid #2b2b3a1f;
  }

  .summary-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  /* No box around it until it's pointed at; its words line up with the edge of the summary. */
  .edit {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-right: -9px;
    padding: 7px 9px;
    border: none;
    border-radius: 8px;
    background: none;
    color: var(--ink-soft);
    font: 600 13px/1 var(--font);
    cursor: pointer;
  }

  .edit:hover {
    background: #2b2b3a12;
    color: var(--ink);
  }

  .edit svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .facts {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .fact {
    margin: 0;
    display: grid;
    grid-template-columns: 20px minmax(0, 1fr);
    gap: 10px;
    font: 500 14px/1.4 var(--font-text);
  }

  .fact svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: var(--ink-soft);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .make,
  .settings {
    display: grid;
    gap: 18px;
    align-content: start;
  }

  /* As tall as the window under the bar. */
  .drawer {
    position: fixed;
    top: 64px;
    bottom: 0;
    left: 0;
    z-index: 1;
    display: flex;
    background: #fffdf9;
    visibility: hidden;
    transform: translateX(-100%);
    transition:
      transform 0.25s ease-out,
      visibility 0.25s;
  }

  .open .drawer {
    visibility: visible;
    transform: none;
  }

  .make {
    flex: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    width: var(--drawer);
    padding: 0 32px;
    border-right: 1px solid #2b2b3a1f;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .make.inside {
    width: auto;
    margin-bottom: 16px;
    padding: 0 16px 14px;
    border: none;
    scroll-margin-top: 110px;
    overflow: visible;
    border-radius: 10px;
    background: var(--bg);
  }

  @media (prefers-reduced-motion: reduce) {
    .work,
    .summary,
    .drawer {
      transition: none;
    }
  }

  /* Over the problems, always in view. */
  .sheet-head {
    display: flex;
    align-items: center;
    gap: 12px;
    box-sizing: border-box;
    min-height: 68px;
    margin: 0 -28px;
    padding: 14px 28px;
    border-bottom: 1px solid #2b2b3a1f;
  }

  .count {
    color: var(--ink-soft);
    font: 500 15px/1.2 var(--font-text);
  }

  .sheet-head .btn-ghost {
    margin-left: auto;
  }

  /* On a phone the title and count stay on a line each, and Clear is only its name. */
  @media (max-width: 600px) {
    .sheet-head {
      flex-wrap: wrap;
      gap: 6px 10px;
    }

    .sheet-head > * {
      white-space: nowrap;
    }

    .sheet-head .btn-ghost svg {
      display: none;
    }
  }

  /* Under them: the ways to add several at once. */
  .sheet-foot {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0 -28px;
    padding: 14px 28px;
    border-top: 1px solid #2b2b3a1f;
  }

  .sheet-foot p {
    flex: 1;
    margin: 0 0 0 4px;
    color: var(--ink-soft);
    font: 500 15px/1.35 var(--font-text);
  }

  .quiet {
    padding: 10px 8px;
    border: none;
    border-radius: 8px;
    background: none;
    color: var(--ink-soft);
    font: 600 15px/1 var(--font);
  }

  .quiet:hover:not(:disabled) {
    color: var(--ink);
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .quiet:disabled {
    opacity: 0.45;
  }

  /* At the end of the problems, where the new one goes. */
  .write {
    display: inline-flex;
    align-items: center;
    align-self: flex-start;
    gap: 7px;
    margin: -6px 0 0 4px;
  }

  .write svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.2;
    stroke-linecap: round;
  }

  .dice svg {
    width: 19px;
    height: 19px;
    margin-block: -2px;
    stroke-width: 2;
  }

  .dice path {
    stroke-width: 3;
  }

  /* A note or a button, always in view under the panel's settings. */
  .make-foot {
    position: sticky;
    bottom: 0;
    z-index: 1;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: flex-end;
    gap: 10px;
    margin: auto -16px 0;
    padding: 14px 16px 18px;
    border-top: 2px solid #2b2b3a0f;
    background: #fffdf9;
  }

  .make-foot .help,
  .make-foot :global(.note) {
    flex: 1;
  }

  /* Clear of the help button, in the window's corner. */
  .drawer .make-foot .help {
    margin-left: 32px;
  }

  .inside .make-foot {
    position: static;
    margin-inline: -8px;
    padding: 12px 8px 0;
    background: none;
  }

  /* How many to add: the panel's biggest control. */
  /* Room under the number types. */
  .forms + .main {
    margin-top: 12px;
  }

  .add-many {
    display: grid;
    gap: 10px;
    margin-top: 10px;
  }

  .add-many label {
    font: 700 16px/1.25 var(--font);
  }

  .stepper {
    display: grid;
    grid-template-columns: 60px minmax(0, 1fr) 60px;
    gap: 10px;
  }

  .stepper button,
  .stepper input {
    box-sizing: border-box;
    width: 100%;
    height: 60px;
    border: 2px solid #2b2b3a26;
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
  }

  .stepper input {
    text-align: center;
    font: 700 28px/1 var(--font);
    -moz-appearance: textfield;
    appearance: textfield;
  }

  .stepper input::-webkit-inner-spin-button,
  .stepper input::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .stepper input:focus {
    outline: none;
    border-color: var(--go);
  }

  .stepper button {
    display: grid;
    place-items: center;
    padding: 0;
    color: var(--go);
    touch-action: manipulation;
  }

  .stepper button:hover:not(:disabled) {
    border-color: var(--go);
    background: #eff6fe;
  }

  .stepper button:disabled {
    color: var(--ink-soft);
    opacity: 0.45;
  }

  .stepper svg,
  .advanced-open svg {
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .advanced {
    padding-bottom: 18px;
  }

  /* The last setting scrolls clear of the help button, in the window's corner. */
  .drawer .advanced:last-child {
    padding-bottom: 72px;
  }

  .advanced-open {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: 12px 0;
    border: none;
    background: none;
    color: var(--ink);
    font: 700 16px/1.25 var(--font);
    text-align: left;
  }

  .advanced-open:hover {
    color: var(--go);
  }

  .advanced-open svg {
    width: 20px;
    height: 20px;
  }

  .advanced-open[aria-expanded='true'] svg {
    transform: rotate(180deg);
  }

  .advanced .group {
    padding-top: 10px;
  }

  /* Which number types to compare with which. */
  .pairings {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: none;
  }

  .pairing {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 8px 12px 8px 10px;
    border: 2px solid #2b2b3a1f;
    border-radius: 10px;
    background: #fff;
    font: 600 14px/1.2 var(--font);
    cursor: pointer;
  }

  .pairing.on {
    border-color: var(--go);
  }

  .pairing input {
    margin: 0;
  }

  .count-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  /* Stays put as the settings under it scroll. Its line goes a little past them on each side. */
  .make-head {
    --past: 16px;
    position: sticky;
    top: 0;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    box-sizing: border-box;
    min-height: 74px;
    margin: 0 calc(-1 * var(--past)) 4px;
    padding: 20px calc(var(--past) - 10px) 14px var(--past);
    border-bottom: 2px solid #2b2b3a0f;
    background: #fffdf9;
  }

  .inside .make-head {
    --past: 8px;
    position: static;
    min-height: 62px;
    padding: 10px 0 12px var(--past);
    background: none;
  }

  .close {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: none;
    color: var(--ink-soft);
  }

  .close:hover {
    background: #2b2b3a0f;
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

  /* As tall as the window leaves it. The problems scroll over its foot. */
  .problems {
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: max(320px, 100dvh - 64px - 56px);
    margin: 28px 0;
    padding: 0 28px;
    overflow: hidden;
    box-shadow: 0 16px 44px #2b2b3a0f;
  }

  .problems > :global(*) {
    flex: none;
  }

  /* Out to the sheet's edges, for the scrollbar and for focus rings. */
  .problems > .sheet-scroll {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 18px;
    margin: 0 -28px;
    padding: 28px;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .sheet-scroll > :global(*) {
    flex: none;
  }

  /* While each student gets their own, the problems are only an example. */
  .example {
    margin: 0;
    padding: 10px 16px;
    border-radius: 10px;
    background: #eff6fe;
    font: 500 14px/1.4 var(--font-text);
  }

  /* No problems yet: everything between the header and the foot opens Add problems. */
  .problems > .sheet-scroll:has(.empty) {
    gap: 0;
    padding: 0;
  }

  .empty {
    flex: 1;
    display: grid;
    align-content: center;
    justify-items: center;
    gap: 6px;
    width: 100%;
    padding: 40px 24px 72px;
    border: none;
    border-radius: 0;
    background: none;
    color: var(--ink-soft);
    font: 500 15px/1.4 var(--font-text);
    text-align: center;
    cursor: pointer;
  }

  /* Over the empty area, which is a button all the way across. */
  .problems > .sheet-scroll:has(.empty) {
    position: relative;
  }

  .empty ~ .write {
    position: absolute;
    bottom: 20px;
    left: 50%;
    margin: 0;
    transform: translateX(-50%);
  }

  .empty .plus {
    display: grid;
    place-items: center;
    width: 60px;
    height: 60px;
    margin-bottom: 12px;
    border-radius: 50%;
    background: #e6f0fd;
    color: var(--go);
  }

  .empty:hover {
    background: #eff6fe;
  }

  .empty:focus-visible {
    outline-offset: -4px;
  }

  .empty:hover .plus {
    background: var(--go);
    color: #fff;
  }

  .empty svg {
    width: 28px;
    height: 28px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
  }

  .empty strong {
    color: var(--ink);
    font: 700 20px/1.2 var(--font);
  }

  /* Made from the settings, not in the set. */
  .row.made {
    background: #eff6fe;
    box-shadow: inset 0 0 0 1.5px #1f7ae055;
  }

  /* What a student might get, with Randomize per student on. */
  .examples .row.made {
    background: #2b2b3a08;
    box-shadow: none;
  }

  .num.fixed {
    box-sizing: border-box;
    display: inline-grid;
    place-items: center;
    border-color: transparent;
  }

  .list.fixed {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    border-color: transparent;
  }

  /* The count's box, with its own small arrows inside it on the right. */
  .count {
    position: relative;
    display: block;
  }

  .count .box {
    box-sizing: border-box;
    width: 84px;
    padding: 0 20px;
    background: #fff;
  }

  .arrow {
    position: absolute;
    top: 3px;
    right: 3px;
    display: grid;
    place-items: center;
    width: 22px;
    height: calc(50% - 3px);
    padding: 0;
    border: none;
    border-radius: 4px 9px 4px 4px;
    background: none;
    color: var(--ink-soft);
    visibility: hidden;
  }

  .arrow.down {
    top: 50%;
    border-radius: 4px 4px 9px 4px;
  }

  .arrow.down svg {
    transform: rotate(180deg);
  }

  .count:focus-within .arrow {
    visibility: visible;
  }

  .arrow:hover {
    background: #eff6fe;
    color: var(--go);
  }

  .arrow svg {
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .settings {
    color: var(--ink);
  }

  /* A shorter bar as the window narrows: shorter names first, then icons for the buttons. */
  @media (width <= 760px) {
    .topbar .label {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  }

  /* No room for three columns: the summary, the sheet and its panel go one under another, and the page scrolls. */
  @media (max-width: 1180px) {
    .work,
    .work.open {
      grid-template-columns: minmax(0, 1fr);
      transition: none;
    }

    .work > * {
      grid-row: auto;
      grid-column: 1;
    }

    .open .summary {
      opacity: 1;
      visibility: visible;
    }

    .summary {
      justify-self: stretch;
      width: auto;
      max-height: none;
      padding: 24px 20px 0;
    }

    .facts {
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 12px 24px;
      width: 100%;
    }

    .problems {
      height: auto;
      margin: 20px 20px 88px;
    }
  }

  @media (max-width: 600px) {
    .topbar {
      flex-wrap: wrap;
      gap: 6px 12px;
      padding: 8px 16px;
    }

    .title {
      order: 1;
      flex-basis: 100%;
    }

    .actions {
      margin-left: auto;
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

  @media (min-width: 1261px) {
    #panel-title {
      font-size: 21px;
    }
  }

  .group {
    display: grid;
    gap: 14px;
    margin: 0;
    padding: 0 0 18px;
    border: none;
    border-bottom: 2px solid #2b2b3a0f;
  }

  .group.last,
  .settings > .group:last-child {
    padding-bottom: 0;
    border-bottom: none;
  }

  /* Room between the randomization settings. */
  .drawer .group {
    gap: 20px;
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
    font: 600 15px/1.25 var(--font);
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
    width: 54px;
    height: 38px;
    border: 2px solid #2b2b3a26;
    border-radius: 12px;
    background: #fff;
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
    grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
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
    font: 600 12px/1.2 var(--font);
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
    gap: 6px;
    padding: 8px 4px;
    font: 600 14.5px/1.2 var(--font);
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

  .rows {
    display: grid;
    gap: 10px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .row {
    --lead: 52px;
    display: grid;
    grid-template-columns: var(--lead) minmax(0, 1fr) auto 36px;
    align-items: center;
    gap: 6px 12px;
    padding: 10px 12px;
    border-radius: 10px;
    background: var(--bg);
  }

  .row.dragged {
    position: relative;
    z-index: 1;
    box-shadow: 0 8px 24px #2b2b3a33;
  }

  .lead {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: -6px;
  }

  .grip {
    display: grid;
    flex: none;
    place-items: center;
    width: 24px;
    height: 38px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: none;
    color: var(--ink-soft);
    cursor: grab;
    touch-action: none;
  }

  span.grip {
    visibility: hidden;
  }

  .grip:hover:not(:disabled) {
    background: #2b2b3a12;
    color: var(--ink);
  }

  .grip:disabled {
    opacity: 0.3;
    cursor: default;
  }

  .dragged .grip {
    cursor: grabbing;
  }

  .grip svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 3;
    stroke-linecap: round;
  }

  /* An example isn't the teacher's to put in order. */
  .examples .grip {
    display: none;
  }

  .examples .row {
    --lead: 26px;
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

  .num {
    width: 64px;
    height: 56px;
    border: 2px solid #2b2b3a1f;
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
    text-align: center;
    font: 600 17px/1 var(--font);
    -moz-appearance: textfield;
    appearance: textfield;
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

  .remove svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
  }

  .issue {
    margin: 0;
    color: var(--ink);
    font: 400 14px/1.5 var(--font-text);
  }

  .issue + .issue {
    margin-top: 6px;
  }

  .skip {
    color: var(--ink-soft);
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

  /* Comparing numbers: one line of numbers and comparisons per problem. */
  .list {
    width: 100%;
    min-width: 0;
    min-height: 50px;
    padding: 4px 14px;
    border: 2px solid #2b2b3a1f;
    border-radius: 12px;
    background: #fff;
    color: var(--ink);
    font: 600 17px/1 var(--font);
  }

  .compare-row {
    grid-template-columns: var(--lead) minmax(0, 1fr) 36px;
    row-gap: 0;
  }

  /* What students do with the problem being typed, under it. */
  .plan {
    grid-column: 2;
    padding: 6px 14px 2px;
    color: var(--ink-soft);
    font: 400 14px/1.45 var(--font-text);
  }

  .plan p,
  .plan ol {
    margin: 0;
  }

  .plan ol {
    padding-left: 19px;
  }

  .plan .left {
    color: #b3261e;
  }

  .forms {
    margin: 0;
    padding: 0;
    border: none;
    display: grid;
    gap: 8px;
  }

  .drawer .forms {
    gap: 14px;
  }

  .drawer .form-head {
    padding: 12px 16px;
  }

  .drawer .form-settings {
    padding: 14px 16px;
  }

  @media (max-width: 1260px) {
    .drawer .make {
      padding-inline: 24px;
    }

    .drawer .make-foot {
      margin-inline: -12px;
      padding-inline: 12px;
    }

    .drawer .make-head {
      --past: 12px;
    }

    .drawer .form-head,
    .drawer .form-settings {
      padding-inline: 12px;
    }
  }

  h4 {
    margin: 0;
  }

  /* One number type: its checkbox and name, and, while it's on, its own settings below. */
  .form-type {
    border: 2px solid #2b2b3a1f;
    border-radius: 12px;
    background: #fff;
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

  /* The name turns the type on or off; the arrow opens its settings. */
  .form-top {
    display: flex;
  }

  .form-top h4 {
    flex: 1;
  }

  .form-open {
    display: grid;
    place-items: center;
    width: 54px;
    padding: 0;
    border: none;
    border-left: 1px solid #2b2b3a1f;
    border-radius: 0 10px 10px 0;
    background: none;
    color: var(--ink-soft);
    cursor: pointer;
  }

  /* Its settings are under it, so only its top corner is the card's. */
  .form-open[aria-expanded='true'] {
    border-radius: 0 10px 0 0;
  }

  .form-open:hover {
    background: #2b2b3a0a;
    color: var(--ink);
  }

  .form-open svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: rotate 0.18s;
  }

  .form-open[aria-expanded='true'] svg {
    rotate: -90deg;
  }

  @media (prefers-reduced-motion: reduce) {
    .form-open svg {
      transition: none;
    }
  }

  .form-settings {
    padding: 12px;
    border-top: 1px solid #2b2b3a1f;
  }

  /* Room for the ⓘ on a phone. */
  .inside .form-settings .box {
    width: 46px;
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
    width: fit-content;
    min-width: 84px;
    padding: 0 12px;
  }

  /* On a narrow sheet, a product's long answer ("85/36 = 2 13/36") goes under it. */
  @container (max-width: 640px) {
    .product-row {
      grid-template-columns: var(--lead) minmax(0, 1fr) 36px;
    }

    .product-row .answer {
      grid-column: 2;
      grid-row: 2;
    }
  }

  /* Narrower still, the other long answers do too, and the hint goes under its buttons. */
  @container (max-width: 500px) {
    .sheet-foot {
      flex-wrap: wrap;
    }

    .sheet-foot p {
      flex-basis: 100%;
      margin: 0;
    }

    .sheet-foot p:empty {
      display: none;
    }

    .sentence {
      font-size: 16px;
      gap: 6px;
    }

    .compare-row,
    .row:has(.math-box, .factor):not(.compare-row) {
      grid-template-columns: var(--lead) minmax(0, 1fr) 36px;
    }

    .row:has(.math-box, .factor):not(.compare-row) .answer {
      grid-column: 2;
      grid-row: 2;
    }

    /* Keeps its room without an answer, so nothing moves when there is one. */
    .row .answer:empty::before {
      content: '\00a0';
    }
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 2px;
    margin-left: -4px;
  }

  .swatch {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border: 2px solid transparent;
    border-radius: 50%;
    cursor: pointer;
  }

  .swatch .chip {
    width: 22px;
    height: 22px;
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
    .problems {
      padding: 0 14px;
    }

    .problems > .sheet-scroll,
    .sheet-head,
    .sheet-foot {
      margin-inline: -14px;
      padding: 14px;
    }

    .topbar {
      padding-inline: 10px;
    }

    .row {
      --lead: 24px;
      grid-template-columns: var(--lead) minmax(0, 1fr) auto 32px;
      padding: 10px;
    }

    .n {
      display: none;
    }

    /* A warning goes under the handle, in the room it has. */
    .lead {
      flex-direction: column;
    }

    .faulty .grip {
      height: 22px;
    }

    .sentence {
      font-size: 16px;
      gap: 6px;
    }

    .compare-row,
    .row:has(.math-box, .factor):not(.compare-row) {
      grid-template-columns: var(--lead) minmax(0, 1fr) 32px;
    }

    .row:has(.math-box, .factor):not(.compare-row) .answer {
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
