import type { Activity } from './activity'
import { parseNumber } from './compare'
import { MAX_WHOLE } from './problem'

/** A line of each kind of activity's problems, for the hint beside Import. */
export const IMPORT_EXAMPLES: Record<Activity['kind'], string> = {
  fractionOfWhole: '3/4 of 20',
  multiplying: '1/2 × 3/4',
  dividing: '2 ÷ 1/3',
  comparing: '1/2, 1.17, 0.2',
}

/** What an AI assistant has to know to write problems the activity can use. */
const RULES: Record<Activity['kind'], { about: string; rules: string[]; examples: string[] }> = {
  fractionOfWhole: {
    about: 'finding a fraction of a whole number',
    rules: [
      'Write each problem as a fraction, the word "of", and a whole number.',
      'Denominators go from 2 to 12, and every fraction is less than 1.',
      `The whole number is at most ${MAX_WHOLE} and divides evenly by the denominator.`,
    ],
    examples: ['3/4 of 20', '1/2 of 8', '2/5 of 30'],
  },
  multiplying: {
    about: 'multiplying fractions',
    rules: [
      'Write each problem as two numbers with × between them.',
      'Each number is a fraction, a mixed number like 2 1/3, or a whole number. No decimals.',
      'Denominators go from 1 to 12. Write anything greater than 1 as a mixed or whole number, never an improper fraction.',
      'Only one of the two numbers can be a mixed or whole number, and its whole part is at most 3.',
    ],
    examples: ['1/2 × 3/4', '2 1/3 × 1/2', '2/3 × 3'],
  },
  dividing: {
    about: 'dividing by a fraction',
    rules: [
      'Write each problem as two numbers with ÷ between them.',
      'The first number is a whole number, fraction or mixed number, at most 10. Write anything greater than 1 as a mixed or whole number, never an improper fraction.',
      'The second number is a fraction no greater than 1. No decimals.',
      'Denominators go from 1 to 12.',
      'If the first number has a fraction, the second number’s denominator is a multiple of its denominator: 1 1/2 ÷ 1/4 works, 1 1/2 ÷ 1/3 doesn’t.',
    ],
    examples: ['2 ÷ 1/3', '3/4 ÷ 1/8', '1 1/2 ÷ 1/4'],
  },
  comparing: {
    about: 'placing numbers on a number line',
    rules: [
      'Numbers can be fractions, mixed numbers like 1 1/2, whole numbers or decimals, from -10 to 10, but not 0.',
      'Denominators go from 2 to 12. Write anything greater than 1 as a mixed number, whole number or decimal, never an improper fraction.',
      'Decimals have at most 3 places and no zeros at the end: 0.5, not 0.50.',
      'Don’t repeat a number in a problem. Equal numbers written differently, like 1/2 and 0.5, are fine.',
    ],
    examples: ['1/2, 1.17, 0.2', '3/4, 0.75', '-1 1/2, 2, 0.6'],
  },
}

const RULES_START = 'Follow these rules, because I’ll import the problems into an app:'

/** The instructions themselves, pasted back by mistake: their examples aren't an answer. */
export const isAiInstructions = (text: string) => text.includes(RULES_START)

/** Instructions to give an AI assistant, so its answer can be pasted straight in. */
export function aiInstructions(kind: Activity['kind'], compare = true): string {
  const { about, rules, examples } = RULES[kind]
  const list =
    kind === 'comparing'
      ? [`Write each problem as a list of ${compare ? '2' : '1'} to 4 numbers with commas between them.`, ...rules]
      : rules
  return [
    `Write math problems for my students about ${about}${kind === 'comparing' && compare ? ' and comparing them' : ''}.`,
    '',
    'If I haven’t said how many problems I want, what grade they’re for or what to focus on, ask me first.',
    '',
    RULES_START,
    ...['Put one problem on each line, with nothing else on the line: no numbering, answers or words.', ...list].map((rule) => `- ${rule}`),
    '- Give me all the problems in one code block, so I can copy them.',
    '',
    'For example:',
    '```',
    ...examples,
    '```',
  ].join('\n')
}

const COLUMNS = '[,;\\t]'
const SIDES = {
  fractionOfWhole: new RegExp(`\\s+of\\s+|\\s*[×x*·]\\s*|\\s*${COLUMNS}\\s*`, 'i'),
  multiplying: new RegExp(`\\s+of\\s+|\\s*[×x*·]\\s*|\\s*${COLUMNS}\\s*`, 'i'),
  // A slash with spaces around it divides; one without is a fraction's.
  dividing: new RegExp(`\\s*÷\\s*|\\s+/\\s+|\\s*${COLUMNS}\\s*`),
}

/** "3", "2/3" or "1 1/2". Whether the activity can use it is for the editor to say. */
const isNumber = (text: string) => /^(\d+|\d+\/\d+|\d+ \d+\/\d+)$/.test(text)

/** A line without what isn't the problem: its list number or bullet, quotes, "What is" and "?". */
function tidy(line: string): string {
  return line
    .replace(/(\d?)([¼-¾⅐-⅞])/g, (_, whole: string, part: string) => `${whole && whole + ' '}${part.normalize('NFKD')}`)
    .replace(/⁄/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/["“”?]/g, '')
    .trim()
    .replace(/^(\d+[.)]|[-*•])\s+/, '')
    .replace(/^what is\s+/i, '')
    .replace(/ +/g, ' ')
    .trim()
}

function readLine(kind: Activity['kind'], line: string, fewest: number): Activity['problems'][number] | null {
  if (kind === 'comparing') {
    // A list, or an answer key: "0.2 < 1/2 < 1.17".
    const numbers = line.split(/[,;\t<>=]/).map((part) => part.trim()).filter(Boolean)
    return numbers.length >= fewest && numbers.every((n) => parseNumber(n)) ? { numbers } : null
  }
  // An answer after it isn't kept: the editor works it out.
  const parts = line.replace(/\s*=.*$/, '').split(SIDES[kind]).map((part) => part.trim())
  if (kind === 'fractionOfWhole') {
    const [numerator, denominator, whole] = parts.length === 2 ? [...parts[0].split('/'), parts[1]] : parts
    const numbers = [numerator, denominator, whole]
    if (parts.length > 3 || !numbers.every((n) => n !== undefined && /^\d+$/.test(n))) return null
    return { numerator: Number(numerator), denominator: Number(denominator), whole: Number(whole) }
  }
  return parts.length === 2 && parts.every(isNumber) ? { a: parts[0], b: parts[1] } : null
}

/**
 * The problems in some pasted text or a file, one to a line, as people write them:
 * "1. 1/2 × 3/4 = ___", "1/2 x 3/4" or two spreadsheet columns. Lines that aren't
 * problems come back as they were.
 */
export function readProblems(kind: Activity['kind'], text: string, fewest = 2): { problems: Activity['problems']; skipped: string[] } {
  const problems: Activity['problems'][number][] = []
  const skipped: string[] = []
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    // Blank, or the edge of a code block copied from an AI assistant.
    if (!raw.trim() || /^\s*```\w*\s*$/.test(raw)) continue
    const problem = readLine(kind, tidy(raw), fewest)
    if (problem) problems.push(problem)
    else skipped.push(raw.trim())
  }
  return { problems: problems as Activity['problems'], skipped }
}
