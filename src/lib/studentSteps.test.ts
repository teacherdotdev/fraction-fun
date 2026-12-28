import { describe, expect, it } from 'vitest'
import { newActivity, type CompareActivity, type DivisionActivity, type FractionActivity } from './activity'
import { studentSteps } from './studentSteps'

const text = (...args: Parameters<typeof studentSteps>) => studentSteps(...args).map((step) => step.text).join(' ')
const pictures = (...args: Parameters<typeof studentSteps>) => studentSteps(...args).map((step) => step.picture)

describe('what students do', () => {
  it('uses the words of the activity’s food', () => {
    const a = newActivity('fractionOfWhole') as FractionActivity
    expect(text({ ...a, item: 'cake' })).toContain('Cut the cake into equal groups. Share out the candles.')
    expect(text({ ...a, item: 'mixed' })).toContain('Cut the food into equal groups. Share out the toppings.')
  })

  it('only compares when Compare numbers is on', () => {
    const a = newActivity('comparing') as CompareActivity
    expect(pictures(a)).toContain('compare')
    expect(pictures({ ...a, compare: false })).not.toContain('compare')
  })

  it('only measures leftovers when a problem can have some', () => {
    const a = newActivity('dividing') as DivisionActivity
    const whole = { ...a, problems: [{ a: '2', b: '1/3' }] }
    const some = { ...a, problems: [...whole.problems, { a: '2', b: '3/4' }] }
    expect(pictures(whole)).not.toContain('leftover')
    expect(pictures(some)).toContain('leftover')
    // Each student's own problems come from the settings, not the set.
    const plan = { ...a.plan, unitOnly: false, noLeftovers: false }
    expect(pictures({ ...whole, perStudent: true, plan })).toContain('leftover')
    expect(pictures({ ...some, perStudent: true, plan: { ...plan, noLeftovers: true } })).not.toContain('leftover')
  })
})
