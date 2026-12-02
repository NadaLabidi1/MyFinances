/** Errors meant to be shown to the user. Anything else is reported as an unexpected error. */
export type ErrorCode = 'NOT_FOUND' | 'VALIDATION' | 'CONFLICT' | 'FORBIDDEN' | 'INTERNAL'

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly field?: string
  ) {
    super(message)
    this.name = 'AppError'
  }
}

export const notFound = (what: string) => new AppError('NOT_FOUND', `${what} not found.`)
export const invalid = (message: string, field?: string) => new AppError('VALIDATION', message, field)
export const conflict = (message: string) => new AppError('CONFLICT', message)

/** Map SQLite constraint failures raised by triggers/checks to readable messages. */
export function translateDbError(error: unknown): AppError | null {
  if (!(error instanceof Error)) return null
  const msg = error.message
  const triggerMessages = [
    'Transaction currency must match the account currency',
    'Category kind must match the transaction type',
    'The currency of an account with transactions cannot be changed',
    'Subcategory kind must match its parent',
    'Subcategories cannot be nested'
  ]
  const hit = triggerMessages.find((m) => msg.includes(m))
  if (hit) return invalid(`${hit}.`)
  if (msg.includes('UNIQUE constraint failed: accounts.name') || msg.includes('ux_accounts_name'))
    return conflict('An account with this name already exists.')
  if (msg.includes('ux_categories_name')) return conflict('A category with this name already exists here.')
  if (msg.includes('ux_tx_recurring')) return conflict('This occurrence has already been recorded.')
  if (msg.includes('ux_budgets_month_category')) return conflict('A budget already exists for this category and month.')
  if (msg.includes('ux_rates_currency_date')) return conflict('A rate for this currency and date already exists.')
  if (msg.includes('ux_valuations_item_date')) return conflict('A value is already recorded for this date.')
  if (msg.includes('FOREIGN KEY constraint failed'))
    return conflict('This item is still referenced by other records and cannot be removed.')
  return null
}
