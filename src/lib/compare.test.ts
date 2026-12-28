import { describe, expect, it } from 'vitest'
import {
  barCount,
  barsWrong,
  compareIssues,
  inOrder,
  compareNums,
  comparisonText,
  startBuild,
  formatNumber,
  lineRange,
  numberIssue,
  coveringPairs,
  parseCompareRow,
  parseNumber,
  replaceNumber,
  rowNumbers,
  rowComparisons,
  rowPlan,
  tidyRow,
  reach,
  readName,
  sameWritten,
  shadeRight,
  signFor,
  stripsToShade,
  subCutRight,
  subShadeRight,
  subSpan,
  typeName,
  type Build,
  type CompareRow,
  type Comparing,
} from './compare'
import {
  comparePlanFits,
  DEFAULT_COMPARE_PLAN,
  makeCompareRows,
  parseComparePlan,
  storeComparePlan,
  type ComparePlan,
} from './comparePlan'
import { compareHint, compareQuestion, compareStepsFor, decimalPart, nameBoxes, runningDecimal, shadedBeat, showPrompt, playCompareStep, showQuestion, stepKey, type CompareStep, type ComparePlayer } from './compareSteps'
import { decodeStudent, encodeStudent, fromStored, newActivity, studentProblems, toStored, type CompareActivity, type DivisionActivity } from './activity'
import { seeded } from './random'

const num = (text: string) => parseNumber(text)!
const problem = (numbers: string[], pairs: Comparing['comparisons'] | 'next' = 'next'): Comparing => ({
  numbers: numbers.map(num),
  comparisons: pairs === 'next' ? numbers.slice(1).map((_, i) => [i, i + 1] as [number, number]) : pairs,
})

describe('reading numbers', () => {
  it('reads every form, with a minus sign or a hyphen', () => {
    expect(num('2/3')).toMatchObject({ form: 'fraction', negative: false, numerator: 2, denominator: 3 })
    expect(num('−1 1/2')).toMatchObject({ form: 'mixed', negative: true, whole: 1, numerator: 1, denominator: 2 })
    expect(num('-3')).toMatchObject({ form: 'whole', negative: true, whole: 3 })
    expect(num('0.25')).toMatchObject({ form: 'decimal', whole: 0, numerator: 25, denominator: 100, places: 2 })
    expect(num('2.305')).toMatchObject({ form: 'decimal', whole: 2, numerator: 305, places: 3 })
    expect(num('.5')).toMatchObject({ form: 'decimal', whole: 0, numerator: 5, places: 1 })
    expect(parseNumber('two')).toBeNull()
    expect(parseNumber('1/2/3')).toBeNull()
  })

  it('writes them back as written, with a true minus', () => {
    for (const t of ['2/3', '−1 1/2', '3', '0.25', '−0.05', '2.305']) expect(formatNumber(num(t))).toBe(t)
    expect(formatNumber(num('.5'))).toBe('0.5')
  })

  it('compares exactly, across forms', () => {
    expect(compareNums(num('1/2'), num('0.5'))).toBe(0)
    expect(compareNums(num('1/3'), num('0.333'))).toBe(1)
    expect(compareNums(num('-1 1/2'), num('-1.4'))).toBe(-1)
    expect(signFor(num('1/4'), num('2/3'))).toBe('<')
    expect(comparisonText(num('2/3'), num('0.5'))).toBe('2/3 > 0.5')
    expect(sameWritten(num('1/2'), num('0.5'))).toBe(false)
  })
})

describe('what makes a number', () => {
  it('takes numbers from −100 to 100', () => {
    expect(numberIssue('100')).toBeNull()
    expect(numberIssue('-99 3/4')).toBeNull()
    expect(numberIssue('100 1/2')?.message).toBe('Numbers go from −100 to 100.')
    expect(numberIssue('-100.5')?.message).toBe('Numbers go from −100 to 100.')
  })

  it('says what to fix, with a rewrite where there is one', () => {
    expect(numberIssue('')?.message).toMatch(/Type a number/)
    expect(numberIssue('5/3')).toMatchObject({ suggestion: '1 2/3' })
    expect(numberIssue('-4/2')).toMatchObject({ suggestion: '-2' })
    expect(numberIssue('0.50')).toBeNull()
    expect(numberIssue('2.0')).toBeNull()
    expect(numberIssue('0.0')?.message).toMatch(/isn’t 0/)
    expect(numberIssue('0.1234')?.message).toMatch(/thousandths/)
    expect(numberIssue('1/13')?.message).toMatch(/denominator/)
    expect(numberIssue('0')?.message).toMatch(/isn’t 0/)
    expect(numberIssue('1 3/2')?.message).toMatch(/less than one/)
  })

  it('only places numbers with no comparison, even one by itself', () => {
    expect(parseCompareRow({ text: '1, 2, 3' }, true)?.comparisons).toEqual([])
    expect(parseCompareRow({ text: '10' }, true)?.comparisons).toEqual([])
    expect(compareIssues({ text: '1/2' })).toEqual([])
    expect(compareIssues({ text: '1/2, 0.5' })).toEqual([])
  })

  it('reads a comma-separated list, skipping blanks and padding', () => {
    expect(parseCompareRow({ text: ' 1/2,  1.17 ,,0.2, ' }, true)?.numbers.map(formatNumber)).toEqual(['1/2', '1.17', '0.2'])
    const row = { text: '1/2 < 5/3, 5/3 < 2' }
    expect(compareIssues(row)).toEqual([expect.objectContaining({ number: '5/3', suggestion: '1 2/3' })])
    expect(replaceNumber(row, '5/3', '1 2/3')).toEqual({ text: '1/2 < 1 2/3, 1 2/3 < 2' })
  })

  it('reads comparisons and numbers on one line, each number once but 2 and 2.0 apart', () => {
    const row = { text: '1>2, 1/2, 2.0, 2=2.0' }
    expect(compareIssues(row)).toEqual([])
    const p = parseCompareRow(row, true)!
    expect(p.numbers.map(formatNumber)).toEqual(['1', '2', '1/2', '2.0'])
    expect(p.comparisons).toEqual([[0, 1], [1, 3]])
    expect(tidyRow(row)).toEqual({ text: '1 < 2, 1/2, 2.0, 2 = 2.0' })
    // Only placed, with Compare numbers off.
    expect(parseCompareRow(row, false)?.comparisons).toEqual([])
    // Asked the way round it's written, and only once.
    expect(rowComparisons({ text: '1/2, 3, 3 > 1/2, 1/2 < 3' })).toEqual([[1, 0]])
    expect(rowNumbers({ text: '.5, 0.5, 0.50, ½, 1/2' })).toEqual(['0.5', '0.50', '1/2'])
  })

  it('reads a chain as one comparison', () => {
    expect(rowComparisons({ text: '0.2 < 1/2 = 0.5' })).toEqual([[0, 1, 2]])
    // One that doubles back is compared two at a time.
    expect(rowComparisons({ text: '1 < 3 > 2' })).toEqual([[0, 1], [1, 2]])
    // The same numbers again aren't, but some of them are.
    expect(rowComparisons({ text: '1 < 2 < 3, 3 > 2 > 1, 1 < 2' })).toEqual([[0, 1, 2], [0, 1]])
    expect(tidyRow({ text: '0.2>1/2=0.5' })).toEqual({ text: '0.2 < 1/2 = 0.5' })
    expect(tidyRow({ text: '1<3<2' })).toEqual({ text: '1 < 3, 3 > 2' })
    expect(tidyRow({ text: '-1  1/2<\\frac{1}{2}' })).toEqual({ text: '-1 1/2 < 1/2' })
  })

  it('says what is wrong with a comparison', () => {
    expect(compareIssues({ text: '1 >' })[0].message).toMatch(/number on each side/)
    expect(compareIssues({ text: '2 = 2' })[0].message).toMatch(/written another way/)
    expect(compareIssues({ text: '1<2, 3<4, 5' })[0].message).toMatch(/at most 4/)
    expect(compareIssues({ text: ' ' })[0].message).toMatch(/Type numbers/)
    // Half typed, it's left as it is.
    expect(tidyRow({ text: '1 >' })).toEqual({ text: '1 >' })
  })

  it('says in words what students will do', () => {
    expect(rowPlan({ text: '1>2, 1/2, 2.0, 2=2.0' }, true)).toEqual({
      plot: 'Plot 1, 2, 1/2, 2.0 on a number line',
      compares: ['Then compare 1 and 2', 'Then compare 2 and 2.0'],
      left: [],
    })
    expect(rowPlan({ text: '1 < 2 < 3' }, true)?.compares).toEqual(['Then compare 1, 2 and 3'])
    expect(rowPlan({ text: '1, 2, 3, 4' }, true)?.compares).toEqual([])
    expect(rowPlan({ text: '-3 < 2' }, true)?.compares).toEqual(['Then compare −3 and 2'])
    expect(rowPlan({ text: '1 < 2' }, false)?.compares).toEqual([])
    // Half typed.
    expect(rowPlan({ text: '1' }, true)).toEqual({ plot: 'Plot 1 on a number line', compares: [], left: [] })
    expect(rowPlan({ text: '1 < 2, 3 >' }, true)?.compares).toEqual(['Then compare 1 and 2'])
    // The comparison left out was the only one, so what's left is only placed.
    expect(rowPlan({ text: '1, 2, 3, 3 = 3' }, true)?.compares).toEqual([])
    expect(rowPlan({ text: '1, 2, 3, 1/99 < 3' }, true)?.compares).toEqual([])
    for (const text of ['1<', '1<3/', '1, 1 1/', '1, -']) expect(rowPlan({ text }, true)?.plot).toBe('Plot 1 on a number line')
    // A fifth number leaves its part out, and the words say so.
    expect(rowPlan({ text: '5/9, 1/5 > 0.2 > 1 > 2' }, true)).toEqual({
      plot: 'Plot 5/9 on a number line',
      compares: [],
      left: ['1/5 = 0.2 < 1 < 2 is left out: a problem has at most 4 different numbers.'],
    })
    // So does a number that's too big; one that may only be half typed waits until typing is done.
    expect(rowPlan({ text: '10, 101, -200' }, true, true)?.left).toEqual(['101, −200 are left out: numbers go from −100 to 100.'])
    expect(rowPlan({ text: '10, 3/1' }, true, true)?.left).toEqual([])
    expect(rowPlan({ text: '10, 3/1' }, true)?.left).toHaveLength(1)
    expect(rowPlan({ text: '' }, true)).toBeNull()
  })

  it('leaves out only the part that does not work', () => {
    const student = (text: string, compare = true) => {
      const p = parseCompareRow({ text }, compare)
      return p && [p.numbers.map(formatNumber).join(' '), p.comparisons.length]
    }
    expect(student('6/7, 0.9, 5/9 >')).toEqual(['6/7 0.9', 0])
    expect(student('1 < 2, 5/3 < 3, 0.5')).toEqual(['1 2 0.5', 1])
    expect(student('1 < 2, 2 = 2')).toEqual(['1 2', 1])
    expect(student('1 < 2, 3 < 4, 5, 1 < 3')).toEqual(['1 2 3 4', 3])
    // Nothing left: the whole problem goes.
    expect(student('3 >')).toBeNull()
    expect(student('1/2, 3 >', false)).toEqual(['1/2', 0])
    expect(tidyRow({ text: '2<1,5/9>' })).toEqual({ text: '2 > 1, 5/9>' })
  })

  it('builds 2.0 like 2, and 0.50 to its last place', () => {
    const kinds = (text: string) => compareStepsFor({ numbers: [num(text)], comparisons: [] }).map(({ kind }) => kind)
    expect(kinds('2.0')).toEqual(kinds('2'))
    expect(kinds('2.00')).toEqual(kinds('2'))
    expect(kinds('0.50')).toEqual(kinds('0.25'))
    expect(barsWrong(num('2.0'), [1, 1])).toBeNull()
    expect(stripsToShade(num('2.0'), [1, 1])).toBe(2)
    expect(showPrompt(num('2.0'), { kind: 'bars', n: 0 }, startBuild())).toEqual([{ text: 'Show 2.0.' }])
    expect(compareHint({ numbers: [num('2.0')], comparisons: [] }, { kind: 'shade', n: 0 }, 2, { build: { bars: [1, 1], shade: 0, subs: [] } })?.text).toBe('Shade all 2 wholes.')
  })

  it('compares every number at least once, with the fewest pairs, at random', () => {
    const covers = (pairs: [number, number][], count: number) =>
      Array.from({ length: count }, (_, i) => pairs.some((p) => p.includes(i))).every(Boolean)
    expect(coveringPairs(1)).toEqual([])
    expect(coveringPairs(2)).toEqual([[0, 1]])
    const seen = new Set<string>()
    for (let s = 1; s <= 40; s++) {
      const three = coveringPairs(3, seeded(s))
      expect(three).toHaveLength(2)
      expect(covers(three, 3)).toBe(true)
      expect(three.every(([a, b]) => a < b)).toBe(true)
      const four = coveringPairs(4, seeded(s))
      expect(four).toHaveLength(2)
      expect(covers(four, 4)).toBe(true)
      seen.add(JSON.stringify(four))
    }
    // All three ways of splitting four numbers into two pairs come up.
    expect(seen.size).toBe(3)
    expect(parseCompareRow({ text: '1/2 < 3' }, false)?.comparisons).toEqual([])
  })


})

describe('comparing more than two numbers', () => {
  const p = parseCompareRow({ text: '1/5 = 0.2 < 1' }, true)!
  const step = { kind: 'compare', c: 0 } as const

  it('is one step, asked all at once', () => {
    expect(compareStepsFor(p).filter(({ kind }) => kind === 'compare')).toHaveLength(1)
    expect(compareQuestion(p, 0)).toBe('Compare 1/5, 0.2 and 1!')
  })

  it('has to go one way, and says so when it does not', () => {
    const [fifth, twoTenths, one] = p.numbers
    expect(inOrder([one, twoTenths, fifth])).toBe(true)
    expect(inOrder([twoTenths, one, fifth])).toBe(false)
    expect(compareHint(p, step, 1, { missed: 'order' })?.text).toMatch(/in order/)
    expect(compareHint(p, step, 2, { missed: [1, 2] })?.text).toBe('1 is further right than 0.2, so it’s bigger.')
  })
})

describe('typing a name', () => {
  it('carries a slash on into the bottom box, and a space on into the top box', () => {
    expect(typeName('fraction', 'numerator', '1/2')).toEqual({ set: { numerator: '1', denominator: '2' }, focus: 'denominator' })
    expect(typeName('fraction', 'numerator', '3/')).toEqual({ set: { numerator: '3' }, focus: 'denominator' })
    expect(typeName('fraction', 'numerator', '−5÷6')).toEqual({ set: { numerator: '-5', denominator: '6' }, focus: 'denominator' })
    expect(typeName('mixed', 'whole', '1 1/2')).toEqual({ set: { whole: '1', numerator: '1', denominator: '2' }, focus: 'denominator' })
    expect(typeName('mixed', 'whole', '-2 ')).toEqual({ set: { whole: '-2' }, focus: 'numerator' })
    expect(typeName('mixed', 'whole', '2/')).toEqual({ set: { whole: '2' }, focus: 'numerator' })
  })

  it('keeps only digits, and a leading minus where a negative goes', () => {
    expect(typeName('fraction', 'numerator', 'a-1x')).toEqual({ set: { numerator: '1' }, focus: 'numerator' })
    expect(typeName('fraction', 'numerator', '-')).toEqual({ set: { numerator: '-' }, focus: 'numerator' })
    expect(typeName('mixed', 'numerator', '-3')).toEqual({ set: { numerator: '3' }, focus: 'numerator' })
    expect(typeName('fraction', 'denominator', '-4.')).toEqual({ set: { denominator: '4' }, focus: 'denominator' })
  })
})

describe('the number line', () => {
  it('runs from the whole below the smallest to the whole above the largest, always showing 0', () => {
    expect(lineRange([num('1/4'), num('2/3')])).toEqual({ from: 0, to: 1 })
    expect(lineRange([num('3'), num('1/2')])).toEqual({ from: 0, to: 4 })
    expect(lineRange([num('-1 1/2'), num('0.3')])).toEqual({ from: -2, to: 1 })
    expect(lineRange([num('-2'), num('-1/3')])).toEqual({ from: -3, to: 0 })
    expect(lineRange([num('100'), num('-100')])).toEqual({ from: -100, to: 100 })
  })
})

describe('building a number on bars', () => {
  const build = (bars: number[], shade = 0, subs: Build['subs'] = []): Build => ({ bars, shade, subs })

  it('takes a bar per whole and one for the fraction, the last cut by its denominator', () => {
    expect(barCount(num('2 1/3'))).toBe(3)
    expect(barCount(num('-3'))).toBe(3)
    expect(barCount(num('0.35'))).toBe(1)
    expect(barsWrong(num('2 1/3'), [1, 1])).toBe('count')
    expect(barsWrong(num('2 1/3'), [1, 1, 4])).toBe('fraction')
    expect(barsWrong(num('2 1/3'), [1, 3, 3])).toBeNull()
    expect(barsWrong(num('2 1/3'), [5, 1, 3])).toBe('wholes')
    expect(barsWrong(num('3'), [1, 1, 2])).toBe('wholes')
    expect(barsWrong(num('1.25'), [1, 10])).toBeNull()
    expect(barsWrong(num('1.25'), [1, 4])).toBe('fraction')
    // Any whole on the wrong side of 0 comes first.
    expect(barsWrong(num('1.25'), [1, 10], [1])).toBe('side')
    expect(barsWrong(num('1.25'), [1, 10], [])).toBeNull()
  })

  it('shades from 0 outward: wholes, then the fraction (or the tenths)', () => {
    expect(stripsToShade(num('2 1/3'), [1, 1, 3])).toBe(3)
    expect(stripsToShade(num('2 1/3'), [3, 1, 3])).toBe(5)
    expect(stripsToShade(num('-0.35'), [10])).toBe(3)
    expect(shadeRight(num('2/3'), build([3], 2))).toBe(true)
    expect(shadeRight(num('2/3'), build([3], 1))).toBe(false)
  })

  it('puts the dot at the end of the shading, through the hundredths and thousandths', () => {
    expect(reach(build([1, 3], 2))).toBeCloseTo(4 / 3)
    expect(reach(build([1], 1))).toBe(1)
    const decimal = build([10], 3, [{ denominator: 10, shade: 5 }, { denominator: 10, shade: 7 }])
    expect(reach(decimal)).toBeCloseTo(0.357)
    expect(subSpan(decimal, 0)).toEqual({ from: 0.3, size: 0.1 })
    expect(subSpan(decimal, 1)?.from).toBeCloseTo(0.35)
    expect(reach(startBuild())).toBe(0)
  })

  it('checks the hundredths and thousandths', () => {
    const n = num('0.305')
    const b = build([10], 3, [{ denominator: 10, shade: 0 }, { denominator: 10, shade: 5 }])
    expect(subCutRight(b, 0)).toBe(true)
    expect(subShadeRight(n, b, 0)).toBe(true)
    expect(subShadeRight(n, b, 1)).toBe(true)
    expect(subShadeRight(n, { ...b, subs: [{ denominator: 5, shade: 0 }] }, 0)).toBe(false)
  })

  it('reads the name from the boxes for its form', () => {
    const empty = { whole: '', numerator: '', denominator: '', single: '' }
    expect(formatNumber(readName('fraction', { ...empty, numerator: '-2', denominator: '3' })!)).toBe('−2/3')
    expect(formatNumber(readName('mixed', { ...empty, whole: '−1', numerator: '1', denominator: '2' })!)).toBe('−1 1/2')
    expect(formatNumber(readName('decimal', { ...empty, single: '-0.25' })!)).toBe('−0.25')
    for (const t of ['2/3', '-1 1/2', '0.25', '-3']) {
      const n = num(t)
      expect(sameWritten(readName(n.form, nameBoxes(n))!, n)).toBe(true)
    }
  })
})

describe('the steps', () => {
  it('has a question, bars, shade and name for each number, decimal cuts as needed, then the comparisons', () => {
    const p = problem(['1/4', '0.305'])
    expect(compareStepsFor(p).map(stepKey)).toEqual([
      'question1', 'bars1', 'shade1', 'name1',
      'question2', 'bars2', 'shade2', 'subCut2.0', 'subShade2.0', 'subCut2.1', 'subShade2.1', 'name2',
      'compare1', 'answer',
    ])
    expect(compareStepsFor({ numbers: [num('3')], comparisons: [] }).map(stepKey)).toEqual(['question1', 'bars1', 'shade1', 'name1', 'answer'])
  })

  it('asks the questions', () => {
    expect(showQuestion(num('-2/3'))).toBe('Show −2/3.')
    expect(compareQuestion(problem(['1/4', '2/3']), 0)).toBe('Compare 1/4 and 2/3!')
  })

  it('hints more directly each time, pulsing from the third', () => {
    const p = problem(['2 1/3', '0.5'])
    const bars: CompareStep = { kind: 'bars', n: 0 }
    expect(compareHint(p, bars, 0)).toBeNull()
    expect(compareHint(p, bars, 1, { build: { bars: [1], shade: 0, subs: [] } })?.text).toBe('How many wholes does 2 1/3 need?')
    expect(compareHint(p, bars, 2, { build: { bars: [1], shade: 0, subs: [] } })?.text).toBe('2 1/3 is 2 wholes and one more for 1/3 → 3 wholes.')
    expect(compareHint(p, bars, 3, { build: { bars: [1, 1, 4], shade: 0, subs: [] } })).toEqual({ text: '1/3 → cut the last whole into thirds.', pulse: true })
    expect(compareHint(p, { kind: 'compare', c: 0 }, 1)?.text).toBe('Which one is further right on the line?')
    expect(compareHint(p, { kind: 'compare', c: 0 }, 2)?.text).toBe('2 1/3 is further right than 0.5, so it’s bigger.')
    expect(compareHint(problem(['1/2', '0.5']), { kind: 'compare', c: 0 }, 2)?.text).toMatch(/same place/)
    expect(compareHint(problem(['-1 1/2']), { kind: 'bars', n: 0 }, 1)?.text).toBe('How many wholes does −1 1/2 need to the left of 0?')
    expect(compareHint(problem(['2/3']), { kind: 'bars', n: 0 }, 2, { build: { bars: [], shade: 0, subs: [] } })?.text).toBe('2/3 is part of one whole → add 1 whole.')
    const wrongSide = { build: { bars: [], other: [1], shade: 0, subs: [] } }
    expect(compareHint(problem(['-1 1/2']), { kind: 'bars', n: 0 }, 1, wrongSide)?.text).toBe('Is −1 1/2 more than 0 or less than 0?')
    expect(compareHint(problem(['-1 1/2']), { kind: 'bars', n: 0 }, 2, wrongSide)?.text).toBe('−1 1/2 is less than 0 → its wholes go to the left of 0.')
    expect(compareHint(problem(['0.35']), { kind: 'subShade', n: 0, level: 0 }, 2)?.text).toBe(
      'The second digit after the point is 5 → shade 5 hundredths.',
    )
  })

  it('builds a decimal place by place, naming the number so far and lighting its digit', () => {
    const text = (segs: { text: string }[]) => segs.map((x) => x.text).join('')
    const lit = (segs: { text: string; lit?: boolean }[]) => segs.filter((x) => x.lit).map((x) => x.text).join('')
    const b = (bars: number[], shade = 0, subs: Build['subs'] = []): Build => ({ bars, shade, subs })
    const n095 = num('0.95')
    expect(text(showPrompt(n095, { kind: 'bars', n: 0 }, b([])))).toBe('Add a whole and cut it into tenths to show 0.9.')
    expect(text(showPrompt(n095, { kind: 'bars', n: 0 }, b([1])))).toBe('Cut into tenths to show 0.9.')
    expect(lit(showPrompt(n095, { kind: 'bars', n: 0 }, b([1])))).toBe('9')
    expect(text(showPrompt(n095, { kind: 'shade', n: 0 }, b([10])))).toBe('Shade 9 tenths: 0.9.')
    expect(text(showPrompt(n095, { kind: 'subCut', n: 0, level: 0 }, b([10], 9)))).toBe('Cut this tenth into hundredths.')
    expect(text(showPrompt(n095, { kind: 'subShade', n: 0, level: 0 }, b([10], 9, [{ denominator: 10, shade: 0 }])))).toBe('Shade 5 hundredths: 0.95.')
    expect(lit(showPrompt(n095, { kind: 'subShade', n: 0, level: 0 }, b([10], 9, [{ denominator: 10, shade: 0 }])))).toBe('5')
    const n235 = num('2.35')
    expect(text(showPrompt(n235, { kind: 'bars', n: 0 }, b([1])))).toBe('Show 2.35. Start with 2 wholes.')
    expect(lit(showPrompt(n235, { kind: 'bars', n: 0 }, b([1])))).toBe('2')
    expect(text(showPrompt(n235, { kind: 'bars', n: 0 }, b([1, 1])))).toBe('Add a whole and cut it into tenths to show 2.3.')
    expect(text(showPrompt(n235, { kind: 'bars', n: 0 }, b([1, 1, 1])))).toBe('Cut the last whole into tenths to show 2.3.')
    expect(text(showPrompt(n235, { kind: 'shade', n: 0 }, b([1, 1, 10])))).toBe('Shade 2 wholes and 3 tenths: 2.3.')
    const n0305 = num('-0.305')
    expect(text(showPrompt(n0305, { kind: 'subShade', n: 0, level: 0 }, b([10], 3, [{ denominator: 10, shade: 0 }])))).toBe('Shade 0 hundredths: −0.30.')
    expect(text(showPrompt(n0305, { kind: 'subShade', n: 0, level: 1 }, b([10], 3)))).toBe('Shade 5 thousandths: −0.305.')
    expect(runningDecimal(num('2.35'), 1)).toBe('2.3')
    expect(decimalPart(num('1/2'), { kind: 'shade', n: 0 }, b([2]))).toBeNull()
    expect(text(showPrompt(num('1/2'), { kind: 'shade', n: 0 }, b([2])))).toBe('Show 1/2.')
    expect(shadedBeat(n095, { kind: 'shade', n: 0 })).toBe('0.9 shaded!')
    expect(shadedBeat(n095, { kind: 'subShade', n: 0, level: 0 })).toBe('0.95 shaded!')
    expect(shadedBeat(num('3/4'), { kind: 'shade', n: 0 })).toBeNull()
    const p = problem(['0.95', '0.305'])
    expect(compareHint(p, { kind: 'shade', n: 0 }, 1)?.text).toBe('0.95 has 9 tenths. Shade 9 of them.')
    expect(compareHint(p, { kind: 'subShade', n: 1, level: 0 }, 1)?.text).toBe('0.305 has 0 hundredths. Leave them all unshaded.')
  })

  it('plays every step in Watch mode up to its button', async () => {
    const p = problem(['-1 1/2', '0.25'])
    let build: Build = startBuild(p.numbers[0])
    let picked: number[] = []
    let sign = ''
    const confirmed: string[] = []
    let name = ''
    const player: ComparePlayer = {
      build: () => build,
      addWhole: () => (build = { ...build, bars: [...build.bars, 1] }),
      removeWhole: () => (build = { ...build, bars: build.bars.slice(0, -1) }),
      removeOther: () => (build = { ...build, other: build.other?.slice(0, -1) }),
      cut: (b, delta) => (build = { ...build, bars: build.bars.map((d, i) => (i === b ? d + delta : d)) }),
      tapStrip: (flat) => (build = { ...build, shade: flat < build.shade ? flat : flat + 1 }),
      subCut: (delta) => {
        const level = build.subs.length && build.subs[build.subs.length - 1].denominator !== 10 ? build.subs.length - 1 : build.subs.length
        const subs = [...build.subs]
        subs[level] = { denominator: (subs[level]?.denominator ?? 1) + delta, shade: 0 }
        build = { ...build, subs }
      },
      tapSub: (k) => {
        const subs = [...build.subs]
        const last = subs[subs.length - 1]
        subs[subs.length - 1] = { ...last, shade: k < last.shade ? k : k + 1 }
        build = { ...build, subs }
      },
      setName: (boxes) => (name = JSON.stringify(boxes)),
      pickLabel: (n) => picked.push(n),
      pickSign: (s) => (sign = s),
      confirm: () => confirmed.push(JSON.stringify(build)),
      start: () => confirmed.push('start'),
      next: () => confirmed.push('next'),
      wait: async () => {},
      current: () => true,
    }
    // It starts on the right of 0, the wrong side for −1 1/2.
    expect(build.other).toEqual([1])
    await playCompareStep({ kind: 'bars', n: 0 }, p, player)
    expect(build.bars).toEqual([1, 2])
    expect(build.other).toEqual([])
    await playCompareStep({ kind: 'shade', n: 0 }, p, player)
    expect(build.shade).toBe(2)
    expect(shadeRight(p.numbers[0], build)).toBe(true)
    await playCompareStep({ kind: 'name', n: 0 }, p, player)
    expect(JSON.parse(name)).toMatchObject({ whole: '-1', numerator: '1', denominator: '2' })
    build = startBuild(p.numbers[1])
    await playCompareStep({ kind: 'bars', n: 1 }, p, player)
    await playCompareStep({ kind: 'shade', n: 1 }, p, player)
    await playCompareStep({ kind: 'subCut', n: 1, level: 0 }, p, player)
    await playCompareStep({ kind: 'subShade', n: 1, level: 0 }, p, player)
    expect(build).toEqual({ bars: [10], shade: 2, subs: [{ denominator: 10, shade: 5 }] })
    expect(reach(build)).toBeCloseTo(0.25)
    await playCompareStep({ kind: 'compare', c: 0 }, p, player)
    expect(picked).toEqual([0, 1])
    expect(sign).toBe('<')
    expect(confirmed.length).toBe(8)
  })

  it('stops when the student goes Back', async () => {
    const p = problem(['3', '1/2'])
    let adds = 0
    const player = { build: () => ({ bars: [1], shade: 0, subs: [] }), addWhole: () => adds++, wait: async () => {}, current: () => false } as unknown as ComparePlayer
    await playCompareStep({ kind: 'bars', n: 0 }, p, player)
    expect(adds).toBe(0)
  })
})

describe('the problem settings', () => {
  const plan = (change: Partial<ComparePlan>): ComparePlan => ({ ...structuredClone(DEFAULT_COMPARE_PLAN), ...change })

  it('reads back what it stores', () => {
    const p = plan({ forms: { fraction: false, mixed: true, whole: true, decimal: false }, between: [-3, 2], equal: false, count: 4 })
    expect(parseComparePlan(storeComparePlan(p))).toEqual(p)
    expect(parseComparePlan({})).toEqual(DEFAULT_COMPARE_PLAN)
  })

  it('gives fractions and mixed numbers their own denominators', () => {
    const p = plan({
      forms: { fraction: true, mixed: true, whole: false, decimal: false },
      denominators: [2, 4],
      mixedDenominators: [5, 6],
    })
    expect(parseComparePlan(storeComparePlan(p))).toEqual(p)
    const made = makeCompareRows(p, 40, seeded(5)).flatMap(rowNumbers)
    for (const n of made) expect(n.includes(' ') ? ['5', '6'] : ['2', '3', '4']).toContain(n.split('/')[1])
    expect(made.some((n) => n.includes(' '))).toBe(true)
    // Before they were separate, one range did both.
    expect(parseComparePlan({ n: 'fm', d: [3, 7] }).mixedDenominators).toEqual([3, 7])
  })

  it('makes problems that fit the settings, in simplest form and in range', () => {
    const random = seeded(7)
    const p = plan({ forms: { fraction: true, mixed: true, whole: true, decimal: true }, between: [-4, 3], places: [1, 3] })
    const rows = makeCompareRows(p, 40, random)
    expect(rows).toHaveLength(40)
    for (const row of rows) {
      expect(rowNumbers(row)).toHaveLength(3)
      const parsed = parseCompareRow(row, true)
      expect(parsed).not.toBeNull()
      for (const n of parsed!.numbers) {
        const v = n.whole + n.numerator / n.denominator
        expect(n.negative ? -v : v).toBeGreaterThanOrEqual(-4)
        expect(n.negative ? -v : v).toBeLessThanOrEqual(3)
        if (n.form === 'decimal') expect(n.places).toBeLessThanOrEqual(3)
      }
    }
  })

  it('puts equal pairs side by side, only with Include equal pairs', () => {
    const rows = makeCompareRows(plan({}), 60, seeded(3))
    const equalNext = (r: CompareRow) => rowNumbers(r).some((t, i, all) => i > 0 && compareNums(num(all[i - 1]), num(t)) === 0)
    expect(rows.some(equalNext)).toBe(true)
    const none = makeCompareRows(plan({ equal: false }), 60, seeded(3))
    for (const r of none) {
      const ns = rowNumbers(r).map(num)
      ns.forEach((a, i) => ns.slice(i + 1).forEach((b) => expect(compareNums(a, b)).not.toBe(0)))
    }
  })

  it('knows when nothing fits', () => {
    expect(comparePlanFits(plan({ forms: { fraction: false, mixed: false, whole: false, decimal: false } }))).toBe(false)
    // Only mixed numbers, but nothing past 1.
    expect(comparePlanFits(plan({ forms: { fraction: false, mixed: true, whole: false, decimal: false }, between: [0, 1] }))).toBe(false)
    // Whole numbers 1 and 2 can't make problems of 3 different numbers... but can of 2.
    const wholes = plan({ forms: { fraction: false, mixed: false, whole: true, decimal: false }, between: [0, 2] })
    expect(comparePlanFits(wholes, 2)).toBe(true)
    expect(comparePlanFits(wholes, 3)).toBe(false)
  })
})

describe('a Comparing numbers activity', () => {
  it('starts with five problems of three numbers, Compare numbers on and strip labels off', () => {
    const a = newActivity('comparing', seeded(1)) as CompareActivity
    expect(a).toMatchObject({ kind: 'comparing', labels: false, compare: true })
    expect(a.problems).toHaveLength(5)
    expect(a.problems.every((r) => rowNumbers(r).length === 3)).toBe(true)
  })

  it('goes through a link and back, switches included', async () => {
    const a = newActivity('comparing', seeded(2)) as CompareActivity
    a.problems = [{ text: '1/4, -2/3, 0.5' }, { text: '3, 2 1/2, -0.125, 1' }, { text: '1/2 = 0.5' }]
    a.labels = true
    a.compare = false
    const back = (await decodeStudent(await encodeStudent(a))) as CompareActivity
    expect(back.problems).toEqual(a.problems)
    expect(back).toMatchObject({ labels: true, compare: false })
    const problems = studentProblems(back)
    expect(problems[0].comparisons).toEqual([])
    expect(fromStored(toStored({ ...a, compare: true }))?.kind).toBe('comparing')
    const on = studentProblems({ ...back, compare: true })
    expect(on.map((p) => p.comparisons.length)).toEqual([0, 0, 1])
  })

  it('asks for the comparisons its settings chose', () => {
    const forms = { fraction: true, mixed: false, whole: true, decimal: true }
    const plan = { ...DEFAULT_COMPARE_PLAN, forms, count: 3, comparisons: 2, skipped: ['ff', 'ww', 'xx', 'fw', 'wx'] }
    for (const row of makeCompareRows(plan, 60, seeded(4))) {
      const { numbers, comparisons: pairs } = parseCompareRow(row, true)!
      expect(pairs).toHaveLength(2)
      // Only fractions with decimals, and no whole numbers, as nothing would compare them.
      for (const [a, b] of pairs) expect([numbers[a].form, numbers[b].form].sort()).toEqual(['decimal', 'fraction'])
      expect(new Set(pairs.flat()).size).toBe(3)
    }
    const every = makeCompareRows({ ...DEFAULT_COMPARE_PLAN, count: 4, comparisons: 6 }, 10, seeded(4))
    expect(every.every((row) => rowComparisons(row)?.length === 6)).toBe(true)
    const one = makeCompareRows({ ...DEFAULT_COMPARE_PLAN, count: 4, comparisons: 1 }, 10, seeded(4))
    expect(one.every((row) => rowComparisons(row)?.length === 1)).toBe(true)
  })

  it('writes just enough comparisons to use every number to start with, and none when not comparing', () => {
    expect(makeCompareRows(DEFAULT_COMPARE_PLAN, 5, seeded(1)).every((row) => new Set(rowComparisons(row)?.flat()).size === 3)).toBe(true)
    expect(makeCompareRows(DEFAULT_COMPARE_PLAN, 5, seeded(1), 1).every((row) => !rowComparisons(row))).toBe(true)
    // Skipping every kind asks for them all: a problem has to ask something.
    const none = { ...DEFAULT_COMPARE_PLAN, skipped: ['ff', 'fx', 'xx'] }
    expect(makeCompareRows(none, 5, seeded(1)).every((row) => rowComparisons(row)?.length === 2)).toBe(true)
  })

  it('keeps chosen comparisons in a link and in the settings', async () => {
    const a = newActivity('comparing', seeded(2)) as CompareActivity
    a.problems = [{ text: '1/4 < 0.5, -2/3' }, { text: '3, 1/2' }]
    a.plan = { ...a.plan, comparisons: 3, skipped: ['ff'] }
    const back = (await decodeStudent(await encodeStudent(a))) as CompareActivity
    expect(back.problems.map(rowComparisons)).toEqual([[[0, 1]], null])
    expect(studentProblems(back).map((p) => p.comparisons.length)).toEqual([1, 0])
    expect((fromStored(toStored(a)) as CompareActivity).plan).toEqual(a.plan)
  })

  it('opens links from before a problem was one line, with the same comparisons', () => {
    const a = newActivity('comparing', seeded(2)) as CompareActivity
    const back = fromStored({ ...toStored(a), p: [[['1/4', '-2/3', '0.5'], '02,12'], [['3', '1/2'], '12'], [['3', '']]] }) as CompareActivity
    expect(back.problems).toEqual([{ text: '1/4 < 0.5, -2/3 < 0.5' }, { text: '3, 1/2' }, { text: '3' }])
  })

  it('opens even older links that chose pairs, ignoring the pairs', () => {
    const a = newActivity('comparing', seeded(2)) as CompareActivity
    const stored = toStored(a)
    stored.p = [[['1/4', '-2/3', '0.5'], 'a'], [['3', '2 1/2', '-0.125'], [[0, 2]]]]
    const back = fromStored(stored) as CompareActivity
    expect(back.problems).toEqual([{ text: '1/4, -2/3, 0.5' }, { text: '3, 2 1/2, -0.125' }])
    expect(toStored(back).p).toEqual([['1/4, -2/3, 0.5'], ['3, 2 1/2, -0.125']])
  })

  it('stores a row as typed, without the spaces around it', () => {
    const a = newActivity('comparing', seeded(2)) as CompareActivity
    a.problems = [{ text: ' 1/2 < 0.3, ' }]
    expect(toStored(a).p).toEqual([['1/2 < 0.3,']])
  })

  it('keeps Dividing fractions links without strip labels as they were: on', () => {
    const a = newActivity('dividing', seeded(1)) as DivisionActivity
    expect(a.labels).toBe(true)
    expect(toStored(a).s).toBeUndefined()
    const off = fromStored(toStored({ ...a, labels: false })) as DivisionActivity
    expect(off.labels).toBe(false)
  })
})

