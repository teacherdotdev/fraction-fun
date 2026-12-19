// Comparing numbers' steps, what each step's button checks, its hints, and Watch mode's
// way of playing each one with the same actions a student's taps would trigger.

import { ramp } from './autoplay'
import {
  barCount,
  barsWrong,
  cutFor,
  digits,
  extraDecimalLevels,
  formatNumber,
  reach,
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
 * and shades as it needs them, then Place (the number line slides in and the student taps
 * where the shading stops) and Name; then a Compare step for each comparison, and the Answer.
 */
export type CompareStep =
  | { kind: 'question'; n: number }
  | { kind: 'bars'; n: number }
  | { kind: 'shade'; n: number }
  | { kind: 'subCut'; n: number; level: number }
  | { kind: 'subShade'; n: number; level: number }
  | { kind: 'place'; n: number }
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
    out.push({ kind: 'place', n }, { kind: 'name', n })
  })
  p.pairs.forEach((_, c) => out.push({ kind: 'compare', c }))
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

/** "Show 2/3." while it's built on the wholes. */
export const showQuestion = (num: Num) => `Show ${formatNumber(num)}.`

/** "Place 2/3 on the number line." */
export const placeQuestion = (num: Num) => `Place ${formatNumber(num)} on the number line.`

/** Where the shading of a build stops, as a value on the line (left of 0 for a negative number). */
export const placeValue = (num: Num, build: Build) => (num.negative ? -1 : 1) * reach(build)

/** "Compare 1/4 and 2/3!" */
export const compareQuestion = (p: Comparing, c: number) =>
  `Compare ${formatNumber(p.numbers[p.pairs[c][0]])} and ${formatNumber(p.numbers[p.pairs[c][1]])}!`

// ——— hints ———

export type CompareHint = { text: string; pulse: boolean }

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** What the hint needs to know about the screen. */
export type HintContext = { build?: Build; picked?: Sign | null }

/**
 * Hints get more direct with each wrong try (attempt 1, 2, 3+), but never set the value.
 * The third pulses what to press.
 */
export function compareHint(p: Comparing, step: CompareStep, attempt: number, ctx: HintContext = {}): CompareHint | null {
  if (attempt < 1) return null
  const level = Math.min(attempt, 3)
  const say = (pair: [string, string]): CompareHint => ({ text: level === 1 ? pair[0] : pair[1], pulse: level >= 3 })
  if (step.kind === 'compare') {
    const [i, j] = p.pairs[step.c]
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
  const part = num.form === 'decimal' ? `0.${digits(num).join('')}` : `${num.numerator}/${num.denominator}`
  switch (step.kind) {
    case 'bars': {
      const wrong = ctx.build ? barsWrong(num, ctx.build.bars) : 'count'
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
          ? `${written} is ${plural(num.whole, 'whole')}${num.whole ? ' and one more' : ''} for ${part} → ${plural(count, 'whole')}.`
          : `${written} is ${plural(num.whole, 'whole')}.`,
      ])
    }
    case 'shade': {
      const strips = ctx.build ? stripsToShade(num, ctx.build.bars) : 0
      if (num.form === 'decimal') {
        const tenths = digits(num)[0]
        return say([
          `Shade from 0 up to the tenths of ${written}.`,
          `${written} → ${plural(num.whole, 'whole')} and ${tenths} ${stripWord(10, tenths)}.`,
        ])
      }
      return say([
        `Shade ${written} from 0${way}.`,
        num.numerator
          ? `${num.whole ? `${plural(num.whole, 'whole')}, then ` : ''}${num.numerator} ${stripWord(num.denominator, num.numerator)} → ${plural(strips, 'strip')} from 0.`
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
      const word = subWord(step.level)
      return say([
        `How many ${word} does ${written} have?`,
        `The ${step.level === 0 ? 'second' : 'third'} digit after the point is ${d} → shade ${d} ${subWord(step.level, d)}.`,
      ])
    }
    case 'place':
      return {
        text:
          level === 1
            ? 'Where does the shading stop?'
            : level === 2
              ? 'Look straight down from the end of the shading to the line.'
              : 'Tap the tick right under the end of the shading.',
        pulse: level >= 3,
      }
    case 'name':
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
  addWhole(): void
  removeWhole(): void
  cut(bar: number, delta: number): void
  /** Shade: a tap on strip `flat`, counted outward from 0. */
  tapStrip(flat: number): void
  subCut(delta: number): void
  /** Hundredths and thousandths shade: a tap on one of the sub's strips. */
  tapSub(strip: number): void
  /** Place: a tap on the number line at this value. */
  tapPlace(value: number): void
  /** Name: fills the boxes. */
  setName(boxes: { whole: string; numerator: string; denominator: string; single: string }): void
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

/** The boxes for a number's name, as a student would fill them. */
export function nameBoxes(num: Num) {
  const minus = num.negative ? '-' : ''
  if (num.form === 'fraction') return { whole: '', numerator: `${minus}${num.numerator}`, denominator: String(num.denominator), single: '' }
  if (num.form === 'mixed') {
    return { whole: `${minus}${num.whole}`, numerator: String(num.numerator), denominator: String(num.denominator), single: '' }
  }
  return { whole: '', numerator: '', denominator: '', single: formatNumber(num).replace('−', '-') }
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
      for (let n = 0; player.build().bars.length !== want; n += 1) {
        if (!player.current()) return
        if (player.build().bars.length < want) player.addWhole()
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
      // One strip at a time, so the dot hops along.
      for (let n = 0; player.build().shade !== goal; n += 1) {
        if (!player.current()) return
        const at = player.build().shade
        player.tapStrip(at < goal ? at : at - 1)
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
    case 'place': {
      // The line slides in, and the cuts drop onto it, first. A right tap moves on by itself.
      await player.wait(1100)
      if (!player.current()) return
      player.tapPlace(placeValue(p.numbers[step.n], player.build()))
      return
    }
    case 'name': {
      // The camera pulls back out first.
      await player.wait(700)
      if (!player.current()) return
      player.setName(nameBoxes(p.numbers[step.n]))
      return done(700)
    }
    case 'compare': {
      const [i, j] = p.pairs[step.c]
      await player.wait(500)
      if (!player.current()) return
      player.pickLabel(i)
      await player.wait(650)
      if (!player.current()) return
      player.pickLabel(j)
      await player.wait(800)
      if (!player.current()) return
      player.pickSign(signFor(p.numbers[i], p.numbers[j]))
      return done(600)
    }
    case 'answer':
      return player.next()
  }
}
