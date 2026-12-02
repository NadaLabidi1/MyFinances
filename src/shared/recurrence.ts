/**
 * Recurrence maths. Occurrence n is always computed from the start date, never from the
 * previous occurrence, so monthly rules anchored on the 31st land on the last day of short
 * months and return to the 31st afterwards (Jan 31 → Feb 28 → Mar 31).
 */
import { addDays, addMonths, addYears } from 'date-fns'
import { fromIso, toIso, type IsoDate } from './dates'

export const FREQUENCIES = ['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom'] as const
export type Frequency = (typeof FREQUENCIES)[number]

export const INTERVAL_UNITS = ['day', 'week', 'month', 'year'] as const
export type IntervalUnit = (typeof INTERVAL_UNITS)[number]

export interface RecurrenceRule {
  frequency: Frequency
  /** Used only when frequency is 'custom'. */
  interval: number
  intervalUnit: IntervalUnit
  startDate: IsoDate
  endDate: IsoDate | null
}

export function occurrenceDate(rule: RecurrenceRule, index: number): IsoDate {
  const start = fromIso(rule.startDate)
  switch (rule.frequency) {
    case 'daily':
      return toIso(addDays(start, index))
    case 'weekly':
      return toIso(addDays(start, 7 * index))
    case 'monthly':
      return toIso(addMonths(start, index))
    case 'quarterly':
      return toIso(addMonths(start, 3 * index))
    case 'yearly':
      return toIso(addYears(start, index))
    case 'custom': {
      const step = Math.max(1, Math.floor(rule.interval)) * index
      switch (rule.intervalUnit) {
        case 'day':
          return toIso(addDays(start, step))
        case 'week':
          return toIso(addDays(start, 7 * step))
        case 'month':
          return toIso(addMonths(start, step))
        case 'year':
          return toIso(addYears(start, step))
      }
    }
  }
}

/** True when occurrence `index` exists (is on or before the end date, if any). */
export function occurrenceExists(rule: RecurrenceRule, index: number): boolean {
  if (index < 0) return false
  return rule.endDate === null || occurrenceDate(rule, index) <= rule.endDate
}

export interface Occurrence {
  index: number
  date: IsoDate
}

/**
 * Occurrences from `fromIndex` whose date is ≤ `until`, capped at `limit`.
 */
export function occurrencesUntil(rule: RecurrenceRule, fromIndex: number, until: IsoDate, limit = 500): Occurrence[] {
  const out: Occurrence[] = []
  for (let i = fromIndex; out.length < limit; i++) {
    if (!occurrenceExists(rule, i)) break
    const date = occurrenceDate(rule, i)
    if (date > until) break
    out.push({ index: i, date })
  }
  return out
}

/** Next `count` occurrences starting at `fromIndex`, regardless of date. */
export function nextOccurrences(rule: RecurrenceRule, fromIndex: number, count: number): Occurrence[] {
  const out: Occurrence[] = []
  for (let i = fromIndex; out.length < count; i++) {
    if (!occurrenceExists(rule, i)) break
    out.push({ index: i, date: occurrenceDate(rule, i) })
  }
  return out
}

/** Index of the first occurrence on or after `date` (used when a rule's start date is moved). */
export function firstIndexOnOrAfter(rule: RecurrenceRule, date: IsoDate, maxIterations = 10_000): number {
  for (let i = 0; i < maxIterations; i++) {
    if (occurrenceDate(rule, i) >= date) return i
  }
  return maxIterations
}

export function describeRecurrence(rule: Pick<RecurrenceRule, 'frequency' | 'interval' | 'intervalUnit'>): string {
  switch (rule.frequency) {
    case 'daily':
      return 'Every day'
    case 'weekly':
      return 'Every week'
    case 'monthly':
      return 'Every month'
    case 'quarterly':
      return 'Every 3 months'
    case 'yearly':
      return 'Every year'
    case 'custom': {
      const n = Math.max(1, rule.interval)
      return n === 1 ? `Every ${rule.intervalUnit}` : `Every ${n} ${rule.intervalUnit}s`
    }
  }
}

/** Approximate number of occurrences per month, used to normalise recurring costs. */
export function occurrencesPerMonth(rule: Pick<RecurrenceRule, 'frequency' | 'interval' | 'intervalUnit'>): number {
  switch (rule.frequency) {
    case 'daily':
      return 365.25 / 12
    case 'weekly':
      return 52.1775 / 12
    case 'monthly':
      return 1
    case 'quarterly':
      return 1 / 3
    case 'yearly':
      return 1 / 12
    case 'custom': {
      const n = Math.max(1, rule.interval)
      const perUnit = { day: 365.25 / 12, week: 52.1775 / 12, month: 1, year: 1 / 12 }[rule.intervalUnit]
      return perUnit / n
    }
  }
}
