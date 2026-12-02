/**
 * Calendar dates are ISO strings ("YYYY-MM-DD") and months are "YYYY-MM".
 * Dates carry no time zone: a transaction on 2026-03-01 is on that day wherever the
 * computer is. All arithmetic goes through date-fns on local Date objects.
 */
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  endOfMonth,
  endOfYear,
  format,
  isValid,
  parse,
  startOfMonth,
  startOfYear,
  subMonths,
  subYears
} from 'date-fns'

export type IsoDate = string
export type IsoMonth = string

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const ISO_MONTH_RE = /^\d{4}-\d{2}$/

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false
  const d = parse(value, 'yyyy-MM-dd', new Date())
  return isValid(d) && format(d, 'yyyy-MM-dd') === value
}

export function isIsoMonth(value: string): boolean {
  return ISO_MONTH_RE.test(value) && Number(value.slice(5)) >= 1 && Number(value.slice(5)) <= 12
}

export function fromIso(date: IsoDate): Date {
  return parse(date, 'yyyy-MM-dd', new Date())
}

export function toIso(date: Date): IsoDate {
  return format(date, 'yyyy-MM-dd')
}

export function todayIso(now: Date = new Date()): IsoDate {
  return toIso(now)
}

export function monthOf(date: IsoDate): IsoMonth {
  return date.slice(0, 7)
}

export function currentMonth(now: Date = new Date()): IsoMonth {
  return format(now, 'yyyy-MM')
}

export function monthStart(month: IsoMonth): IsoDate {
  return `${month}-01`
}

export function monthEnd(month: IsoMonth): IsoDate {
  return toIso(endOfMonth(fromIso(monthStart(month))))
}

export function addMonthsToMonth(month: IsoMonth, n: number): IsoMonth {
  return format(addMonths(fromIso(monthStart(month)), n), 'yyyy-MM')
}

export function addDaysIso(date: IsoDate, n: number): IsoDate {
  return toIso(addDays(fromIso(date), n))
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return differenceInCalendarDays(fromIso(to), fromIso(from))
}

export function monthsBetween(from: IsoMonth, to: IsoMonth): number {
  return differenceInCalendarMonths(fromIso(monthStart(to)), fromIso(monthStart(from)))
}

/** Inclusive list of months from `from` to `to`. */
export function monthRange(from: IsoMonth, to: IsoMonth): IsoMonth[] {
  const out: IsoMonth[] = []
  const count = monthsBetween(from, to)
  for (let i = 0; i <= count; i++) out.push(addMonthsToMonth(from, i))
  return out
}

export function daysInMonth(month: IsoMonth): number {
  return Number(monthEnd(month).slice(8))
}

export function minDate(a: IsoDate, b: IsoDate): IsoDate {
  return a < b ? a : b
}

export function maxDate(a: IsoDate, b: IsoDate): IsoDate {
  return a > b ? a : b
}

// ─── Periods ───────────────────────────────────────────────────────────────

export interface DateRange {
  from: IsoDate
  to: IsoDate
}

export const PERIOD_PRESETS = [
  'this-month',
  'last-month',
  'last-3-months',
  'last-6-months',
  'last-12-months',
  'this-year',
  'last-year',
  'custom'
] as const
export type PeriodPreset = (typeof PERIOD_PRESETS)[number]

export const PERIOD_LABELS: Record<PeriodPreset, string> = {
  'this-month': 'This month',
  'last-month': 'Last month',
  'last-3-months': 'Last 3 months',
  'last-6-months': 'Last 6 months',
  'last-12-months': 'Last 12 months',
  'this-year': 'This year',
  'last-year': 'Last year',
  custom: 'Custom range'
}

/**
 * Resolve a preset into a concrete inclusive range. "Last N months" includes the current
 * month and the N−1 before it, which matches how people read "my last 3 months".
 */
export function resolvePeriod(preset: PeriodPreset, now: Date = new Date(), custom?: DateRange): DateRange {
  switch (preset) {
    case 'this-month':
      return { from: toIso(startOfMonth(now)), to: toIso(endOfMonth(now)) }
    case 'last-month': {
      const d = subMonths(now, 1)
      return { from: toIso(startOfMonth(d)), to: toIso(endOfMonth(d)) }
    }
    case 'last-3-months':
      return { from: toIso(startOfMonth(subMonths(now, 2))), to: toIso(endOfMonth(now)) }
    case 'last-6-months':
      return { from: toIso(startOfMonth(subMonths(now, 5))), to: toIso(endOfMonth(now)) }
    case 'last-12-months':
      return { from: toIso(startOfMonth(subMonths(now, 11))), to: toIso(endOfMonth(now)) }
    case 'this-year':
      return { from: toIso(startOfYear(now)), to: toIso(endOfYear(now)) }
    case 'last-year': {
      const d = subYears(now, 1)
      return { from: toIso(startOfYear(d)), to: toIso(endOfYear(d)) }
    }
    case 'custom':
      if (!custom) throw new Error('A custom period needs a date range')
      return custom
  }
}

// ─── Display ───────────────────────────────────────────────────────────────

export const DATE_FORMATS = ['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd', 'd MMM yyyy'] as const
export type DateFormat = (typeof DATE_FORMATS)[number]

export function formatDate(date: IsoDate, pattern: DateFormat | string = 'd MMM yyyy'): string {
  return format(fromIso(date), pattern)
}

export function formatMonth(month: IsoMonth, pattern = 'MMMM yyyy'): string {
  return format(fromIso(monthStart(month)), pattern)
}

/** "Today", "Yesterday", "Tomorrow" or the formatted date. */
export function formatRelativeDay(date: IsoDate, today: IsoDate, pattern: DateFormat | string = 'd MMM yyyy'): string {
  const diff = daysBetween(today, date)
  if (diff === 0) return 'Today'
  if (diff === -1) return 'Yesterday'
  if (diff === 1) return 'Tomorrow'
  return formatDate(date, pattern)
}
