// Comparing numbers' steps, what each step's button checks, its hints, and Watch mode's
// way of playing each one with the same actions a student's taps would trigger.

import { ramp } from './autoplay'
import {
  barCount,
  compareNums,
  plainNumber,
  barsWrong,
  cutFor,
  digits,
  extraDecimalLevels,
  formatNumber,
  listNumbers,
  onBars,
  signFor,
  stripsToShade,
  stripWord,
  subWord,
  type Build,
  type Comparing,
  type Num,
  type Sign,
} from './compare'

/**
 * One step of a problem. Each number has its own Question, Bars, Shade, decimal cuts
 * and shades as it needs them, then Name (its dot was placed by the shading);
 * then a Compare step for each comparison, and the Answer.
 */
export type CompareStep =
  | { kind: 'question'; n: number }
  | { kind: 'bars'; n: number }
  | { kind: 'shade'; n: number }
  | { kind: 'subCut'; n: number; level: number }
  | { kind: 'subShade'; n: number; level: number }
  | { kind: 'name'; n: number }
  | { kind: 'compare'; c: number }
  | { kind: 'answer' }

export function compareStepsFor(p: Comparing): CompareStep[] {
  const out: CompareStep[] = []
  p.numbers.forEach((num, n) => {
    out.push({ kind: 'question', n }, { kind: 'bars', n }, { kind: 'shade', n })
    for (let level = 0; level < extraDecimalLevels(num); level++) {
      out.push({ kind: 'subCut', n, level }, { kind: 'subShade', n, level })
    }
    out.push({ kind: 'name', n })
  })
  p.comparisons.forEach((_, c) => out.push({ kind: 'compare', c }))
  out.push({ kind: 'answer' })
  return out
}

/** A step as it's kept in the address: "bars2", "subCut1.0", "compare1", "answer". */
export function stepKey(s: CompareStep): string {
  if (s.kind === 'answer') return 'answer'
  if (s.kind === 'compare') return `compare${s.c + 1}`
  if (s.kind === 'subCut' || s.kind === 'subShade') return `${s.kind}${s.n + 1}.${s.level}`
  return `${s.kind}${s.n + 1}`
}

/** "Build 2/3." while it's built on the wholes. */
export const showQuestion = (num: Num) => `Build ${formatNumber(num)}.`

// ——— a decimal, place by place ———
// A decimal is built one place at a time: its wholes, then tenths, then hundredths and
// thousandths. Each step names the number so far ("0.9", then "0.95") and lights up just
// the digit it builds, in the island and in the prompt.

/** The part of a decimal a step builds: its whole-number part, or a digit after the point (0 is tenths). */
export type DecimalPart = 'whole' | number

/** Text with some of it lit up: a prompt or a number, piece by piece. */
export type Segment = { text: string; lit?: boolean }

/** The part a step builds, for a decimal; null for any other number or step. */
export function decimalPart(num: Num, step: CompareStep, build: Build): DecimalPart | null {
  // 2.0 has no tenths to build, so it's built like 2.
  if (num.form !== 'decimal' || !num.numerator) return null
  if (step.kind === 'bars') return num.whole > 0 && build.bars.length < num.whole ? 'whole' : 0
  if (step.kind === 'shade') return 0
  if (step.kind === 'subCut' || step.kind === 'subShade') return step.level + 1
  return null
}

/** A decimal up to `places` places, as built so far: 0.9, then 0.95. */
export function runningDecimal(num: Num, places: number): string {
  return `${num.negative ? '−' : ''}${num.whole}.${digits(num).slice(0, places).join('')}`
}

/** A decimal's text (without its minus) in pieces, with one part lit. */
export function decimalSegments(text: string, part: DecimalPart): Segment[] {
  const dot = text.indexOf('.')
  const whole = dot < 0 ? text : text.slice(0, dot)
  const tail = dot < 0 ? '' : text.slice(dot + 1)
  if (part === 'whole') return [{ text: whole, lit: true }, ...(dot < 0 ? [] : [{ text: `.${tail}` }])]
  const out: Segment[] = [{ text: `${whole}.${tail.slice(0, part)}` }, { text: tail[part] ?? '', lit: true }]
  if (tail.length > part + 1) out.push({ text: tail.slice(part + 1) })
  return out
}

/** A number in a prompt, with the part being built lit when there is one. */
function numberSegments(text: string, part: DecimalPart | null): Segment[] {
  if (part === null) return [{ text }]
  const minus = text.startsWith('−') ? '−' : ''
  return [...(minus ? [{ text: minus }] : []), ...decimalSegments(text.slice(minus.length), part)]
}

/**
 * The big prompt while a number is built on the wholes, in pieces: "Build 1/2.", or for a
 * decimal, the place being built and the number so far, its new digit lit: "Build 2.35.
 * Start with 2 wholes.", "Cut into tenths to build 0.9.", "Shade 5 hundredths: 0.95."
 */
export function showPrompt(num: Num, step: CompareStep, build: Build): Segment[] {
  const written = formatNumber(num)
  const part = decimalPart(num, step, build)
  if (part === null) return [{ text: `Build ${written}.` }]
  const d = digits(num)
  if (part === 'whole') return [{ text: 'Build ' }, ...numberSegments(written, 'whole'), { text: `. Start with ${plural(num.whole, 'whole')}.` }]
  if (step.kind === 'bars') {
    const how =
      build.bars.length <= num.whole
        ? 'Add a whole and cut it into tenths'
        : num.whole
          ? 'Cut the last whole into tenths'
          : 'Cut into tenths'
    return [{ text: `${how} to build ` }, ...numberSegments(runningDecimal(num, 1), 0), { text: '.' }]
  }
  if (step.kind === 'shade') {
    const tenths = `${d[0]} ${stripWord(10, d[0])}`
    const what = num.whole ? `${plural(num.whole, 'whole')} and ${tenths}` : tenths
    return [{ text: `Shade ${what}: ` }, ...numberSegments(runningDecimal(num, 1), 0), { text: '.' }]
  }
  if (step.kind === 'subCut') return [{ text: `Cut this ${step.level === 0 ? 'tenth' : 'hundredth'} into ${subWord(step.level)}.` }]
  if (step.kind === 'subShade') {
    const k = d[step.level + 1]
    return [
      { text: `Shade ${k} ${subWord(step.level, k)}: ` },
      ...numberSegments(runningDecimal(num, step.level + 2), step.level + 1),
      { text: '.' },
    ]
  }
  return [{ text: `Build ${written}.` }]
}

/** After a decimal's place is shaded right: "0.9 shaded!" */
export function shadedBeat(num: Num, step: CompareStep): string | null {
  if (num.form !== 'decimal' || !num.numerator) return null
  if (step.kind === 'shade') return `${runningDecimal(num, 1)} shaded!`
  if (step.kind === 'subShade') return `${runningDecimal(num, step.level + 2)} shaded!`
  return null
}

/** "Compare 1/4 and 2/3!", "Compare 1/5, 0.2 and 1!" */
export const compareQuestion = (p: Comparing, c: number) =>
  `Compare ${listNumbers(p.comparisons[c].map((n) => p.numbers[n]))}!`

// ——— hints ———

export type CompareHint = { text: string; pulse: boolean }

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** What the hint needs to know about the screen. */
/** What's wrong with the number typed at Name, or null when there's nothing more to say than that it's wrong. */
function nameHint(num: Num, named: Num): [string, string] | null {
  const typed = formatNumber(named)
  if (named.denominator && compareNums(named, num) === 0) {
    const how = { fraction: 'a fraction', mixed: 'a mixed number', whole: 'a whole number', decimal: 'a decimal' }[num.form]
    return [
      `${typed} is at the dot too! Now write it the way the question does.`,
      named.form === num.form ? `Look at how the question writes it: not ${typed}.` : `The question writes it as ${how}.`,
    ]
  }
  if (named.negative !== num.negative) {
    return ['Is the dot left or right of 0?', num.negative ? 'It’s left of 0, so it starts with a minus sign.' : 'It’s right of 0, so it has no minus sign.']
  }
  if (named.form !== num.form || (num.form !== 'fraction' && num.form !== 'mixed')) return null
  const { whole, numerator, denominator } = num
  if (named.whole !== whole) return ['Look at the wholes. How many are shaded all the way?', `${plural(whole, 'whole')} shaded all the way → start with ${whole}.`]
  if (named.numerator === denominator && named.denominator === numerator) {
    return ['Which number goes on the bottom?', 'The bottom is how many strips a whole is cut into. The top is how many are shaded.']
  }
  if (named.denominator !== denominator) return ['Look at the bottom number. How many strips is a whole cut into?', `A whole is cut into ${stripWord(denominator)} → ${denominator} on the bottom.`]
  if (numerator > denominator && num.form === 'fraction') {
    return [
      `Look at the top number. Count ${denominator} for every whole that’s shaded all the way.`,
      `${numerator} ${stripWord(denominator, numerator)} shaded in all → ${numerator} on top.`,
    ]
  }
  return ['Look at the top number. How many strips are shaded?', `${plural(numerator, 'strip')} shaded → ${numerator} on top.`]
}

export type HintContext = { build?: Build; /** Compare: the first two numbers with the wrong sign between them, or that they aren't in order. */ missed?: [number, number] | 'order'; /** Name: the number typed, or null when it isn't one. */ named?: Num | null }

/**
 * Hints get more direct with each wrong try (attempt 1, 2, 3+), but never set the value.
 * The third pulses what to press.
 */
export function compareHint(p: Comparing, step: CompareStep, attempt: number, ctx: HintContext = {}): CompareHint | null {
  if (attempt < 1) return null
  const level = Math.min(attempt, 3)
  const say = (pair: [string, string]): CompareHint => ({ text: level === 1 ? pair[0] : pair[1], pulse: level >= 3 })
  if (step.kind === 'compare') {
    if (ctx.missed === 'order') {
      return say([
        'Put the numbers in order, smallest to greatest or greatest to smallest.',
        'Start with the number furthest left on the line, then go right.',
      ])
    }
    const [i, j] = ctx.missed ?? p.comparisons[step.c]
    const a = p.numbers[i]
    const b = p.numbers[j]
    const sign = signFor(a, b)
    if (sign === '=') {
      return say(['Which one is further right on the line?', `${formatNumber(a)} and ${formatNumber(b)} are at the same place on the line.`])
    }
    const [big, small] = sign === '>' ? [a, b] : [b, a]
    return say([
      'Which one is further right on the line?',
      `${formatNumber(big)} is further right than ${formatNumber(small)}, so it’s bigger.`,
    ])
  }
  if (step.kind === 'question' || step.kind === 'answer') return null
  const num = p.numbers[step.n]
  const written = formatNumber(num)
  const count = barCount(num)
  const cut = cutFor(num)
  const way = num.negative ? ' to the left of 0' : ''
  const { full, part: over } = onBars(num)
  const part = num.form === 'decimal' ? `0.${digits(num).join('')}` : `${over}/${num.denominator}`
  switch (step.kind) {
    case 'bars': {
      const wrong = ctx.build ? barsWrong(num, ctx.build.bars, ctx.build.other) : 'count'
      if (wrong === 'side') {
        return say([
          `Is ${written} more than 0 or less than 0?`,
          `${written} is ${num.negative ? 'less' : 'more'} than 0 → its wholes go to the ${num.negative ? 'left' : 'right'} of 0.`,
        ])
      }
      if (wrong === 'fraction') {
        return num.form === 'decimal'
          ? say([`${written} has tenths. What is the last whole cut into?`, `Cut the last whole into tenths.`])
          : say([`The last whole is the ${part}. What is it cut into?`, `${part} → cut the last whole into ${stripWord(cut)}.`])
      }
      if (wrong === 'wholes') {
        return num.numerator
          ? say([`Only the last whole needs cutting.`, `Leave the other wholes uncut, or cut them into ${stripWord(cut)} too.`])
          : say([`${written} is wholes only: no cuts.`, `Use ‹ to put every whole back to one piece.`])
      }
      return say([
        `How many wholes does ${written} need${way}?`,
        num.numerator
          ? full
            ? `${written} is ${plural(full, 'whole')} and one more for ${part} → ${plural(count, 'whole')}.`
            : `${written} is ${over === cut && num.form === 'fraction' ? '' : 'part of '}one whole → add 1 whole${way}.`
          : `${written} is ${plural(num.whole, 'whole')}.`,
      ])
    }
    case 'shade': {
      const strips = ctx.build ? stripsToShade(num, ctx.build.bars) : 0
      if (num.form === 'decimal' && num.numerator) {
        const tenths = digits(num)[0]
        return say([
          num.whole
            ? `${written} has ${plural(num.whole, 'whole')} and ${tenths} ${stripWord(10, tenths)}. Shade them from 0.`
            : `${written} has ${tenths} ${stripWord(10, tenths)}. ${tenths ? `Shade ${tenths} of them.` : 'Leave them all unshaded.'}`,
          `${written} → ${plural(num.whole, 'whole')} and ${tenths} ${stripWord(10, tenths)}.`,
        ])
      }
      return say([
        `Shade ${written} from 0${way}.`,
        num.numerator
          ? `${full ? `${plural(full, 'whole')}, then ` : ''}${over} ${stripWord(num.denominator, over)} → ${plural(strips, 'strip')} from 0.`
          : `Shade all ${plural(num.whole, 'whole')}.`,
      ])
    }
    case 'subCut': {
      const word = subWord(step.level)
      const bigger = step.level === 0 ? 'tenth' : 'hundredth'
      return say([`How many ${word} make one ${bigger}?`, `Cut this ${bigger} into 10 ${word}.`])
    }
    case 'subShade': {
      const d = digits(num)[step.level + 1]
      return say([
        `${written} has ${d} ${subWord(step.level, d)}. ${d ? `Shade ${d} of them.` : 'Leave them all unshaded.'}`,
        `The ${step.level === 0 ? 'second' : 'third'} digit after the point is ${d} → shade ${d} ${subWord(step.level, d)}.`,
      ])
    }
    case 'name':
      if (ctx.named) {
        const wrong = nameHint(num, ctx.named)
        if (wrong) return say(wrong)
      }
      return say([
        'What number did you build? Write it like the question does.',
        num.form === 'decimal'
          ? 'Write it as a decimal, with a point.'
          : num.form === 'whole'
            ? 'Write it as a whole number.'
            : num.form === 'mixed'
              ? 'Write the wholes, then the fraction.'
              : 'Write the top and bottom numbers of the fraction.',
      ])
  }
}

// ——— Watch mode ———

/** What Watch mode needs from the problem on screen. */
export type ComparePlayer = {
  build(): Build
  /** Bars: wholes more on the number's own side of 0. */
  addWhole(count: number): void
  removeWhole(): void
  /** Takes away the outermost whole on the wrong side of 0. */
  removeOther(): void
  cut(bar: number, delta: number): void
  /** Shade: a tap on strip `flat`, counted outward from 0. */
  tapStrip(flat: number): void
  subCut(delta: number): void
  /** Hundredths and thousandths shade: a tap on one of the sub's strips. */
  tapSub(strip: number): void
  /** Name: types the number. */
  setName(text: string): void
  /** Compare: a tap on a number's label. */
  pickLabel(n: number): void
  pickSign(sign: Sign): void
  confirm(): void
  start(): void
  next(): void
  wait(ms: number): Promise<void>
  /** False once the student has gone Back, so the rest of the step is dropped. */
  current(): boolean
}

/** Plays one step from wherever it stands to the step's own button. */
export async function playCompareStep(step: CompareStep, p: Comparing, player: ComparePlayer): Promise<void> {
  const done = async (ms: number) => {
    await player.wait(ms)
    if (player.current()) player.confirm()
  }
  switch (step.kind) {
    case 'question':
      return player.start()
    case 'bars': {
      const num = p.numbers[step.n]
      const want = barCount(num)
      await player.wait(300)
      while (player.build().other?.length) {
        if (!player.current()) return
        player.removeOther()
        await player.wait(480)
      }
      for (let n = 0; player.build().bars.length !== want; n += 1) {
        if (!player.current()) return
        if (player.build().bars.length < want) player.addWhole(want - player.build().bars.length >= 10 ? 10 : 1)
        else player.removeWhole()
        await player.wait(ramp(n, 480, 0.9, 220))
      }
      // Wholes go back uncut; the last is cut for the fraction part.
      for (let b = 0; b < want; b++) {
        const goal = b === want - 1 && num.numerator ? cutFor(num) : 1
        for (let n = 0; player.build().bars[b] !== goal; n += 1) {
          if (!player.current()) return
          player.cut(b, player.build().bars[b] < goal ? 1 : -1)
          await player.wait(ramp(n, 380, 0.88, 120))
        }
      }
      return done(350)
    }
    case 'shade': {
      const num = p.numbers[step.n]
      await player.wait(300)
      const goal = stripsToShade(num, player.build().bars)
      // One strip at a time, so the dot moves along with it; ten while there are many.
      for (let n = 0; player.build().shade !== goal; n += 1) {
        if (!player.current()) return
        const at = player.build().shade
        player.tapStrip(at < goal ? (goal - at > 20 ? at + 9 : at) : at - 1)
        await player.wait(ramp(n, 460, 0.88, 200))
      }
      return done(450)
    }
    case 'subCut': {
      // The camera zooms in first.
      await player.wait(900)
      for (let n = 0; (player.build().subs[step.level]?.denominator ?? 1) !== 10; n += 1) {
        if (!player.current()) return
        player.subCut((player.build().subs[step.level]?.denominator ?? 1) < 10 ? 1 : -1)
        await player.wait(ramp(n, 360, 0.88, 120))
      }
      return done(350)
    }
    case 'subShade': {
      const goal = digits(p.numbers[step.n])[step.level + 1]
      await player.wait(300)
      for (let n = 0; player.build().subs[step.level].shade !== goal; n += 1) {
        if (!player.current()) return
        const at = player.build().subs[step.level].shade
        player.tapSub(at < goal ? at : at - 1)
        await player.wait(ramp(n, 460, 0.88, 200))
      }
      return done(450)
    }
    case 'name': {
      // The camera pulls back out and the other points come in first; then it's asked.
      await player.wait(1700)
      if (!player.current()) return
      player.setName(plainNumber(p.numbers[step.n]))
      return done(700)
    }
    case 'compare': {
      const chain = p.comparisons[step.c]
      for (const [k, i] of chain.entries()) {
        await player.wait(k ? 650 : 500)
        if (!player.current()) return
        player.pickLabel(i)
      }
      for (const [k, i] of chain.slice(1).entries()) {
        await player.wait(800)
        if (!player.current()) return
        player.pickSign(signFor(p.numbers[chain[k]], p.numbers[i]))
      }
      return done(600)
    }
    case 'answer':
      return player.next()
  }
}
