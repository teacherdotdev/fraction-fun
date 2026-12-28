import type { Activity } from './activity'
import { hasLeftover, parseDivisionRow } from './division'
import { ITEM_WORDS } from './items'

/** The picture beside a step, drawn by StudentSteps.svelte. */
export type StepPicture =
  | 'cutFood' | 'shareToppings' | 'countGroup' | 'pickGroups'
  | 'shadeSquare' | 'shadeOverlay' | 'slide' | 'countCells'
  | 'buildDividend' | 'cutStrips' | 'makeGroups' | 'leftover'
  | 'cutWholes' | 'shadeToDot' | 'nameDot' | 'compare'

export type StudentStep = { picture: StepPicture; text: string }

/** What a student does in one of the activity's problems, in order, for the teacher to read. */
export function studentSteps(activity: Activity): StudentStep[] {
  switch (activity.kind) {
    case 'fractionOfWhole': {
      const { name, toppings } =
        activity.item === 'mixed' ? { name: 'food', toppings: 'toppings' } : ITEM_WORDS[activity.item]
      return [
        { picture: 'cutFood', text: `Cut the ${name} into equal groups.` },
        { picture: 'shareToppings', text: `Share out the ${toppings}.` },
        { picture: 'countGroup', text: `Count the ${toppings} in one group.` },
        { picture: 'pickGroups', text: 'Pick as many groups as the fraction says.' },
      ]
    }
    case 'multiplying':
      return [
        { picture: 'shadeSquare', text: 'Cut a square into strips and shade one number.' },
        { picture: 'shadeOverlay', text: 'Cut and shade a see-through overlay for the other.' },
        { picture: 'slide', text: 'Slide the overlay onto the square.' },
        { picture: 'countCells', text: 'Count all the cells, then the ones where the colors overlap.' },
      ]
    case 'dividing':
      return [
        { picture: 'buildDividend', text: 'Build the first number from wholes.' },
        { picture: 'cutStrips', text: 'Build it again in strips that fit the second number.' },
        { picture: 'makeGroups', text: 'Make groups the size of the second number.' },
        ...(canHaveLeftovers(activity)
          ? [{ picture: 'leftover' as const, text: 'Measure what’s left over as part of a group.' }]
          : []),
      ]
    case 'comparing':
      return [
        { picture: 'cutWholes', text: 'Add wholes and cut the last one into strips.' },
        { picture: 'shadeToDot', text: 'Shade up to the number to put its dot on the line.' },
        { picture: 'nameDot', text: 'Type the dot’s number, then start the next one.' },
        ...(activity.compare
          ? [{ picture: 'compare' as const, text: 'Compare pairs of numbers with <, = or >.' }]
          : []),
      ]
  }
}

/** Whether any problem leaves some over: the set's own or, when they're made for each student, any that could be. */
function canHaveLeftovers(activity: Extract<Activity, { kind: 'dividing' }>): boolean {
  const { plan, perStudent, problems } = activity
  if (perStudent || !problems.length) return !plan.noLeftovers && !plan.unitOnly
  return problems.some((row) => {
    const problem = parseDivisionRow(row)
    return !!problem && hasLeftover(problem)
  })
}
