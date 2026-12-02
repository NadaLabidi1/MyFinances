import { Database } from '../../src/main/db/database'
import { migrate } from '../../src/main/db/migrations'
import { createAccount, type AccountInput } from '../../src/main/services/accounts'

export function testDb(): Database {
  const db = new Database(':memory:')
  migrate(db)
  return db
}

export function category(db: Database, name: string, kind: 'income' | 'expense' = 'expense'): number {
  const id = db.value<number>('SELECT id FROM categories WHERE name = ? AND kind = ? AND parent_id IS NULL', [name, kind])
  if (!id) throw new Error(`No category ${name}`)
  return id
}

export function account(db: Database, over: Partial<AccountInput> = {}) {
  return createAccount(db, {
    name: over.name ?? `Account ${Math.random().toString(36).slice(2, 7)}`,
    type: over.type ?? 'bank',
    currency: over.currency ?? 'TND',
    initialBalance: over.initialBalance ?? 0,
    openingDate: over.openingDate ?? '2026-01-01',
    description: over.description ?? null,
    color: over.color ?? '#7c8a9e'
  })
}

export const tx = (over: Record<string, unknown>) => ({
  type: 'expense' as const,
  date: '2026-03-10',
  amount: 10000,
  toAccountId: null,
  toAmount: null,
  categoryId: null,
  exchangeRate: null,
  description: 'Test',
  notes: null,
  tags: [] as string[],
  recurring: null,
  ...over
}) as Parameters<typeof import('../../src/main/services/transactions').createTransaction>[1]
