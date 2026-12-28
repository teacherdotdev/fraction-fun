import { describe, expect, it } from 'vitest'
import { toStrand, toText } from './mathStrand'

describe('a problem as math', () => {
  it('goes to beads and back', () => {
    for (const text of ['1<2,1/2,2.0,2=2.0', '-1 1/2<3/4', '1 2', '10 11/12', '', '1>', '1/2/3']) expect(toText(toStrand(text))).toBe(text)
    expect(toText(toStrand('  1 < 2,  1½ '))).toBe('1<2,1 1/2')
  })

  it('makes real fractions', () => {
    expect(toStrand('1 1/2 < 2').map((b) => b.type)).toEqual(['char', 'fraction', 'char', 'char'])
  })
})
