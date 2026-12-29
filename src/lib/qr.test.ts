import { describe, expect, it } from 'vitest'
import { makeQr } from './qr'

describe('makeQr', () => {
  it('draws a code with a margin of four modules', () => {
    const qr = makeQr('https://example.com/activity?a=F1abc')!
    // The smallest codes are 21 modules, growing by 4.
    expect((qr.size - 8 - 21) % 4).toBe(0)
    expect(qr.path.startsWith('M4 4h1v1h-1z')).toBe(true)
  })

  it('gives nothing for a link too long for a code', () => {
    expect(makeQr('x'.repeat(3000))).toBeNull()
  })
})
