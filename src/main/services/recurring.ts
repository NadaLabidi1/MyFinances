/**
 * Recurring schedules. A rule is a projection until an occurrence is recorded; recording
 * occurrence n creates a ledger row and advances `next_index` atomically, and a unique index on
 * (recurring_id, recurring_index) makes a duplicate impossible.
 */
import type { Database } from '../db/database'
import type { RecurringInput } from '@shared/schemas'
import type { RecurringRule, RecurringStatus, ScheduledOccurrence } from '@shared/types'
import { addDaysIso, todayIso } from '@shared/dates'
import { firstIndexOnOrAfter, occurrenceDate, occurrenceExists, occurrencesPerMonth, occurrencesUntil } from '@shared/recurrence'
import { conflict, invalid } from '../errors'
import { getAccount } from './accounts'
import { getCategory } from './categories'
import { makeValuer, rateOn } from './rates'
import { RULE_SELECT, getRuleRow, ruleOf, type RuleRow } from './recurring-core'
import { createTransaction } from './transactions'

function toRule(r: RuleRow, valuer: ReturnType<typeof makeValuer>): RecurringRule {
  const rule = ruleOf(r)
  const exists = r.status !== 'cancelled' && occurrenceExists(rule, r.next_index)
  const base = r.type === 'transfer' ? null : valuer.value(r.amount, r.currency)
  return {
    id: r.id,
    type: r.type,
    description: r.description,
    amount: r.amount,
    currency: r.currency,
    accountId: r.account_id,
    accountName: r.account_name,
    toAccountId: r.to_account_id,
    toAccountName: r.to_account_name,
    toAmount: r.to_amount,
    toCurrency: r.to_currency,
    categoryId: r.category_id,
    categoryName: r.category_name,
    categoryColor: r.category_color,
    categoryIcon: r.category_icon,
    notes: r.notes,
    frequency: r.frequency,
    interval: r.interval,
    intervalUnit: r.interval_unit,
    startDate: r.start_date,
    endDate: r.end_date,
    nextIndex: r.next_index,
    nextDate: exists ? occurrenceDate(rule, r.next_index) : null,
    status: r.status,
    autoPost: r.auto_post === 1,
    createdAt: r.created_at,
    postedCount: r.posted_count,
    lastPostedDate: r.last_posted_date,
    monthlyBase: base === null ? null : Math.round(base * occurrencesPerMonth(rule))
  }
}

export function listRules(db: Database): RecurringRule[] {
  const valuer = makeValuer(db, todayIso())
  return db
    .all<RuleRow>(`${RULE_SELECT} ORDER BY CASE r.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, r.description COLLATE NOCASE`)
    .map((r) => toRule(r, valuer))
}

export function getRule(db: Database, id: number): RecurringRule {
  return toRule(getRuleRow(db, id), makeValuer(db, todayIso()))
}

function validate(db: Database, input: RecurringInput): { toAmount: number | null } {
  const account = getAccount(db, input.accountId)
  if (account.archivedAt) throw invalid(`${account.name} is archived.`, 'accountId')
  if (input.type === 'transfer') {
    const to = getAccount(db, input.toAccountId!)
    if (to.archivedAt) throw invalid(`${to.name} is archived.`, 'toAccountId')
    if (to.currency === account.currency) return { toAmount: input.amount }
    if (input.toAmount === null) throw invalid(`Enter the amount received in ${to.currency}.`, 'toAmount')
    return { toAmount: input.toAmount }
  }
  const category = getCategory(db, input.categoryId!)
  if (category.kind !== input.type) throw invalid(`${category.name} is an ${category.kind} category.`, 'categoryId')
  return { toAmount: null }
}

/** New schedules start at the first occurrence on or after today: past dates are history, not debt. */
function initialIndex(input: RecurringInput, today: string): number {
  const rule = { ...input, endDate: input.endDate }
  return input.startDate >= today ? 0 : firstIndexOnOrAfter(rule, today)
}

export function createRule(db: Database, input: RecurringInput, today = todayIso()): RecurringRule {
  const { toAmount } = validate(db, input)
  const { lastInsertRowid } = db.run(
    `INSERT INTO recurring_transactions (type, description, amount, account_id, to_account_id, to_amount, category_id, notes,
       frequency, interval, interval_unit, start_date, end_date, next_index, auto_post)
     VALUES (@type, @description, @amount, @accountId, @toAccountId, @toAmount, @categoryId, @notes,
       @frequency, @interval, @intervalUnit, @startDate, @endDate, @nextIndex, @autoPost)`,
    {
      ...input,
      toAccountId: input.type === 'transfer' ? input.toAccountId : null,
      categoryId: input.type === 'transfer' ? null : input.categoryId,
      toAmount,
      nextIndex: initialIndex(input, today)
    }
  )
  return getRule(db, lastInsertRowid)
}

export function updateRule(db: Database, id: number, input: RecurringInput, today = todayIso()): RecurringRule {
  return db.transaction(() => {
    const existing = getRuleRow(db, id)
    const { toAmount } = validate(db, input)
    const scheduleChanged =
      existing.frequency !== input.frequency ||
      existing.interval !== input.interval ||
      existing.interval_unit !== input.intervalUnit ||
      existing.start_date !== input.startDate
    let nextIndex = existing.next_index
    if (scheduleChanged) {
      // Occurrence numbers of the old schedule no longer mean anything. Move recorded rows to
      // negative indices (keeping their link to this rule) so the new numbering cannot collide.
      const range = db.get<{ min: number | null; max: number | null }>(
        'SELECT MIN(recurring_index) AS min, MAX(recurring_index) AS max FROM transactions WHERE recurring_id = ?',
        [id]
      )!
      if (range.max !== null && range.min !== null) {
        const shift = range.max + 1 + Math.max(0, -range.min)
        db.run('UPDATE transactions SET recurring_index = recurring_index - ? WHERE recurring_id = ?', [shift, id])
      }
      const lastPosted = existing.last_posted_date
      const from = lastPosted && addDaysIso(lastPosted, 1) > today ? addDaysIso(lastPosted, 1) : today
      nextIndex = input.startDate >= from ? 0 : firstIndexOnOrAfter({ ...input }, from)
    }
    db.run(
      `UPDATE recurring_transactions SET type = @type, description = @description, amount = @amount, account_id = @accountId,
         to_account_id = @toAccountId, to_amount = @toAmount, category_id = @categoryId, notes = @notes,
         frequency = @frequency, interval = @interval, interval_unit = @intervalUnit, start_date = @startDate,
         end_date = @endDate, next_index = @nextIndex, auto_post = @autoPost,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = @id`,
      {
        ...input,
        toAccountId: input.type === 'transfer' ? input.toAccountId : null,
        categoryId: input.type === 'transfer' ? null : input.categoryId,
        toAmount,
        nextIndex,
        id
      }
    )
    return getRule(db, id)
  })
}

export function setRuleStatus(db: Database, id: number, status: RecurringStatus, today = todayIso()): RecurringRule {
  const row = getRuleRow(db, id)
  let nextIndex = row.next_index
  if (status === 'active' && row.status !== 'active') {
    // Occurrences that fell while paused are skipped, not owed.
    const resumeFrom = firstIndexOnOrAfter(ruleOf(row), today)
    nextIndex = Math.max(row.next_index, resumeFrom)
  }
  db.run(`UPDATE recurring_transactions SET status = ?, next_index = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, [
    status,
    nextIndex,
    id
  ])
  return getRule(db, id)
}

export function deleteRule(db: Database, id: number): void {
  getRuleRow(db, id)
  // Recorded transactions stay in the ledger; their link is cleared by ON DELETE SET NULL.
  db.run('DELETE FROM recurring_transactions WHERE id = ?', [id])
}

export function skipOccurrence(db: Database, ruleId: number, index: number): RecurringRule {
  return db.transaction(() => {
    const row = getRuleRow(db, ruleId)
    if (row.status !== 'active') throw conflict('Only active schedules can skip occurrences.')
    if (index !== row.next_index) throw conflict('Only the next pending occurrence can be skipped.')
    if (!occurrenceExists(ruleOf(row), index)) throw conflict('This schedule has ended.')
    db.run('UPDATE recurring_transactions SET next_index = ? WHERE id = ?', [index + 1, ruleId])
    return getRule(db, ruleId)
  })
}

/** Records the pending occurrence `index` with the rule's own values. */
export function postOccurrence(db: Database, ruleId: number, index: number) {
  const row = getRuleRow(db, ruleId)
  if (row.status !== 'active') throw conflict('Resume this schedule before recording it.')
  const date = occurrenceDate(ruleOf(row), index)
  return createTransaction(db, {
    type: row.type,
    date,
    amount: row.amount,
    accountId: row.account_id,
    toAccountId: row.to_account_id,
    toAmount: row.to_amount,
    categoryId: row.category_id,
    exchangeRate: null,
    description: row.description,
    notes: row.notes,
    tags: [],
    recurring: { ruleId, index }
  })
}

/**
 * Scheduled occurrences between `from` and `to`. Pending occurrences dated before today are
 * returned as overdue when `includeOverdue` is set, whatever `from` is.
 */
export function upcoming(db: Database, from: string, to: string, includeOverdue = true, today = todayIso()): ScheduledOccurrence[] {
  const valuer = makeValuer(db, today)
  const rows = db.all<RuleRow>(`${RULE_SELECT} WHERE r.status = 'active'`)
  const out: ScheduledOccurrence[] = []
  for (const r of rows) {
    for (const occ of occurrencesUntil(ruleOf(r), r.next_index, to, 400)) {
      const overdue = occ.date < today
      if (occ.date < from && !(overdue && includeOverdue)) continue
      out.push({
        ruleId: r.id,
        index: occ.index,
        date: occ.date,
        type: r.type,
        description: r.description,
        amount: r.amount,
        currency: r.currency,
        baseAmount: r.type === 'transfer' ? null : valuer.value(r.amount, r.currency),
        accountName: r.account_name,
        toAccountName: r.to_account_name,
        categoryName: r.category_name,
        categoryColor: r.category_color,
        categoryIcon: r.category_icon,
        overdue,
        autoPost: r.auto_post === 1
      })
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.description.localeCompare(b.description))
}

/**
 * Records every due occurrence (date ≤ today) of active auto-post rules. Foreign-currency
 * rules without a configured rate are left pending rather than recorded at a guessed rate.
 */
export function runAutoPost(db: Database, today = todayIso()): { posted: number; skippedForRate: number } {
  let posted = 0
  let skippedForRate = 0
  const rows = db.all<RuleRow>(`${RULE_SELECT} WHERE r.status = 'active' AND r.auto_post = 1`)
  for (const r of rows) {
    for (const occ of occurrencesUntil(ruleOf(r), r.next_index, today, 400)) {
      if (r.type !== 'transfer' && r.currency !== 'TND' && rateOn(db, r.currency, occ.date) === null) {
        skippedForRate++
        break
      }
      try {
        postOccurrence(db, r.id, occ.index)
        posted++
      } catch {
        break
      }
    }
  }
  return { posted, skippedForRate }
}
