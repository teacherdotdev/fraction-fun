import type { Activity } from './activity'
import { parseNumber } from './compare'

/** A line of each kind of activity's problems, for the hint beside Import. */
export const IMPORT_EXAMPLES: Record<Activity['kind'], string> = {
  fractionOfWhole: '3/4 of 20',
  multiplying: '1/2 × 3/4',
  dividing: '2 ÷ 1/3',
  comparing: '1/2, 1.17, 0.2',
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
    if (!raw.trim()) continue
    const problem = readLine(kind, tidy(raw), fewest)
    if (problem) problems.push(problem)
    else skipped.push(raw.trim())
  }
  return { problems: problems as Activity['problems'], skipped }
}
