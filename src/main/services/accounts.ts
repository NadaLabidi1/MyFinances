/**
 * Accounts. Balances are always derived from the ledger:
 *   initial balance + income − expenses − outgoing transfers + incoming transfers.
 */
import type { Database } from '../db/database'
import type { Currency } from '@shared/money'
import type { Account, AccountType } from '@shared/types'
import { todayIso } from '@shared/dates'
import { conflict, notFound } from '../errors'
import { makeValuer } from './rates'

interface AccountRow {
  id: number
  name: string
  type: AccountType
  currency: Currency
  initial_balance: number
  opening_date: string
  description: string | null
  color: string
  sort_order: number
  archived_at: string | null
  created_at: string
  balance: number
  tx_count: number
}

/** SQL expression for an account's balance as of @asOf (alias "a" for accounts). */
export const BALANCE_SQL = `(
  CASE WHEN a.opening_date <= @asOf THEN a.initial_balance ELSE 0 END
  + IFNULL((SELECT SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END)
            FROM transactions t WHERE t.account_id = a.id AND t.date <= @asOf), 0)
  + IFNULL((SELECT SUM(t.to_amount) FROM transactions t
            WHERE t.type = 'transfer' AND t.to_account_id = a.id AND t.date <= @asOf), 0)
)`

const SELECT = `
  SELECT a.*, ${BALANCE_SQL} AS balance,
    (SELECT COUNT(*) FROM transactions t WHERE t.account_id = a.id OR t.to_account_id = a.id) AS tx_count
  FROM accounts a`

export function listAccounts(db: Database, options: { includeArchived?: boolean; asOf?: string } = {}): Account[] {
  const asOf = options.asOf ?? todayIso()
  const where = options.includeArchived === false ? 'WHERE a.archived_at IS NULL' : ''
  const rows = db.all<AccountRow>(`${SELECT} ${where} ORDER BY a.archived_at IS NOT NULL, a.sort_order, a.name COLLATE NOCASE`, { asOf })
  const valuer = makeValuer(db, asOf)
  return rows.map((r) => toAccount(r, valuer.value(r.balance, r.currency)))
}

export function getAccount(db: Database, id: number, asOf = todayIso()): Account {
  const row = db.get<AccountRow>(`${SELECT} WHERE a.id = @id`, { id, asOf })
  if (!row) throw notFound('Account')
  return toAccount(row, makeValuer(db, asOf).value(row.balance, row.currency))
}

function toAccount(r: AccountRow, baseBalance: number | null): Account {
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    currency: r.currency,
    initialBalance: r.initial_balance,
    openingDate: r.opening_date,
    description: r.description,
    color: r.color,
    sortOrder: r.sort_order,
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    balance: r.balance,
    baseBalance,
    transactionCount: r.tx_count
  }
}

export interface AccountInput {
  name: string
  type: AccountType
  currency: Currency
  initialBalance: number
  openingDate: string
  description: string | null
  color: string
}

export function createAccount(db: Database, input: AccountInput): Account {
  const order = db.value<number>('SELECT IFNULL(MAX(sort_order), -1) + 1 FROM accounts') ?? 0
  const { lastInsertRowid } = db.run(
    `INSERT INTO accounts (name, type, currency, initial_balance, opening_date, description, color, sort_order)
     VALUES (@name, @type, @currency, @initialBalance, @openingDate, @description, @color, @order)`,
    { ...input, order }
  )
  return getAccount(db, lastInsertRowid)
}

export function updateAccount(db: Database, id: number, input: AccountInput): Account {
  const existing = getAccount(db, id)
  if (existing.currency !== input.currency && hasHistory(db, id)) {
    throw conflict('The currency of an account with transactions cannot be changed.')
  }
  const firstTx = db.value<string>('SELECT MIN(date) FROM transactions WHERE account_id = ? OR to_account_id = ?', [id, id])
  if (firstTx && input.openingDate > firstTx) {
    throw conflict(`The opening date must be on or before the first transaction (${firstTx}).`)
  }
  db.run(
    `UPDATE accounts SET name = @name, type = @type, currency = @currency, initial_balance = @initialBalance,
       opening_date = @openingDate, description = @description, color = @color,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE id = @id`,
    { ...input, id }
  )
  return getAccount(db, id)
}

export function setAccountArchived(db: Database, id: number, archived: boolean): Account {
  getAccount(db, id)
  db.transaction(() => {
    db.run(
      `UPDATE accounts SET archived_at = ${archived ? "strftime('%Y-%m-%dT%H:%M:%fZ','now')" : 'NULL'} WHERE id = ?`,
      [id]
    )
    if (archived) {
      // Pause schedules that would otherwise post into a hidden account.
      db.run(
        `UPDATE recurring_transactions SET status = 'paused' WHERE status = 'active' AND (account_id = ? OR to_account_id = ?)`,
        [id, id]
      )
    }
  })
  return getAccount(db, id)
}

function hasHistory(db: Database, id: number): boolean {
  return (
    (db.value<number>(
      `SELECT EXISTS(SELECT 1 FROM transactions WHERE account_id = @id OR to_account_id = @id)
           OR EXISTS(SELECT 1 FROM recurring_transactions WHERE account_id = @id OR to_account_id = @id)`,
      { id }
    ) ?? 0) === 1
  )
}

/** Deletion is only allowed for accounts that have never been used; otherwise archive. */
export function deleteAccount(db: Database, id: number): void {
  getAccount(db, id)
  if (hasHistory(db, id)) {
    throw conflict('This account has transactions or schedules. Archive it instead to keep your history intact.')
  }
  db.transaction(() => {
    db.run(`UPDATE app_settings SET value = 'null' WHERE key = 'defaultAccountId' AND value = ?`, [String(id)])
    db.run('DELETE FROM accounts WHERE id = ?', [id])
  })
}

export function reorderAccounts(db: Database, ids: number[]): void {
  db.transaction(() => ids.forEach((id, i) => db.run('UPDATE accounts SET sort_order = ? WHERE id = ?', [i, id])))
}

/** Balance of one account at the end of each given date (account currency). */
export function accountBalancesAt(db: Database, dates: string[], accountId: number | null): Map<string, Map<number, { balance: number; currency: Currency }>> {
  const out = new Map<string, Map<number, { balance: number; currency: Currency }>>()
  for (const asOf of dates) {
    const rows = db.all<{ id: number; currency: Currency; balance: number }>(
      `SELECT a.id, a.currency, ${BALANCE_SQL} AS balance FROM accounts a
       WHERE (@accountId IS NULL OR a.id = @accountId) AND a.opening_date <= @asOf`,
      { asOf, accountId }
    )
    out.set(asOf, new Map(rows.map((r) => [r.id, { balance: r.balance, currency: r.currency }])))
  }
  return out
}
