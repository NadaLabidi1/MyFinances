/** Domain types returned by the main process. Amounts are integer minor units. */
import type { Currency, NumberFormat } from './money'
import type { DateFormat, IsoDate, IsoMonth } from './dates'
import type { Frequency, IntervalUnit } from './recurrence'
import type { BudgetStatus, GoalProgress } from './finance'

// ─── Accounts ──────────────────────────────────────────────────────────────

export const ACCOUNT_TYPES = ['bank', 'cash', 'savings', 'wallet'] as const
export type AccountType = (typeof ACCOUNT_TYPES)[number]
export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  bank: 'Bank account',
  cash: 'Cash',
  savings: 'Savings account',
  wallet: 'Digital wallet'
}

export interface Account {
  id: number
  name: string
  type: AccountType
  currency: Currency
  initialBalance: number
  openingDate: IsoDate
  description: string | null
  color: string
  sortOrder: number
  archivedAt: string | null
  createdAt: string
  /** Current balance in the account currency. */
  balance: number
  /** Balance valued in TND with the latest configured rate; null when no rate exists. */
  baseBalance: number | null
  transactionCount: number
}

// ─── Categories ────────────────────────────────────────────────────────────

export type CategoryKind = 'income' | 'expense'

export interface Category {
  id: number
  name: string
  kind: CategoryKind
  parentId: number | null
  color: string
  icon: string
  isSystem: boolean
  archivedAt: string | null
  sortOrder: number
  transactionCount: number
}

// ─── Transactions ──────────────────────────────────────────────────────────

export const TRANSACTION_TYPES = ['expense', 'income', 'transfer'] as const
export type TransactionType = (typeof TRANSACTION_TYPES)[number]

export interface Transaction {
  id: number
  type: TransactionType
  date: IsoDate
  amount: number
  currency: Currency
  accountId: number
  accountName: string
  toAccountId: number | null
  toAccountName: string | null
  toAmount: number | null
  toCurrency: Currency | null
  categoryId: number | null
  categoryName: string | null
  categoryColor: string | null
  categoryIcon: string | null
  parentCategoryId: number | null
  parentCategoryName: string | null
  exchangeRate: number | null
  baseAmount: number | null
  description: string
  notes: string | null
  tags: string[]
  recurringId: number | null
  recurringIndex: number | null
  createdAt: string
  updatedAt: string
}

export interface TransactionPage {
  items: Transaction[]
  total: number
  /** Totals of the whole filtered set (not only this page), in TND. */
  income: number
  expense: number
}

// ─── Exchange rates ────────────────────────────────────────────────────────

export interface ExchangeRate {
  id: number
  currency: Currency
  /** TND per one unit of `currency`, × 10^6. */
  rate: number
  effectiveDate: IsoDate
  createdAt: string
}

// ─── Budgets ───────────────────────────────────────────────────────────────

export interface BudgetLine {
  id: number
  month: IsoMonth
  categoryId: number | null
  categoryName: string
  color: string
  icon: string
  rollover: boolean
  status: BudgetStatus
}

export interface UnbudgetedSpending {
  categoryId: number
  categoryName: string
  color: string
  icon: string
  spent: number
}

export interface BudgetMonth {
  month: IsoMonth
  overall: BudgetLine | null
  categories: BudgetLine[]
  unbudgeted: UnbudgetedSpending[]
  /** All expenses of the month in TND. */
  totalSpent: number
  /** Sum of category budgets (available amounts). */
  totalBudgeted: number
  hasPreviousMonthBudgets: boolean
}

export interface BudgetComparisonRow {
  categoryId: number | null
  categoryName: string
  color: string
  months: { month: IsoMonth; budget: number | null; spent: number }[]
}

// ─── Savings goals ─────────────────────────────────────────────────────────

export type GoalStatus = 'active' | 'completed' | 'archived'

export interface SavingsGoal {
  id: number
  name: string
  description: string | null
  targetAmount: number
  currency: Currency
  targetDate: IsoDate | null
  accountId: number | null
  accountName: string | null
  color: string
  status: GoalStatus
  createdAt: string
  progress: GoalProgress
  contributionCount: number
  lastContributionDate: IsoDate | null
}

export type ContributionKind = 'deposit' | 'withdrawal'

export interface Contribution {
  id: number
  goalId: number
  date: IsoDate
  kind: ContributionKind
  amount: number
  note: string | null
  createdAt: string
  /** Running total after this contribution. */
  balanceAfter: number
}

// ─── Recurring ─────────────────────────────────────────────────────────────

export type RecurringStatus = 'active' | 'paused' | 'cancelled'

export interface RecurringRule {
  id: number
  type: TransactionType
  description: string
  amount: number
  currency: Currency
  accountId: number
  accountName: string
  toAccountId: number | null
  toAccountName: string | null
  toAmount: number | null
  toCurrency: Currency | null
  categoryId: number | null
  categoryName: string | null
  categoryColor: string | null
  categoryIcon: string | null
  notes: string | null
  frequency: Frequency
  interval: number
  intervalUnit: IntervalUnit
  startDate: IsoDate
  endDate: IsoDate | null
  nextIndex: number
  nextDate: IsoDate | null
  status: RecurringStatus
  autoPost: boolean
  createdAt: string
  postedCount: number
  lastPostedDate: IsoDate | null
  /** Approximate monthly cost/income in TND; null when a rate is missing. */
  monthlyBase: number | null
}

export interface ScheduledOccurrence {
  ruleId: number
  index: number
  date: IsoDate
  type: TransactionType
  description: string
  amount: number
  currency: Currency
  /** TND value with the latest rate; null for transfers or when no rate exists. */
  baseAmount: number | null
  accountName: string
  toAccountName: string | null
  categoryName: string | null
  categoryColor: string | null
  categoryIcon: string | null
  overdue: boolean
  autoPost: boolean
}

// ─── Net worth ─────────────────────────────────────────────────────────────

export type NetWorthKind = 'asset' | 'liability'
export const ASSET_CATEGORIES = ['investment', 'property', 'vehicle', 'cash', 'other'] as const
export const LIABILITY_CATEGORIES = ['loan', 'mortgage', 'credit_card', 'other'] as const
export type NetWorthCategory = (typeof ASSET_CATEGORIES)[number] | (typeof LIABILITY_CATEGORIES)[number]
export const NET_WORTH_CATEGORY_LABELS: Record<NetWorthCategory, string> = {
  investment: 'Investments',
  property: 'Property',
  vehicle: 'Vehicle',
  cash: 'Cash held elsewhere',
  other: 'Other',
  loan: 'Loan',
  mortgage: 'Mortgage',
  credit_card: 'Credit card'
}

export interface NetWorthItem {
  id: number
  kind: NetWorthKind
  category: NetWorthCategory
  name: string
  currency: Currency
  notes: string | null
  archivedAt: string | null
  createdAt: string
  /** Latest recorded value in the item currency. */
  value: number
  valueDate: IsoDate | null
  baseValue: number | null
}

export interface Valuation {
  id: number
  itemId: number
  date: IsoDate
  value: number
  createdAt: string
}

export interface NetWorthSummary {
  accounts: number
  assets: number
  liabilities: number
  netWorth: number
  /** Currencies whose balances could not be valued for lack of a rate. */
  missingRates: Currency[]
}

// ─── Analytics ─────────────────────────────────────────────────────────────

export interface MonthlyFlow {
  month: IsoMonth
  income: number
  expense: number
  net: number
  savingsRate: number | null
}

export interface CategorySpend {
  categoryId: number
  name: string
  color: string
  icon: string
  amount: number
  share: number
  count: number
  previousAmount: number
}

export interface BalancePoint {
  date: IsoDate
  balance: number
}

export interface NetWorthPoint {
  month: IsoMonth
  date: IsoDate
  accounts: number
  assets: number
  liabilities: number
  netWorth: number
}

export interface DailySpend {
  date: IsoDate
  amount: number
}

export interface Insight {
  id: string
  tone: 'positive' | 'negative' | 'neutral' | 'warning'
  title: string
  detail?: string
}

export interface Overview {
  month: IsoMonth
  today: IsoDate
  totalBalance: number
  income: number
  expense: number
  net: number
  savingsRate: number | null
  /** Balance of savings-type accounts plus manual cash assets, in TND. */
  totalSavings: number
  allocatedToGoals: number
  previous: { income: number; expense: number; net: number }
  budget: { available: number; spent: number; utilization: number | null; source: 'overall' | 'categories' | 'none' }
  projection: {
    projectedBalance: number
    scheduledNet: number
    averageDailyVariable: number
    remainingDays: number
    projectedVariable: number
    applicable: boolean
  }
  missingRates: Currency[]
  accountCount: number
  transactionCount: number
}

export interface AnalyticsSummary {
  from: IsoDate
  to: IsoDate
  income: number
  expense: number
  net: number
  savingsRate: number | null
  averageDailyExpense: number
  days: number
  transactionCount: number
  previous: { from: IsoDate; to: IsoDate; income: number; expense: number }
  largestExpense: { description: string; amount: number; date: IsoDate; categoryName: string | null } | null
}

// ─── Notifications & search ────────────────────────────────────────────────

export interface AppNotification {
  id: string
  severity: 'info' | 'warning' | 'critical'
  title: string
  detail: string
  target: { page: PageId; params?: Record<string, string> }
}

export interface SearchResult {
  kind: 'transaction' | 'account' | 'category' | 'goal' | 'recurring'
  id: number
  title: string
  subtitle: string
  amount?: number
  currency?: Currency
  date?: IsoDate
}

// ─── Settings & system ─────────────────────────────────────────────────────

export type ThemeSetting = 'system' | 'light' | 'dark'

export interface AppSettings {
  defaultCurrency: Currency
  dateFormat: DateFormat
  numberFormat: NumberFormat
  theme: ThemeSetting
  accentColor: string
  weekStartsOn: 0 | 1 | 6
  defaultAccountId: number | null
  defaultExpenseCategoryId: number | null
  defaultIncomeCategoryId: number | null
  autoBackup: boolean
  backupRetention: number
  lastAutoBackupAt: string | null
  onboarded: boolean
}

export interface BackupInfo {
  file: string
  name: string
  size: number
  createdAt: string
  reason: 'manual' | 'auto' | 'pre-migration' | 'pre-restore' | 'unknown'
}

export interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
  sqlite: string
  schemaVersion: number
  databasePath: string
  databaseSize: number
  backupDirectory: string
  platform: string
}

export const PAGE_IDS = [
  'overview',
  'transactions',
  'accounts',
  'budgets',
  'goals',
  'recurring',
  'analytics',
  'reports',
  'settings'
] as const
export type PageId = (typeof PAGE_IDS)[number]

export interface ExportResult {
  saved: boolean
  path?: string
}
