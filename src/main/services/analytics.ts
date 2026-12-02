/**
 * Aggregations for the Overview and Analytics pages. Income and expenses use the TND base
 * amounts recorded with each transaction; balances are valued with the configured rate on each date.
 * Transfers never appear in income or expense figures.
 */
import type { Database } from '../db/database'
import { BASE_CURRENCY, convertMinor, formatMoney, type Currency } from '@shared/money'
import {
  addDaysIso,
  addMonthsToMonth,
  currentMonth,
  daysBetween,
  maxDate,
  minDate,
  monthEnd,
  monthOf,
  monthRange,
  monthStart,
  todayIso,
  type IsoDate,
  type IsoMonth
} from '@shared/dates'
import { budgetLevel, percentChange, projectMonthEnd, savingsRate, share } from '@shared/finance'
import { buildInsights } from '@shared/insights'
import type { AnalyticsSummary, BalancePoint, CategorySpend, DailySpend, Insight, MonthlyFlow, Overview } from '@shared/types'
import { getBudgetMonth, spendingByTopCategory } from './budgets'
import { listGoals } from './goals'
import { makeValuer } from './rates'
import { upcoming } from './recurring'
import { getSettings } from './settings'

// ─── Helpers ───────────────────────────────────────────────────────────────

function flows(db: Database, from: IsoDate, to: IsoDate): { income: number; expense: number; count: number } {
  const r = db.get<{ income: number | null; expense: number | null; count: number }>(
    `SELECT SUM(CASE WHEN type = 'income' THEN base_amount END) AS income,
            SUM(CASE WHEN type = 'expense' THEN base_amount END) AS expense,
            COUNT(*) AS count
     FROM transactions WHERE date BETWEEN ? AND ?`,
    [from, to]
  )!
  return { income: r.income ?? 0, expense: r.expense ?? 0, count: r.count }
}

/** Rate lookup over the full rate history, for valuing balances on many dates efficiently. */
export function rateTimeline(db: Database) {
  const rows = db.all<{ currency: Currency; rate: number; effective_date: string }>(
    'SELECT currency, rate, effective_date FROM exchange_rates ORDER BY currency, effective_date'
  )
  const byCurrency = new Map<Currency, { date: string; rate: number }[]>()
  for (const r of rows) {
    if (!byCurrency.has(r.currency)) byCurrency.set(r.currency, [])
    byCurrency.get(r.currency)!.push({ date: r.effective_date, rate: r.rate })
  }
  const missing = new Set<Currency>()
  const rateAt = (currency: Currency, date: string): number | null => {
    if (currency === BASE_CURRENCY) return 1_000_000
    const list = byCurrency.get(currency)
    if (!list) return null
    let lo = 0
    let hi = list.length - 1
    let found: number | null = null
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (list[mid].date <= date) {
        found = list[mid].rate
        lo = mid + 1
      } else hi = mid - 1
    }
    return found
  }
  const toBase = (amount: number, currency: Currency, date: string): number | null => {
    const rate = rateAt(currency, date)
    if (rate === null) {
      missing.add(currency)
      return null
    }
    return convertMinor(amount, currency, BASE_CURRENCY, rate)
  }
  return { rateAt, toBase, missing }
}

// ─── Overview ──────────────────────────────────────────────────────────────

export function getOverview(db: Database, month: IsoMonth, today = todayIso()): Overview {
  const isCurrent = month === monthOf(today)
  const start = monthStart(month)
  const end = monthEnd(month)
  const asOf = isCurrent ? today : end < today ? end : today
  const valuer = makeValuer(db, asOf)

  const balances = db.all<{ type: string; currency: Currency; balance: number }>(
    `SELECT a.type, a.currency, (
        CASE WHEN a.opening_date <= @asOf THEN a.initial_balance ELSE 0 END
        + IFNULL((SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END) FROM transactions t WHERE t.account_id = a.id AND t.date <= @asOf), 0)
        + IFNULL((SELECT SUM(t.to_amount) FROM transactions t WHERE t.type = 'transfer' AND t.to_account_id = a.id AND t.date <= @asOf), 0)
      ) AS balance
     FROM accounts a WHERE a.opening_date <= @asOf`,
    { asOf }
  )
  let totalBalance = 0
  let totalSavings = 0
  for (const b of balances) {
    const v = valuer.value(b.balance, b.currency) ?? 0
    totalBalance += v
    if (b.type === 'savings') totalSavings += v
  }

  const current = flows(db, start, end)
  const prevMonth = addMonthsToMonth(month, -1)
  const previous = flows(db, monthStart(prevMonth), monthEnd(prevMonth))

  let allocatedToGoals = 0
  for (const g of listGoals(db, today)) {
    if (g.status === 'archived') continue
    allocatedToGoals += valuer.value(Math.max(0, g.progress.current), g.currency) ?? 0
  }

  const budgetMonth = getBudgetMonth(db, month)
  let budget: Overview['budget']
  if (budgetMonth.overall) {
    const s = budgetMonth.overall.status
    budget = { available: s.available, spent: s.spent, utilization: s.available > 0 ? s.spent / s.available : null, source: 'overall' }
  } else if (budgetMonth.categories.length > 0) {
    const available = budgetMonth.categories.reduce((s, c) => s + c.status.available, 0)
    const spent = budgetMonth.categories.reduce((s, c) => s + c.status.spent, 0)
    budget = { available, spent, utilization: available > 0 ? spent / available : null, source: 'categories' }
  } else {
    budget = { available: 0, spent: 0, utilization: null, source: 'none' }
  }

  // Projection: only meaningful for the current month.
  let scheduledIncome = 0
  let scheduledExpenses = 0
  if (isCurrent) {
    for (const occ of upcoming(db, start, end, true, today)) {
      if (occ.date < start || occ.baseAmount === null) continue
      if (occ.type === 'income') scheduledIncome += occ.baseAmount
      if (occ.type === 'expense') scheduledExpenses += occ.baseAmount
    }
  }
  const variableSoFar =
    db.value<number>(
      `SELECT IFNULL(SUM(base_amount), 0) FROM transactions WHERE type = 'expense' AND recurring_id IS NULL AND date BETWEEN ? AND ?`,
      [start, minDate(today, end)]
    ) ?? 0
  const daysElapsed = isCurrent ? daysBetween(start, today) + 1 : 0
  const p = projectMonthEnd({
    today,
    monthEnd: end,
    currentBalance: totalBalance,
    scheduledIncome,
    scheduledExpenses,
    variableExpensesSoFar: variableSoFar,
    daysElapsed
  })

  return {
    month,
    today,
    totalBalance,
    income: current.income,
    expense: current.expense,
    net: current.income - current.expense,
    savingsRate: savingsRate(current.income, current.expense),
    totalSavings,
    allocatedToGoals,
    previous: { income: previous.income, expense: previous.expense, net: previous.income - previous.expense },
    budget,
    projection: { ...p, applicable: isCurrent },
    missingRates: [...valuer.missing],
    accountCount: db.value<number>('SELECT COUNT(*) FROM accounts WHERE archived_at IS NULL') ?? 0,
    transactionCount: db.value<number>('SELECT COUNT(*) FROM transactions') ?? 0
  }
}

// ─── Series ────────────────────────────────────────────────────────────────

export function monthlyFlows(db: Database, from: IsoMonth, to: IsoMonth): MonthlyFlow[] {
  const rows = db.all<{ month: string; income: number | null; expense: number | null }>(
    `SELECT substr(date, 1, 7) AS month,
            SUM(CASE WHEN type = 'income' THEN base_amount END) AS income,
            SUM(CASE WHEN type = 'expense' THEN base_amount END) AS expense
     FROM transactions WHERE date BETWEEN ? AND ? GROUP BY substr(date, 1, 7)`,
    [monthStart(from), monthEnd(to)]
  )
  const byMonth = new Map(rows.map((r) => [r.month, r]))
  return monthRange(from, to).map((month) => {
    const income = byMonth.get(month)?.income ?? 0
    const expense = byMonth.get(month)?.expense ?? 0
    return { month, income, expense, net: income - expense, savingsRate: savingsRate(income, expense) }
  })
}

export function categoryBreakdown(
  db: Database,
  input: { from: IsoDate; to: IsoDate; kind: 'income' | 'expense'; parentId: number | null }
): CategorySpend[] {
  const length = daysBetween(input.from, input.to)
  const prevTo = addDaysIso(input.from, -1)
  const prevFrom = addDaysIso(prevTo, -length)
  const group = input.parentId === null ? 'COALESCE(c.parent_id, c.id)' : 'c.id'
  const filter = input.parentId === null ? '' : 'AND (c.id = @parentId OR c.parent_id = @parentId)'
  const query = (from: string, to: string) =>
    db.all<{ category_id: number; amount: number; count: number }>(
      `SELECT ${group} AS category_id, SUM(t.base_amount) AS amount, COUNT(*) AS count
       FROM transactions t JOIN categories c ON c.id = t.category_id
       WHERE t.type = @kind AND t.date BETWEEN @from AND @to ${filter}
       GROUP BY ${group}`,
      { kind: input.kind, from, to, parentId: input.parentId }
    )
  const current = query(input.from, input.to)
  const previous = new Map(query(prevFrom, prevTo).map((r) => [r.category_id, r.amount]))
  const total = current.reduce((s, r) => s + r.amount, 0)
  const meta = new Map(
    db.all<{ id: number; name: string; color: string; icon: string }>('SELECT id, name, color, icon FROM categories').map((c) => [c.id, c])
  )
  return current
    .map((r) => {
      const m = meta.get(r.category_id)
      const isParentItself = input.parentId !== null && r.category_id === input.parentId
      return {
        categoryId: r.category_id,
        name: isParentItself ? `${m?.name ?? 'Unknown'} (general)` : (m?.name ?? 'Unknown'),
        color: m?.color ?? '#9a9690',
        icon: m?.icon ?? 'circle-dashed',
        amount: r.amount,
        share: share(r.amount, total),
        count: r.count,
        previousAmount: previous.get(r.category_id) ?? 0
      }
    })
    .sort((a, b) => b.amount - a.amount)
}

export function dailySpending(db: Database, from: IsoDate, to: IsoDate): DailySpend[] {
  const rows = db.all<{ date: string; amount: number }>(
    `SELECT date, SUM(base_amount) AS amount FROM transactions WHERE type = 'expense' AND date BETWEEN ? AND ? GROUP BY date`,
    [from, to]
  )
  const map = new Map(rows.map((r) => [r.date, r.amount]))
  const out: DailySpend[] = []
  const days = Math.min(daysBetween(from, to), 3660)
  for (let i = 0; i <= days; i++) {
    const date = addDaysIso(from, i)
    out.push({ date, amount: map.get(date) ?? 0 })
  }
  return out
}

/**
 * Balance over time. For one account the series is in its own currency; for all accounts it is
 * the TND value of every balance on each date, using the rate effective on that date.
 */
export function balanceSeries(
  db: Database,
  input: { from: IsoDate; to: IsoDate; accountId: number | null; step: 'day' | 'week' | 'month' },
  today = todayIso()
): { currency: Currency; points: BalancePoint[]; missingRates: Currency[] } {
  const to = minDate(input.to, today)
  const dates: IsoDate[] = []
  if (input.from <= to) {
    if (input.step === 'month') {
      for (const m of monthRange(monthOf(input.from), monthOf(to))) dates.push(minDate(monthEnd(m), to))
    } else {
      const stepDays = input.step === 'week' ? 7 : 1
      for (let d = input.from; d <= to; d = addDaysIso(d, stepDays)) dates.push(d)
      if (dates[dates.length - 1] !== to) dates.push(to)
    }
  }

  const accounts = db.all<{ id: number; currency: Currency; initial_balance: number; opening_date: string }>(
    'SELECT id, currency, initial_balance, opening_date FROM accounts WHERE (@id IS NULL OR id = @id)',
    { id: input.accountId }
  )
  const currency: Currency = input.accountId !== null && accounts[0] ? accounts[0].currency : BASE_CURRENCY
  // Every ledger movement per account up to the last date, as signed deltas.
  const deltas = db.all<{ account_id: number; date: string; delta: number }>(
    `SELECT account_id, date, SUM(CASE WHEN type = 'income' THEN amount ELSE -amount END) AS delta
       FROM transactions WHERE date <= @to AND (@id IS NULL OR account_id = @id) GROUP BY account_id, date
     UNION ALL
     SELECT to_account_id, date, SUM(to_amount) FROM transactions
       WHERE type = 'transfer' AND date <= @to AND (@id IS NULL OR to_account_id = @id) GROUP BY to_account_id, date
     ORDER BY 2`,
    { to, id: input.accountId }
  )
  const timeline = rateTimeline(db)
  const running = new Map(accounts.map((a) => [a.id, 0]))
  let cursor = 0
  const points: BalancePoint[] = []
  for (const date of dates) {
    while (cursor < deltas.length && deltas[cursor].date <= date) {
      const d = deltas[cursor]
      running.set(d.account_id, (running.get(d.account_id) ?? 0) + d.delta)
      cursor++
    }
    let total = 0
    for (const a of accounts) {
      if (a.opening_date > date) continue
      const native = a.initial_balance + (running.get(a.id) ?? 0)
      total += input.accountId !== null ? native : (timeline.toBase(native, a.currency, date) ?? 0)
    }
    points.push({ date, balance: total })
  }
  return { currency, points, missingRates: [...timeline.missing] }
}

// ─── Summary & insights ────────────────────────────────────────────────────

export function analyticsSummary(db: Database, from: IsoDate, to: IsoDate, today = todayIso()): AnalyticsSummary {
  const f = flows(db, from, to)
  const effectiveTo = maxDate(from, minDate(to, today))
  const days = daysBetween(from, effectiveTo) + 1
  const length = daysBetween(from, to)
  const prevTo = addDaysIso(from, -1)
  const prevFrom = addDaysIso(prevTo, -length)
  const prev = flows(db, prevFrom, prevTo)
  const largest = db.get<{ description: string; base_amount: number; date: string; category_name: string | null }>(
    `SELECT t.description, t.base_amount, t.date, c.name AS category_name FROM transactions t
     LEFT JOIN categories c ON c.id = t.category_id
     WHERE t.type = 'expense' AND t.date BETWEEN ? AND ? ORDER BY t.base_amount DESC LIMIT 1`,
    [from, to]
  )
  return {
    from,
    to,
    income: f.income,
    expense: f.expense,
    net: f.income - f.expense,
    savingsRate: savingsRate(f.income, f.expense),
    averageDailyExpense: days > 0 ? Math.round(f.expense / days) : 0,
    days,
    transactionCount: f.count,
    previous: { from: prevFrom, to: prevTo, income: prev.income, expense: prev.expense },
    largestExpense: largest
      ? { description: largest.description, amount: largest.base_amount, date: largest.date, categoryName: largest.category_name }
      : null
  }
}

export function getInsights(db: Database, month: IsoMonth, today = todayIso()): Insight[] {
  const settings = getSettings(db)
  const money = (minor: number) => formatMoney(minor, 'TND', { numberFormat: settings.numberFormat })
  const overview = getOverview(db, month, today)
  const isCurrent = month === currentMonth(new Date(`${today}T12:00:00`))
  const start = monthStart(month)
  const end = isCurrent ? today : monthEnd(month)

  // Like-for-like comparison: the same number of days at the start of the previous month.
  const prevMonth = addMonthsToMonth(month, -1)
  const prevStart = monthStart(prevMonth)
  const prevEnd = isCurrent ? minDate(addDaysIso(prevStart, daysBetween(start, end)), monthEnd(prevMonth)) : monthEnd(prevMonth)
  const prevFlows = flows(db, prevStart, prevEnd)
  const current = flows(db, start, end)

  const currentCats = spendingByTopCategory(db, start, end)
  const previousCats = spendingByTopCategory(db, prevStart, prevEnd)
  const names = new Map(db.all<{ id: number; name: string }>('SELECT id, name FROM categories').map((c) => [c.id, c.name]))
  const budgetMonth = getBudgetMonth(db, month)
  const prevFull = flows(db, prevStart, monthEnd(prevMonth))

  return buildInsights(
    {
      isCurrentMonth: isCurrent,
      income: current.income,
      expense: current.expense,
      comparableExpensePrevious: prevFlows.expense,
      savingsRate: isCurrent ? null : savingsRate(current.income, current.expense),
      previousSavingsRate: savingsRate(prevFull.income, prevFull.expense),
      categories: [...currentCats.entries()].map(([id, amount]) => ({
        name: names.get(id) ?? 'Unknown',
        amount,
        comparablePrevious: previousCats.get(id) ?? 0
      })),
      budgets: budgetMonth.categories.map((b) => ({ name: b.categoryName, level: budgetLevel(b.status.spent, b.status.available) })),
      overallBudgetExceeded: budgetMonth.overall?.status.level === 'exceeded',
      projection: overview.projection.applicable
        ? { applicable: overview.transactionCount > 0, projectedBalance: overview.projection.projectedBalance, currentBalance: overview.totalBalance }
        : null,
      transactionCount: current.count
    },
    money
  )
}

export { percentChange }
