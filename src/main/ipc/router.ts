/**
 * Every operation the renderer can request. Each procedure validates its input with Zod and
 * delegates to a service; the renderer imports only the *type* of this object.
 */
import { app, dialog, shell } from 'electron'
import { statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import * as S from '@shared/schemas'
import { todayIso } from '@shared/dates'
import { LATEST_SCHEMA_VERSION } from '../db/migrations'
import { createBackup, db, deleteBackup, listBackups, assertInBackupDir, restoreBackup, storePaths } from '../db/store'
import * as accounts from '../services/accounts'
import * as analytics from '../services/analytics'
import * as budgets from '../services/budgets'
import * as categories from '../services/categories'
import * as goals from '../services/goals'
import * as networth from '../services/networth'
import * as notifications from '../services/notifications'
import * as rates from '../services/rates'
import * as recurring from '../services/recurring'
import * as search from '../services/search'
import * as settings from '../services/settings'
import * as transactions from '../services/transactions'
import { buildReport } from '../export/report'
import { transactionsCsv } from '../export/csv'
import { fullDataWorkbook, reportWorkbook } from '../export/excel'
import { renderPdf, reportHtml } from '../export/pdf'
import type { AppInfo, ExportResult } from '@shared/types'
import { applyTitleBarTheme } from '../window'
import { none, procedure } from './procedure'

async function saveDialog(ctx: { window: Electron.BrowserWindow | null }, defaultName: string, filters: Electron.FileFilter[]): Promise<string | null> {
  const options = { defaultPath: join(app.getPath('documents'), defaultName), filters }
  const result = ctx.window ? await dialog.showSaveDialog(ctx.window, options) : await dialog.showSaveDialog(options)
  if (result.canceled || !result.filePath) return null
  exportedPaths.add(result.filePath)
  return result.filePath
}

/** Files the user saved through a dialog in this session: the only ones the renderer may reveal. */
const exportedPaths = new Set<string>()

const FULL_EXPORT_TABLES = [
  'accounts', 'categories', 'transactions', 'tags', 'transaction_tags', 'budgets', 'savings_goals',
  'savings_contributions', 'recurring_transactions', 'exchange_rates', 'net_worth_items', 'net_worth_valuations', 'app_settings'
] as const

export const router = {
  // ─── Settings & system ──────────────────────────────────────────────────
  'settings:get': procedure(none, () => settings.getSettings(db())),
  'settings:update': procedure(S.settingsPatch, (input) => settings.updateSettings(db(), input)),
  'window:titleBarTheme': procedure(S.titleBarInput, (input, ctx) => {
    if (ctx.window) applyTitleBarTheme(ctx.window, input.dark)
    return true
  }),
  'app:info': procedure(none, (): AppInfo => {
    const p = storePaths()
    return {
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      sqlite: db().sqliteVersion(),
      schemaVersion: LATEST_SCHEMA_VERSION,
      databasePath: p.dbFile,
      databaseSize: statSync(p.dbFile).size,
      backupDirectory: p.backupDir,
      platform: `${process.platform} ${process.arch}`
    }
  }),
  'app:openFolder': procedure(z.object({ which: z.enum(['data', 'backups']) }), async ({ which }) => {
    const p = storePaths()
    await shell.openPath(which === 'data' ? p.dataDir : p.backupDir)
    return true
  }),

  'app:revealFile': procedure(z.object({ path: z.string().min(1).max(1024) }), ({ path }) => {
    if (!exportedPaths.has(path)) return false
    shell.showItemInFolder(path)
    return true
  }),

  // ─── Accounts ───────────────────────────────────────────────────────────
  'accounts:list': procedure(z.object({ includeArchived: z.boolean().default(true) }).default({ includeArchived: true }), (i) =>
    accounts.listAccounts(db(), { includeArchived: i.includeArchived })
  ),
  'accounts:create': procedure(S.accountInput, (i) => accounts.createAccount(db(), i)),
  'accounts:update': procedure(S.accountUpdateInput, ({ id, ...i }) => accounts.updateAccount(db(), id, i)),
  'accounts:archive': procedure(S.accountArchiveInput, (i) => accounts.setAccountArchived(db(), i.id, i.archived)),
  'accounts:delete': procedure(S.idInput, (i) => accounts.deleteAccount(db(), i.id)),
  'accounts:reorder': procedure(S.accountReorderInput, (i) => accounts.reorderAccounts(db(), i.ids)),

  // ─── Categories ─────────────────────────────────────────────────────────
  'categories:list': procedure(none, () => categories.listCategories(db())),
  'categories:create': procedure(S.categoryInput, (i) => categories.createCategory(db(), i)),
  'categories:update': procedure(S.categoryUpdateInput, (i) => categories.updateCategory(db(), i)),
  'categories:archive': procedure(S.categoryArchiveInput, (i) => categories.setCategoryArchived(db(), i.id, i.archived)),
  'categories:delete': procedure(S.categoryDeleteInput, (i) => categories.deleteCategory(db(), i.id, i.reassignTo)),

  // ─── Transactions ───────────────────────────────────────────────────────
  'transactions:list': procedure(S.transactionFilter, (f) => transactions.listTransactions(db(), f)),
  'transactions:get': procedure(S.idInput, (i) => transactions.getTransaction(db(), i.id)),
  'transactions:create': procedure(S.transactionInput, (i) => transactions.createTransaction(db(), i)),
  'transactions:update': procedure(S.transactionUpdateInput, (i) => transactions.updateTransaction(db(), i.id, i.data)),
  'transactions:delete': procedure(S.bulkDeleteInput, (i) => transactions.deleteTransactions(db(), i.ids)),
  'transactions:duplicate': procedure(S.idInput, (i) => transactions.duplicateTransaction(db(), i.id)),
  'tags:list': procedure(none, () => transactions.listTags(db())),

  // ─── Exchange rates ─────────────────────────────────────────────────────
  'rates:list': procedure(none, () => rates.listRates(db())),
  'rates:save': procedure(S.exchangeRateInput, (i) => rates.saveRate(db(), i)),
  'rates:delete': procedure(S.idInput, (i) => rates.deleteRate(db(), i.id)),
  'rates:lookup': procedure(S.rateLookupInput, (i) => rates.rateOn(db(), i.currency, i.date)),

  // ─── Budgets ────────────────────────────────────────────────────────────
  'budgets:month': procedure(S.budgetMonthInput, (i) => budgets.getBudgetMonth(db(), i.month)),
  'budgets:save': procedure(S.budgetInput, (i) => budgets.saveBudget(db(), i)),
  'budgets:delete': procedure(S.idInput, (i) => budgets.deleteBudget(db(), i.id)),
  'budgets:copyPrevious': procedure(S.budgetCopyInput, (i) => budgets.copyPreviousMonth(db(), i.month, i.overwrite)),
  'budgets:compare': procedure(S.budgetCompareInput, (i) => budgets.compareBudgets(db(), i.from, i.to)),

  // ─── Savings goals ──────────────────────────────────────────────────────
  'goals:list': procedure(none, () => goals.listGoals(db())),
  'goals:create': procedure(S.goalInput, (i) => goals.createGoal(db(), i)),
  'goals:update': procedure(S.goalUpdateInput, ({ id, ...i }) => goals.updateGoal(db(), id, i)),
  'goals:delete': procedure(S.idInput, (i) => goals.deleteGoal(db(), i.id)),
  'goals:contributions': procedure(S.idInput, (i) => goals.listContributions(db(), i.id)),
  'goals:contribute': procedure(S.contributionInput, (i) => goals.addContribution(db(), i)),
  'goals:deleteContribution': procedure(S.idInput, (i) => goals.deleteContribution(db(), i.id)),

  // ─── Recurring ──────────────────────────────────────────────────────────
  'recurring:list': procedure(none, () => recurring.listRules(db())),
  'recurring:create': procedure(S.recurringInput, (i) => recurring.createRule(db(), i)),
  'recurring:update': procedure(S.recurringUpdateInput, (i) => recurring.updateRule(db(), i.id, i.data)),
  'recurring:setStatus': procedure(S.recurringStatusInput, (i) => recurring.setRuleStatus(db(), i.id, i.status)),
  'recurring:delete': procedure(S.idInput, (i) => recurring.deleteRule(db(), i.id)),
  'recurring:skip': procedure(S.occurrenceInput, (i) => recurring.skipOccurrence(db(), i.ruleId, i.index)),
  'recurring:post': procedure(S.occurrenceInput, (i) => recurring.postOccurrence(db(), i.ruleId, i.index)),
  'recurring:upcoming': procedure(S.upcomingInput, (i) => recurring.upcoming(db(), i.from, i.to, i.includeOverdue)),

  // ─── Net worth ──────────────────────────────────────────────────────────
  'networth:items': procedure(none, () => networth.listItems(db())),
  'networth:createItem': procedure(S.netWorthItemInput, (i) => networth.createItem(db(), i)),
  'networth:updateItem': procedure(S.netWorthItemUpdateInput, (i) => networth.updateItem(db(), i)),
  'networth:archiveItem': procedure(z.object({ id: S.idSchema, archived: z.boolean() }), (i) => networth.setItemArchived(db(), i.id, i.archived)),
  'networth:deleteItem': procedure(S.idInput, (i) => networth.deleteItem(db(), i.id)),
  'networth:valuations': procedure(S.idInput, (i) => networth.listValuations(db(), i.id)),
  'networth:saveValuation': procedure(S.valuationInput, (i) => networth.saveValuation(db(), i)),
  'networth:deleteValuation': procedure(S.idInput, (i) => networth.deleteValuation(db(), i.id)),
  'networth:summary': procedure(none, () => networth.netWorthAt(db(), todayIso())),
  'networth:history': procedure(S.monthsWindowInput, (i) => networth.netWorthHistory(db(), i.to, i.count)),

  // ─── Analytics ──────────────────────────────────────────────────────────
  'analytics:overview': procedure(S.monthInput, (i) => analytics.getOverview(db(), i.month)),
  'analytics:insights': procedure(S.monthInput, (i) => analytics.getInsights(db(), i.month)),
  'analytics:monthly': procedure(z.object({ from: S.isoMonth, to: S.isoMonth }), (i) => analytics.monthlyFlows(db(), i.from, i.to)),
  'analytics:categories': procedure(S.categoryBreakdownInput, (i) => analytics.categoryBreakdown(db(), i)),
  'analytics:daily': procedure(S.rangeInput, (i) => analytics.dailySpending(db(), i.from, i.to)),
  'analytics:balance': procedure(S.balanceSeriesInput, (i) => analytics.balanceSeries(db(), i)),
  'analytics:summary': procedure(S.rangeInput, (i) => analytics.analyticsSummary(db(), i.from, i.to)),

  // ─── Notifications & search ─────────────────────────────────────────────
  'notifications:list': procedure(none, () => notifications.listNotifications(db())),
  'search:global': procedure(S.searchInput, (i) => search.globalSearch(db(), i.query)),

  // ─── Export ─────────────────────────────────────────────────────────────
  'export:report': procedure(S.exportInput, async (input, ctx): Promise<ExportResult> => {
    const data = buildReport(db(), input.from, input.to, input.title)
    const base = `MyFinance ${input.from} to ${input.to}`
    if (input.format === 'csv') {
      const path = await saveDialog(ctx, `${base} transactions.csv`, [{ name: 'CSV', extensions: ['csv'] }])
      if (!path) return { saved: false }
      writeFileSync(path, transactionsCsv(data.transactions), 'utf8')
      return { saved: true, path }
    }
    if (input.format === 'xlsx') {
      const path = await saveDialog(ctx, `${base}.xlsx`, [{ name: 'Excel workbook', extensions: ['xlsx'] }])
      if (!path) return { saved: false }
      writeFileSync(path, await reportWorkbook(data, input.sections))
      return { saved: true, path }
    }
    const path = await saveDialog(ctx, `${base}.pdf`, [{ name: 'PDF', extensions: ['pdf'] }])
    if (!path) return { saved: false }
    writeFileSync(path, await renderPdf(reportHtml(data, input.sections)))
    return { saved: true, path }
  }),
  'export:allData': procedure(z.object({ format: z.enum(['json', 'xlsx']) }), async ({ format }, ctx): Promise<ExportResult> => {
    const tables: Record<string, Record<string, unknown>[]> = {}
    for (const t of FULL_EXPORT_TABLES) tables[t] = db().all(`SELECT * FROM ${t}`)
    const name = `MyFinance export ${todayIso()}`
    if (format === 'json') {
      const path = await saveDialog(ctx, `${name}.json`, [{ name: 'JSON', extensions: ['json'] }])
      if (!path) return { saved: false }
      const payload = {
        format: 'myfinance-export',
        version: 1,
        schemaVersion: LATEST_SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        note: 'Amounts are integers in minor units (TND: 1/1000, EUR/USD: 1/100). Exchange rates are TND per unit × 1,000,000.',
        tables
      }
      writeFileSync(path, JSON.stringify(payload, null, 2), 'utf8')
      return { saved: true, path }
    }
    const path = await saveDialog(ctx, `${name}.xlsx`, [{ name: 'Excel workbook', extensions: ['xlsx'] }])
    if (!path) return { saved: false }
    writeFileSync(path, await fullDataWorkbook(tables))
    return { saved: true, path }
  }),

  // ─── Backups ────────────────────────────────────────────────────────────
  'backup:list': procedure(none, () => listBackups()),
  'backup:create': procedure(none, () => createBackup('manual')),
  'backup:delete': procedure(S.backupFileInput, (i) => deleteBackup(i.file)),
  'backup:restore': procedure(S.backupFileInput, (i) => {
    restoreBackup(assertInBackupDir(i.file))
    return true
  }),
  'backup:restoreFromFile': procedure(none, async (_i, ctx) => {
    const options: Electron.OpenDialogOptions = {
      title: 'Restore a MyFinance backup',
      properties: ['openFile'],
      filters: [{ name: 'MyFinance database', extensions: ['db', 'sqlite'] }]
    }
    const result = ctx.window ? await dialog.showOpenDialog(ctx.window, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return false
    restoreBackup(result.filePaths[0])
    return true
  }),
  'backup:saveCopy': procedure(none, async (_i, ctx): Promise<ExportResult> => {
    const path = await saveDialog(ctx, `MyFinance backup ${todayIso()}.db`, [{ name: 'MyFinance database', extensions: ['db'] }])
    if (!path) return { saved: false }
    const tmp = createBackup('manual')
    const { copyFileSync } = await import('node:fs')
    copyFileSync(tmp.file, path)
    return { saved: true, path }
  })
}

export type AppRouter = typeof router
export type Channel = keyof AppRouter
export const CHANNELS = Object.keys(router) as Channel[]
