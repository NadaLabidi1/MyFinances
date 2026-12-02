/**
 * PDF reports are rendered by Chromium from a self-contained HTML document in a hidden,
 * sandboxed window with JavaScript disabled, then printed with printToPDF.
 */
import { BrowserWindow } from 'electron'
import { formatMoney, type Currency } from '@shared/money'
import { formatDate, formatMonth } from '@shared/dates'
import { ACCOUNT_TYPE_LABELS } from '@shared/types'
import type { REPORT_SECTIONS } from '@shared/schemas'
import type { ReportData } from './report'

type Section = (typeof REPORT_SECTIONS)[number]

const esc = (s: string | null | undefined) =>
  (s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function reportHtml(data: ReportData, sections: Section[]): string {
  const nf = data.settings.numberFormat
  const df = data.settings.dateFormat
  const m = (minor: number, c: Currency = 'TND', sign: 'auto' | 'always' = 'auto') => esc(formatMoney(minor, c, { numberFormat: nf, sign }))
  const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)}%`)
  const has = (s: Section) => sections.includes(s)
  const s = data.summary
  const parts: string[] = []

  if (has('summary')) {
    parts.push(`
      <section>
        <h2>Summary</h2>
        <div class="kpis">
          <div><span>Income</span><strong>${m(s.income)}</strong></div>
          <div><span>Expenses</span><strong>${m(s.expense)}</strong></div>
          <div><span>Net cash flow</span><strong class="${s.net >= 0 ? 'pos' : 'neg'}">${m(s.net, 'TND', 'always')}</strong></div>
          <div><span>Savings rate</span><strong>${pct(s.savingsRate)}</strong></div>
        </div>
        <table class="kv">
          <tr><td>Average daily expenses</td><td class="num">${m(s.averageDailyExpense)}</td></tr>
          <tr><td>Transactions recorded</td><td class="num">${s.transactionCount}</td></tr>
          <tr><td>Previous period expenses (${formatDate(s.previous.from, df)} – ${formatDate(s.previous.to, df)})</td><td class="num">${m(s.previous.expense)}</td></tr>
          ${s.largestExpense ? `<tr><td>Largest expense · ${esc(s.largestExpense.description)}</td><td class="num">${m(s.largestExpense.amount)}</td></tr>` : ''}
          <tr><td>Net worth on ${formatDate(data.to, df)}</td><td class="num"><b>${m(data.netWorth.netWorth)}</b></td></tr>
        </table>
      </section>`)
  }

  if (has('monthly') && data.monthly.length > 0) {
    const max = Math.max(1, ...data.monthly.flatMap((x) => [x.income, x.expense]))
    const w = 640
    const h = 150
    const slot = w / data.monthly.length
    const bw = Math.min(18, slot / 3)
    const bars = data.monthly
      .map((x, i) => {
        const cx = i * slot + slot / 2
        const ih = (x.income / max) * (h - 20)
        const eh = (x.expense / max) * (h - 20)
        return `<rect x="${cx - bw - 1}" y="${h - ih}" width="${bw}" height="${ih}" fill="#3f8f6b"/>
                <rect x="${cx + 1}" y="${h - eh}" width="${bw}" height="${eh}" fill="#b9b3aa"/>
                <text x="${cx}" y="${h + 14}" text-anchor="middle">${esc(formatMonth(x.month, 'MMM yy'))}</text>`
      })
      .join('')
    parts.push(`
      <section>
        <h2>Income and expenses by month</h2>
        <svg viewBox="0 -4 ${w} ${h + 22}" class="chart"><line x1="0" x2="${w}" y1="${h}" y2="${h}" stroke="#ddd"/>${bars}</svg>
        <p class="legend"><i style="background:#3f8f6b"></i>Income <i style="background:#b9b3aa"></i>Expenses</p>
        <table>
          <thead><tr><th>Month</th><th class="num">Income</th><th class="num">Expenses</th><th class="num">Net</th><th class="num">Savings rate</th></tr></thead>
          <tbody>${data.monthly
            .map((x) => `<tr><td>${esc(formatMonth(x.month))}</td><td class="num">${m(x.income)}</td><td class="num">${m(x.expense)}</td><td class="num ${x.net >= 0 ? 'pos' : 'neg'}">${m(x.net, 'TND', 'always')}</td><td class="num">${pct(x.savingsRate)}</td></tr>`)
            .join('')}</tbody>
        </table>
      </section>`)
  }

  if (has('categories')) {
    const table = (title: string, list: ReportData['expenseCategories']) =>
      list.length === 0
        ? ''
        : `<h3>${title}</h3><table>
          <thead><tr><th>Category</th><th class="num">Amount</th><th style="width:30%">Share</th><th class="num">Previous period</th></tr></thead>
          <tbody>${list
            .map(
              (c) => `<tr><td><i class="dot" style="background:${esc(c.color)}"></i>${esc(c.name)}</td><td class="num">${m(c.amount)}</td>
              <td><div class="bar"><div style="width:${(c.share * 100).toFixed(1)}%;background:${esc(c.color)}"></div></div><small>${pct(c.share)}</small></td>
              <td class="num muted">${m(c.previousAmount)}</td></tr>`
            )
            .join('')}</tbody></table>`
    parts.push(`<section><h2>Category analysis</h2>${table('Expenses', data.expenseCategories)}${table('Income', data.incomeCategories)}</section>`)
  }

  if (has('accounts')) {
    parts.push(`
      <section>
        <h2>Account balances on ${formatDate(data.to, df)}</h2>
        <table>
          <thead><tr><th>Account</th><th>Type</th><th class="num">Balance</th><th class="num">Value in TND</th></tr></thead>
          <tbody>${data.accounts
            .map((a) => `<tr><td>${esc(a.name)}${a.archivedAt ? ' <small class="muted">(archived)</small>' : ''}</td><td>${ACCOUNT_TYPE_LABELS[a.type]}</td><td class="num">${m(a.balance, a.currency)}</td><td class="num">${a.baseBalance === null ? 'No rate' : m(a.baseBalance)}</td></tr>`)
            .join('')}
          <tr class="total"><td colspan="3">Total</td><td class="num">${m(data.netWorth.accounts)}</td></tr></tbody>
        </table>
      </section>`)
  }

  if (has('goals') && data.goals.length > 0) {
    parts.push(`
      <section>
        <h2>Savings progress</h2>
        <table>
          <thead><tr><th>Goal</th><th class="num">Saved</th><th class="num">Target</th><th style="width:24%">Progress</th><th>Target date</th></tr></thead>
          <tbody>${data.goals
            .map(
              (g) => `<tr><td>${esc(g.name)}</td><td class="num">${m(g.progress.current, g.currency)}</td><td class="num">${m(g.targetAmount, g.currency)}</td>
              <td><div class="bar"><div style="width:${(g.progress.progress * 100).toFixed(1)}%;background:${esc(g.color)}"></div></div><small>${pct(g.progress.progress)}</small></td>
              <td>${g.targetDate ? formatDate(g.targetDate, df) : '—'}</td></tr>`
            )
            .join('')}</tbody>
        </table>
      </section>`)
  }

  if (has('transactions')) {
    parts.push(`
      <section class="break">
        <h2>Transactions (${data.transactions.length})</h2>
        <table class="dense">
          <thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Account</th><th class="num">Amount</th></tr></thead>
          <tbody>${data.transactions
            .map((t) => {
              const amount = t.type === 'expense' ? -t.amount : t.amount
              const cat = t.type === 'transfer' ? `Transfer → ${esc(t.toAccountName)}` : esc(t.parentCategoryName ? `${t.parentCategoryName} › ${t.categoryName}` : t.categoryName)
              return `<tr><td>${formatDate(t.date, df)}</td><td>${esc(t.description)}</td><td>${cat}</td><td>${esc(t.accountName)}</td>
                <td class="num ${t.type === 'income' ? 'pos' : ''}">${m(amount, t.currency, t.type === 'income' ? 'always' : 'auto')}</td></tr>`
            })
            .join('')}</tbody>
        </table>
      </section>`)
  }

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(data.title)}</title>
<style>
  @page { size: A4; margin: 16mm 14mm 18mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #1c1b19; font-size: 9.5pt; line-height: 1.45; margin: 0; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 1.5px solid #1c1b19; padding-bottom: 10px; margin-bottom: 18px; }
  header h1 { font-size: 17pt; font-weight: 600; margin: 0; letter-spacing: -0.01em; }
  header p { margin: 2px 0 0; color: #6b6760; }
  .brand { font-weight: 600; font-size: 10pt; text-align: right; }
  .brand small { display: block; font-weight: 400; color: #6b6760; }
  h2 { font-size: 11pt; font-weight: 600; margin: 0 0 8px; }
  h3 { font-size: 9.5pt; font-weight: 600; margin: 12px 0 4px; color: #45423d; }
  section { margin-bottom: 20px; page-break-inside: avoid; }
  section.break { page-break-inside: auto; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-weight: 500; color: #6b6760; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #d9d5cf; padding: 5px 6px; }
  td { border-bottom: 1px solid #eeebe6; padding: 5px 6px; vertical-align: middle; }
  .dense td { padding: 3px 6px; font-size: 8.5pt; }
  tr { page-break-inside: avoid; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .pos { color: #2f7a57; }
  .neg { color: #b4483f; }
  .muted { color: #8a857d; }
  .total td { font-weight: 600; border-top: 1.5px solid #1c1b19; border-bottom: none; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #e3dfd9; border-radius: 4px; margin-bottom: 10px; }
  .kpis div { padding: 9px 12px; border-left: 1px solid #e3dfd9; }
  .kpis div:first-child { border-left: none; }
  .kpis span { display: block; color: #6b6760; font-size: 8pt; }
  .kpis strong { font-size: 12pt; font-weight: 600; font-variant-numeric: tabular-nums; }
  .kv td:first-child { color: #45423d; }
  .chart { width: 100%; height: auto; font-size: 8px; fill: #6b6760; }
  .legend { color: #6b6760; font-size: 8pt; margin: 2px 0 8px; }
  .legend i { display: inline-block; width: 8px; height: 8px; margin: 0 4px 0 10px; border-radius: 1px; }
  .dot { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 7px; }
  .bar { display: inline-block; width: 70%; height: 5px; background: #eeebe6; border-radius: 3px; overflow: hidden; vertical-align: middle; margin-right: 6px; }
  .bar div { height: 100%; }
  small { font-size: 7.5pt; }
</style></head><body>
<header>
  <div><h1>${esc(data.title)}</h1><p>${formatDate(data.from, df)} – ${formatDate(data.to, df)} · amounts in TND unless stated</p></div>
  <div class="brand">MyFinance<small>Generated ${esc(data.generatedAt.toLocaleDateString())}</small></div>
</header>
${parts.join('\n')}
</body></html>`
}

export async function renderPdf(html: string): Promise<Buffer> {
  const win = new BrowserWindow({
    show: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, javascript: false }
  })
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="width:100%;font-size:7pt;color:#8a857d;padding:0 14mm;display:flex;justify-content:space-between;font-family:Segoe UI,sans-serif"><span>MyFinance</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>',
      margins: { top: 0.6, bottom: 0.7, left: 0.55, right: 0.55 }
    })
    return Buffer.from(pdf)
  } finally {
    win.destroy()
  }
}
