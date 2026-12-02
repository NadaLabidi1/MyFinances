/**
 * Generates plain-language observations from recorded data. Every insight is derived from
 * the numbers passed in; when the data is insufficient for a comparison, no insight is produced.
 */
import { percentChange, share, type BudgetLevel } from './finance'
import type { Insight } from './types'

export interface InsightInput {
  isCurrentMonth: boolean
  income: number
  expense: number
  /** Expenses of the previous month over the same number of days (month-to-date comparison). */
  comparableExpensePrevious: number
  previousSavingsRate: number | null
  savingsRate: number | null
  categories: { name: string; amount: number; comparablePrevious: number }[]
  budgets: { name: string; level: BudgetLevel }[]
  overallBudgetExceeded: boolean
  projection: { applicable: boolean; projectedBalance: number; currentBalance: number } | null
  transactionCount: number
}

const pct = (value: number) => `${Math.round(Math.abs(value) * 100)}%`

export function buildInsights(input: InsightInput, money: (minor: number) => string): Insight[] {
  const out: Insight[] = []
  if (input.transactionCount === 0) return out
  const period = input.isCurrentMonth ? 'this month' : 'in this month'
  const comparison = input.isCurrentMonth ? 'the same point last month' : 'the previous month'

  // Net cash flow.
  const net = input.income - input.expense
  if (input.income > 0 || input.expense > 0) {
    if (net > 0) {
      out.push({ id: 'saved', tone: 'positive', title: `You have saved ${money(net)} ${period}.`, detail: 'Income minus expenses, transfers excluded.' })
    } else if (net < 0) {
      out.push({
        id: 'overspent',
        tone: 'negative',
        title: `You spent ${money(-net)} more than you earned ${period}.`,
        detail: 'Income minus expenses, transfers excluded.'
      })
    }
  }

  // Spending change vs previous month (like-for-like days).
  const change = percentChange(input.expense, input.comparableExpensePrevious)
  if (change !== null && Math.abs(change) >= 0.05 && input.expense > 0) {
    out.push({
      id: 'spending-change',
      tone: change > 0 ? 'negative' : 'positive',
      title: `Spending ${change > 0 ? 'increased' : 'decreased'} by ${pct(change)} compared with ${comparison}.`,
      detail: `${money(input.expense)} against ${money(input.comparableExpensePrevious)}.`
    })
  }

  // Largest category share.
  const sorted = [...input.categories].sort((a, b) => b.amount - a.amount)
  const top = sorted[0]
  if (top && input.expense > 0) {
    const s = share(top.amount, input.expense)
    if (s >= 0.15) {
      out.push({
        id: 'top-category',
        tone: 'neutral',
        title: `${top.name} represents ${pct(s)} of ${input.isCurrentMonth ? 'this month’s' : 'the month’s'} expenses.`,
        detail: `${money(top.amount)} spent.`
      })
    }
  }

  // Biggest category increase.
  const increases = input.categories
    .filter((c) => c.comparablePrevious > 0 && c.amount > c.comparablePrevious)
    .map((c) => ({ ...c, diff: c.amount - c.comparablePrevious, change: percentChange(c.amount, c.comparablePrevious) ?? 0 }))
    .filter((c) => c.change >= 0.25 && c.diff >= input.expense * 0.05)
    .sort((a, b) => b.diff - a.diff)
  if (increases[0] && increases[0].name !== top?.name) {
    const c = increases[0]
    out.push({
      id: 'category-increase',
      tone: 'warning',
      title: `${c.name} spending is up ${pct(c.change)} on ${comparison}.`,
      detail: `${money(c.amount)} against ${money(c.comparablePrevious)}.`
    })
  }

  // Budgets.
  const exceeded = input.budgets.filter((b) => b.level === 'exceeded')
  const warning = input.budgets.filter((b) => b.level === 'warning')
  if (input.overallBudgetExceeded) {
    out.push({ id: 'overall-budget', tone: 'negative', title: 'The overall monthly budget is exceeded.' })
  }
  if (exceeded.length > 0) {
    out.push({
      id: 'budgets-exceeded',
      tone: 'negative',
      title: `${exceeded.length === 1 ? 'One budget is' : `${exceeded.length} budgets are`} over the limit: ${exceeded.map((b) => b.name).join(', ')}.`
    })
  } else if (warning.length > 0) {
    out.push({
      id: 'budgets-warning',
      tone: 'warning',
      title: `${warning.map((b) => b.name).join(', ')} ${warning.length === 1 ? 'has' : 'have'} used over 80% of ${warning.length === 1 ? 'its' : 'their'} budget.`
    })
  }

  // Savings rate trend.
  if (input.savingsRate !== null && input.previousSavingsRate !== null) {
    const diff = input.savingsRate - input.previousSavingsRate
    if (Math.abs(diff) >= 0.05) {
      out.push({
        id: 'savings-rate',
        tone: diff > 0 ? 'positive' : 'negative',
        title: `Savings rate is ${Math.round(input.savingsRate * 100)}%, ${diff > 0 ? 'up' : 'down'} ${Math.round(Math.abs(diff) * 100)} points on last month.`
      })
    }
  }

  // Projection.
  if (input.projection?.applicable) {
    out.push({
      id: 'projection',
      tone: input.projection.projectedBalance >= input.projection.currentBalance ? 'neutral' : 'warning',
      title: `Your projected end-of-month balance is ${money(input.projection.projectedBalance)}.`,
      detail: 'Current balance, plus scheduled recurring items, minus your average daily spending for the days left.'
    })
  }

  return out
}
