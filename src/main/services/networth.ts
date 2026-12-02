/**
 * Net worth = account balances + manually tracked assets − liabilities, valued in TND with the
 * latest configured rate on or before the valuation date.
 */
import type { Database } from '../db/database'
import type { Currency } from '@shared/money'
import type { NetWorthCategory, NetWorthItem, NetWorthKind, NetWorthPoint, NetWorthSummary, Valuation } from '@shared/types'
import { addMonthsToMonth, monthEnd, monthRange, todayIso, type IsoMonth } from '@shared/dates'
import { conflict, notFound } from '../errors'
import { BALANCE_SQL } from './accounts'
import { makeValuer } from './rates'

interface ItemRow {
  id: number
  kind: NetWorthKind
  category: NetWorthCategory
  name: string
  currency: Currency
  notes: string | null
  archived_at: string | null
  created_at: string
  value: number | null
  value_date: string | null
}

const SELECT = `
  SELECT i.*,
    (SELECT value FROM net_worth_valuations v WHERE v.item_id = i.id AND v.date <= @asOf ORDER BY v.date DESC LIMIT 1) AS value,
    (SELECT date  FROM net_worth_valuations v WHERE v.item_id = i.id AND v.date <= @asOf ORDER BY v.date DESC LIMIT 1) AS value_date
  FROM net_worth_items i`

export function listItems(db: Database, asOf = todayIso()): NetWorthItem[] {
  const valuer = makeValuer(db, asOf)
  return db.all<ItemRow>(`${SELECT} ORDER BY i.archived_at IS NOT NULL, i.kind, i.name COLLATE NOCASE`, { asOf }).map((r) => ({
    id: r.id,
    kind: r.kind,
    category: r.category,
    name: r.name,
    currency: r.currency,
    notes: r.notes,
    archivedAt: r.archived_at,
    createdAt: r.created_at,
    value: r.value ?? 0,
    valueDate: r.value_date,
    baseValue: valuer.value(r.value ?? 0, r.currency)
  }))
}

function getItem(db: Database, id: number): NetWorthItem {
  const item = listItems(db).find((i) => i.id === id)
  if (!item) throw notFound('Item')
  return item
}

export function createItem(
  db: Database,
  input: { kind: NetWorthKind; category: NetWorthCategory; name: string; currency: Currency; notes: string | null; value: number; valueDate: string }
): NetWorthItem {
  return db.transaction(() => {
    const { lastInsertRowid } = db.run(
      'INSERT INTO net_worth_items (kind, category, name, currency, notes) VALUES (@kind, @category, @name, @currency, @notes)',
      input
    )
    db.run('INSERT INTO net_worth_valuations (item_id, date, value) VALUES (?, ?, ?)', [lastInsertRowid, input.valueDate, input.value])
    return getItem(db, lastInsertRowid)
  })
}

export function updateItem(db: Database, input: { id: number; name: string; category: NetWorthCategory; notes: string | null }): NetWorthItem {
  const item = getItem(db, input.id)
  const allowed = item.kind === 'asset' ? ['investment', 'property', 'vehicle', 'cash', 'other'] : ['loan', 'mortgage', 'credit_card', 'other']
  if (!allowed.includes(input.category)) throw conflict('This category does not apply to this type of item.')
  db.run('UPDATE net_worth_items SET name = @name, category = @category, notes = @notes WHERE id = @id', input)
  return getItem(db, input.id)
}

export function setItemArchived(db: Database, id: number, archived: boolean): void {
  getItem(db, id)
  db.run(`UPDATE net_worth_items SET archived_at = ${archived ? "strftime('%Y-%m-%dT%H:%M:%fZ','now')" : 'NULL'} WHERE id = ?`, [id])
}

export function deleteItem(db: Database, id: number): void {
  if (db.run('DELETE FROM net_worth_items WHERE id = ?', [id]).changes === 0) throw notFound('Item')
}

export function listValuations(db: Database, itemId: number): Valuation[] {
  return db
    .all<{ id: number; item_id: number; date: string; value: number; created_at: string }>(
      'SELECT * FROM net_worth_valuations WHERE item_id = ? ORDER BY date DESC',
      [itemId]
    )
    .map((r) => ({ id: r.id, itemId: r.item_id, date: r.date, value: r.value, createdAt: r.created_at }))
}

export function saveValuation(db: Database, input: { itemId: number; date: string; value: number }): void {
  getItem(db, input.itemId)
  db.run(
    `INSERT INTO net_worth_valuations (item_id, date, value) VALUES (@itemId, @date, @value)
     ON CONFLICT(item_id, date) DO UPDATE SET value = excluded.value`,
    input
  )
}

export function deleteValuation(db: Database, id: number): void {
  const row = db.get<{ item_id: number }>('SELECT item_id FROM net_worth_valuations WHERE id = ?', [id])
  if (!row) throw notFound('Valuation')
  const count = db.value<number>('SELECT COUNT(*) FROM net_worth_valuations WHERE item_id = ?', [row.item_id]) ?? 0
  if (count <= 1) throw conflict('An item needs at least one value. Delete the item instead.')
  db.run('DELETE FROM net_worth_valuations WHERE id = ?', [id])
}

/** Net worth as of a date. Items without a value on or before the date count as zero. */
export function netWorthAt(db: Database, asOf: string): NetWorthSummary {
  const valuer = makeValuer(db, asOf)
  let accounts = 0
  for (const a of db.all<{ currency: Currency; balance: number }>(
    `SELECT a.currency, ${BALANCE_SQL} AS balance FROM accounts a WHERE a.opening_date <= @asOf`,
    { asOf }
  )) {
    accounts += valuer.value(a.balance, a.currency) ?? 0
  }
  let assets = 0
  let liabilities = 0
  // Archived items (sold, repaid) stop counting from the day they were archived.
  for (const i of db.all<ItemRow>(`${SELECT} WHERE i.archived_at IS NULL OR substr(i.archived_at, 1, 10) > @asOf`, { asOf })) {
    if (i.value === null) continue
    const v = valuer.value(i.value, i.currency) ?? 0
    if (i.kind === 'asset') assets += v
    else liabilities += v
  }
  return { accounts, assets, liabilities, netWorth: accounts + assets - liabilities, missingRates: [...valuer.missing] }
}

export function netWorthHistory(db: Database, to: IsoMonth, count: number, today = todayIso()): NetWorthPoint[] {
  const months = monthRange(addMonthsToMonth(to, -(count - 1)), to)
  return months.map((month) => {
    const end = monthEnd(month)
    const date = end > today ? today : end
    const s = netWorthAt(db, date)
    return { month, date, accounts: s.accounts, assets: s.assets, liabilities: s.liabilities, netWorth: s.netWorth }
  })
}
