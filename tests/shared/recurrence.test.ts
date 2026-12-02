import { describe, expect, it } from 'vitest'
import { firstIndexOnOrAfter, nextOccurrences, occurrenceDate, occurrencesUntil, type RecurrenceRule } from '@shared/recurrence'

const rule = (over: Partial<RecurrenceRule>): RecurrenceRule => ({
  frequency: 'monthly', interval: 1, intervalUnit: 'month', startDate: '2026-01-31', endDate: null, ...over
})

describe('recurrence', () => {
  it('anchors monthly rules on the start date without drift', () => {
    const r = rule({})
    expect(nextOccurrences(r, 0, 4).map((o) => o.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
  })
  it('handles leap years for yearly rules', () => {
    const r = rule({ frequency: 'yearly', startDate: '2024-02-29' })
    expect(occurrenceDate(r, 1)).toBe('2025-02-28')
    expect(occurrenceDate(r, 4)).toBe('2028-02-29')
  })
  it('supports weekly, quarterly and custom intervals', () => {
    expect(occurrenceDate(rule({ frequency: 'weekly', startDate: '2026-03-02' }), 2)).toBe('2026-03-16')
    expect(occurrenceDate(rule({ frequency: 'quarterly', startDate: '2026-01-15' }), 3)).toBe('2026-10-15')
    expect(occurrenceDate(rule({ frequency: 'custom', interval: 10, intervalUnit: 'day', startDate: '2026-03-01' }), 3)).toBe('2026-03-31')
    expect(occurrenceDate(rule({ frequency: 'custom', interval: 2, intervalUnit: 'week', startDate: '2026-03-01' }), 1)).toBe('2026-03-15')
  })
  it('respects the end date', () => {
    const r = rule({ startDate: '2026-01-10', endDate: '2026-03-10' })
    expect(occurrencesUntil(r, 0, '2027-01-01').map((o) => o.index)).toEqual([0, 1, 2])
  })
  it('finds the first occurrence on or after a date', () => {
    const r = rule({ startDate: '2026-01-05' })
    expect(firstIndexOnOrAfter(r, '2026-03-05')).toBe(2)
    expect(firstIndexOnOrAfter(r, '2026-03-06')).toBe(3)
  })
})
