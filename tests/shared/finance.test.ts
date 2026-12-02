import { describe, expect, it } from 'vitest'
import { budgetChain, budgetStatus, goalProgress, percentChange, projectMonthEnd, savingsRate } from '@shared/finance'
import { buildInsights } from '@shared/insights'
import { resolvePeriod } from '@shared/dates'

describe('budgets', () => {
  it('flags warning at 80% and exceeded above 100%', () => {
    expect(budgetStatus(100000, 79999).level).toBe('ok')
    expect(budgetStatus(100000, 80000).level).toBe('warning')
    expect(budgetStatus(100000, 100000).level).toBe('warning')
    expect(budgetStatus(100000, 100001).level).toBe('exceeded')
  })
  it('does not roll over unless enabled', () => {
    const chain = budgetChain([
      { month: '2026-01', amount: 500000, rollover: false, spent: 300000 },
      { month: '2026-02', amount: 500000, rollover: false, spent: 0 }
    ])
    expect(chain.get('2026-02')!.carriedIn).toBe(0)
  })
  it('rolls unused money forward across consecutive months only when enabled', () => {
    const chain = budgetChain([
      { month: '2026-01', amount: 500000, rollover: false, spent: 300000 },
      { month: '2026-02', amount: 500000, rollover: true, spent: 600000 },
      { month: '2026-03', amount: 500000, rollover: true, spent: 0 }
    ])
    expect(chain.get('2026-02')!.carriedIn).toBe(200000)
    expect(chain.get('2026-02')!.available).toBe(700000)
    expect(chain.get('2026-03')!.carriedIn).toBe(100000)
  })
  it('never carries overspending as debt', () => {
    const chain = budgetChain([
      { month: '2026-01', amount: 100, rollover: true, spent: 500 },
      { month: '2026-02', amount: 100, rollover: true, spent: 0 }
    ])
    expect(chain.get('2026-02')!.carriedIn).toBe(0)
  })
  it('breaks the chain over a gap month', () => {
    const chain = budgetChain([
      { month: '2026-01', amount: 100, rollover: true, spent: 0 },
      { month: '2026-03', amount: 100, rollover: true, spent: 0 }
    ])
    expect(chain.get('2026-03')!.carriedIn).toBe(0)
  })
})

describe('ratios', () => {
  it('computes the savings rate', () => {
    expect(savingsRate(2000000, 1500000)).toBeCloseTo(0.25)
    expect(savingsRate(0, 100)).toBeNull()
  })
  it('computes percent change', () => {
    expect(percentChange(115, 100)).toBeCloseTo(0.15)
    expect(percentChange(5, 0)).toBeNull()
  })
})

describe('savings goals', () => {
  it('recommends a monthly contribution to reach the target on time', () => {
    const g = goalProgress(200000, 1200000, '2026-12-31', '2026-03-15')
    expect(g.monthsLeft).toBe(10)
    expect(g.recommendedMonthly).toBe(100000)
    expect(g.progress).toBeCloseTo(1 / 6)
  })
  it('marks completed and overdue goals', () => {
    expect(goalProgress(1000, 1000, null, '2026-01-01').completed).toBe(true)
    const late = goalProgress(100, 1000, '2026-01-31', '2026-03-01')
    expect(late.overdue).toBe(true)
    expect(late.recommendedMonthly).toBe(900)
  })
})

describe('projection', () => {
  it('projects the month-end balance from recorded data only', () => {
    const p = projectMonthEnd({
      today: '2026-03-10', monthEnd: '2026-03-31', currentBalance: 5_000_000,
      scheduledIncome: 0, scheduledExpenses: 800_000, variableExpensesSoFar: 1_000_000, daysElapsed: 10
    })
    expect(p.remainingDays).toBe(21)
    expect(p.averageDailyVariable).toBe(100_000)
    expect(p.projectedBalance).toBe(5_000_000 - 800_000 - 2_100_000)
  })
})

describe('periods', () => {
  it('resolves presets', () => {
    const now = new Date(2026, 2, 15)
    expect(resolvePeriod('this-month', now)).toEqual({ from: '2026-03-01', to: '2026-03-31' })
    expect(resolvePeriod('last-month', now)).toEqual({ from: '2026-02-01', to: '2026-02-28' })
    expect(resolvePeriod('last-3-months', now)).toEqual({ from: '2026-01-01', to: '2026-03-31' })
    expect(resolvePeriod('last-year', now)).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })
})

describe('insights', () => {
  const money = (m: number) => `${m / 1000} TND`
  it('produces nothing without data', () => {
    expect(buildInsights({
      isCurrentMonth: true, income: 0, expense: 0, comparableExpensePrevious: 0, previousSavingsRate: null, savingsRate: null,
      categories: [], budgets: [], overallBudgetExceeded: false, projection: null, transactionCount: 0
    }, money)).toEqual([])
  })
  it('derives observations from the figures given', () => {
    const insights = buildInsights({
      isCurrentMonth: true, income: 2_000_000, expense: 1_150_000, comparableExpensePrevious: 1_000_000,
      previousSavingsRate: null, savingsRate: null,
      categories: [{ name: 'Restaurants', amount: 230_000, comparablePrevious: 200_000 }, { name: 'Housing', amount: 600_000, comparablePrevious: 600_000 }],
      budgets: [], overallBudgetExceeded: false,
      projection: { applicable: true, projectedBalance: 1_200_000, currentBalance: 1_500_000 }, transactionCount: 12
    }, money)
    const titles = insights.map((i) => i.title)
    expect(titles).toContain('You have saved 850 TND this month.')
    expect(titles).toContain('Spending increased by 15% compared with the same point last month.')
    expect(titles).toContain('Housing represents 52% of this month’s expenses.')
    expect(titles).toContain('Your projected end-of-month balance is 1200 TND.')
  })
})
