// The kinds of fraction practice, in the order the New activity menu lists them.
// Each has its own problems, problem settings and student screens.

export type KindName = 'fractionOfWhole' | 'multiplying' | 'dividing' | 'comparing'

export type Kind = {
  name: KindName
  /** In the New activity menu, and an untitled activity's name. */
  title: string
  /** Under the title in the New activity menu. */
  tagline: string
}

export const KINDS: Kind[] = [
  {
    name: 'fractionOfWhole',
    title: 'Fraction of a whole',
    tagline: 'Cut a food into equal groups and share its toppings to find ¾ of 24.',
  },
  {
    name: 'multiplying',
    title: 'Multiplying fractions',
    tagline: 'Slide a see-through overlay onto shaded squares and count the cells to find ⅔ × ¾.',
  },
  {
    name: 'dividing',
    title: 'Dividing fractions',
    tagline: 'Build wholes, cut them into strips and count the groups to find 2 ÷ ¾.',
  },
  {
    name: 'comparing',
    title: 'Comparing numbers',
    tagline: 'Build fractions and decimals, plot them on a number line and compare ⅓ and 0.4.',
  },
]

export const kind = (name: KindName): Kind => KINDS.find((k) => k.name === name) ?? KINDS[0]
