import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { account, category, testDb, tx } from './helpers'
import { createTransaction, listTransactions } from '../../src/main/services/transactions'
import { copyPreviousMonth, getBudgetMonth, saveBudget } from '../../src/main/services/budgets'
import { addContribution, createGoal, deleteContribution, getGoal } from '../../src/main/services/goals'
import { createRule, postOccurrence, runAutoPost, setRuleStatus, skipOccurrence, updateRule, upcoming, getRule } from '../../src/main/services/recurring'
import { getOverview } from '../../src/main/services/analytics'
import { getAccount } from '../../src/main/services/accounts'
import { closeStore, createBackup, db as liveDb, listBackups, openStore, restoreBackup } from '../../src/main/db/store'
import type { RecurringInput } from '@shared/schemas'

describe('budgets', () => {
  it('compares spending (including subcategories) with the budget', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 5_000_000 })
    const restaurants = category(db, 'Restaurants')
    saveBudget(db, { month: '2026-03', categoryId: restaurants, amount: 200_000, rollover: false })
    saveBudget(db, { month: '2026-03', categoryId: null, amount: 1_000_000, rollover: false })
    createTransaction(db, tx({ accountId: a.id, categoryId: restaurants, amount: 170_000 }))
    let month = getBudgetMonth(db, '2026-03')
    expect(month.categories[0].status.level).toBe('warning')
    expect(month.categories[0].status.remaining).toBe(30_000)
    createTransaction(db, tx({ accountId: a.id, categoryId: restaurants, amount: 40_000 }))
    createTransaction(db, tx({ accountId: a.id, categoryId: category(db, 'Shopping'), amount: 900_000 }))
    month = getBudgetMonth(db, '2026-03')
    expect(month.categories[0].status.level).toBe('exceeded')
    expect(month.overall!.status.level).toBe('exceeded')
    expect(month.unbudgeted.map((u) => u.categoryName)).toEqual(['Shopping'])
  })

  it('carries unused budget forward only when rollover is enabled', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 5_000_000 })
    const food = category(db, 'Food & Groceries')
    saveBudget(db, { month: '2026-02', categoryId: food, amount: 500_000, rollover: false })
    createTransaction(db, tx({ accountId: a.id, categoryId: food, amount: 300_000, date: '2026-02-10' }))
    saveBudget(db, { month: '2026-03', categoryId: food, amount: 500_000, rollover: false })
    expect(getBudgetMonth(db, '2026-03').categories[0].status.available).toBe(500_000)
    saveBudget(db, { month: '2026-03', categoryId: food, amount: 500_000, rollover: true })
    expect(getBudgetMonth(db, '2026-03').categories[0].status.available).toBe(700_000)
  })

  it('copies the previous month without overwriting', () => {
    const db = testDb()
    const food = category(db, 'Food & Groceries')
    saveBudget(db, { month: '2026-02', categoryId: food, amount: 500_000, rollover: false })
    saveBudget(db, { month: '2026-02', categoryId: null, amount: 2_000_000, rollover: false })
    saveBudget(db, { month: '2026-03', categoryId: food, amount: 450_000, rollover: false })
    expect(copyPreviousMonth(db, '2026-03', false).copied).toBe(1)
    expect(getBudgetMonth(db, '2026-03').categories[0].status.amount).toBe(450_000)
  })
})

describe('savings goals', () => {
  it('tracks deposits and withdrawals without touching account balances', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 3_000_000, type: 'savings' })
    const goal = createGoal(db, { name: 'Emergency fund', description: null, targetAmount: 1_000_000, currency: 'TND', targetDate: null, accountId: a.id, color: '#3f8f6b' })
    addContribution(db, { goalId: goal.id, date: '2026-03-01', kind: 'deposit', amount: 600_000, note: null })
    expect(() => addContribution(db, { goalId: goal.id, date: '2026-03-02', kind: 'withdrawal', amount: 700_000, note: null })).toThrow(/withdraw more/)
    addContribution(db, { goalId: goal.id, date: '2026-03-02', kind: 'withdrawal', amount: 100_000, note: null })
    const deposit2 = addContribution(db, { goalId: goal.id, date: '2026-03-05', kind: 'deposit', amount: 500_000, note: null })
    expect(deposit2.progress.current).toBe(1_000_000)
    expect(deposit2.status).toBe('completed')
    // Account balances are untouched: goals earmark money, they don't hold it.
    expect(getAccount(db, a.id, '2026-12-31').balance).toBe(3_000_000)
    const overview = getOverview(db, '2026-03', '2026-03-31')
    expect(overview.totalBalance).toBe(3_000_000)
    expect(overview.allocatedToGoals).toBe(1_000_000)
    const lastId = db.value<number>('SELECT MAX(id) FROM savings_contributions')!
    expect(deleteContribution(db, lastId).status).toBe('active')
    expect(getGoal(db, goal.id).progress.current).toBe(500_000)
  })
})

describe('recurring transactions', () => {
  const rent = (accountId: number, categoryId: number, over: Partial<RecurringInput> = {}): RecurringInput => ({
    type: 'expense', description: 'Rent', amount: 900_000, accountId, toAccountId: null, toAmount: null, categoryId,
    notes: null, frequency: 'monthly', interval: 1, intervalUnit: 'month', startDate: '2026-03-01', endDate: null, autoPost: false, ...over
  })

  it('records each occurrence exactly once', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 5_000_000 })
    const rule = createRule(db, rent(a.id, category(db, 'Housing')), '2026-02-20')
    expect(rule.nextDate).toBe('2026-03-01')
    const t = postOccurrence(db, rule.id, 0)
    expect(t.recurringId).toBe(rule.id)
    expect(() => postOccurrence(db, rule.id, 0)).toThrow(/already been recorded/)
    expect(() => postOccurrence(db, rule.id, 2)).toThrow(/earlier occurrences/)
    // The unique index is the last line of defence.
    expect(() =>
      db.run(`INSERT INTO transactions (type, date, amount, currency, account_id, category_id, base_amount, description, recurring_id, recurring_index)
              VALUES ('expense', '2026-03-01', 900000, 'TND', ?, ?, 900000, 'Rent', ?, 0)`, [a.id, category(db, 'Housing'), rule.id])
    ).toThrow()
    expect(getRule(db, rule.id).nextDate).toBe('2026-04-01')
  })

  it('distinguishes scheduled from recorded and lists overdue items', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 5_000_000 })
    const rule = createRule(db, rent(a.id, category(db, 'Housing')), '2026-02-20')
    const list = upcoming(db, '2026-03-10', '2026-05-31', true, '2026-03-10')
    expect(list.map((o) => [o.date, o.overdue])).toEqual([['2026-03-01', true], ['2026-04-01', false], ['2026-05-01', false]])
    skipOccurrence(db, rule.id, 0)
    expect(upcoming(db, '2026-03-10', '2026-04-30', true, '2026-03-10').map((o) => o.date)).toEqual(['2026-04-01'])
    expect(listTransactions(db).total).toBe(0)
  })

  it('auto-posts due occurrences idempotently', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 5_000_000 })
    createRule(db, rent(a.id, category(db, 'Housing'), { autoPost: true }), '2026-02-20')
    expect(runAutoPost(db, '2026-04-15').posted).toBe(2)
    expect(runAutoPost(db, '2026-04-15').posted).toBe(0)
    expect(listTransactions(db).total).toBe(2)
  })

  it('skips occurrences that fell while paused', () => {
    const db = testDb()
    const a = account(db)
    const rule = createRule(db, rent(a.id, category(db, 'Housing')), '2026-02-20')
    setRuleStatus(db, rule.id, 'paused', '2026-02-25')
    const resumed = setRuleStatus(db, rule.id, 'active', '2026-05-15')
    expect(resumed.nextDate).toBe('2026-06-01')
  })

  it('keeps recorded history unique when the schedule changes', () => {
    const db = testDb()
    const a = account(db, { initialBalance: 5_000_000 })
    const housing = category(db, 'Housing')
    const rule = createRule(db, rent(a.id, housing), '2026-02-20')
    postOccurrence(db, rule.id, 0)
    postOccurrence(db, rule.id, 1)
    const updated = updateRule(db, rule.id, rent(a.id, housing, { startDate: '2026-01-15' }), '2026-04-10')
    expect(updated.nextDate).toBe('2026-04-15')
    postOccurrence(db, rule.id, updated.nextIndex)
    expect(db.value('SELECT COUNT(*) FROM transactions WHERE recurring_id = ?', [rule.id])).toBe(3)
  })
})

describe('backup and restore', () => {
  it('backs up and restores the database file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'myfinance-test-'))
    try {
      openStore(dir)
      const a = account(liveDb(), { name: 'Main', initialBalance: 1_000 })
      const backup = createBackup('manual')
      expect(listBackups().map((b) => b.reason)).toEqual(['manual'])
      createTransaction(liveDb(), tx({ accountId: a.id, categoryId: category(liveDb(), 'Other'), amount: 500 }))
      expect(listTransactions(liveDb()).total).toBe(1)
      const { safetyBackup } = restoreBackup(backup.file)
      expect(safetyBackup.reason).toBe('pre-restore')
      expect(listTransactions(liveDb()).total).toBe(0)
      expect(getAccount(liveDb(), a.id).name).toBe('Main')
      closeStore()
      // Data persists across a restart.
      openStore(dir)
      expect(getAccount(liveDb(), a.id).initialBalance).toBe(1_000)
      expect(() => restoreBackup(join(dir, 'data', 'nope.db'))).toThrow()
    } finally {
      closeStore()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
