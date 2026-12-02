/**
 * Zod schemas for everything the renderer sends to the main process.
 * The main process validates every IPC input with these; forms reuse the field rules.
 */
import { z } from 'zod'
import { CURRENCIES, NUMBER_FORMATS } from './money'
import { DATE_FORMATS, isIsoDate, isIsoMonth } from './dates'
import { FREQUENCIES, INTERVAL_UNITS } from './recurrence'
import { ACCOUNT_TYPES, ASSET_CATEGORIES, LIABILITY_CATEGORIES, TRANSACTION_TYPES } from './types'

const MAX_MINOR = 1_000_000_000_000_000 // 10^15 minor units, far above any personal amount, well inside 2^53

export const idSchema = z.number().int().positive()
export const isoDate = z.string().refine(isIsoDate, 'Enter a valid date')
export const isoMonth = z.string().refine(isIsoMonth, 'Enter a valid month')
export const currency = z.enum(CURRENCIES)
export const positiveMinor = z.number().int().positive('Amount must be greater than zero').max(MAX_MINOR, 'Amount is too large')
export const nonNegativeMinor = z.number().int().min(0, 'Amount cannot be negative').max(MAX_MINOR, 'Amount is too large')
export const signedMinor = z.number().int().min(-MAX_MINOR).max(MAX_MINOR)
export const rateMicros = z.number().int().positive('Rate must be greater than zero').max(1_000_000_000_000)
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a hex colour like #3f8f6b')
const name = (max = 80) => z.string().trim().min(1, 'Required').max(max, `At most ${max} characters`)
const optionalText = (max = 1000) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null))

export const idInput = z.object({ id: idSchema })

// ─── Accounts ──────────────────────────────────────────────────────────────

export const accountInput = z.object({
  name: name(60),
  type: z.enum(ACCOUNT_TYPES),
  currency,
  initialBalance: signedMinor,
  openingDate: isoDate,
  description: optionalText(500),
  color: hexColor
})
export const accountUpdateInput = accountInput.extend({ id: idSchema })
export const accountArchiveInput = z.object({ id: idSchema, archived: z.boolean() })
export const accountReorderInput = z.object({ ids: z.array(idSchema).max(500) })

// ─── Categories ────────────────────────────────────────────────────────────

export const categoryInput = z.object({
  name: name(50),
  kind: z.enum(['income', 'expense']),
  parentId: idSchema.nullable(),
  color: hexColor,
  icon: z.string().min(1).max(40)
})
export const categoryUpdateInput = z.object({
  id: idSchema,
  name: name(50),
  color: hexColor,
  icon: z.string().min(1).max(40)
})
export const categoryArchiveInput = z.object({ id: idSchema, archived: z.boolean() })
export const categoryDeleteInput = z.object({ id: idSchema, reassignTo: idSchema.nullable() })

// ─── Transactions ──────────────────────────────────────────────────────────

const tagList = z.array(z.string().trim().min(1).max(30)).max(20).default([])

export const transactionInput = z
  .object({
    type: z.enum(TRANSACTION_TYPES),
    date: isoDate,
    amount: positiveMinor,
    accountId: idSchema,
    toAccountId: idSchema.nullable().default(null),
    toAmount: positiveMinor.nullable().default(null),
    categoryId: idSchema.nullable().default(null),
    exchangeRate: rateMicros.nullable().default(null),
    description: name(140),
    notes: optionalText(2000),
    tags: tagList,
    recurring: z.object({ ruleId: idSchema, index: z.number().int().min(0) }).nullable().default(null)
  })
  .superRefine((v, ctx) => {
    if (v.type === 'transfer') {
      if (v.toAccountId === null) ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Choose a destination account' })
      if (v.toAccountId !== null && v.toAccountId === v.accountId)
        ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Choose a different account' })
    } else if (v.categoryId === null) {
      ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Choose a category' })
    }
  })
export type TransactionInput = z.infer<typeof transactionInput>

export const transactionUpdateInput = z.object({ id: idSchema, data: transactionInput })

export const transactionFilter = z.object({
  search: z.string().trim().max(200).optional(),
  types: z.array(z.enum(TRANSACTION_TYPES)).optional(),
  accountIds: z.array(idSchema).optional(),
  categoryIds: z.array(idSchema).optional(),
  tag: z.string().trim().max(30).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  minAmount: nonNegativeMinor.optional(),
  maxAmount: nonNegativeMinor.optional(),
  sort: z.enum(['date', 'amount', 'description', 'category', 'account']).default('date'),
  direction: z.enum(['asc', 'desc']).default('desc'),
  limit: z.number().int().min(1).max(1000).default(100),
  offset: z.number().int().min(0).default(0)
})
export type TransactionFilter = z.input<typeof transactionFilter>

export const bulkDeleteInput = z.object({ ids: z.array(idSchema).min(1).max(1000) })

// ─── Exchange rates ────────────────────────────────────────────────────────

export const exchangeRateInput = z.object({
  currency: z.enum(['EUR', 'USD']),
  rate: rateMicros,
  effectiveDate: isoDate
})
export const rateLookupInput = z.object({ currency, date: isoDate })

// ─── Budgets ───────────────────────────────────────────────────────────────

export const budgetInput = z.object({
  month: isoMonth,
  categoryId: idSchema.nullable(),
  amount: nonNegativeMinor,
  rollover: z.boolean().default(false)
})
export const budgetMonthInput = z.object({ month: isoMonth })
export const budgetCopyInput = z.object({ month: isoMonth, overwrite: z.boolean().default(false) })
export const budgetCompareInput = z.object({ from: isoMonth, to: isoMonth })

// ─── Goals ─────────────────────────────────────────────────────────────────

export const goalInput = z.object({
  name: name(60),
  description: optionalText(500),
  targetAmount: positiveMinor,
  currency,
  targetDate: isoDate.nullable(),
  accountId: idSchema.nullable(),
  color: hexColor
})
export const goalUpdateInput = goalInput.extend({ id: idSchema, status: z.enum(['active', 'completed', 'archived']) })
export const contributionInput = z.object({
  goalId: idSchema,
  date: isoDate,
  kind: z.enum(['deposit', 'withdrawal']),
  amount: positiveMinor,
  note: optionalText(200)
})

// ─── Recurring ─────────────────────────────────────────────────────────────

export const recurringInput = z
  .object({
    type: z.enum(TRANSACTION_TYPES),
    description: name(140),
    amount: positiveMinor,
    accountId: idSchema,
    toAccountId: idSchema.nullable().default(null),
    toAmount: positiveMinor.nullable().default(null),
    categoryId: idSchema.nullable().default(null),
    notes: optionalText(1000),
    frequency: z.enum(FREQUENCIES),
    interval: z.number().int().min(1).max(365).default(1),
    intervalUnit: z.enum(INTERVAL_UNITS).default('month'),
    startDate: isoDate,
    endDate: isoDate.nullable().default(null),
    autoPost: z.boolean().default(false)
  })
  .superRefine((v, ctx) => {
    if (v.type === 'transfer') {
      if (v.toAccountId === null) ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Choose a destination account' })
      if (v.toAccountId !== null && v.toAccountId === v.accountId)
        ctx.addIssue({ code: 'custom', path: ['toAccountId'], message: 'Choose a different account' })
    } else if (v.categoryId === null) {
      ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Choose a category' })
    }
    if (v.endDate && v.endDate < v.startDate) ctx.addIssue({ code: 'custom', path: ['endDate'], message: 'End date is before the start date' })
  })
export type RecurringInput = z.infer<typeof recurringInput>
export const recurringUpdateInput = z.object({ id: idSchema, data: recurringInput })
export const recurringStatusInput = z.object({ id: idSchema, status: z.enum(['active', 'paused', 'cancelled']) })
export const occurrenceInput = z.object({ ruleId: idSchema, index: z.number().int().min(0) })
export const upcomingInput = z.object({ from: isoDate, to: isoDate, includeOverdue: z.boolean().default(true) })

// ─── Net worth ─────────────────────────────────────────────────────────────

export const netWorthItemInput = z
  .object({
    kind: z.enum(['asset', 'liability']),
    category: z.enum([...ASSET_CATEGORIES, ...LIABILITY_CATEGORIES]),
    name: name(60),
    currency,
    notes: optionalText(500),
    value: nonNegativeMinor,
    valueDate: isoDate
  })
  .superRefine((v, ctx) => {
    const allowed: readonly string[] = v.kind === 'asset' ? ASSET_CATEGORIES : LIABILITY_CATEGORIES
    if (!allowed.includes(v.category)) ctx.addIssue({ code: 'custom', path: ['category'], message: 'Category does not match the type' })
  })
export const netWorthItemUpdateInput = z.object({
  id: idSchema,
  name: name(60),
  category: z.enum([...ASSET_CATEGORIES, ...LIABILITY_CATEGORIES]),
  notes: optionalText(500)
})
export const valuationInput = z.object({ itemId: idSchema, date: isoDate, value: nonNegativeMinor })

// ─── Analytics & reports ───────────────────────────────────────────────────

export const rangeInput = z
  .object({ from: isoDate, to: isoDate })
  .refine((v) => v.from <= v.to, { message: 'Start date must be before end date', path: ['to'] })
export const monthInput = z.object({ month: isoMonth })
export const monthsWindowInput = z.object({ to: isoMonth, count: z.number().int().min(1).max(60) })
export const categoryBreakdownInput = z.object({
  from: isoDate,
  to: isoDate,
  kind: z.enum(['income', 'expense']).default('expense'),
  parentId: idSchema.nullable().default(null)
})
export const balanceSeriesInput = z.object({
  from: isoDate,
  to: isoDate,
  accountId: idSchema.nullable().default(null),
  step: z.enum(['day', 'week', 'month']).default('day')
})
export const searchInput = z.object({ query: z.string().trim().min(1).max(100) })

export const REPORT_SECTIONS = ['summary', 'monthly', 'categories', 'accounts', 'goals', 'transactions'] as const
export const exportInput = z.object({
  format: z.enum(['csv', 'xlsx', 'pdf']),
  from: isoDate,
  to: isoDate,
  title: z.string().trim().max(100).optional(),
  sections: z.array(z.enum(REPORT_SECTIONS)).min(1).default([...REPORT_SECTIONS])
})
export type ExportInput = z.infer<typeof exportInput>

// ─── Settings & system ─────────────────────────────────────────────────────

export const settingsPatch = z
  .object({
    defaultCurrency: currency,
    dateFormat: z.enum(DATE_FORMATS),
    numberFormat: z.enum(Object.keys(NUMBER_FORMATS) as [keyof typeof NUMBER_FORMATS, ...(keyof typeof NUMBER_FORMATS)[]]),
    theme: z.enum(['system', 'light', 'dark']),
    accentColor: hexColor,
    weekStartsOn: z.union([z.literal(0), z.literal(1), z.literal(6)]),
    defaultAccountId: idSchema.nullable(),
    defaultExpenseCategoryId: idSchema.nullable(),
    defaultIncomeCategoryId: idSchema.nullable(),
    autoBackup: z.boolean(),
    backupRetention: z.number().int().min(1).max(100),
    onboarded: z.boolean()
  })
  .partial()

export const backupFileInput = z.object({ file: z.string().min(1).max(260) })
export const titleBarInput = z.object({ dark: z.boolean() })
