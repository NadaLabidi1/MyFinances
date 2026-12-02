/**
 * Monthly budgets in TND. A category budget covers the category and its subcategories.
 * Unused money carries into the next month only for budgets with rollover enabled.
 */
import type { Database } from '../db/database'
import type { BudgetComparisonRow, BudgetLine, BudgetMonth, UnbudgetedSpending } from '@shared/types'
import { addMonthsToMonth, monthEnd, monthRange, monthStart, type IsoMonth } from '@shared/dates'
import { budgetChain, budgetStatus } from '@shared/finance'
import { invalid, notFound } from '../errors'
import { getCategory } from './categories'

interface BudgetRow {
  id: number
  month: string
  category_id: number | null
  amount: number
  rollover: number
}

/** Expenses (TND) per top-level category for a month. Subcategory spending rolls up to its parent. */
export function spendingByTopCategory(db: Database, from: string, to: string): Map<number, number> {
  const rows = db.all<{ category_id: number; spent: number }>(
    `SELECT COALESCE(c.parent_id, c.id) AS category_id, SUM(t.base_amount) AS spent
     FROM transactions t JOIN categories c ON c.id = t.category_id
     WHERE t.type = 'expense' AND t.date BETWEEN @from AND @to
     GROUP BY COALESCE(c.parent_id, c.id)`,
    { from, to }
  )
  return new Map(rows.map((r) => [r.category_id, r.spent]))
}

function totalExpenses(db: Database, from: string, to: string): number {
  return db.value<number>(`SELECT IFNULL(SUM(base_amount), 0) FROM transactions WHERE type = 'expense' AND date BETWEEN ? AND ?`, [from, to]) ?? 0
}

/** Rollover chain for one category up to and including `month`. */
function chainFor(db: Database, categoryId: number | null, month: IsoMonth) {
  // Walk back while consecutive months have budgets (rollover can only flow between adjacent months).
  const rows = db.all<BudgetRow>(
    'SELECT * FROM budgets WHERE category_id IS ? AND month <= ? ORDER BY month DESC LIMIT 120',
    [categoryId, month]
  )
  const chain: BudgetRow[] = []
  let expected = month
  for (const r of rows) {
    if (r.month !== expected) break
    chain.push(r)
    if (!r.rollover) break // nothing flows into a non-rollover month, so earlier months are irrelevant
    expected = addMonthsToMonth(expected, -1)
  }
  chain.reverse()
  const inputs = chain.map((r) => {
    const from = monthStart(r.month)
    const to = monthEnd(r.month)
    const spent =
      categoryId === null ? totalExpenses(db, from, to) : (spendingByTopCategory(db, from, to).get(categoryId) ?? 0)
    return { month: r.month, amount: r.amount, rollover: r.rollover === 1, spent }
  })
  return budgetChain(inputs)
}

export function getBudgetMonth(db: Database, month: IsoMonth): BudgetMonth {
  const from = monthStart(month)
  const to = monthEnd(month)
  const spending = spendingByTopCategory(db, from, to)
  const totalSpent = totalExpenses(db, from, to)
  const rows = db.all<BudgetRow & { name: string | null; color: string | null; icon: string | null; sort_order: number | null }>(
    `SELECT b.*, c.name, c.color, c.icon, c.sort_order FROM budgets b LEFT JOIN categories c ON c.id = b.category_id
     WHERE b.month = ? ORDER BY b.category_id IS NOT NULL, c.sort_order, c.name`,
    [month]
  )

  let overall: BudgetLine | null = null
  const categories: BudgetLine[] = []
  for (const r of rows) {
    const spent = r.category_id === null ? totalSpent : (spending.get(r.category_id) ?? 0)
    const status = r.rollover ? (chainFor(db, r.category_id, month).get(month) ?? budgetStatus(r.amount, spent)) : budgetStatus(r.amount, spent)
    const line: BudgetLine = {
      id: r.id,
      month,
      categoryId: r.category_id,
      categoryName: r.category_id === null ? 'Overall budget' : (r.name ?? 'Unknown'),
      color: r.color ?? '#7c8a9e',
      icon: r.icon ?? 'wallet',
      rollover: r.rollover === 1,
      status
    }
    if (r.category_id === null) overall = line
    else categories.push(line)
  }

  const budgeted = new Set(categories.map((c) => c.categoryId))
  const unbudgeted: UnbudgetedSpending[] = db
    .all<{ id: number; name: string; color: string; icon: string }>(`SELECT id, name, color, icon FROM categories WHERE kind = 'expense' AND parent_id IS NULL`)
    .filter((c) => !budgeted.has(c.id) && (spending.get(c.id) ?? 0) > 0)
    .map((c) => ({ categoryId: c.id, categoryName: c.name, color: c.color, icon: c.icon, spent: spending.get(c.id)! }))
    .sort((a, b) => b.spent - a.spent)

  const previous = addMonthsToMonth(month, -1)
  return {
    month,
    overall,
    categories,
    unbudgeted,
    totalSpent,
    totalBudgeted: categories.reduce((s, c) => s + c.status.available, 0),
    hasPreviousMonthBudgets: (db.value<number>('SELECT COUNT(*) FROM budgets WHERE month = ?', [previous]) ?? 0) > 0
  }
}

export function saveBudget(db: Database, input: { month: string; categoryId: number | null; amount: number; rollover: boolean }): BudgetMonth {
  if (input.categoryId !== null) {
    const category = getCategory(db, input.categoryId)
    if (category.kind !== 'expense') throw invalid('Budgets can only be set on expense categories.')
    if (category.parentId !== null) throw invalid('Budgets are set on main categories; subcategory spending is included.')
  }
  db.run(
    `INSERT INTO budgets (month, category_id, amount, rollover) VALUES (@month, @categoryId, @amount, @rollover)
     ON CONFLICT(month, IFNULL(category_id, 0)) DO UPDATE SET amount = excluded.amount, rollover = excluded.rollover,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    input
  )
  return getBudgetMonth(db, input.month)
}

export function deleteBudget(db: Database, id: number): void {
  if (db.run('DELETE FROM budgets WHERE id = ?', [id]).changes === 0) throw notFound('Budget')
}

/** Copies the previous month's budgets into `month`. Existing budgets are kept unless `overwrite`. */
export function copyPreviousMonth(db: Database, month: IsoMonth, overwrite: boolean): { copied: number } {
  const previous = addMonthsToMonth(month, -1)
  return db.transaction(() => {
    const rows = db.all<BudgetRow>('SELECT * FROM budgets WHERE month = ?', [previous])
    if (rows.length === 0) throw invalid(`There are no budgets in the previous month to copy.`)
    let copied = 0
    for (const r of rows) {
      const sql = overwrite
        ? `INSERT INTO budgets (month, category_id, amount, rollover) VALUES (?, ?, ?, ?)
           ON CONFLICT(month, IFNULL(category_id, 0)) DO UPDATE SET amount = excluded.amount, rollover = excluded.rollover`
        : `INSERT INTO budgets (month, category_id, amount, rollover) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`
      copied += db.run(sql, [month, r.category_id, r.amount, r.rollover]).changes
    }
    return { copied }
  })
}

/** Budget vs actual for every budgeted category across a range of months. */
export function compareBudgets(db: Database, from: IsoMonth, to: IsoMonth): BudgetComparisonRow[] {
  const months = monthRange(from, to).slice(-24)
  const budgets = db.all<BudgetRow>('SELECT * FROM budgets WHERE month BETWEEN ? AND ?', [months[0], months[months.length - 1]])
  const categoryIds = [...new Set(budgets.map((b) => b.category_id))]
  const spendByMonth = new Map(months.map((m) => [m, spendingByTopCategory(db, monthStart(m), monthEnd(m))]))
  const totalByMonth = new Map(months.map((m) => [m, totalExpenses(db, monthStart(m), monthEnd(m))]))
  const meta = new Map(
    db.all<{ id: number; name: string; color: string }>(`SELECT id, name, color FROM categories WHERE kind = 'expense'`).map((c) => [c.id, c])
  )
  return categoryIds
    .map((categoryId) => ({
      categoryId,
      categoryName: categoryId === null ? 'Overall budget' : (meta.get(categoryId)?.name ?? 'Unknown'),
      color: categoryId === null ? '#7c8a9e' : (meta.get(categoryId)?.color ?? '#7c8a9e'),
      months: months.map((m) => ({
        month: m,
        budget: budgets.find((b) => b.month === m && b.category_id === categoryId)?.amount ?? null,
        spent: categoryId === null ? totalByMonth.get(m)! : (spendByMonth.get(m)!.get(categoryId) ?? 0)
      }))
    }))
    .sort((a, b) => (a.categoryId === null ? -1 : b.categoryId === null ? 1 : a.categoryName.localeCompare(b.categoryName)))
}
