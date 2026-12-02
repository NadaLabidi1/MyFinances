import { describe, expect, it } from 'vitest'
import { account, category, testDb, tx } from './helpers'
import { getAccount, deleteAccount, updateAccount, listAccounts } from '../../src/main/services/accounts'
import { createTransaction, deleteTransactions, duplicateTransaction, listTransactions, updateTransaction } from '../../src/main/services/transactions'
import { saveRate } from '../../src/main/services/rates'
import { getOverview, monthlyFlows, balanceSeries, categoryBreakdown } from '../../src/main/services/analytics'
import { netWorthAt, createItem } from '../../src/main/services/networth'
import { AppError } from '../../src/main/errors'
import { createCategory, deleteCategory } from '../../src/main/services/categories'
import { migrate } from '../../src/main/db/migrations'

describe('migrations', () => {
  it('seeds the default categories once and is idempotent', () => {
    const db = testDb()
    expect(db.value('SELECT COUNT(*) FROM categories WHERE kind = ?', ['expense'])).toBe(15)
    expect(db.value('SELECT COUNT(*) FROM categories WHERE kind = ?', ['income'])).toBe(6)
    expect(migrate(db)).toEqual([])
    expect(db.value('SELECT COUNT(*) FROM categories')).toBe(21)
  })
})

describe('accounts and balances', () => {
  it('derives balances from the initial balance and the ledger', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 1_000_000 })
    createTransaction(db, tx({ type: 'income', accountId: a.id, amount: 2_500_000, categoryId: category(db, 'Salary', 'income') }))
    createTransaction(db, tx({ type: 'expense', accountId: a.id, amount: 345_678, categoryId: category(db, 'Restaurants') }))
    expect(getAccount(db, a.id, '2026-12-31').balance).toBe(1_000_000 + 2_500_000 - 345_678)
  })

  it('excludes future-dated transactions from the current balance', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 100_000 })
    createTransaction(db, tx({ accountId: a.id, date: '2026-05-01', amount: 50_000, categoryId: category(db, 'Shopping') }))
    expect(getAccount(db, a.id, '2026-04-30').balance).toBe(100_000)
    expect(getAccount(db, a.id, '2026-05-01').balance).toBe(50_000)
  })

  it('refuses transactions dated before the account was opened', () => {
    const db = testDb()
    const a = account(db, { openingDate: '2026-03-01' })
    expect(() => createTransaction(db, tx({ accountId: a.id, date: '2026-02-28', categoryId: category(db, 'Other') }))).toThrow(AppError)
  })

  it('only deletes unused accounts and locks the currency once used', () => {
    const db = testDb()
    const used = account(db)
    const unused = account(db)
    createTransaction(db, tx({ accountId: used.id, categoryId: category(db, 'Other') }))
    expect(() => deleteAccount(db, used.id)).toThrow(/Archive it instead/)
    deleteAccount(db, unused.id)
    expect(listAccounts(db).map((a) => a.id)).toEqual([used.id])
    expect(() => updateAccount(db, used.id, { ...used, currency: 'EUR' })).toThrow(/currency/)
  })
})

describe('transfers', () => {
  it('moves money between accounts without counting as income or expense', () => {
    const db = testDb()
    const checking = account(db, { initialBalance: 1_000_000 })
    const savings = account(db, { type: 'savings' })
    createTransaction(db, tx({ type: 'transfer', accountId: checking.id, toAccountId: savings.id, amount: 400_000, description: 'Monthly saving' }))
    expect(getAccount(db, checking.id, '2026-12-31').balance).toBe(600_000)
    expect(getAccount(db, savings.id, '2026-12-31').balance).toBe(400_000)
    const flows = monthlyFlows(db, '2026-03', '2026-03')[0]
    expect(flows.income).toBe(0)
    expect(flows.expense).toBe(0)
    const overview = getOverview(db, '2026-03', '2026-03-31')
    expect(overview.totalBalance).toBe(1_000_000)
    expect(overview.totalSavings).toBe(400_000)
  })

  it('records both legs of a cross-currency transfer', () => {
    const db = testDb()
    const tnd = account(db, { initialBalance: 5_000_000 })
    const eur = account(db, { currency: 'EUR' })
    expect(() => createTransaction(db, tx({ type: 'transfer', accountId: tnd.id, toAccountId: eur.id, amount: 1_000_000 }))).toThrow(/amount received/)
    createTransaction(db, tx({ type: 'transfer', accountId: tnd.id, toAccountId: eur.id, amount: 1_000_000, toAmount: 29_500 }))
    expect(getAccount(db, tnd.id, '2026-12-31').balance).toBe(4_000_000)
    expect(getAccount(db, eur.id, '2026-12-31').balance).toBe(29_500)
  })

  it('rejects a transfer to the same account at the database level too', () => {
    const db = testDb()
    const a = account(db)
    expect(() =>
      db.run(`INSERT INTO transactions (type, date, amount, currency, account_id, to_account_id, to_amount, description)
              VALUES ('transfer', '2026-03-01', 100, 'TND', ?, ?, 100, 'x')`, [a.id, a.id])
    ).toThrow()
  })
})

describe('multi-currency', () => {
  it('stores the original amount, the rate used and the TND value', () => {
    const db = testDb()
    const eur = account(db, { currency: 'EUR' })
    const food = category(db, 'Food & Groceries')
    expect(() => createTransaction(db, tx({ accountId: eur.id, amount: 5000, categoryId: food }))).toThrow(/rate/)
    saveRate(db, { currency: 'EUR', rate: 3_400_000, effectiveDate: '2026-03-01' })
    const t = createTransaction(db, tx({ accountId: eur.id, amount: 5000, categoryId: food }))
    expect(t.currency).toBe('EUR')
    expect(t.amount).toBe(5000)
    expect(t.exchangeRate).toBe(3_400_000)
    expect(t.baseAmount).toBe(170_000)
    // An explicit rate wins over the configured one.
    const t2 = createTransaction(db, tx({ accountId: eur.id, amount: 5000, categoryId: food, exchangeRate: 3_300_000 }))
    expect(t2.baseAmount).toBe(165_000)
    // Changing the configured rate later never rewrites history.
    saveRate(db, { currency: 'EUR', rate: 3_500_000, effectiveDate: '2026-03-01' })
    expect(listTransactions(db).items.find((x) => x.id === t.id)!.baseAmount).toBe(170_000)
  })

  it('enforces currency consistency in the database', () => {
    const db = testDb()
    const eur = account(db, { currency: 'EUR' })
    expect(() =>
      db.run(`INSERT INTO transactions (type, date, amount, currency, account_id, category_id, base_amount, description)
              VALUES ('expense', '2026-03-01', 100, 'TND', ?, ?, 100, 'x')`, [eur.id, category(db, 'Other')])
    ).toThrow(/currency/)
  })

  it('leaves balances without a rate out of TND totals and reports the gap', () => {
    const db = testDb()
    account(db, { initialBalance: 1_000_000 })
    account(db, { currency: 'USD', initialBalance: 10_000 })
    let s = netWorthAt(db, '2026-03-31')
    expect(s.accounts).toBe(1_000_000)
    expect(s.missingRates).toEqual(['USD'])
    saveRate(db, { currency: 'USD', rate: 3_100_000, effectiveDate: '2026-01-01' })
    s = netWorthAt(db, '2026-03-31')
    expect(s.accounts).toBe(1_310_000)
    expect(s.missingRates).toEqual([])
  })
})

describe('transaction CRUD', () => {
  it('updates, duplicates, filters and deletes', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 1_000_000 })
    const groceries = category(db, 'Food & Groceries')
    const t = createTransaction(db, tx({ accountId: a.id, categoryId: groceries, description: 'Carrefour', tags: ['weekly', 'Weekly', 'family'] }))
    expect(t.tags).toEqual(['family', 'weekly'])
    const updated = updateTransaction(db, t.id, { ...tx({ accountId: a.id, categoryId: groceries }), amount: 25_000, description: 'Carrefour Lac', tags: [] })
    expect(updated.amount).toBe(25_000)
    expect(updated.tags).toEqual([])
    const copy = duplicateTransaction(db, t.id)
    expect(copy.id).not.toBe(t.id)
    expect(copy.description).toBe('Carrefour Lac')
    expect(listTransactions(db, { search: 'lac' }).total).toBe(2)
    expect(listTransactions(db, { search: '%' }).total).toBe(0)
    expect(listTransactions(db, { categoryIds: [groceries], types: ['expense'] }).expense).toBe(50_000)
    deleteTransactions(db, [t.id, copy.id])
    expect(listTransactions(db).total).toBe(0)
    expect(getAccount(db, a.id, '2027-01-01').balance).toBe(1_000_000)
  })

  it('rejects a category of the wrong kind', () => {
    const db = testDb()
    const a = account(db)
    expect(() => createTransaction(db, tx({ type: 'income', accountId: a.id, categoryId: category(db, 'Restaurants') }))).toThrow(/expense category/)
  })

  it('rolls subcategories up into their parent and reassigns on delete', () => {
    const db = testDb()
    const a = account(db)
    const food = category(db, 'Food & Groceries')
    const bakery = createCategory(db, { name: 'Bakery', kind: 'expense', parentId: food, color: '#aaaaaa', icon: 'coffee' })
    createTransaction(db, tx({ accountId: a.id, categoryId: bakery.id, amount: 3_000 }))
    createTransaction(db, tx({ accountId: a.id, categoryId: food, amount: 7_000 }))
    const top = categoryBreakdown(db, { from: '2026-03-01', to: '2026-03-31', kind: 'expense', parentId: null })
    expect(top).toHaveLength(1)
    expect(top[0].amount).toBe(10_000)
    expect(() => deleteCategory(db, food, null)).toThrow(/Choose a category/)
    deleteCategory(db, food, category(db, 'Other'))
    expect(listTransactions(db, { categoryIds: [category(db, 'Other')] }).total).toBe(2)
  })
})

describe('balance history', () => {
  it('replays the ledger day by day', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 100_000, openingDate: '2026-03-01' })
    createTransaction(db, tx({ accountId: a.id, date: '2026-03-02', amount: 30_000, categoryId: category(db, 'Other') }))
    createTransaction(db, tx({ type: 'income', accountId: a.id, date: '2026-03-04', amount: 50_000, categoryId: category(db, 'Salary', 'income') }))
    const series = balanceSeries(db, { from: '2026-03-01', to: '2026-03-05', accountId: null, step: 'day' }, '2026-03-31')
    expect(series.points.map((p) => p.balance)).toEqual([100_000, 70_000, 70_000, 120_000, 120_000])
  })

  it('counts manual assets and liabilities in net worth', () => {
    const db = testDb()
    account(db, { initialBalance: 1_000_000 })
    createItem(db, { kind: 'asset', category: 'vehicle', name: 'Car', currency: 'TND', notes: null, value: 20_000_000, valueDate: '2026-01-01' })
    createItem(db, { kind: 'liability', category: 'loan', name: 'Car loan', currency: 'TND', notes: null, value: 8_000_000, valueDate: '2026-01-01' })
    expect(netWorthAt(db, '2026-03-01').netWorth).toBe(1_000_000 + 20_000_000 - 8_000_000)
  })
})
