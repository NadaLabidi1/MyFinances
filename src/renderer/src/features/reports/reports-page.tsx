import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { FileSpreadsheet, FileText, Sheet } from 'lucide-react'
import { PERIOD_LABELS, PERIOD_PRESETS, fromIso, isIsoDate, resolvePeriod, type DateRange, type PeriodPreset } from '@shared/dates'
import { REPORT_SECTIONS } from '@shared/schemas'
import type { ExportResult } from '@shared/types'
import { call } from '@/lib/api'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { cn, percent } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Field, Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Checkbox, Panel, SectionHeader } from '@/components/ui/misc'
import { Money } from '@/components/finance'

type Section = (typeof REPORT_SECTIONS)[number]
const SECTION_INFO: Record<Section, { label: string; hint: string }> = {
  summary: { label: 'Summary', hint: 'Income, expenses, net, savings rate and net worth' },
  monthly: { label: 'Monthly breakdown', hint: 'Income, expenses and savings rate per month' },
  categories: { label: 'Categories', hint: 'Spending and income by category, with share' },
  accounts: { label: 'Accounts', hint: 'Balances at the end of the period' },
  goals: { label: 'Savings goals', hint: 'Progress of each goal' },
  transactions: { label: 'Transactions', hint: 'Every transaction in the period' }
}

function savedToast(result: ExportResult, what: string) {
  if (!result.saved || !result.path) return
  const path = result.path
  toast.success(`${what} saved`, {
    description: path,
    action: { label: 'Show in folder', onClick: () => void call('app:revealFile', { path }) }
  })
}

export function ReportsPage() {
  const { today } = useApp()
  const f = useFormat()
  const [preset, setPreset] = useState<PeriodPreset>('this-month')
  const [custom, setCustom] = useState<DateRange>(() => resolveSafe('this-month', today))
  const [title, setTitle] = useState('')
  const [sections, setSections] = useState<Section[]>([...REPORT_SECTIONS])
  const range = useMemo(() => {
    if (preset !== 'custom') return resolveSafe(preset, today)
    return isIsoDate(custom.from) && isIsoDate(custom.to) && custom.from <= custom.to ? custom : null
  }, [preset, custom, today])
  const { data: summary } = useApi('analytics:summary', range ?? { from: today, to: today }, { enabled: !!range, keepPrevious: true })
  const exporter = useApiMutation('export:report', { onSuccess: (r) => savedToast(r, 'Report') })
  const [busy, setBusy] = useState<'csv' | 'xlsx' | 'pdf' | null>(null)

  const run = async (format: 'csv' | 'xlsx' | 'pdf') => {
    if (!range) return
    setBusy(format)
    try {
      await exporter.mutateAsync({ format, from: range.from, to: range.to, title: title.trim() || undefined, sections })
    } catch {
      /* toast already shown */
    } finally {
      setBusy(null)
    }
  }
  const toggle = (s: Section, on: boolean) => setSections((cur) => (on ? REPORT_SECTIONS.filter((x) => x === s || cur.includes(x)) : cur.filter((x) => x !== s)))

  return (
    <Page>
      <div className="mx-auto grid max-w-[1100px] grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel>
          <SectionHeader title="Create a report" description="Exports are built from your ledger and saved where you choose." className="py-3" />
          <div className="flex flex-col gap-5 border-t border-border p-4">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Period">
                <Select<PeriodPreset> value={preset} onChange={setPreset} options={PERIOD_PRESETS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))} />
              </Field>
              <Field label="Title" optional>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Financial report" maxLength={100} />
              </Field>
            </div>
            {preset === 'custom' && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="From">
                  <Input type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
                </Field>
                <Field label="To" error={range ? undefined : 'The end date must be on or after the start date'}>
                  <Input type="date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
                </Field>
              </div>
            )}
            <div>
              <div className="mb-2 text-xs font-medium text-fg-2">Include in Excel and PDF</div>
              <ul className="divide-y divide-border rounded-md border border-border">
                {REPORT_SECTIONS.map((s) => (
                  <li key={s}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-subtle">
                      <Checkbox checked={sections.includes(s)} onCheckedChange={(v) => toggle(s, v)} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{SECTION_INFO[s].label}</span>
                        <span className="block text-xs text-fg-3">{SECTION_INFO[s].hint}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {sections.length === 0 && <p className="mt-1.5 text-xs text-negative">Choose at least one section.</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">
            <Button variant="primary" disabled={!range || sections.length === 0 || busy !== null} onClick={() => void run('pdf')}>
              <FileText /> {busy === 'pdf' ? 'Creating PDF…' : 'Export PDF'}
            </Button>
            <Button disabled={!range || sections.length === 0 || busy !== null} onClick={() => void run('xlsx')}>
              <FileSpreadsheet /> {busy === 'xlsx' ? 'Creating workbook…' : 'Export Excel'}
            </Button>
            <Button disabled={!range || busy !== null} onClick={() => void run('csv')}>
              <Sheet /> {busy === 'csv' ? 'Creating CSV…' : 'Export CSV'}
            </Button>
            <span className="ml-auto text-xs text-fg-3">CSV contains the transaction list only.</span>
          </div>
        </Panel>

        <Panel className="self-start">
          <SectionHeader title="Preview" description={range ? `${f.date(range.from)} – ${f.date(range.to)}` : 'Choose a valid period'} className="py-3" />
          {summary && range && (
            <dl className="border-t border-border text-sm">
              {[
                ['Income', <Money key="i" value={summary.income} />],
                ['Expenses', <Money key="e" value={summary.expense} />],
                ['Net', <Money key="n" value={summary.net} sign="always" tone="signed" />],
                ['Savings rate', summary.savingsRate === null ? '—' : percent(summary.savingsRate, 1)],
                ['Average daily spending', <Money key="a" value={summary.averageDailyExpense} />],
                ['Transactions', String(summary.transactionCount)]
              ].map(([k, v], i) => (
                <div key={String(k)} className={cn('flex items-center justify-between gap-3 px-4 py-2.5', i > 0 && 'border-t border-border')}>
                  <dt className="text-fg-3">{k}</dt>
                  <dd className="font-medium tnum">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {summary && summary.transactionCount === 0 && <p className="border-t border-border px-4 py-3 text-xs text-fg-3">There are no transactions in this period; the report will only contain balances and goals.</p>}
        </Panel>
      </div>
    </Page>
  )
}

function resolveSafe(preset: PeriodPreset, today: string): DateRange {
  return resolvePeriod(preset === 'custom' ? 'this-month' : preset, fromIso(today))
}
