import { describe, expect, it } from 'vitest'
import { isReady, newActivity, type Activity } from './activity'
import { aiInstructions, IMPORT_EXAMPLES, readProblems } from './importProblems'

const read = (...args: Parameters<typeof readProblems>) => readProblems(...args).problems

describe('importing problems', () => {
  it('reads its own examples', () => {
    expect(read('fractionOfWhole', IMPORT_EXAMPLES.fractionOfWhole)).toEqual([{ numerator: 3, denominator: 4, whole: 20 }])
    expect(read('multiplying', IMPORT_EXAMPLES.multiplying)).toEqual([{ a: '1/2', b: '3/4' }])
    expect(read('dividing', IMPORT_EXAMPLES.dividing)).toEqual([{ a: '2', b: '1/3' }])
    expect(read('comparing', IMPORT_EXAMPLES.comparing)).toEqual([{ text: '1/2 < 0.75, 2' }])
  })

  it('reads problems the ways people write them', () => {
    const a = { a: '1/2', b: '3/4' }
    const text = '\uFEFF1. 1/2 × 3/4 = ___\r\n2) 1/2x3/4\n• What is ½ * ¾?\n1/2\t3/4\n"1/2","3/4"\n1/2 of 3/4 = 3/8'
    expect(read('multiplying', text)).toEqual([a, a, a, a, a, a])
    expect(read('multiplying', '1½ × 2 2/3')).toEqual([{ a: '1 1/2', b: '2 2/3' }])
    expect(read('dividing', '2 / 1/3\n1 1/2 ÷ 1/4')).toEqual([{ a: '2', b: '1/3' }, { a: '1 1/2', b: '1/4' }])
    expect(read('fractionOfWhole', '3,4,20\n3/4,20')).toEqual(Array(2).fill({ numerator: 3, denominator: 4, whole: 20 }))
  })

  it('reads lists of numbers, negatives and answer keys', () => {
    expect(read('comparing', '−1/2, 0.5\n- 1/4, 3\n1.17, 0.2\n2. 1.17, 0.2\n0.2 < 1/2 = 0.5')).toEqual([
      { text: '-1/2, 0.5' },
      { text: '1/4, 3' },
      { text: '1.17, 0.2' },
      { text: '1.17, 0.2' },
      { text: '0.2 < 1/2 = 0.5' },
    ])
    expect(read('comparing', '1/2')).toEqual([])
    expect(read('comparing', '1/2', 1)).toEqual([{ text: '1/2' }])
    expect(readProblems('comparing', '1 <, 2\n1 << 2\n1 < 2 <').skipped).toHaveLength(3)
  })

  it('reads comparisons from a spreadsheet, however its cells split them', () => {
    const wanted = [{ text: '1 < 2, 1/2, 2.0, 2 = 2.0' }]
    const line = '1>2, 1/2, 2.0, 2=2.0'
    const quoted = line.split(', ').map((cell) => `"${cell}"`).join()
    for (const row of [line, `"${line}"`, quoted, line.replace(/, /g, '\t'), line.replace(/, /g, ';'), `${line},,`, `Q1,"${line}",Friday`]) {
      expect(read('comparing', row), row).toEqual(wanted)
    }
    // Under a header, the first column only numbers the rows.
    expect(readProblems('comparing', '\uFEFF#,Problem\r\n1,1/2 < 3\r\n2,"0.5 = 1/2, 2"\r\n3,1 1/2 > 1,2.5\r\n')).toEqual({
      problems: [{ text: '1/2 < 3' }, { text: '0.5 = 1/2, 2' }, { text: '1 1/2 > 1, 2.5' }],
      skipped: ['#,Problem'],
    })
    // Without one, they're numbers like any other.
    expect(read('comparing', '1, 1/2\n2, 3/4')).toEqual([{ text: '1, 1/2' }, { text: '2, 3/4' }])
  })

  it('gives an AI assistant examples that all import and work', () => {
    for (const kind of ['fractionOfWhole', 'multiplying', 'dividing', 'comparing'] as const) {
      const text = aiInstructions(kind)
      const block = text.slice(text.indexOf('```'))
      const { problems, skipped } = readProblems(kind, block)
      expect(skipped).toEqual([])
      expect(problems).toHaveLength(3)
      expect(isReady({ ...newActivity(kind), problems } as Activity)).toBe(true)
    }
    expect(aiInstructions('comparing', false)).toContain('using 1 to 4 different numbers')
  })

  it('says which lines are not problems, and skips blank ones', () => {
    const { problems, skipped } = readProblems('multiplying', 'Friday review\n\n1/2 × 3/4\n1/2 × 3/4 × 1/5\n1.5 × 2\nbox × fox')
    expect(problems).toHaveLength(1)
    expect(skipped).toEqual(['Friday review', '1/2 × 3/4 × 1/5', '1.5 × 2', 'box × fox'])
  })
})
