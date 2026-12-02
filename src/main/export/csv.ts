import { minorToDecimalString, formatRate } from '@shared/money'
import type { Transaction } from '@shared/types'

function cell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  const s = String(value)
  // Neutralise spreadsheet formula injection and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s
  return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** Transactions as CSV (UTF-8 with BOM so Excel detects the encoding). Amounts are plain decimals. */
export function transactionsCsv(transactions: Transaction[]): string {
  const header = [
    'Date', 'Type', 'Description', 'Category', 'Subcategory', 'Account', 'To account',
    'Amount', 'Currency', 'Amount received', 'Received currency', 'Exchange rate (TND)', 'Amount (TND)', 'Tags', 'Notes', 'Id'
  ]
  const rows = transactions.map((t) => {
    const top = t.parentCategoryName ?? t.categoryName
    const sub = t.parentCategoryName ? t.categoryName : null
    return [
      t.date,
      t.type,
      t.description,
      top,
      sub,
      t.accountName,
      t.toAccountName,
      minorToDecimalString(t.amount, t.currency),
      t.currency,
      t.toAmount !== null && t.toCurrency ? minorToDecimalString(t.toAmount, t.toCurrency) : null,
      t.toCurrency,
      t.exchangeRate !== null ? formatRate(t.exchangeRate) : null,
      t.baseAmount !== null ? minorToDecimalString(t.baseAmount, 'TND') : null,
      t.tags.join('; '),
      t.notes,
      t.id
    ]
      .map(cell)
      .join(',')
  })
  return '﻿' + [header.join(','), ...rows].join('\r\n') + '\r\n'
}
