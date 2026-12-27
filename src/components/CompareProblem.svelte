<script lang="ts">
  import { untrack } from 'svelte'
  import { fly, scale } from 'svelte/transition'
  // One Comparing numbers problem: each number in turn is built on bars over one shared
  // number line, shaded from 0 with a dot hopping along, cut again into hundredths and
  // thousandths if it's a decimal that needs them, and named; then the numbers are
  // compared two at a time with <, = or >, and the answer shows them all on the line.
  // The student page shows one of these for each problem.
  import Confetti from './Confetti.svelte'
  import CompareIsland from './CompareIsland.svelte'
  import NumberLine, { type Focus, type Plotted } from './NumberLine.svelte'
  import {
    barCount,
    barsWrong,
    comparisonText,
    cutFor,
    digits,
    startBuild,
    formatNumber,
    lineRange,
    MAX_DENOMINATOR,
    reach,
    readName,
    sameWritten,
    shadeRight,
    signFor,
    stripCount,
    stripsToShade,
    subCutRight,
    subShadeRight,
    subSpan,
    subWord,
    valueOf,
    typeName,
    type Build,
    type NameField,
    type Comparing,
    type Num,
    type Sign,
  } from '../lib/compare'
  import {
    compareHint,
    compareQuestion,
    decimalPart,
    placeQuestion,
    placeValue,
    shadedBeat,
    showPrompt,
    showQuestion,
    type Segment,
    compareStepsFor,
    playCompareStep,
    stepKey,
    type CompareStep,
  } from '../lib/compareSteps'
  import { isMuted, play, rightChime, rulerTicks, setMuted, stepDown, stepUp, unlockAudio } from '../lib/sound'

  type Props = {
    problem: Comparing
    /** The bars' shade. */
    colour: string
    /** Strip labels: the faint fraction in each strip. */
    labels?: boolean
    /** Watch mode: no taps; each press plays the next step by itself. */
    watch: boolean
    /** This problem's place in the set, from 0, and how many there are. */
    index: number
    total: number
    /** The activity's title, shown with "Problem 2 of 5" on the question. */
    title?: string
    /** Next! on the answer: on to the next problem, or the end screen after the last. */
    onNext: () => void
  }

  const props: Props = $props()
  // A problem's props don't change: the student page makes a new one for each problem.
  const { problem, colour, labels = false, watch, index, total, title = '', onNext } = untrack(() => props)
  const STEPS = compareStepsFor(problem)
  const NUMS = problem.numbers
  const LINE = lineRange(NUMS)
  /** Wholes can go left of 0 only when some number in the problem is negative. */
  const NEGATIVES = NUMS.some((x) => x.negative)
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
  const range = (n: number) => Array.from({ length: n }, (_, i) => i)
  const clone = (b: Build): Build => ({ bars: [...b.bars], other: [...(b.other ?? [])], shade: b.shade, subs: b.subs.map((s) => ({ ...s })) })
  const EMPTY_BOXES = { whole: '', numerator: '', denominator: '', single: '' }

  let at = $state(0)
  const step = $derived(STEPS[at])
  /** The number this step works on, or null for the comparisons and the answer. */
  const n = $derived('n' in step ? step.n : null)
  const num = $derived(n === null ? null : NUMS[n])
  const sign = $derived(num?.negative ? -1 : 1)

  /** The number being built, as the student has it. */
  let build = $state<Build>(startBuild())
  /** The build as each step began, for Back. */
  const starts: Build[] = [startBuild()]
  /** Name: what's typed in the boxes. */
  let boxes = $state({ ...EMPTY_BOXES })
  /** Compare: the numbers tapped so far, and the sign picked. */
  let picked = $state<number[]>([])
  let chosen = $state<Sign | null>(null)
  /** A decimal's place shaded right: "0.9 shaded!" in the prompt, for a beat before the next place. */
  let beat = $state<string | null>(null)
  /** Place: true once the right spot is tapped, and the dot hops there. */
  let placed = $state(false)

  let attempts = $state(0)
  let wobble = $state(false)
  let busy = $state(false)
  let autoplaying = $state(false)
  let muted = $state(isMuted())
  let showAnswer = $state(false)
  let confetti: Confetti | undefined = $state()

  const hint = $derived(compareHint(problem, step, attempts, { build }))

  // ——— what's on the line ———
  /** Named numbers keep their dot and label: every one before this number, all of them once comparing. */
  const plotted: Plotted[] = $derived(
    NUMS.slice(0, n ?? NUMS.length).map((x, i) => ({ n: i, value: valueOf(x), text: formatNumber(x) })),
  )

  const building = $derived(n !== null && step.kind !== 'question')
  const current = $derived(building && num ? { n: n!, negative: num.negative, build } : null)

  /**
   * Every place the dot can stop at Place, in order: from 0 one strip at a time, then on
   * through each finer level of a decimal; it hops along them once the right spot is tapped.
   */
  const placeStops = $derived.by(() => {
    const stops = range(build.shade + 1).map((k) => sign * reach({ bars: build.bars, shade: k, subs: [] }))
    build.subs.forEach((sub, level) => {
      for (let k = 1; k <= sub.shade; k++) {
        const subs = build.subs.slice(0, level + 1).map((s, i) => (i === level ? { ...s, shade: k } : s))
        stops.push(sign * reach({ ...build, subs }))
      }
    })
    return stops
  })

  /** Where the dot is: hopping along at Place, under the number at Name. */
  const dot = $derived.by((): { stops: number[]; at: number } => {
    if (!building) return { stops: [0], at: 0 }
    if (step.kind === 'place') return { stops: placeStops, at: placed ? placeStops.length - 1 : 0 }
    if (step.kind === 'shade') {
      const stops = range(stripCount(build.bars) + 1).map((k) => sign * reach({ bars: build.bars, shade: k, subs: [] }))
      return { stops, at: build.shade }
    }
    if (step.kind === 'subShade') {
      const level = step.level
      const sub = build.subs[level]
      const stops = range((sub?.denominator ?? 1) + 1).map(
        (k) => sign * reach({ ...build, subs: build.subs.map((s, i) => (i === level ? { ...s, shade: k } : s)) }),
      )
      return { stops, at: sub?.shade ?? 0 }
    }
    return { stops: [sign * reach(build)], at: 0 }
  })

  const focus: Focus = $derived.by(() => {
    if (step.kind === 'bars') return { kind: 'wholes' }
    if (step.kind === 'shade') return { kind: 'last', minWhole: 26 * Math.max(...build.bars) }
    if (step.kind === 'subCut' || step.kind === 'subShade') {
      const span = subSpan(build, step.level)
      if (span) return { kind: 'span', from: span.from, size: span.size }
    }
    if (step.kind === 'place') {
      // As close in as the last shading was, so the tick to tap is there to see.
      const last = build.subs.length - 1
      const span = last >= 0 ? subSpan(build, last) : null
      if (span) return { kind: 'span', from: span.from, size: span.size }
      return { kind: 'last', minWhole: 26 * Math.max(...build.bars) }
    }
    return { kind: 'line' }
  })

  // ——— words ———
  function promptFor(s: CompareStep): string {
    const x = 'n' in s ? NUMS[s.n] : null
    const written = x ? formatNumber(x) : ''
    switch (s.kind) {
      case 'question':
        // The first number's question is the island itself, full screen.
        return s.n === 0 ? '' : showQuestion(x!)
      case 'bars':
      case 'shade':
      case 'subCut':
      case 'subShade':
        return showQuestion(x!)
      case 'place':
        return placeQuestion(x!)
      case 'name':
        return 'What number is at the dot?'
      case 'compare':
        return compareQuestion(problem, s.c)
      case 'answer':
        return ''
    }
  }

  /** The big prompt in pieces: a decimal's digit being built is lit. */
  const promptSegments = $derived.by((): Segment[] => {
    if (beat) return [{ text: beat }]
    if (num && ['bars', 'shade', 'subCut', 'subShade'].includes(step.kind)) return showPrompt(num, step, build)
    return [{ text: promptFor(step) }]
  })
  const promptText = $derived(promptSegments.map((seg) => seg.text).join(''))

  const instruction = $derived.by(() => {
    if (watch) return ''
    switch (step.kind) {
      case 'bars':
        return `Tap + to add wholes${NEGATIVES ? ' on either side of 0' : ''}, then use ‹\u00a0› to cut the last one into strips.`
      case 'shade':
        if (num?.form !== 'decimal') return 'Tap a strip to shade from 0 up to it.'
        if (!num.whole && !digits(num)[0]) return 'There are no tenths to shade: leave them all white and press Shade!'
        return 'Tap a strip to shade from 0 up to it.'
      case 'subCut':
        return `Use ‹ › to cut the next ${step.level === 0 ? 'tenth' : 'hundredth'} into ${subWord(step.level)}.`
      case 'subShade':
        return num && !digits(num)[step.level + 1]
          ? `There are no ${subWord(step.level)} to shade: leave them all white and press Shade!`
          : `Tap a strip to shade the ${subWord(step.level)} up to it.`
      case 'place':
        return 'Tap the line where the shading stops.'
      case 'name':
        return num?.form === 'decimal' || num?.form === 'whole'
          ? 'Type it the way the question writes it.'
          : 'Type it the way the question writes it, top and bottom.'
      case 'compare':
        return picked.length < 2 ? 'Tap both numbers on the line.' : 'Pick <, = or >.'
      default:
        return ''
    }
  })

  // ——— the island: the whole problem ———
  const islandWords = problem.pairs.length ? 'Place and compare these numbers' : 'Place these numbers'
  const islandPart = $derived.by(() => {
    if (n === null || !num) return null
    const part = decimalPart(num, step, build)
    return part === null ? null : { n, part }
  })
  const islandLit = $derived(
    step.kind === 'compare' ? [...problem.pairs[step.c]] : n !== null && !(step.kind === 'question' && n === 0) ? [n] : [],
  )
  /** Placed: named already (every one, once comparing). */
  const islandDone = $derived(range(n ?? NUMS.length))
  const islandMode = $derived(step.kind === 'question' && n === 0 ? 'full' : step.kind === 'answer' ? 'answer' : 'pinned')

  // ——— third hints point the way ———
  const need = $derived(num ? barCount(num) : 0)
  /** The side of 0 whose + to press, when that's what's next. */
  const pulseAdd = $derived(
    hint?.pulse && step.kind === 'bars' && !build.other?.length && build.bars.length < need ? sign : null,
  )
  /** The side of 0 whose outermost whole should go. */
  const pulseRemove = $derived.by(() => {
    if (!hint?.pulse || step.kind !== 'bars') return null
    return build.other?.length ? -sign : build.bars.length > need ? sign : null
  })

  const cutPulse = $derived.by(() => {
    const out = new Map<number, 'down' | 'up'>()
    if (!hint?.pulse || step.kind !== 'bars' || !num || build.other?.length || build.bars.length !== need) return out
    const cut = cutFor(num)
    build.bars.forEach((d, b) => {
      const last = b === need - 1 && num.numerator > 0
      const ok = last ? d === cut : d === 1 || (num.form !== 'whole' && d === cut)
      if (!ok) out.set(b, last ? (d < cut ? 'up' : 'down') : 'down')
    })
    return out
  })

  const pulseStrip = $derived.by(() => {
    if (!hint?.pulse || !num) return null
    if (step.kind === 'shade') {
      const goal = stripsToShade(num, build.bars)
      if (build.shade === goal) return null
      return { sub: false, strip: build.shade < goal ? goal - 1 : goal }
    }
    if (step.kind === 'subShade') {
      const goal = digits(num)[step.level + 1]
      const now = build.subs[step.level]?.shade ?? 0
      if (now === goal) return null
      return { sub: true, strip: now < goal ? goal - 1 : goal }
    }
    return null
  })

  const subPulse = $derived.by(() => {
    if (!hint?.pulse || step.kind !== 'subCut') return null
    const d = build.subs[step.level]?.denominator ?? 1
    return d === 10 ? null : d < 10 ? 'up' : 'down'
  })

  const pair = $derived(step.kind === 'compare' ? problem.pairs[step.c] : null)
  /** The right sign for the numbers in the order the student tapped them (the question's order until then). */
  const order = $derived(picked.length === 2 ? picked : pair)
  const rightSign = $derived(order ? signFor(NUMS[order[0]], NUMS[order[1]]) : null)
  const pulseSign = $derived(!!hint?.pulse && step.kind === 'compare' ? rightSign : null)
  const pulseLabels = $derived(
    new Set(hint?.pulse && pair ? pair.filter((i) => !picked.includes(i)) : []),
  )

  function wait(ms: number) {
    return new Promise<void>((resolve) => setTimeout(resolve, ms))
  }

  /** Sets up a step as it begins, and keeps how it began for Back. */
  function enter(i: number) {
    const s = STEPS[i]
    if (s.kind === 'question' || s.kind === 'bars') build = startBuild(NUMS[s.n])
    if (s.kind === 'subCut') build = { ...build, subs: [...build.subs.slice(0, s.level), { denominator: 1, shade: 0 }] }
    boxes = { ...EMPTY_BOXES }
    picked = []
    chosen = null
    placed = false
    beat = null
    starts[i] = clone(build)
  }

  async function advance(delay = 0, sound: 'whoosh' | 'intro' = 'whoosh') {
    busy = true
    const run = epoch
    await wait(delay)
    if (run !== epoch) return
    attempts = 0
    hintShown = false
    at = Math.min(at + 1, STEPS.length - 1)
    enter(at)
    autoplaying = false
    pushStep(at)
    play(sound, { volume: sound === 'intro' ? 0.8 : 0.35 })
    busy = false
    if (step.kind === 'answer') celebrate()
  }

  // ——— Browser history ———
  // Each step gets its own history entry, so Back returns to the step before. Forward
  // is ignored, because a later step can't be rebuilt from the address alone.
  let epoch = 0

  function urlFor(i: number) {
    const url = new URL(location.href)
    if (i === 0) url.searchParams.delete('step')
    else url.searchParams.set('step', stepKey(STEPS[i]))
    return url
  }

  function pushStep(i: number) {
    history.pushState({ step: stepKey(STEPS[i]), p: index }, '', urlFor(i))
  }

  // A refresh always starts from the first question.
  history.replaceState({ step: stepKey(STEPS[0]), p: index }, '', urlFor(0))

  let leaving = false

  function onHistory(event: PopStateEvent) {
    if ((event.state?.p ?? 0) !== index) return
    const back = Math.max(0, STEPS.findIndex((s) => stepKey(s) === event.state?.step))
    if (leaving && back === 0) {
      leaving = false
      return onNext()
    }
    if (back > at) history.back()
    else if (back !== at) goBackTo(back)
  }

  /** Puts everything back as it was when step `back` began. */
  function goBackTo(back: number) {
    epoch += 1
    busy = false
    autoplaying = false
    attempts = 0
    hintShown = false
    showAnswer = false
    confetti?.clear()
    at = back
    build = clone(starts[back] ?? startBuild())
    boxes = { ...EMPTY_BOXES }
    picked = []
    chosen = null
    placed = false
    beat = null
    play('whoosh', { volume: 0.35 })
  }

  // ——— Hints ———
  const HINT_SECONDS = 4
  let hintShown = $state(false)
  let hintTimer = 0

  function miss() {
    attempts += 1
    play('wrong')
    hintShown = true
    clearTimeout(hintTimer)
    hintTimer = setTimeout(() => (hintShown = false), HINT_SECONDS * 1000)
    shake()
  }

  function shake() {
    if (reduceMotion) return
    wobble = false
    requestAnimationFrame(() => (wobble = true))
    setTimeout(() => (wobble = false), 520)
  }

  function refuse() {
    play('limit', { volume: 0.4 })
    shake()
  }

  // ——— Bars ———
  /** The most wholes on either side of 0: the same both ways, so it doesn't say which side is right. */
  const ROOM = Math.max(3, LINE.to, -LINE.from)
  /** The side of 0 last added to or taken from, for the − key. */
  let lastSide = 1

  /** The wholes on one side of 0 (1 right, −1 left), and the build with them changed. */
  const wholesOn = (side: number) => (side === sign ? build.bars : (build.other ?? []))
  const withWholes = (side: number, wholes: number[]): Build =>
    side === sign ? { ...build, bars: wholes } : { ...build, other: wholes }

  function start() {
    unlockAudio()
    advance(0, at === 0 ? 'intro' : 'whoosh')
  }

  function addWhole(side: number = sign) {
    if (busy || step.kind !== 'bars') return
    const wholes = wholesOn(side)
    if (wholes.length >= ROOM) return play('limit')
    lastSide = side
    build = withWholes(side, [...wholes, 1])
    stepUp(wholes.length)
  }

  /** Takes a whole away, the outermost unless told which; the ones past it close up toward 0. */
  function removeWhole(side: number = sign, bar = wholesOn(side).length - 1) {
    if (busy || step.kind !== 'bars') return
    const wholes = wholesOn(side)
    if (!wholes.length) return play('limit')
    lastSide = side
    build = withWholes(side, wholes.filter((_, i) => i !== bar))
    stepDown(wholes.length - 1)
  }

  function cut(side: number, bar: number, delta: number) {
    if (busy || step.kind !== 'bars') return
    const wholes = wholesOn(side)
    const next = wholes[bar] + delta
    if (next < 1 || next > MAX_DENOMINATOR) return play('limit')
    build = withWholes(side, wholes.map((d, i) => (i === bar ? next : d)))
    if (delta > 0) stepUp(next - 1)
    else stepDown(next - 1)
  }

  function checkBars() {
    if (!num || barsWrong(num, build.bars, build.other)) return miss()
    rulerTicks(build.bars.reduce((sum, d) => sum + d, 0) - 1)
    advance(600)
  }

  // ——— Shade, and the hundredths and thousandths ———
  /** A tap on strip `k` shades from 0 up to it; a tap on a shaded one unshades back to it. */
  const tapped = (k: number, now: number, how: 'tap' | 'drag', on: boolean) =>
    how === 'tap' ? (k < now ? k : k + 1) : on ? Math.max(now, k + 1) : Math.min(now, k)

  /** Pops for each strip gained, as the dot hops; clicks down for each lost. */
  function shadeSound(before: number, after: number) {
    if (after > before) play('pop', { rate: Math.min(1.8, 0.9 + after * 0.05) })
    else if (after < before) stepDown(0)
  }

  function onStrip(k: number, how: 'tap' | 'drag' = 'tap', on = true) {
    if (busy || step.kind !== 'shade') return
    const next = tapped(k, build.shade, how, on)
    if (next === build.shade) return
    shadeSound(build.shade, next)
    build = { ...build, shade: next }
  }

  function checkShade() {
    if (!num || !shadeRight(num, build)) return miss()
    rightChime()
    placeShaded()
  }

  /** On to the next step; for a decimal, after a beat saying which place is done ("0.9 shaded!"). */
  function placeShaded() {
    beat = num ? shadedBeat(num, step) : null
    advance(beat ? 1400 : 700)
  }

  function subCut(delta: number) {
    if (busy || step.kind !== 'subCut') return
    const level = step.level
    const next = (build.subs[level]?.denominator ?? 1) + delta
    if (next < 1 || next > MAX_DENOMINATOR) return play('limit')
    build = { ...build, subs: build.subs.map((s, i) => (i === level ? { denominator: next, shade: 0 } : s)) }
    if (delta > 0) stepUp(next - 1)
    else stepDown(next - 1)
  }

  function checkSubCut() {
    if (step.kind !== 'subCut' || !subCutRight(build, step.level)) return miss()
    rulerTicks((build.subs[step.level]?.denominator ?? 1) - 1)
    advance(600)
  }

  function onSubStrip(k: number, how: 'tap' | 'drag' = 'tap', on = true) {
    if (busy || step.kind !== 'subShade') return
    const level = step.level
    const now = build.subs[level].shade
    const next = tapped(k, now, how, on)
    if (next === now) return
    shadeSound(now, next)
    build = { ...build, subs: build.subs.map((s, i) => (i === level ? { ...s, shade: next } : s)) }
  }

  function checkSubShade() {
    if (step.kind !== 'subShade' || !num || !subShadeRight(num, build, step.level)) return miss()
    rightChime()
    placeShaded()
  }

  // ——— Place ———
  /** A tap on the line: the right spot makes the dot hop there from 0, then on to Name. */
  async function onPlace(value: number) {
    if (busy || placed || step.kind !== 'place' || !num) return
    if (Math.abs(value - placeValue(num, build)) > 1e-9) return miss()
    placed = true
    busy = true
    play('pop')
    const run = epoch
    const hops = placeStops.length - 1
    await wait(reduceMotion ? 200 : Math.min(2600, hops * Math.max(90, 220 - hops * 12)) + 250)
    if (run !== epoch) return
    rightChime()
    busy = false
    advance(500)
  }

  /** Place's third hint: the tick right under the end of the shading. */
  const pulseTick = $derived(!!hint?.pulse && step.kind === 'place' && num ? placeValue(num, build) : null)

  // ——— Name ———
  function checkName() {
    if (!num) return
    const typed = readName(num.form, boxes)
    if (!typed || !sameWritten(typed, num)) return miss()
    rightChime()
    advance(900)
  }

  /** Focuses the first box as the Name step begins. */
  function focusOnStart(node: HTMLInputElement, on: boolean) {
    if (on) setTimeout(() => node.focus({ preventScroll: true }), 950)
  }

  function onBoxKey(event: KeyboardEvent) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    confirm()
  }

  /** Puts the cursor at the end of another of the Name's boxes. */
  function focusBox(from: HTMLElement, field: NameField) {
    const box = from.closest('.name-boxes')?.querySelector<HTMLInputElement>(`[data-field="${field}"]`)
    if (!box || box === from) return
    box.focus({ preventScroll: true })
    requestAnimationFrame(() => box.setSelectionRange(box.value.length, box.value.length))
  }

  /** Typing or pasting into a fraction's boxes: digits only, and "/" or a space carries on to the next box. */
  function onFieldInput(event: Event & { currentTarget: HTMLInputElement }, field: NameField) {
    if (!num) return
    const input = event.currentTarget
    const { set, focus } = typeName(num.form, field, input.value)
    boxes = { ...boxes, ...set }
    // The box may not change at all (a letter typed): put back what it holds.
    input.value = boxes[field]
    focusBox(input, focus)
  }

  /** "/" moves on to the bottom box, a space or "/" from the whole box to the top one; Backspace in an empty box goes back. */
  function onFieldKey(event: KeyboardEvent & { currentTarget: HTMLInputElement }, field: NameField) {
    const input = event.currentTarget
    const slash = event.key === '/' || event.key === '÷'
    if (field === 'numerator' && slash) {
      event.preventDefault()
      focusBox(input, 'denominator')
    } else if (field === 'whole' && (slash || event.key === ' ')) {
      event.preventDefault()
      focusBox(input, 'numerator')
    } else if (event.key === 'Backspace' && input.value === '' && field !== 'whole') {
      const back: NameField = field === 'denominator' ? 'numerator' : 'whole'
      if (field === 'denominator' || num?.form === 'mixed') {
        event.preventDefault()
        focusBox(input, back)
      }
    } else onBoxKey(event)
  }

  // ——— Compare ———
  function pickLabel(i: number) {
    if (busy || !pair) return
    if (picked.includes(i)) {
      picked = picked.filter((x) => x !== i)
      // The order changes, so the sign is picked again.
      chosen = null
      play('click', { volume: 0.5 })
      return
    }
    if (!pair.includes(i)) return refuse()
    picked = [...picked, i]
    play('pop', { rate: 1 + picked.length * 0.15 })
  }

  function pickSign(s: Sign) {
    if (busy || picked.length < 2) return
    chosen = s
    play('click')
  }

  function checkCompare() {
    if (picked.length < 2 || !chosen) return refuse()
    if (chosen !== rightSign) return miss()
    rightChime()
    advance(900)
  }

  // ——— Answer ———
  async function celebrate() {
    const run = epoch
    await wait(500)
    if (run !== epoch) return
    play('success')
    play('cheer', { volume: 0.7 })
    confetti?.burst({ few: reduceMotion })
    showAnswer = true
  }

  function next() {
    play('click')
    if (at > 0) {
      leaving = true
      history.go(-at)
    } else onNext()
  }

  // ——— Controls ———
  /** The step's own action, as a student's press of its button would run it. */
  function act() {
    if (step.kind === 'question') start()
    else if (step.kind === 'bars') checkBars()
    else if (step.kind === 'shade') checkShade()
    else if (step.kind === 'subCut') checkSubCut()
    else if (step.kind === 'subShade') checkSubShade()
    else if (step.kind === 'name') checkName()
    else if (step.kind === 'compare') checkCompare()
  }

  function confirm() {
    if (busy || autoplaying) return
    if (watch) return watchStep()
    if (step.kind === 'answer') next()
    else act()
  }

  // ——— Watch mode ———
  function watchStep() {
    const run = epoch
    if (step.kind !== 'question' && step.kind !== 'answer') autoplaying = true
    if (step.kind === 'question') unlockAudio()
    void playCompareStep(step, problem, {
      build: () => build,
      addWhole: () => addWhole(),
      removeWhole: () => removeWhole(),
      removeOther: () => removeWhole(-sign),
      cut: (bar, delta) => cut(sign, bar, delta),
      tapStrip: (k) => onStrip(k),
      subCut,
      tapSub: (k) => onSubStrip(k),
      tapPlace: (v) => void onPlace(v),
      setName: (b) => (boxes = { ...b }),
      pickLabel,
      pickSign,
      confirm: act,
      start,
      next,
      wait,
      current: () => run === epoch,
    })
  }

  function onKey(event: KeyboardEvent) {
    if (busy || autoplaying || (event.repeat && event.key === 'Enter')) return
    if ((event.target as Element).closest?.('input')) return
    const more = ['+', '=', 'ArrowRight', 'ArrowUp'].includes(event.key)
    const less = ['-', '_', 'ArrowLeft', 'ArrowDown'].includes(event.key)
    if (more || less) {
      event.preventDefault()
      if (watch) return
      if (step.kind === 'bars') {
        // ← and → add on their own side of 0; − takes back the last whole.
        if (event.key === 'ArrowLeft') NEGATIVES ? addWhole(-1) : play('limit')
        else if (more) addWhole(1)
        else removeWhole(wholesOn(lastSide).length ? lastSide : -lastSide)
      }
      else if (step.kind === 'shade') onStrip(more ? build.shade : build.shade - 1)
      else if (step.kind === 'subCut') subCut(more ? 1 : -1)
      else if (step.kind === 'subShade') onSubStrip(more ? build.subs[step.level].shade : build.subs[step.level].shade - 1)
    } else if (event.key === 'Enter' || event.key === ' ') {
      if ((event.target as Element).closest?.('button, a, input, select, [role="button"]')) return
      event.preventDefault()
      confirm()
    }
  }

  function toggleMute() {
    muted = !muted
    setMuted(muted)
    if (!muted) play('click')
  }

  const LABELS: Record<CompareStep['kind'], string> = {
    question: 'Start!',
    bars: 'Check!',
    shade: 'Shade!',
    subCut: 'Check!',
    subShade: 'Shade!',
    place: 'Place!',
    name: 'Done!',
    compare: 'Check!',
    answer: 'Next!',
  }
  const goLabel = $derived(step.kind === 'question' && at > 0 ? 'Go!' : LABELS[step.kind])
  const goHidden = $derived(
    (step.kind === 'answer' && !showAnswer) ||
      (watch ? autoplaying : step.kind === 'place' || (step.kind === 'compare' && (picked.length < 2 || !chosen))),
  )

  /** The progress dots: one for each number, then one for each comparison. */
  const marks = $derived([...NUMS.map((_, i) => `n${i}`), ...problem.pairs.map((_, c) => `c${c}`)])
  const markAt = $derived(step.kind === 'compare' ? NUMS.length + step.c : step.kind === 'answer' ? marks.length : n!)

  const nameWidth = $derived(num?.form === 'mixed' ? 150 : num?.form === 'fraction' ? 84 : 130)
  const shownSign = (s: Sign) => (s === '<' ? '<' : s === '>' ? '>' : '=')
</script>

<svelte:window onkeydown={onKey} onpopstate={onHistory} />

{#snippet nameBox()}
  {#if num}
    {@const pulse = !!hint?.pulse}
    <div class="name-boxes" class:pulse>
      {#if num.form === 'fraction' || num.form === 'mixed'}
        {#if num.form === 'mixed'}
          <input
            class="box whole"
            value={boxes.whole}
            inputmode="text"
            autocomplete="off"
            readonly={watch}
            aria-label="Wholes"
            data-field="whole"
            use:focusOnStart={!watch}
            oninput={(e) => onFieldInput(e, 'whole')}
            onkeydown={(e) => onFieldKey(e, 'whole')}
          />
        {/if}
        <span class="stack">
          {#if num.form === 'fraction'}
            <input
              class="box"
              value={boxes.numerator}
              inputmode="text"
              autocomplete="off"
              readonly={watch}
              aria-label="Top number"
              data-field="numerator"
              use:focusOnStart={!watch}
              oninput={(e) => onFieldInput(e, 'numerator')}
              onkeydown={(e) => onFieldKey(e, 'numerator')}
            />
          {:else}
            <input
              class="box"
              value={boxes.numerator}
              inputmode="numeric"
              autocomplete="off"
              readonly={watch}
              aria-label="Top number"
              data-field="numerator"
              oninput={(e) => onFieldInput(e, 'numerator')}
              onkeydown={(e) => onFieldKey(e, 'numerator')}
            />
          {/if}
          <span class="rule"></span>
          <input
            class="box"
            value={boxes.denominator}
            inputmode="numeric"
            autocomplete="off"
            readonly={watch}
            aria-label="Bottom number"
            data-field="denominator"
            oninput={(e) => onFieldInput(e, 'denominator')}
            onkeydown={(e) => onFieldKey(e, 'denominator')}
          />
        </span>
      {:else}
        <input
          class="box single"
          value={boxes.single}
          inputmode="text"
          autocomplete="off"
          readonly={watch}
          aria-label="The number"
          use:focusOnStart={!watch}
          oninput={(e) => (boxes = { ...boxes, single: e.currentTarget.value })}
          onkeydown={onBoxKey}
        />
      {/if}
    </div>
  {/if}
{/snippet}

<main class="app" class:started={at > 0}>
  <CompareIsland words={islandWords} numbers={NUMS} mode={islandMode} lit={islandLit} done={islandDone} part={islandPart} />
  <Confetti bind:this={confetti} />

  <button class="mute" onclick={toggleMute} aria-label={muted ? 'Turn sound on' : 'Turn sound off'}>
    {#if muted}
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16 9l5 6M21 9l-5 6" class="line" /></svg>
    {:else}
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" class="line" /></svg>
    {/if}
  </button>

  <a class="settings" href="/" aria-label="Teacher home: make your own activity">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  </a>

  {#if at === 0 && (total > 1 || title)}
    <header class="set-label">
      {#if title}<p class="title">{title}</p>{/if}
      {#if total > 1}<p class="count">Problem {index + 1} of {total}</p>{/if}
    </header>
  {/if}

  {#if at > 0}
    <div class="where" class:gone={step.kind === 'answer'}>
      {#if total > 1}
        <p class="progress">Problem {index + 1} of {total}</p>
      {/if}
      <ol class="dots" aria-label="Numbers and comparisons">
        {#each marks as m, i (m)}
          <li class:done={markAt > i} class:current={markAt === i} class:compare={m.startsWith('c')}></li>
        {/each}
      </ol>
    </div>

    <section class="prompt" aria-live="polite">
      {#key `${at}:${beat ?? ''}`}
        <h2 class:blank={!promptText} class:beat={!!beat} in:fly={{ y: 24, duration: 400, delay: beat ? 0 : 150 }} aria-label={promptText || undefined}>
          {#if promptText}<span>{#each promptSegments as seg, k (k)}<span class:digit-lit={seg.lit}>{seg.text}</span>{/each}</span>{:else}&nbsp;{/if}
        </h2>
      {/key}
    </section>

    <section class="stage" class:asking={islandMode === 'full'} in:scale={{ start: 0.6, duration: 500, delay: 200 }}>
      <div class="fit">
        <div class="shake" class:wobble>
          <NumberLine
            from={LINE.from}
            to={LINE.to}
            {colour}
            {labels}
            {plotted}
            {current}
            onCut={step.kind === 'bars' && !watch && !busy ? cut : step.kind === 'bars' ? () => {} : undefined}
            {cutPulse}
            adding={step.kind === 'bars'}
            bothSides={NEGATIVES}
            onAdd={step.kind === 'bars' && !watch && !busy ? addWhole : undefined}
            onRemove={step.kind === 'bars' && !watch && !busy ? removeWhole : undefined}
            {pulseAdd}
            {pulseRemove}
            onStrip={step.kind === 'shade' && !watch && !busy ? onStrip : undefined}
            sub={step.kind === 'subCut' || step.kind === 'subShade' ? { level: step.level, cutting: step.kind === 'subCut' } : null}
            onSubCut={step.kind === 'subCut' && !watch && !busy ? subCut : step.kind === 'subCut' ? () => {} : undefined}
            {subPulse}
            onSubStrip={step.kind === 'subShade' && !watch && !busy ? onSubStrip : undefined}
            {pulseStrip}
            stops={dot.stops}
            dotAt={dot.at}
            {focus}
            building={['bars', 'shade', 'subCut', 'subShade'].includes(step.kind)}
            onPlace={step.kind === 'place' && !watch && !busy ? onPlace : undefined}
            {pulseTick}
            onLabel={step.kind === 'compare' && !watch && !busy ? pickLabel : undefined}
            picked={new Set(step.kind === 'compare' ? picked : [])}
            {pulseLabels}
            nameBox={step.kind === 'name' ? nameBox : undefined}
            {nameWidth}
          />
        </div>
      </div>
    </section>
  {/if}

  <footer class="control">
    {#if step.kind === 'answer'}
      <div class="summary" class:shown={showAnswer}>
        {#if problem.pairs.length}
          {#each problem.pairs as [i, j] (`${i}-${j}`)}
            <p><strong>{comparisonText(NUMS[i], NUMS[j])}</strong></p>
          {/each}
        {:else}
          <p><strong>{NUMS.length === 1 ? `${formatNumber(NUMS[0])} is on the line.` : 'Every number is on the line.'}</strong></p>
        {/if}
      </div>
    {/if}

    <div class="hint-spot" aria-live="polite">
      {#if hint && hintShown}
        {#key attempts}
          <p class="hint" in:fly={{ y: 16, duration: 280 }} out:fly={{ y: 16, duration: 320 }}>{hint.text}</p>
        {/key}
      {/if}
    </div>
    {#if at > 0}
      <p class="instruction">{instruction || ' '}</p>
    {/if}
    {#if step.kind === 'bars'}
      {@const count = build.bars.length + (build.other?.length ?? 0)}
      <div class="picked" aria-live="polite">
        {#key count}<span class="number">{count}</span>{/key}
        <span class="label">{count === 1 ? 'whole' : 'wholes'}</span>
      </div>
    {:else if step.kind === 'subShade'}
      {@const k = build.subs[step.level]?.shade ?? 0}
      <div class="picked" aria-live="polite">
        {#key k}<span class="number">{k}</span>{/key}
        <span class="label">{subWord(step.level, k)} shaded</span>
      </div>
    {:else if step.kind === 'compare' && pair}
      <div class="slot compare">
        <div class="sentence" aria-live="polite">
          <!-- The numbers go in as they're tapped: the first on the left. -->
          <span class="slot-number" class:filled={picked.length > 0}>
            {#if picked.length > 0}{#key picked[0]}<span in:scale={{ start: 0.5, duration: 250 }}>{formatNumber(NUMS[picked[0]])}</span>{/key}{/if}
          </span>
          <span class="slot-sign" class:filled={!!chosen}>
            {#if chosen}<span in:scale={{ start: 0.5, duration: 200 }}>{shownSign(chosen)}</span>{/if}
          </span>
          <span class="slot-number" class:filled={picked.length > 1}>
            {#if picked.length > 1}{#key picked[1]}<span in:scale={{ start: 0.5, duration: 250 }}>{formatNumber(NUMS[picked[1]])}</span>{/key}{/if}
          </span>
        </div>
        <div class="signs" class:off={picked.length < 2}>
          {#each ['<', '=', '>'] as const as s (s)}
            <button
              type="button"
              class="sign"
              class:on={chosen === s}
              class:pulse={pulseSign === s}
              disabled={watch || picked.length < 2}
              aria-label={s === '<' ? 'is less than' : s === '>' ? 'is more than' : 'is equal to'}
              onclick={() => pickSign(s)}>{s}</button
            >
          {/each}
        </div>
      </div>
    {:else if at > 0}
      <div class="picked" aria-hidden="true"><span class="number">&nbsp;</span><span class="label">&nbsp;</span></div>
    {/if}
    <button
      class="go"
      class:big={step.kind === 'question' && at === 0}
      class:waiting={goHidden}
      onclick={confirm}
      disabled={busy || goHidden}
      aria-hidden={goHidden}>{goLabel}</button
    >
  </footer>
</main>

<style>
  .app {
    height: 100dvh;
    display: grid;
    grid-template-rows: 176px auto minmax(0, 1fr) auto;
    grid-template-columns: minmax(0, 1fr);
    overflow: hidden;
    position: relative;
  }

  .mute,
  .settings {
    position: fixed;
    top: 18px;
    right: 18px;
    z-index: 6;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    border: none;
    background: #fff;
    box-shadow: 0 4px 16px #2b2b3a1f;
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  .settings {
    right: 82px;
  }

  .mute svg {
    width: 26px;
    height: 26px;
    fill: var(--ink);
  }

  .mute .line {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.2;
    stroke-linecap: round;
  }

  .settings svg {
    width: 26px;
    height: 26px;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .settings:focus-visible {
    outline: 4px solid #ffd23f;
    outline-offset: 3px;
  }

  @media (max-width: 560px) {
    .settings {
      top: 80px;
      right: 18px;
    }
  }

  .set-label {
    position: fixed;
    left: 0;
    right: 0;
    top: 18%;
    z-index: 4;
    display: grid;
    justify-items: center;
    gap: 6px;
    padding: 0 16px;
    text-align: center;
    pointer-events: none;
  }

  .set-label p {
    margin: 0;
  }

  .set-label .title {
    font: 700 clamp(22px, 3vw, 32px) / 1.2 var(--font);
  }

  .set-label .count {
    padding: 4px 16px;
    border-radius: 999px;
    background: #fff;
    box-shadow: 0 4px 16px #2b2b3a14;
    color: var(--ink-soft);
    font: 700 clamp(16px, 1.8vw, 20px) / 1.3 var(--font);
  }

  .where {
    grid-row: 1;
    align-self: start;
    margin-top: 22px;
    justify-self: center;
    display: flex;
    align-items: center;
    gap: 14px;
    transition: opacity 0.4s;
  }

  .where.gone {
    opacity: 0;
  }

  @media (max-width: 560px) {
    .where {
      flex-direction: column;
      gap: 8px;
      margin-top: 18px;
    }
  }

  .progress {
    margin: 0;
    color: var(--ink-soft);
    font: 700 15px/1 var(--font);
  }

  .dots {
    display: flex;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .dots li {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #2b2b3a26;
    transition:
      background-color 0.3s,
      transform 0.3s;
  }

  .dots .done {
    background: var(--accent);
  }

  .dots .current {
    background: var(--ink);
    transform: scale(1.3);
  }

  .prompt {
    grid-row: 2;
    text-align: center;
    padding: 18px 16px 0;
  }

  .prompt h2 {
    margin: 0;
    font: 700 clamp(22px, 3.2vw, 38px) / 1.2 var(--font);
  }

  /* A decimal's digit being built, lit as in the island. */
  .prompt .digit-lit {
    padding: 0 0.08em;
    border-radius: 0.15em;
    background: #ffd23f;
  }

  .prompt h2.beat {
    color: var(--go);
  }

  .prompt h2.blank {
    visibility: hidden;
  }

  @media (max-width: 700px) {
    .prompt h2 {
      min-height: 2.4em;
      display: grid;
      align-items: center;
    }
  }

  .stage {
    position: relative;
    grid-row: 3;
    min-height: 0;
    display: grid;
    grid-template-rows: minmax(0, 1fr);
    padding: 12px 16px 44px;
  }

  .fit {
    position: relative;
    min-height: 0;
  }

  .shake {
    position: absolute;
    inset: 0;
  }

  .wobble {
    animation: wobble 0.5s ease-in-out;
  }

  @keyframes wobble {
    20% {
      transform: rotate(-1.5deg);
    }
    40% {
      transform: rotate(1.5deg);
    }
    60% {
      transform: rotate(-1deg);
    }
    80% {
      transform: rotate(0.5deg);
    }
  }

  .control {
    position: relative;
    grid-row: 4;
    display: grid;
    justify-items: center;
    gap: 14px;
    padding: 8px 16px 28px;
    z-index: 4;
  }

  .hint-spot {
    position: absolute;
    left: 0;
    right: 0;
    bottom: calc(100% + 4px);
    display: grid;
    justify-items: center;
    padding: 0 16px;
    pointer-events: none;
  }

  .hint-spot > * {
    grid-area: 1 / 1;
  }

  .hint {
    margin: 0;
    box-shadow: 0 6px 20px #2b2b3a26;
    text-align: center;
    padding: 8px 18px;
    border-radius: 999px;
    background: #ffd23f;
    font: 700 clamp(17px, 2vw, 22px) / 1.3 var(--font-text);
  }

  .summary {
    position: absolute;
    left: 0;
    right: 0;
    margin-inline: auto;
    bottom: 96px;
    z-index: 2;
    width: max-content;
    max-width: calc(100vw - 32px);
    display: grid;
    justify-items: center;
    gap: 2px;
    padding: 8px 24px 10px;
    border-radius: 20px;
    background: #fff;
    box-shadow: 0 6px 24px #2b2b3a1a;
    font: 400 clamp(15px, 1.7vw, 19px) / 1.35 var(--font-text);
    text-align: center;
    opacity: 0;
    transform: translateY(12px);
    transition:
      opacity 0.45s,
      transform 0.45s;
  }

  .summary.shown {
    opacity: 1;
    transform: none;
  }

  .summary p {
    margin: 0;
  }

  .summary strong {
    color: var(--accent);
    font: 700 clamp(17px, 2vw, 23px) / 1.3 var(--font);
  }

  .go {
    min-width: 200px;
    padding: 14px 36px;
    border: none;
    border-radius: 999px;
    background: var(--go);
    color: #fff;
    font: 700 30px/1 var(--font);
    box-shadow: 0 6px 0 #00000033;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      transform 0.25s cubic-bezier(0.34, 1.56, 0.64, 1),
      opacity 0.2s;
  }

  .go:active {
    transform: translateY(4px);
    box-shadow: 0 2px 0 #00000033;
  }

  .go:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .go.waiting {
    visibility: hidden;
    transform: scale(0.6);
  }

  .go.big {
    font-size: 40px;
    padding: 20px 56px;
  }

  @media (hover: hover) {
    .go.big:hover {
      animation: breathe 1.4s ease-in-out infinite;
    }
  }

  @keyframes breathe {
    50% {
      transform: scale(1.06);
    }
  }

  /* The same height at every step, every step’s controls included, so the stage above never resizes between steps. */
  .picked {
    display: grid;
    justify-items: center;
    line-height: 1;
    height: 100px;
    align-content: center;
  }

  .slot {
    height: 100px;
    display: grid;
    place-items: center;
  }

  @keyframes pill-pulse {
    50% {
      transform: scale(1.1);
      box-shadow: 0 0 0 6px #ffd23f;
    }
  }

  .picked .number {
    font: 700 56px/1 var(--font);
  }

  .picked .label {
    font: 600 18px/1.2 var(--font);
    color: var(--ink-soft);
  }

  .instruction {
    margin: 0;
    font: 400 clamp(16px, 1.8vw, 20px) / 1.3 var(--font-text);
    color: var(--ink-soft);
    text-align: center;
  }

  .app:not(.started) {
    grid-template-rows: 1fr auto;
  }

  .app:not(.started) .control {
    grid-row: 2;
    padding-bottom: 8vh;
  }

  @media (max-width: 520px) {
    .control {
      gap: 8px;
      padding-bottom: 18px;
    }

    /* Always two lines tall, so a shorter instruction doesn't move the wholes. */
    .instruction {
      min-height: 2.6em;
    }

    .slot.compare {
      --sentence-h: 38px;
      --sign-h: 40px;
      gap: 4px;
    }

    .picked,
    .slot {
      height: 84px;
    }

    .picked .number {
      font-size: 46px;
    }
  }

  /* Short screens, such as a Chromebook with its browser bars (about 650px tall): everything round the stage tightens so the bars keep most of the height. */
  @media (max-height: 720px) {
    .app {
      grid-template-rows: 112px auto minmax(0, 1fr) auto;
    }

    .where {
      margin-top: 14px;
    }

    .prompt {
      padding-top: 4px;
    }

    .prompt h2 {
      font-size: clamp(20px, 2.4vw, 30px);
    }

    .stage {
      padding: 8px 16px 10px;
    }

    .control {
      gap: 8px;
      padding: 4px 16px 14px;
    }

    .slot.compare {
      --sentence-h: 36px;
      --sign-h: 38px;
      gap: 4px;
    }

    .picked,
    .slot {
      height: 78px;
    }

    .picked .number {
      font-size: 44px;
    }
  }

  @media (max-height: 720px) and (max-width: 560px) {
    .app {
      grid-template-rows: 124px auto minmax(0, 1fr) auto;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .go.big,
    .wobble {
      animation: none;
    }
  }

  /* A new number's question: the line waits, faded, under the island. */
  .stage.asking {
    opacity: 0.25;
    transition: opacity 0.4s;
  }

  .stage {
    transition: opacity 0.4s;
  }

  .dots .compare {
    border-radius: 3px;
  }

  /* Name: the boxes under the dot, in the number's own form. */
  .name-boxes {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    border-radius: 14px;
    background: #fff;
    box-shadow: 0 4px 16px #2b2b3a26;
    animation: box-in 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
  }

  .name-boxes.pulse {
    animation: box-pulse 1s ease-in-out infinite;
  }

  @keyframes box-in {
    from {
      transform: scale(0.6);
      opacity: 0;
    }
  }

  @keyframes box-pulse {
    50% {
      box-shadow: 0 0 0 6px #ffd23f;
    }
  }

  .name-boxes .stack {
    display: grid;
    justify-items: center;
    gap: 3px;
  }

  .name-boxes .rule {
    width: 100%;
    height: 3px;
    border-radius: 2px;
    background: var(--ink);
  }

  .name-boxes .box {
    width: 2.4em;
    padding: 2px 4px;
    border: 2px solid #2b2b3a33;
    border-radius: 8px;
    background: #fff;
    color: var(--ink);
    font: 700 22px/1.1 var(--font);
    text-align: center;
  }

  .name-boxes .stack .box {
    font-size: 18px;
    width: 2.6em;
  }

  .name-boxes .box.single {
    width: 5em;
  }

  .name-boxes .box:focus {
    outline: none;
    border-color: var(--go);
  }

  /* Compare: the sentence the two numbers drop into, and the three signs. */
  /* The sentence, then <, = and > on their own row under it; the same height as every
     step's slot, so the stage (and the camera) doesn't move. */
  .slot.compare {
    display: grid;
    grid-template-rows: auto auto;
    justify-items: center;
    align-content: center;
    gap: 6px;
  }

  .sentence {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .slot-number,
  .slot-sign {
    display: grid;
    place-items: center;
    min-width: 72px;
    height: var(--sentence-h, 44px);
    padding: 0 10px;
    border: 3px dashed #2b2b3a40;
    border-radius: 14px;
    font: 700 28px/1 var(--font);
    color: var(--ink);
  }

  .slot-sign {
    min-width: 54px;
    color: var(--accent);
  }

  .slot-number.filled,
  .slot-sign.filled {
    border-style: solid;
    border-color: transparent;
    background: #fff;
    box-shadow: 0 3px 12px #2b2b3a1f;
  }

  .signs {
    display: flex;
    gap: 10px;
    transition: opacity 0.3s;
  }

  .signs.off {
    opacity: 0.35;
  }

  .sign {
    width: var(--sign-h, 48px);
    height: var(--sign-h, 48px);
    border: none;
    border-radius: 16px;
    background: var(--ink);
    color: #fff;
    font: 700 32px/1 var(--font);
    box-shadow: 0 4px 0 #00000033;
    cursor: pointer;
    touch-action: manipulation;
  }

  .sign:disabled {
    cursor: default;
  }

  .sign.on {
    background: var(--accent);
  }

  .sign:active:not(:disabled) {
    transform: translateY(3px);
    box-shadow: 0 1px 0 #00000033;
  }

  .sign.pulse {
    animation: pill-pulse 1s ease-in-out infinite;
  }

  @media (max-width: 520px) {
    .slot.compare {
      gap: 6px 12px;
    }

    .slot-number {
      min-width: 60px;
      height: 46px;
      font-size: 22px;
    }

    .slot-sign {
      min-width: 44px;
      height: 46px;
      font-size: 22px;
    }

    .sign {
      width: 46px;
      height: 46px;
      font-size: 26px;
    }

    .summary p {
      font-size: 15px;
    }
  }
</style>
