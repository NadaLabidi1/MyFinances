/** Collects everything a report needs for a date range, from the same services the UI uses. */
import type { Database } from '../db/database'
import type { Account, AnalyticsSummary, CategorySpend, MonthlyFlow, SavingsGoal, Transaction } from '@shared/types'
import { monthOf } from '@shared/dates'
import { listAccounts } from '../services/accounts'
import { analyticsSummary, categoryBreakdown, monthlyFlows } from '../services/analytics'
import { listGoals } from '../services/goals'
import { netWorthAt } from '../services/networth'
import { getSettings } from '../services/settings'
import { listTransactions } from '../services/transactions'
import type { AppSettings, NetWorthSummary } from '@shared/types'

export interface ReportData {
  title: string
  from: string
  to: string
  generatedAt: Date
  settings: AppSettings
  summary: AnalyticsSummary
  monthly: MonthlyFlow[]
  expenseCategories: CategorySpend[]
  incomeCategories: CategorySpend[]
  accounts: Account[]
  netWorth: NetWorthSummary
  goals: SavingsGoal[]
  transactions: Transaction[]
}

export function buildReport(db: Database, from: string, to: string, title?: string): ReportData {
  const transactions: Transaction[] = []
  for (let offset = 0; ; offset += 1000) {
    const page = listTransactions(db, { from, to, sort: 'date', direction: 'asc', limit: 1000, offset })
    transactions.push(...page.items)
    if (transactions.length >= page.total || page.items.length === 0) break
  }
  return {
    title: title || 'Financial report',
    from,
    to,
    generatedAt: new Date(),
    settings: getSettings(db),
    summary: analyticsSummary(db, from, to),
    monthly: monthlyFlows(db, monthOf(from), monthOf(to)),
    expenseCategories: categoryBreakdown(db, { from, to, kind: 'expense', parentId: null }),
    incomeCategories: categoryBreakdown(db, { from, to, kind: 'income', parentId: null }),
    accounts: listAccounts(db, { asOf: to }),
    netWorth: netWorthAt(db, to),
    goals: listGoals(db).filter((g) => g.status !== 'archived'),
    transactions
  }
}
