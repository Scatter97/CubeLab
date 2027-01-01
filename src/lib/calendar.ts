export const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

/** Local midnight of a `YYYY-MM-DD` day. */
export function parseDateValue(value: string): Date | null {
  const match = DATE_PATTERN.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? null : date
}

/** The local day as `YYYY-MM-DD`. */
export function dateValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export interface MonthCell {
  /** Null for the blanks that fill the first and last week. */
  readonly date: Date | null
  readonly key: string
}

/** The days of a month in whole weeks that start on Sunday. */
export function monthCells(month: Date): MonthCell[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const cells: MonthCell[] = []
  for (let index = 0; index < first.getDay(); index += 1) {
    cells.push({ date: null, key: `blank-${index}` })
  }
  for (let day = 1; day <= count; day += 1) {
    const date = new Date(month.getFullYear(), month.getMonth(), day)
    cells.push({ date, key: dateValue(date) })
  }
  while (cells.length % 7 !== 0) {
    cells.push({ date: null, key: `tail-${cells.length}` })
  }
  return cells
}
