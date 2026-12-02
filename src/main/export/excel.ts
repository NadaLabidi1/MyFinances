import ExcelJS from 'exceljs'
import { decimalsOf, minorToMajor, type Currency } from '@shared/money'
import { formatDate, formatMonth } from '@shared/dates'
import { ACCOUNT_TYPE_LABELS } from '@shared/types'
import type { ReportData } from './report'
import type { REPORT_SECTIONS } from '@shared/schemas'

type Section = (typeof REPORT_SECTIONS)[number]

const numFmt = (currency: Currency) => `#,##0.${'0'.repeat(decimalsOf(currency))}`
const pctFmt = '0.0%'
const HEADER_FILL: ExcelJS.Fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F1EE' } }

function sheet(wb: ExcelJS.Workbook, name: string, columns: { header: string; key: string; width: number; fmt?: string }[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = columns.map((c) => ({ header: c.header, key: c.key, width: c.width, style: c.fmt ? { numFmt: c.fmt } : {} }))
  const header = ws.getRow(1)
  header.font = { bold: true }
  header.fill = HEADER_FILL
  header.border = { bottom: { style: 'thin', color: { argb: 'FFD6D3CE' } } }
  return ws
}

const tnd = (minor: number) => minorToMajor(minor, 'TND')

export async function reportWorkbook(data: ReportData, sections: Section[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'MyFinance'
  wb.created = data.generatedAt
  const df = data.settings.dateFormat
  const has = (s: Section) => sections.includes(s)

  if (has('summary')) {
    const ws = sheet(wb, 'Summary', [
      { header: 'Item', key: 'item', width: 34 },
      { header: 'Value', key: 'value', width: 20 }
    ])
    const s = data.summary
    ws.addRows([
      { item: 'Report', value: data.title },
      { item: 'Period', value: `${formatDate(data.from, df)} – ${formatDate(data.to, df)}` },
      { item: 'Generated', value: data.generatedAt.toLocaleString() },
      {},
      { item: 'Income (TND)', value: tnd(s.income) },
      { item: 'Expenses (TND)', value: tnd(s.expense) },
      { item: 'Net cash flow (TND)', value: tnd(s.net) },
      { item: 'Savings rate', value: s.savingsRate },
      { item: 'Average daily expenses (TND)', value: tnd(s.averageDailyExpense) },
      { item: 'Transactions', value: s.transactionCount },
      {},
      { item: 'Account balances (TND)', value: tnd(data.netWorth.accounts) },
      { item: 'Other assets (TND)', value: tnd(data.netWorth.assets) },
      { item: 'Liabilities (TND)', value: tnd(data.netWorth.liabilities) },
      { item: 'Net worth (TND)', value: tnd(data.netWorth.netWorth) }
    ])
    ws.getColumn('value').numFmt = numFmt('TND')
    ws.getCell('B8').numFmt = pctFmt
    ws.getCell('B10').numFmt = '0'
  }

  if (has('monthly')) {
    const ws = sheet(wb, 'Monthly', [
      { header: 'Month', key: 'month', width: 18 },
      { header: 'Income (TND)', key: 'income', width: 16, fmt: numFmt('TND') },
      { header: 'Expenses (TND)', key: 'expense', width: 16, fmt: numFmt('TND') },
      { header: 'Net (TND)', key: 'net', width: 16, fmt: numFmt('TND') },
      { header: 'Savings rate', key: 'rate', width: 14, fmt: pctFmt }
    ])
    for (const m of data.monthly) {
      ws.addRow({ month: formatMonth(m.month), income: tnd(m.income), expense: tnd(m.expense), net: tnd(m.net), rate: m.savingsRate })
    }
  }

  if (has('categories')) {
    const ws = sheet(wb, 'Categories', [
      { header: 'Type', key: 'kind', width: 10 },
      { header: 'Category', key: 'name', width: 28 },
      { header: 'Amount (TND)', key: 'amount', width: 16, fmt: numFmt('TND') },
      { header: 'Share', key: 'share', width: 10, fmt: pctFmt },
      { header: 'Transactions', key: 'count', width: 14 },
      { header: 'Previous period (TND)', key: 'previous', width: 22, fmt: numFmt('TND') }
    ])
    for (const [kind, list] of [['Expense', data.expenseCategories], ['Income', data.incomeCategories]] as const) {
      for (const c of list) ws.addRow({ kind, name: c.name, amount: tnd(c.amount), share: c.share, count: c.count, previous: tnd(c.previousAmount) })
    }
  }

  if (has('accounts')) {
    const ws = sheet(wb, 'Accounts', [
      { header: 'Account', key: 'name', width: 26 },
      { header: 'Type', key: 'type', width: 18 },
      { header: 'Currency', key: 'currency', width: 10 },
      { header: 'Balance', key: 'balance', width: 16 },
      { header: 'Value (TND)', key: 'base', width: 16, fmt: numFmt('TND') },
      { header: 'Status', key: 'status', width: 12 }
    ])
    for (const a of data.accounts) {
      const row = ws.addRow({
        name: a.name,
        type: ACCOUNT_TYPE_LABELS[a.type],
        currency: a.currency,
        balance: minorToMajor(a.balance, a.currency),
        base: a.baseBalance === null ? 'No rate' : tnd(a.baseBalance),
        status: a.archivedAt ? 'Archived' : 'Active'
      })
      row.getCell('balance').numFmt = numFmt(a.currency)
    }
  }

  if (has('goals')) {
    const ws = sheet(wb, 'Savings goals', [
      { header: 'Goal', key: 'name', width: 26 },
      { header: 'Currency', key: 'currency', width: 10 },
      { header: 'Saved', key: 'current', width: 14 },
      { header: 'Target', key: 'target', width: 14 },
      { header: 'Progress', key: 'progress', width: 10, fmt: pctFmt },
      { header: 'Target date', key: 'date', width: 14 },
      { header: 'Monthly needed', key: 'monthly', width: 16 },
      { header: 'Status', key: 'status', width: 12 }
    ])
    for (const g of data.goals) {
      const row = ws.addRow({
        name: g.name,
        currency: g.currency,
        current: minorToMajor(g.progress.current, g.currency),
        target: minorToMajor(g.targetAmount, g.currency),
        progress: g.progress.progress,
        date: g.targetDate ? formatDate(g.targetDate, df) : '',
        monthly: g.progress.recommendedMonthly === null ? '' : minorToMajor(g.progress.recommendedMonthly, g.currency),
        status: g.status
      })
      for (const k of ['current', 'target', 'monthly']) row.getCell(k).numFmt = numFmt(g.currency)
    }
  }

  if (has('transactions')) {
    const ws = sheet(wb, 'Transactions', [
      { header: 'Date', key: 'date', width: 12 },
      { header: 'Type', key: 'type', width: 10 },
      { header: 'Description', key: 'description', width: 34 },
      { header: 'Category', key: 'category', width: 22 },
      { header: 'Subcategory', key: 'sub', width: 18 },
      { header: 'Account', key: 'account', width: 20 },
      { header: 'To account', key: 'to', width: 20 },
      { header: 'Amount', key: 'amount', width: 14 },
      { header: 'Currency', key: 'currency', width: 10 },
      { header: 'Amount (TND)', key: 'base', width: 14, fmt: numFmt('TND') },
      { header: 'Tags', key: 'tags', width: 20 },
      { header: 'Notes', key: 'notes', width: 30 }
    ])
    for (const t of data.transactions) {
      const signed = t.type === 'expense' ? -t.amount : t.amount
      const row = ws.addRow({
        date: new Date(`${t.date}T00:00:00Z`),
        type: t.type,
        description: t.description,
        category: t.parentCategoryName ?? t.categoryName ?? '',
        sub: t.parentCategoryName ? t.categoryName : '',
        account: t.accountName,
        to: t.toAccountName ?? '',
        amount: minorToMajor(signed, t.currency),
        currency: t.currency,
        base: t.baseAmount === null ? null : tnd(t.type === 'expense' ? -t.baseAmount : t.baseAmount),
        tags: t.tags.join(', '),
        notes: t.notes ?? ''
      })
      row.getCell('date').numFmt = 'yyyy-mm-dd'
      row.getCell('amount').numFmt = numFmt(t.currency)
    }
    ws.autoFilter = { from: 'A1', to: 'L1' }
  }

  return Buffer.from(await wb.xlsx.writeBuffer())
}

/** Every table as a sheet, for "Export all data". */
export async function fullDataWorkbook(tables: Record<string, Record<string, unknown>[]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'MyFinance'
  for (const [name, rows] of Object.entries(tables)) {
    const keys = rows[0] ? Object.keys(rows[0]) : ['(empty)']
    const ws = sheet(wb, name.slice(0, 31), keys.map((k) => ({ header: k, key: k, width: Math.min(40, Math.max(10, k.length + 4)) })))
    for (const r of rows) ws.addRow(r)
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}
