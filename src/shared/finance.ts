/**
 * Pure financial calculations shared by the main process (services) and the UI.
 * Inputs and outputs are integer minor units unless stated otherwise.
 */
import { addMonthsToMonth, daysBetween, monthOf, monthsBetween, type IsoDate, type IsoMonth } from './dates'

// ─── Ratios ────────────────────────────────────────────────────────────────

/** Savings rate as a fraction (0.25 = 25%). Null when there is no income to compare against. */
export function savingsRate(income: number, expenses: number): number | null {
  if (income <= 0) return null
  return (income - expenses) / income
}

/** Relative change from `previous` to `current` as a fraction. Null when previous is 0. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null
  return (current - previous) / Math.abs(previous)
}

export function share(part: number, total: number): number {
  return total === 0 ? 0 : part / total
}

// ─── Budgets ───────────────────────────────────────────────────────────────

export const BUDGET_WARNING_THRESHOLD = 0.8

export type BudgetLevel = 'ok' | 'warning' | 'exceeded'

export interface BudgetStatus {
  /** Amount set for the month. */
  amount: number
  /** Unused amount carried from the previous month (only when rollover is on). */
  carriedIn: number
  /** amount + carriedIn. */
  available: number
  spent: number
  /** available − spent; negative when over budget. */
  remaining: number
  /** spent / available, 0 when nothing is available and nothing spent. */
  utilization: number
  level: BudgetLevel
}

export function budgetLevel(spent: number, available: number): BudgetLevel {
  if (available <= 0) return spent > 0 ? 'exceeded' : 'ok'
  if (spent > available) return 'exceeded'
  if (spent >= available * BUDGET_WARNING_THRESHOLD) return 'warning'
  return 'ok'
}

export function budgetStatus(amount: number, spent: number, carriedIn = 0): BudgetStatus {
  const available = amount + carriedIn
  const remaining = available - spent
  const utilization = available > 0 ? spent / available : spent > 0 ? Infinity : 0
  return { amount, carriedIn, available, spent, remaining, utilization, level: budgetLevel(spent, available) }
}

export interface BudgetMonthInput {
  month: IsoMonth
  amount: number
  rollover: boolean
  spent: number
}

/**
 * Walk a chain of consecutive monthly budgets for one category and compute each month's
 * status. Unused money carries forward only into a month whose budget has rollover enabled,
 * and only from the immediately preceding month. Overspending is never carried as debt.
 */
export function budgetChain(months: BudgetMonthInput[]): Map<IsoMonth, BudgetStatus> {
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month))
  const out = new Map<IsoMonth, BudgetStatus>()
  let previous: { month: IsoMonth; status: BudgetStatus } | null = null
  for (const m of sorted) {
    let carriedIn = 0
    if (m.rollover && previous && addMonthsToMonth(previous.month, 1) === m.month) {
      carriedIn = Math.max(0, previous.status.remaining)
    }
    const status = budgetStatus(m.amount, m.spent, carriedIn)
    out.set(m.month, status)
    previous = { month: m.month, status }
  }
  return out
}

// ─── Savings goals ─────────────────────────────────────────────────────────

export interface GoalProgress {
  current: number
  target: number
  remaining: number
  /** 0..1, capped at 1. */
  progress: number
  completed: boolean
  /** Months left until the target date (counting the current month). Null without a date. */
  monthsLeft: number | null
  /** Amount to set aside per month to reach the target on time. Null without a date or when done. */
  recommendedMonthly: number | null
  overdue: boolean
}

export function goalProgress(current: number, target: number, targetDate: IsoDate | null, today: IsoDate): GoalProgress {
  const remaining = Math.max(0, target - current)
  const progress = target > 0 ? Math.min(1, Math.max(0, current / target)) : 0
  const completed = target > 0 && current >= target
  let monthsLeft: number | null = null
  let recommendedMonthly: number | null = null
  let overdue = false
  if (targetDate) {
    overdue = !completed && targetDate < today
    // Months remaining including the current one: a goal due later this month leaves one month to save.
    monthsLeft = Math.max(0, monthsBetween(monthOf(today), monthOf(targetDate)) + 1)
    if (!completed) recommendedMonthly = monthsLeft > 0 && !overdue ? Math.ceil(remaining / monthsLeft) : remaining
  }
  return { current, target, remaining, progress, completed, monthsLeft, recommendedMonthly, overdue }
}

// ─── Projection ────────────────────────────────────────────────────────────

export interface MonthProjectionInput {
  today: IsoDate
  monthEnd: IsoDate
  /** Current total balance across accounts, in base currency. */
  currentBalance: number
  /** Scheduled recurring income still due this month (not yet recorded). */
  scheduledIncome: number
  /** Scheduled recurring expenses still due this month (not yet recorded). */
  scheduledExpenses: number
  /** Expenses recorded this month that did not come from a recurring rule. */
  variableExpensesSoFar: number
  /** Days elapsed in the month including today. */
  daysElapsed: number
}

export interface MonthProjection {
  projectedBalance: number
  scheduledNet: number
  averageDailyVariable: number
  remainingDays: number
  projectedVariable: number
}

/**
 * End-of-month balance = current balance
 *   + recurring items still scheduled this month
 *   − (average daily non-recurring spending so far × days left).
 * Every input comes from recorded data; nothing is assumed.
 */
export function projectMonthEnd(input: MonthProjectionInput): MonthProjection {
  const remainingDays = Math.max(0, daysBetween(input.today, input.monthEnd))
  const averageDailyVariable = input.daysElapsed > 0 ? input.variableExpensesSoFar / input.daysElapsed : 0
  const projectedVariable = Math.round(averageDailyVariable * remainingDays)
  const scheduledNet = input.scheduledIncome - input.scheduledExpenses
  return {
    projectedBalance: input.currentBalance + scheduledNet - projectedVariable,
    scheduledNet,
    averageDailyVariable: Math.round(averageDailyVariable),
    remainingDays,
    projectedVariable
  }
}

// ─── Balances ──────────────────────────────────────────────────────────────

export interface LedgerFlows {
  income: number
  expense: number
  transferOut: number
  transferIn: number
}

/** Account balance in the account's own currency. */
export function accountBalance(initialBalance: number, flows: LedgerFlows): number {
  return initialBalance + flows.income - flows.expense - flows.transferOut + flows.transferIn
}

export function netWorth(assets: number, liabilities: number): number {
  return assets - liabilities
}
