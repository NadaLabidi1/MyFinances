/**
 * Savings goals earmark money that already sits in accounts. Contributions never move money
 * between accounts, so goal balances are never added on top of account balances.
 */
import type { Database } from '../db/database'
import type { Currency } from '@shared/money'
import type { Contribution, ContributionKind, GoalStatus, SavingsGoal } from '@shared/types'
import { todayIso } from '@shared/dates'
import { goalProgress } from '@shared/finance'
import { conflict, invalid, notFound } from '../errors'
import { getAccount } from './accounts'

interface GoalRow {
  id: number
  name: string
  description: string | null
  target_amount: number
  currency: Currency
  target_date: string | null
  account_id: number | null
  account_name: string | null
  color: string
  status: GoalStatus
  created_at: string
  current: number
  contribution_count: number
  last_contribution_date: string | null
}

const SELECT = `
  SELECT g.*, a.name AS account_name,
    IFNULL((SELECT SUM(CASE WHEN kind = 'deposit' THEN amount ELSE -amount END) FROM savings_contributions WHERE goal_id = g.id), 0) AS current,
    (SELECT COUNT(*) FROM savings_contributions WHERE goal_id = g.id) AS contribution_count,
    (SELECT MAX(date) FROM savings_contributions WHERE goal_id = g.id) AS last_contribution_date
  FROM savings_goals g LEFT JOIN accounts a ON a.id = g.account_id`

function map(r: GoalRow, today: string): SavingsGoal {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    targetAmount: r.target_amount,
    currency: r.currency,
    targetDate: r.target_date,
    accountId: r.account_id,
    accountName: r.account_name,
    color: r.color,
    status: r.status,
    createdAt: r.created_at,
    progress: goalProgress(r.current, r.target_amount, r.target_date, today),
    contributionCount: r.contribution_count,
    lastContributionDate: r.last_contribution_date
  }
}

export function listGoals(db: Database, today = todayIso()): SavingsGoal[] {
  return db
    .all<GoalRow>(`${SELECT} ORDER BY CASE g.status WHEN 'active' THEN 0 WHEN 'completed' THEN 1 ELSE 2 END, g.target_date IS NULL, g.target_date, g.name`)
    .map((r) => map(r, today))
}

export function getGoal(db: Database, id: number, today = todayIso()): SavingsGoal {
  const row = db.get<GoalRow>(`${SELECT} WHERE g.id = ?`, [id])
  if (!row) throw notFound('Savings goal')
  return map(row, today)
}

export interface GoalInput {
  name: string
  description: string | null
  targetAmount: number
  currency: Currency
  targetDate: string | null
  accountId: number | null
  color: string
}

function checkAccount(db: Database, input: GoalInput) {
  if (input.accountId === null) return
  const account = getAccount(db, input.accountId)
  if (account.currency !== input.currency) throw invalid(`${account.name} holds ${account.currency}; the goal is in ${input.currency}.`, 'accountId')
}

export function createGoal(db: Database, input: GoalInput): SavingsGoal {
  checkAccount(db, input)
  const { lastInsertRowid } = db.run(
    `INSERT INTO savings_goals (name, description, target_amount, currency, target_date, account_id, color)
     VALUES (@name, @description, @targetAmount, @currency, @targetDate, @accountId, @color)`,
    input
  )
  return getGoal(db, lastInsertRowid)
}

export function updateGoal(db: Database, id: number, input: GoalInput & { status: GoalStatus }): SavingsGoal {
  const existing = getGoal(db, id)
  if (existing.currency !== input.currency && existing.contributionCount > 0) {
    throw conflict('The currency of a goal with contributions cannot be changed.')
  }
  checkAccount(db, input)
  db.run(
    `UPDATE savings_goals SET name = @name, description = @description, target_amount = @targetAmount, currency = @currency,
       target_date = @targetDate, account_id = @accountId, color = @color, status = @status,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE id = @id`,
    { ...input, id }
  )
  return getGoal(db, id)
}

export function deleteGoal(db: Database, id: number): void {
  if (db.run('DELETE FROM savings_goals WHERE id = ?', [id]).changes === 0) throw notFound('Savings goal')
}

interface ContributionRow {
  id: number
  goal_id: number
  date: string
  kind: ContributionKind
  amount: number
  note: string | null
  created_at: string
}

export function listContributions(db: Database, goalId: number): Contribution[] {
  getGoal(db, goalId)
  const rows = db.all<ContributionRow>('SELECT * FROM savings_contributions WHERE goal_id = ? ORDER BY date, id', [goalId])
  let running = 0
  const out = rows.map((r) => {
    running += r.kind === 'deposit' ? r.amount : -r.amount
    return { id: r.id, goalId: r.goal_id, date: r.date, kind: r.kind, amount: r.amount, note: r.note, createdAt: r.created_at, balanceAfter: running }
  })
  return out.reverse()
}

export function addContribution(
  db: Database,
  input: { goalId: number; date: string; kind: ContributionKind; amount: number; note: string | null }
): SavingsGoal {
  return db.transaction(() => {
    const goal = getGoal(db, input.goalId)
    if (goal.status === 'archived') throw conflict('Restore this goal before adding contributions.')
    if (input.kind === 'withdrawal' && input.amount > goal.progress.current) {
      throw invalid('You cannot withdraw more than the goal currently holds.', 'amount')
    }
    db.run('INSERT INTO savings_contributions (goal_id, date, kind, amount, note) VALUES (@goalId, @date, @kind, @amount, @note)', input)
    const updated = getGoal(db, input.goalId)
    // Reaching the target marks the goal completed; dropping below it re-opens it.
    if (updated.progress.completed && updated.status === 'active') db.run(`UPDATE savings_goals SET status = 'completed' WHERE id = ?`, [goal.id])
    if (!updated.progress.completed && updated.status === 'completed') db.run(`UPDATE savings_goals SET status = 'active' WHERE id = ?`, [goal.id])
    return getGoal(db, input.goalId)
  })
}

export function deleteContribution(db: Database, id: number): SavingsGoal {
  return db.transaction(() => {
    const row = db.get<ContributionRow>('SELECT * FROM savings_contributions WHERE id = ?', [id])
    if (!row) throw notFound('Contribution')
    db.run('DELETE FROM savings_contributions WHERE id = ?', [id])
    // Removing a deposit must not leave the goal holding a negative amount.
    const goal = getGoal(db, row.goal_id)
    if (goal.progress.current < 0) throw conflict('Removing this deposit would make the goal balance negative. Remove later withdrawals first.')
    if (!goal.progress.completed && goal.status === 'completed') db.run(`UPDATE savings_goals SET status = 'active' WHERE id = ?`, [goal.id])
    return getGoal(db, row.goal_id)
  })
}
