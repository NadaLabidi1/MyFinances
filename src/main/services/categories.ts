import type { Database } from '../db/database'
import type { Category, CategoryKind } from '@shared/types'
import { conflict, invalid, notFound } from '../errors'

interface CategoryRow {
  id: number
  name: string
  kind: CategoryKind
  parent_id: number | null
  color: string
  icon: string
  is_system: number
  sort_order: number
  archived_at: string | null
  tx_count: number
}

const SELECT = `
  SELECT c.*,
    (SELECT COUNT(*) FROM transactions t WHERE t.category_id = c.id) AS tx_count
  FROM categories c`

const map = (r: CategoryRow): Category => ({
  id: r.id,
  name: r.name,
  kind: r.kind,
  parentId: r.parent_id,
  color: r.color,
  icon: r.icon,
  isSystem: r.is_system === 1,
  sortOrder: r.sort_order,
  archivedAt: r.archived_at,
  transactionCount: r.tx_count
})

export function listCategories(db: Database): Category[] {
  return db.all<CategoryRow>(`${SELECT} ORDER BY c.kind DESC, c.sort_order, c.name COLLATE NOCASE`).map(map)
}

export function getCategory(db: Database, id: number): Category {
  const row = db.get<CategoryRow>(`${SELECT} WHERE c.id = ?`, [id])
  if (!row) throw notFound('Category')
  return map(row)
}

export function createCategory(
  db: Database,
  input: { name: string; kind: CategoryKind; parentId: number | null; color: string; icon: string }
): Category {
  if (input.parentId !== null) {
    const parent = getCategory(db, input.parentId)
    if (parent.parentId !== null) throw invalid('Subcategories cannot have their own subcategories.')
    if (parent.kind !== input.kind) throw invalid('A subcategory must be of the same kind as its parent.')
  }
  const order =
    db.value<number>('SELECT IFNULL(MAX(sort_order), -1) + 1 FROM categories WHERE kind = ? AND parent_id IS ?', [
      input.kind,
      input.parentId
    ]) ?? 0
  const { lastInsertRowid } = db.run(
    'INSERT INTO categories (name, kind, parent_id, color, icon, sort_order) VALUES (@name, @kind, @parentId, @color, @icon, @order)',
    { ...input, order }
  )
  return getCategory(db, lastInsertRowid)
}

export function updateCategory(db: Database, input: { id: number; name: string; color: string; icon: string }): Category {
  getCategory(db, input.id)
  db.run('UPDATE categories SET name = @name, color = @color, icon = @icon WHERE id = @id', input)
  return getCategory(db, input.id)
}

export function setCategoryArchived(db: Database, id: number, archived: boolean): Category {
  getCategory(db, id)
  db.transaction(() => {
    const stamp = archived ? "strftime('%Y-%m-%dT%H:%M:%fZ','now')" : 'NULL'
    db.run(`UPDATE categories SET archived_at = ${stamp} WHERE id = ? OR parent_id = ?`, [id, id])
  })
  return getCategory(db, id)
}

/**
 * Deletes a category. If it has transactions, they are moved to `reassignTo` first (same kind
 * required). Subcategories are deleted along with their parent after the same reassignment.
 */
export function deleteCategory(db: Database, id: number, reassignTo: number | null): void {
  const category = getCategory(db, id)
  const children = db.all<{ id: number }>('SELECT id FROM categories WHERE parent_id = ?', [id]).map((r) => r.id)
  const ids = [id, ...children]
  const placeholders = ids.map(() => '?').join(',')
  const used =
    (db.value<number>(
      `SELECT (SELECT COUNT(*) FROM transactions WHERE category_id IN (${placeholders}))
            + (SELECT COUNT(*) FROM recurring_transactions WHERE category_id IN (${placeholders}))`,
      [...ids, ...ids]
    ) ?? 0) > 0
  if (used && reassignTo === null) {
    throw conflict('This category is used by transactions. Choose a category to move them to.')
  }
  if (reassignTo !== null) {
    if (ids.includes(reassignTo)) throw invalid('Choose a category outside the one being deleted.')
    const target = getCategory(db, reassignTo)
    if (target.kind !== category.kind) throw invalid('Transactions can only be moved to a category of the same kind.')
  }
  db.transaction(() => {
    if (reassignTo !== null) {
      db.run(`UPDATE transactions SET category_id = ? WHERE category_id IN (${placeholders})`, [reassignTo, ...ids])
      db.run(`UPDATE recurring_transactions SET category_id = ? WHERE category_id IN (${placeholders})`, [reassignTo, ...ids])
    }
    for (const key of ['defaultExpenseCategoryId', 'defaultIncomeCategoryId']) {
      for (const cid of ids) db.run(`UPDATE app_settings SET value = 'null' WHERE key = ? AND value = ?`, [key, String(cid)])
    }
    db.run(`DELETE FROM budgets WHERE category_id IN (${placeholders})`, ids)
    db.run(`DELETE FROM categories WHERE parent_id = ?`, [id])
    db.run(`DELETE FROM categories WHERE id = ?`, [id])
  })
}

/** Ids of a category and its subcategories. */
export function categoryFamily(db: Database, id: number): number[] {
  return [id, ...db.all<{ id: number }>('SELECT id FROM categories WHERE parent_id = ?', [id]).map((r) => r.id)]
}
