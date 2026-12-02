/**
 * The ledger. Income and expenses carry a TND base amount; transfers carry both legs in one
 * row so they can never be half-recorded and never count as income or spending.
 */
import type { Database } from '../db/database'
import type { Currency } from '@shared/money'
import { BASE_CURRENCY, toBase } from '@shared/money'
import { todayIso } from '@shared/dates'
import type { TransactionFilter, TransactionInput } from '@shared/schemas'
import { transactionFilter } from '@shared/schemas'
import type { Transaction, TransactionPage, TransactionType } from '@shared/types'
import { conflict, invalid, notFound } from '../errors'
import { getAccount } from './accounts'
import { getCategory } from './categories'
import { rateOn } from './rates'
import { occurrenceDate, occurrenceExists } from '@shared/recurrence'
import { getRuleRow, ruleOf } from './recurring-core'

interface TransactionRow {
  id: number
  type: TransactionType
  date: string
  amount: number
  currency: Currency
  account_id: number
  account_name: string
  to_account_id: number | null
  to_account_name: string | null
  to_amount: number | null
  to_currency: Currency | null
  category_id: number | null
  category_name: string | null
  category_color: string | null
  category_icon: string | null
  parent_category_id: number | null
  parent_category_name: string | null
  exchange_rate: number | null
  base_amount: number | null
  description: string
  notes: string | null
  tags: string | null
  recurring_id: number | null
  recurring_index: number | null
  created_at: string
  updated_at: string
}

const TAG_SEPARATOR = '\u001f'

const SELECT = `
  SELECT t.*,
    a.name  AS account_name,
    ta.name AS to_account_name, ta.currency AS to_currency,
    c.name  AS category_name, c.color AS category_color, c.icon AS category_icon,
    p.id    AS parent_category_id, p.name AS parent_category_name,
    (SELECT GROUP_CONCAT(tg.name, char(31)) FROM transaction_tags tt JOIN tags tg ON tg.id = tt.tag_id
      WHERE tt.transaction_id = t.id) AS tags
  FROM transactions t
  JOIN accounts a        ON a.id = t.account_id
  LEFT JOIN accounts ta  ON ta.id = t.to_account_id
  LEFT JOIN categories c ON c.id = t.category_id
  LEFT JOIN categories p ON p.id = c.parent_id`

function map(r: TransactionRow): Transaction {
  return {
    id: r.id,
    type: r.type,
    date: r.date,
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
    parentCategoryId: r.parent_category_id,
    parentCategoryName: r.parent_category_name,
    exchangeRate: r.exchange_rate,
    baseAmount: r.base_amount,
    description: r.description,
    notes: r.notes,
    tags: r.tags ? r.tags.split(TAG_SEPARATOR).sort((a, b) => a.localeCompare(b)) : [],
    recurringId: r.recurring_id,
    recurringIndex: r.recurring_index,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }
}

export function getTransaction(db: Database, id: number): Transaction {
  const row = db.get<TransactionRow>(`${SELECT} WHERE t.id = ?`, [id])
  if (!row) throw notFound('Transaction')
  return map(row)
}

// ─── Listing ───────────────────────────────────────────────────────────────

const SORT_COLUMNS = {
  date: 't.date',
  amount: 'COALESCE(t.base_amount, t.amount)',
  description: 't.description COLLATE NOCASE',
  category: 'c.name COLLATE NOCASE',
  account: 'a.name COLLATE NOCASE'
} as const

export function listTransactions(db: Database, rawFilter: TransactionFilter = {}): TransactionPage {
  const f = transactionFilter.parse(rawFilter)
  const where: string[] = []
  const params: Record<string, unknown> = {}

  if (f.search) {
    where.push(`(t.description LIKE @q ESCAPE '\\' OR t.notes LIKE @q ESCAPE '\\' OR c.name LIKE @q ESCAPE '\\'
      OR p.name LIKE @q ESCAPE '\\'
      OR EXISTS (SELECT 1 FROM transaction_tags tt JOIN tags tg ON tg.id = tt.tag_id
                 WHERE tt.transaction_id = t.id AND tg.name LIKE @q ESCAPE '\\'))`)
    params.q = `%${f.search.replace(/[\\%_]/g, (m) => `\\${m}`)}%`
  }
  if (f.types?.length) {
    where.push(`t.type IN (${f.types.map((_, i) => `@type${i}`).join(',')})`)
    f.types.forEach((type, i) => (params[`type${i}`] = type))
  }
  if (f.accountIds?.length) {
    const list = f.accountIds.map((_, i) => `@acc${i}`).join(',')
    where.push(`(t.account_id IN (${list}) OR t.to_account_id IN (${list}))`)
    f.accountIds.forEach((id, i) => (params[`acc${i}`] = id))
  }
  if (f.categoryIds?.length) {
    const list = f.categoryIds.map((_, i) => `@cat${i}`).join(',')
    where.push(`(t.category_id IN (${list}) OR c.parent_id IN (${list}))`)
    f.categoryIds.forEach((id, i) => (params[`cat${i}`] = id))
  }
  if (f.tag) {
    where.push(`EXISTS (SELECT 1 FROM transaction_tags tt JOIN tags tg ON tg.id = tt.tag_id
                        WHERE tt.transaction_id = t.id AND tg.name = @tag COLLATE NOCASE)`)
    params.tag = f.tag
  }
  if (f.from) {
    where.push('t.date >= @from')
    params.from = f.from
  }
  if (f.to) {
    where.push('t.date <= @to')
    params.to = f.to
  }
  if (f.minAmount !== undefined) {
    where.push('COALESCE(t.base_amount, t.amount) >= @minAmount')
    params.minAmount = f.minAmount
  }
  if (f.maxAmount !== undefined) {
    where.push('COALESCE(t.base_amount, t.amount) <= @maxAmount')
    params.maxAmount = f.maxAmount
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
  const from = `FROM transactions t
    JOIN accounts a ON a.id = t.account_id
    LEFT JOIN categories c ON c.id = t.category_id
    LEFT JOIN categories p ON p.id = c.parent_id`
  const totals = db.get<{ total: number; income: number | null; expense: number | null }>(
    `SELECT COUNT(*) AS total,
       SUM(CASE WHEN t.type = 'income' THEN t.base_amount END) AS income,
       SUM(CASE WHEN t.type = 'expense' THEN t.base_amount END) AS expense
     ${from} ${whereSql}`,
    params
  )!
  const order = `${SORT_COLUMNS[f.sort]} ${f.direction === 'asc' ? 'ASC' : 'DESC'}, t.date DESC, t.id DESC`
  const rows = db.all<TransactionRow>(`${SELECT} ${whereSql} ORDER BY ${order} LIMIT @limit OFFSET @offset`, {
    ...params,
    limit: f.limit,
    offset: f.offset
  })
  return { items: rows.map(map), total: totals.total, income: totals.income ?? 0, expense: totals.expense ?? 0 }
}

export function listTags(db: Database): { name: string; count: number }[] {
  return db.all<{ name: string; count: number }>(
    `SELECT tg.name, COUNT(tt.transaction_id) AS count FROM tags tg
     LEFT JOIN transaction_tags tt ON tt.tag_id = tg.id GROUP BY tg.id HAVING count > 0 ORDER BY count DESC, tg.name`
  )
}

// ─── Writes ────────────────────────────────────────────────────────────────

interface ResolvedRow {
  type: TransactionType
  date: string
  amount: number
  currency: Currency
  account_id: number
  to_account_id: number | null
  to_amount: number | null
  category_id: number | null
  exchange_rate: number | null
  base_amount: number | null
  description: string
  notes: string | null
}

/** Validates the input against current data and computes derived columns. */
function resolve(db: Database, input: TransactionInput, existing: Transaction | null): ResolvedRow {
  const account = getAccount(db, input.accountId)
  const accountChanged = !existing || existing.accountId !== account.id
  if (account.archivedAt && accountChanged) throw invalid(`${account.name} is archived. Restore it to add transactions.`, 'accountId')
  if (input.date < account.openingDate) {
    throw invalid(
      `${account.name} was opened on ${account.openingDate}. Change the account's opening date to record earlier transactions.`,
      'date'
    )
  }

  const row: ResolvedRow = {
    type: input.type,
    date: input.date,
    amount: input.amount,
    currency: account.currency,
    account_id: account.id,
    to_account_id: null,
    to_amount: null,
    category_id: null,
    exchange_rate: null,
    base_amount: null,
    description: input.description,
    notes: input.notes
  }

  if (input.type === 'transfer') {
    const to = getAccount(db, input.toAccountId!)
    if (to.id === account.id) throw invalid('Choose a different destination account.', 'toAccountId')
    if (to.archivedAt && (!existing || existing.toAccountId !== to.id))
      throw invalid(`${to.name} is archived. Restore it to transfer money into it.`, 'toAccountId')
    if (input.date < to.openingDate) throw invalid(`${to.name} was opened on ${to.openingDate}.`, 'date')
    row.to_account_id = to.id
    if (to.currency === account.currency) {
      row.to_amount = input.amount
    } else {
      if (input.toAmount === null) throw invalid(`Enter the amount received in ${to.currency}.`, 'toAmount')
      row.to_amount = input.toAmount
    }
    return row
  }

  const category = getCategory(db, input.categoryId!)
  if (category.kind !== input.type) throw invalid(`${category.name} is an ${category.kind} category.`, 'categoryId')
  if (category.archivedAt && (!existing || existing.categoryId !== category.id))
    throw invalid(`${category.name} is archived.`, 'categoryId')
  row.category_id = category.id

  if (account.currency === BASE_CURRENCY) {
    row.base_amount = input.amount
  } else {
    const rate = input.exchangeRate ?? rateOn(db, account.currency, input.date)
    if (rate === null) {
      throw invalid(
        `No ${account.currency}→TND rate is configured for ${input.date}. Enter the rate used, or add one in Settings → Exchange rates.`,
        'exchangeRate'
      )
    }
    row.exchange_rate = rate
    row.base_amount = toBase(input.amount, account.currency, rate)
    if (row.base_amount <= 0) throw invalid('The converted amount is too small to record.', 'amount')
  }
  return row
}

function saveTags(db: Database, transactionId: number, tags: string[]): void {
  db.run('DELETE FROM transaction_tags WHERE transaction_id = ?', [transactionId])
  const unique = new Map<string, string>()
  for (const raw of tags) {
    const tag = raw.trim()
    if (tag && !unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), tag)
  }
  for (const tag of unique.values()) {
    db.run('INSERT INTO tags (name) VALUES (?) ON CONFLICT DO NOTHING', [tag])
    const id = db.value<number>('SELECT id FROM tags WHERE name = ? COLLATE NOCASE', [tag])!
    db.run('INSERT OR IGNORE INTO transaction_tags (transaction_id, tag_id) VALUES (?, ?)', [transactionId, id])
  }
  db.run('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM transaction_tags)')
}

export function createTransaction(db: Database, input: TransactionInput): Transaction {
  return db.transaction(() => {
    const row = resolve(db, input, null)
    let recurringId: number | null = null
    let recurringIndex: number | null = null

    if (input.recurring) {
      const rule = getRuleRow(db, input.recurring.ruleId)
      const { index } = input.recurring
      if (rule.status === 'cancelled') throw conflict('This schedule has been cancelled.')
      if (index !== rule.next_index) {
        throw conflict(
          index < rule.next_index
            ? 'This occurrence has already been recorded or skipped.'
            : 'Record earlier occurrences of this schedule first.'
        )
      }
      if (!occurrenceExists(ruleOf(rule), index)) throw conflict('This schedule has ended.')
      recurringId = rule.id
      recurringIndex = index
      db.run(`UPDATE recurring_transactions SET next_index = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, [
        index + 1,
        rule.id
      ])
    }

    const { lastInsertRowid } = db.run(
      `INSERT INTO transactions (type, date, amount, currency, account_id, to_account_id, to_amount, category_id,
         exchange_rate, base_amount, description, notes, recurring_id, recurring_index)
       VALUES (@type, @date, @amount, @currency, @account_id, @to_account_id, @to_amount, @category_id,
         @exchange_rate, @base_amount, @description, @notes, @recurringId, @recurringIndex)`,
      { ...row, recurringId, recurringIndex }
    )
    saveTags(db, lastInsertRowid, input.tags)
    return getTransaction(db, lastInsertRowid)
  })
}

export function updateTransaction(db: Database, id: number, input: TransactionInput): Transaction {
  return db.transaction(() => {
    const existing = getTransaction(db, id)
    const row = resolve(db, input, existing)
    db.run(
      `UPDATE transactions SET type = @type, date = @date, amount = @amount, currency = @currency,
         account_id = @account_id, to_account_id = @to_account_id, to_amount = @to_amount, category_id = @category_id,
         exchange_rate = @exchange_rate, base_amount = @base_amount, description = @description, notes = @notes,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id = @id`,
      { ...row, id }
    )
    saveTags(db, id, input.tags)
    return getTransaction(db, id)
  })
}

export function deleteTransactions(db: Database, ids: number[]): number {
  return db.transaction(() => {
    let deleted = 0
    for (const id of ids) deleted += db.run('DELETE FROM transactions WHERE id = ?', [id]).changes
    db.run('DELETE FROM tags WHERE id NOT IN (SELECT tag_id FROM transaction_tags)')
    if (deleted === 0) throw notFound('Transaction')
    return deleted
  })
}

/** Copies a transaction to today (or its original date if the account opened later). */
export function duplicateTransaction(db: Database, id: number): Transaction {
  const t = getTransaction(db, id)
  const today = todayIso()
  return createTransaction(db, {
    type: t.type,
    date: today >= t.date ? today : t.date,
    amount: t.amount,
    accountId: t.accountId,
    toAccountId: t.toAccountId,
    toAmount: t.toAmount,
    categoryId: t.categoryId,
    // Same day: keep the recorded rate. Otherwise prefer the configured rate for the new date,
    // falling back to the rate the user recorded on the original (never an invented one).
    exchangeRate: t.currency === BASE_CURRENCY ? null : today === t.date ? t.exchangeRate : (rateOn(db, t.currency, today) ?? t.exchangeRate),
    description: t.description,
    notes: t.notes,
    tags: t.tags,
    recurring: null
  })
}

/** The date of a rule's pending occurrence, used to prefill the form when recording it. */
export function pendingOccurrenceDate(db: Database, ruleId: number, index: number): string {
  return occurrenceDate(ruleOf(getRuleRow(db, ruleId)), index)
}
