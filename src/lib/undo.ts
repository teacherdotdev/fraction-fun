// Undo and redo in the editor, kept in memory for one visit to the page. It holds whole
// snapshots as text, so two are easy to compare and none shares anything with the live set.

/** Changes in the same group join into one step until there's a pause this long. */
const PAUSE = 1000

export class UndoHistory {
  private past: string[] = []
  private future: string[] = []
  private group: string | undefined
  private changedAt = 0
  private present: string

  constructor(start: string) {
    this.present = start
  }

  /** Things now look like `next`: a new step, or more of the newest one when it's the same typing. */
  change(next: string, group?: string, now = Date.now()) {
    if (next === this.present) return
    const joins = group !== undefined && group === this.group && now - this.changedAt < PAUSE
    if (!joins) {
      this.past.push(this.present)
      if (this.past.length > 200) this.past.shift()
    }
    this.present = next
    this.future = []
    this.group = group
    this.changedAt = now
  }

  /** A change that follows on by itself, like spaces being evened out: part of the newest step. */
  amend(next: string) {
    this.present = next
  }

  undo(): string | undefined {
    return this.go(this.past, this.future)
  }

  redo(): string | undefined {
    return this.go(this.future, this.past)
  }

  private go(from: string[], to: string[]): string | undefined {
    const there = from.pop()
    if (there === undefined) return undefined
    to.push(this.present)
    this.present = there
    this.group = undefined
    return there
  }
}

/** Empty number boxes are NaN, which JSON would lose. */
const EMPTY = '\0empty'
export const toSnapshot = (value: unknown) => JSON.stringify(value, (_, v) => (typeof v === 'number' && Number.isNaN(v) ? EMPTY : v))
export const fromSnapshot = (text: string): unknown => JSON.parse(text, (_, v) => (v === EMPTY ? NaN : v))
