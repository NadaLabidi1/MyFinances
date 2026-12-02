import type { Database } from '../db/database'
import type { Currency } from '@shared/money'
import type { SearchResult } from '@shared/types'
import { listTransactions } from './transactions'

export function globalSearch(db: Database, query: string): SearchResult[] {
  const q = `%${query.replace(/[\\%_]/g, (m) => `\\${m}`)}%`
  const out: SearchResult[] = []

  for (const a of db.all<{ id: number; name: string; type: string; currency: Currency }>(
    `SELECT id, name, type, currency FROM accounts WHERE name LIKE ? ESCAPE '\\' ORDER BY archived_at IS NOT NULL, name LIMIT 5`,
    [q]
  )) {
    out.push({ kind: 'account', id: a.id, title: a.name, subtitle: `Account · ${a.currency}` })
  }
  for (const c of db.all<{ id: number; name: string; kind: string; parent: string | null }>(
    `SELECT c.id, c.name, c.kind, p.name AS parent FROM categories c LEFT JOIN categories p ON p.id = c.parent_id
     WHERE c.name LIKE ? ESCAPE '\\' AND c.archived_at IS NULL ORDER BY c.name LIMIT 5`,
    [q]
  )) {
    out.push({ kind: 'category', id: c.id, title: c.parent ? `${c.parent} › ${c.name}` : c.name, subtitle: `${c.kind === 'income' ? 'Income' : 'Expense'} category` })
  }
  for (const g of db.all<{ id: number; name: string }>(`SELECT id, name FROM savings_goals WHERE name LIKE ? ESCAPE '\\' LIMIT 3`, [q])) {
    out.push({ kind: 'goal', id: g.id, title: g.name, subtitle: 'Savings goal' })
  }
  for (const r of db.all<{ id: number; description: string; amount: number; currency: Currency }>(
    `SELECT r.id, r.description, r.amount, a.currency FROM recurring_transactions r JOIN accounts a ON a.id = r.account_id
     WHERE r.description LIKE ? ESCAPE '\\' AND r.status <> 'cancelled' LIMIT 3`,
    [q]
  )) {
    out.push({ kind: 'recurring', id: r.id, title: r.description, subtitle: 'Recurring payment', amount: r.amount, currency: r.currency })
  }
  for (const t of listTransactions(db, { search: query, limit: 8 }).items) {
    out.push({
      kind: 'transaction',
      id: t.id,
      title: t.description,
      subtitle: t.type === 'transfer' ? `${t.accountName} → ${t.toAccountName}` : `${t.categoryName ?? ''} · ${t.accountName}`,
      amount: t.type === 'expense' ? -t.amount : t.amount,
      currency: t.currency,
      date: t.date
    })
  }
  return out
}
