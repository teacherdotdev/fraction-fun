import { describe, expect, it } from 'vitest'
import { fromSnapshot, toSnapshot, UndoHistory } from './undo'

describe('undo', () => {
  it('goes back and forward a step at a time', () => {
    const h = new UndoHistory('a')
    h.change('b')
    h.change('b')
    h.change('c')
    expect([h.undo(), h.undo(), h.undo()]).toEqual(['b', 'a', undefined])
    expect([h.redo(), h.redo(), h.redo()]).toEqual(['b', 'c', undefined])
    h.undo()
    h.change('d')
    expect(h.redo()).toBeUndefined()
    expect(h.undo()).toBe('b')
  })

  it('takes typing without a pause as one step', () => {
    const h = new UndoHistory('')
    h.change('1', 'p0', 0)
    h.change('12', 'p0', 500)
    h.change('123', 'p0', 3000)
    h.change('x', 'p1', 3100)
    expect([h.undo(), h.undo(), h.undo()]).toEqual(['123', '12', ''])
  })

  it('keeps what can be redone when a change follows on by itself', () => {
    const h = new UndoHistory('a')
    h.change('b')
    h.undo()
    h.amend('a ')
    expect(h.redo()).toBe('b')
    expect(h.undo()).toBe('a ')
  })

  it('keeps empty number boxes', () => {
    expect(fromSnapshot(toSnapshot([{ whole: NaN, numerator: 1 }]))).toEqual([{ whole: NaN, numerator: 1 }])
  })
})
