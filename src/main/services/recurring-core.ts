/** Low-level access to recurring rules, shared by the ledger and the recurring service. */
import type { Database } from '../db/database'
import type { Currency } from '@shared/money'
import type { Frequency, IntervalUnit, RecurrenceRule } from '@shared/recurrence'
import type { RecurringStatus, TransactionType } from '@shared/types'
import { notFound } from '../errors'

export interface RuleRow {
  id: number
  type: TransactionType
  description: string
  amount: number
  account_id: number
  to_account_id: number | null
  to_amount: number | null
  category_id: number | null
  notes: string | null
  frequency: Frequency
  interval: number
  interval_unit: IntervalUnit
  start_date: string
  end_date: string | null
  next_index: number
  status: RecurringStatus
  auto_post: number
  created_at: string
  updated_at: string
  // joined
  currency: Currency
  account_name: string
  to_account_name: string | null
  to_currency: Currency | null
  category_name: string | null
  category_color: string | null
  category_icon: string | null
  posted_count: number
  last_posted_date: string | null
}

export const RULE_SELECT = `
  SELECT r.*,
    a.currency, a.name AS account_name,
    ta.name AS to_account_name, ta.currency AS to_currency,
    c.name AS category_name, c.color AS category_color, c.icon AS category_icon,
    (SELECT COUNT(*) FROM transactions t WHERE t.recurring_id = r.id) AS posted_count,
    (SELECT MAX(t.date) FROM transactions t WHERE t.recurring_id = r.id) AS last_posted_date
  FROM recurring_transactions r
  JOIN accounts a ON a.id = r.account_id
  LEFT JOIN accounts ta ON ta.id = r.to_account_id
  LEFT JOIN categories c ON c.id = r.category_id`

export function getRuleRow(db: Database, id: number): RuleRow {
  const row = db.get<RuleRow>(`${RULE_SELECT} WHERE r.id = ?`, [id])
  if (!row) throw notFound('Recurring transaction')
  return row
}

export function ruleOf(row: Pick<RuleRow, 'frequency' | 'interval' | 'interval_unit' | 'start_date' | 'end_date'>): RecurrenceRule {
  return {
    frequency: row.frequency,
    interval: row.interval,
    intervalUnit: row.interval_unit,
    startDate: row.start_date,
    endDate: row.end_date
  }
}
