/** Notifications derived live from the data: nothing is stored, so they are always current. */
import type { Database } from '../db/database'
import type { AppNotification } from '@shared/types'
import { addDaysIso, formatDate, monthOf, todayIso } from '@shared/dates'
import { formatMoney } from '@shared/money'
import { getBudgetMonth } from './budgets'
import { listGoals } from './goals'
import { upcoming } from './recurring'
import { getSettings } from './settings'

export function listNotifications(db: Database, today = todayIso()): AppNotification[] {
  const settings = getSettings(db)
  const money = (minor: number, currency: Parameters<typeof formatMoney>[1]) => formatMoney(minor, currency, { numberFormat: settings.numberFormat })
  const fmtDate = (d: string) => formatDate(d, settings.dateFormat)
  const out: AppNotification[] = []

  const occurrences = upcoming(db, today, addDaysIso(today, 3), true, today)
  const overdue = occurrences.filter((o) => o.overdue)
  if (overdue.length > 0) {
    out.push({
      id: 'recurring-overdue',
      severity: 'critical',
      title: overdue.length === 1 ? `${overdue[0].description} is overdue` : `${overdue.length} scheduled payments are overdue`,
      detail:
        overdue.length === 1
          ? `Due ${fmtDate(overdue[0].date)} · ${money(overdue[0].amount, overdue[0].currency)}. Record it or skip it.`
          : overdue.slice(0, 3).map((o) => o.description).join(', ') + (overdue.length > 3 ? '…' : ''),
      target: { page: 'recurring' }
    })
  }
  for (const o of occurrences.filter((o) => !o.overdue)) {
    out.push({
      id: `recurring-${o.ruleId}-${o.index}`,
      severity: 'info',
      title: `${o.description} ${o.date === today ? 'is due today' : `is due ${fmtDate(o.date)}`}`,
      detail: `${o.type === 'income' ? 'Expected' : 'Payment of'} ${money(o.amount, o.currency)} · ${o.accountName}`,
      target: { page: 'recurring' }
    })
  }

  const budgets = getBudgetMonth(db, monthOf(today))
  if (budgets.overall?.status.level === 'exceeded') {
    out.push({
      id: 'budget-overall',
      severity: 'critical',
      title: 'Overall monthly budget exceeded',
      detail: `${money(budgets.overall.status.spent, 'TND')} spent of ${money(budgets.overall.status.available, 'TND')}.`,
      target: { page: 'budgets' }
    })
  }
  for (const b of budgets.categories) {
    if (b.status.level === 'ok') continue
    out.push({
      id: `budget-${b.categoryId}-${b.status.level}`,
      severity: b.status.level === 'exceeded' ? 'critical' : 'warning',
      title: b.status.level === 'exceeded' ? `${b.categoryName} budget exceeded` : `${b.categoryName} budget at ${Math.floor(b.status.utilization * 100)}%`,
      detail: `${money(b.status.spent, 'TND')} spent of ${money(b.status.available, 'TND')}.`,
      target: { page: 'budgets' }
    })
  }

  const foreign = db.all<{ currency: string }>(
    `SELECT DISTINCT a.currency FROM accounts a WHERE a.currency <> 'TND' AND a.archived_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM exchange_rates r WHERE r.currency = a.currency AND r.effective_date <= ?)`,
    [today]
  )
  if (foreign.length > 0) {
    out.push({
      id: 'missing-rates',
      severity: 'warning',
      title: `No exchange rate for ${foreign.map((f) => f.currency).join(' and ')}`,
      detail: 'Balances in these currencies are left out of TND totals until you add a rate.',
      target: { page: 'settings', params: { section: 'rates' } }
    })
  }

  for (const g of listGoals(db, today)) {
    if (g.status === 'active' && g.progress.overdue) {
      out.push({
        id: `goal-overdue-${g.id}`,
        severity: 'warning',
        title: `${g.name} passed its target date`,
        detail: `${money(g.progress.remaining, g.currency)} still to save.`,
        target: { page: 'goals' }
      })
    }
  }

  return out
}
