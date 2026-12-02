import { useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { ChevronRight, ListFilter } from 'lucide-react'
import { PERIOD_LABELS, PERIOD_PRESETS, currentMonth, daysBetween, fromIso, isIsoDate, monthOf, monthsBetween, resolvePeriod, type DateRange, type PeriodPreset } from '@shared/dates'
import { percentChange } from '@shared/finance'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi } from '@/lib/query'
import { cn, percent } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { EmptyState, Panel, SectionHeader, Segmented } from '@/components/ui/misc'
import { CategoryIcon, Delta, Money, Stat } from '@/components/finance'
import { ChartTooltip, Legend, axisProps, useChartColors } from '@/components/charts'

export function AnalyticsPage() {
  const { today } = useApp()
  const [preset, setPreset] = useState<PeriodPreset>('last-6-months')
  const [custom, setCustom] = useState<DateRange>(() => resolvePeriod('last-3-months', fromIso(today)))
  const range = useMemo(() => {
    if (preset !== 'custom') return resolvePeriod(preset, fromIso(today))
    return isIsoDate(custom.from) && isIsoDate(custom.to) && custom.from <= custom.to ? custom : null
  }, [preset, custom, today])

  return (
    <Page
      toolbar={
        <>
          <Select<PeriodPreset> value={preset} onChange={setPreset} className="w-44" options={PERIOD_PRESETS.map((p) => ({ value: p, label: PERIOD_LABELS[p] }))} />
          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <Input type="date" className="w-36" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} aria-label="From" />
              <span className="text-fg-4">–</span>
              <Input type="date" className="w-36" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} aria-label="To" />
            </div>
          )}
          {range && preset !== 'custom' && <span className="text-sm text-fg-3 tnum">{rangeLabel(range)}</span>}
          {!range && <span className="text-sm text-negative">The start date must be before the end date.</span>}
        </>
      }
    >
      {range && <AnalyticsBody range={range} />}
    </Page>
  )
}

function rangeLabel(r: DateRange) {
  const f = (d: string) => fromIso(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
  return `${f(r.from)} – ${f(r.to)}`
}

function AnalyticsBody({ range }: { range: DateRange }) {
  const { today } = useApp()
  const { data: summary } = useApi('analytics:summary', range, { keepPrevious: true })
  const fromMonth = monthOf(range.from)
  const toMonth = monthOf(range.to)
  const { data: flows = [] } = useApi('analytics:monthly', { from: fromMonth, to: toMonth }, { keepPrevious: true })
  if (!summary) return null
  if (summary.transactionCount === 0 && summary.previous.income === 0 && summary.previous.expense === 0) {
    return (
      <Panel className="mx-auto max-w-[1200px] border-dashed">
        <EmptyState icon={<ListFilter />} title="No transactions in this period" description="Pick a different period, or add transactions to see where your money goes." />
      </Panel>
    )
  }
  const pastFlows = flows.filter((m) => m.month <= currentMonth(fromIso(today)))
  const prevRate = summary.previous.income > 0 ? (summary.previous.income - summary.previous.expense) / summary.previous.income : null
  const prevDays = daysBetween(summary.previous.from, summary.previous.to) + 1

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
      <Panel className="grid grid-cols-2 lg:grid-cols-5">
        {[
          { label: 'Income', value: <Money value={summary.income} trim />, sub: <><Delta value={percentChange(summary.income, summary.previous.income)} /> vs previous period</> },
          { label: 'Expenses', value: <Money value={summary.expense} trim />, sub: <><Delta value={percentChange(summary.expense, summary.previous.expense)} goodWhenUp={false} /> vs previous period</> },
          { label: 'Net', value: <Money value={summary.net} sign="always" tone="signed" trim />, sub: <>Previous <Money value={summary.previous.income - summary.previous.expense} sign="always" trim /></> },
          {
            label: 'Savings rate',
            value: summary.savingsRate === null ? '—' : percent(summary.savingsRate, 1),
            sub: prevRate === null ? 'No income in previous period' : `Previous ${percent(prevRate, 1)}`
          },
          {
            label: 'Average daily spending',
            value: <Money value={summary.averageDailyExpense} trim />,
            sub: (
              <>
                Previous <Money value={Math.round(summary.previous.expense / Math.max(1, prevDays))} trim />
              </>
            )
          }
        ].map((s, i) => (
          <Stat key={s.label} label={s.label} value={s.value} sub={s.sub} className={cn('border-border p-5', i > 0 && 'border-l')} />
        ))}
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <FlowChart flows={pastFlows} />
        <NetChart flows={pastFlows} />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <CategoryAnalysis range={range} />
        <div className="flex flex-col gap-4">
          <DailyChart range={range} />
          {summary.largestExpense && (
            <Panel className="p-4">
              <div className="text-xs text-fg-3">Largest expense in this period</div>
              <div className="mt-1 flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">{summary.largestExpense.description}</span>
                <Money value={summary.largestExpense.amount} className="font-semibold" />
              </div>
              <div className="text-xs text-fg-3">
                {summary.largestExpense.categoryName ?? 'Uncategorised'} · <LargestDate date={summary.largestExpense.date} />
              </div>
            </Panel>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <NetWorthChart range={range} />
        <BalanceChart range={range} />
      </div>
    </div>
  )
}

function LargestDate({ date }: { date: string }) {
  const f = useFormat()
  return <>{f.date(date)}</>
}

function FlowChart({ flows }: { flows: { month: string; income: number; expense: number; savingsRate: number | null }[] }) {
  const colors = useChartColors()
  const f = useFormat()
  const data = flows.map((m) => ({ ...m, rate: m.savingsRate === null ? null : Math.round(m.savingsRate * 1000) / 10 }))
  return (
    <Panel>
      <SectionHeader
        title="Income vs expenses"
        description="By month, with savings rate"
        className="py-2"
        actions={<Legend items={[{ label: 'Income', color: colors.accent }, { label: 'Expenses', color: colors.expense }, { label: 'Savings rate', color: colors.fg }]} />}
      />
      <div className="h-64 px-2 pb-3">
        <ResponsiveContainer>
          <ComposedChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={colors.grid} strokeDasharray="0" />
            <XAxis dataKey="month" {...axisProps(colors)} tickFormatter={(m: string) => f.month(m, data.length > 12 ? 'MMM yy' : 'MMM')} />
            <YAxis yAxisId="money" {...axisProps(colors)} width={44} tickFormatter={(v: number) => f.compact(v)} />
            <YAxis yAxisId="rate" orientation="right" {...axisProps(colors)} width={36} tickFormatter={(v: number) => `${v}%`} />
            <RTooltip
              cursor={{ fill: colors.muted, opacity: 0.6 }}
              content={<ChartTooltip labelFormatter={(m) => f.month(String(m))} valueFormatter={(v, name) => (name === 'Savings rate' ? `${v.toFixed(1)}%` : f.money(v))} />}
            />
            <Bar yAxisId="money" dataKey="income" name="Income" fill={colors.accent} radius={[3, 3, 0, 0]} maxBarSize={28} />
            <Bar yAxisId="money" dataKey="expense" name="Expenses" fill={colors.expense} radius={[3, 3, 0, 0]} maxBarSize={28} />
            <Line yAxisId="rate" dataKey="rate" name="Savings rate" stroke={colors.fg} strokeWidth={1.5} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  )
}

function NetChart({ flows }: { flows: { month: string; net: number }[] }) {
  const colors = useChartColors()
  const f = useFormat()
  const total = flows.reduce((s, m) => s + m.net, 0)
  return (
    <Panel>
      <SectionHeader title="Cash flow" description={<>Net per month · total <Money value={total} sign="always" trim /></>} className="py-2" />
      <div className="h-64 px-2 pb-3">
        <ResponsiveContainer>
          <BarChart data={flows} barCategoryGap="30%" margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={colors.grid} />
            <XAxis dataKey="month" {...axisProps(colors)} tickFormatter={(m: string) => f.month(m, flows.length > 12 ? 'MMM yy' : 'MMM')} />
            <YAxis {...axisProps(colors)} width={44} tickFormatter={(v: number) => f.compact(v)} />
            <ReferenceLine y={0} stroke={colors.axis} strokeOpacity={0.5} />
            <RTooltip cursor={{ fill: colors.muted, opacity: 0.6 }} content={<ChartTooltip labelFormatter={(m) => f.month(String(m))} valueFormatter={(v) => f.money(v, 'TND', { sign: 'always' })} />} />
            <Bar dataKey="net" name="Net" radius={[3, 3, 3, 3]} maxBarSize={32}>
              {flows.map((m) => (
                <Cell key={m.month} fill={m.net >= 0 ? colors.positive : colors.negative} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  )
}

function CategoryAnalysis({ range }: { range: DateRange }) {
  const { navigate } = useApp()
  const [kind, setKind] = useState<'expense' | 'income'>('expense')
  const [parent, setParent] = useState<{ id: number; name: string } | null>(null)
  const { data = [] } = useApi('analytics:categories', { ...range, kind, parentId: parent?.id ?? null }, { keepPrevious: true })
  const { data: categories = [] } = useApi('categories:list')
  const hasChildren = (id: number) => categories.some((c) => c.parentId === id)
  const total = data.reduce((s, c) => s + c.amount, 0)
  const max = Math.max(1, ...data.map((c) => c.amount))

  return (
    <Panel className="self-start">
      <SectionHeader
        title={
          <span className="flex items-center gap-1">
            <button type="button" className={cn(parent && 'text-fg-3 hover:text-fg')} onClick={() => setParent(null)}>
              {kind === 'expense' ? 'Spending' : 'Income'} by category
            </button>
            {parent && (
              <>
                <ChevronRight className="size-3.5 text-fg-4" />
                {parent.name}
              </>
            )}
          </span>
        }
        description={<>Total <Money value={total} trim /> · change vs the previous period of the same length</>}
        className="py-2"
        actions={
          <Segmented
            size="sm"
            value={kind}
            onChange={(k) => {
              setKind(k)
              setParent(null)
            }}
            options={[
              { value: 'expense', label: 'Expenses' },
              { value: 'income', label: 'Income' }
            ]}
          />
        }
      />
      {data.length === 0 ? (
        <p className="border-t border-border px-4 py-6 text-sm text-fg-3">No {kind === 'expense' ? 'spending' : 'income'} recorded in this period.</p>
      ) : (
        <ul className="border-t border-border">
          {data.map((c) => {
            const drill = parent === null && hasChildren(c.categoryId)
            const change = percentChange(c.amount, c.previousAmount)
            return (
              <li key={c.categoryId} className="group flex h-12 items-center gap-3 border-b border-border px-4 last:border-b-0 hover:bg-subtle">
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  onClick={() => (drill ? setParent({ id: c.categoryId, name: c.name }) : navigate('transactions', { category: String(c.categoryId) }))}
                  title={drill ? 'Show subcategories' : 'Show transactions'}
                >
                  <CategoryIcon icon={c.icon} color={c.color} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 truncate text-sm font-medium">
                      {c.name}
                      {drill && <ChevronRight className="size-3.5 text-fg-4" />}
                    </span>
                    <span className="mt-1 block h-1 overflow-hidden rounded-full bg-muted">
                      <span className="block h-full rounded-full" style={{ width: `${(c.amount / max) * 100}%`, background: c.color }} />
                    </span>
                  </span>
                </button>
                <span className="w-12 text-right text-xs text-fg-3 tnum">{percent(c.share)}</span>
                <span className="w-14 text-right text-xs">{c.previousAmount === 0 ? <span className="text-fg-4">new</span> : <Delta value={change} goodWhenUp={kind === 'income'} />}</span>
                <Money value={c.amount} className="w-28 text-right text-sm font-medium" trim />
              </li>
            )
          })}
        </ul>
      )}
      {parent && (
        <div className="border-t border-border px-4 py-2">
          <Button size="xs" variant="ghost" onClick={() => navigate('transactions', { category: String(parent.id) })}>
            View {parent.name} transactions
          </Button>
        </div>
      )}
    </Panel>
  )
}

function DailyChart({ range }: { range: DateRange }) {
  const colors = useChartColors()
  const f = useFormat()
  const { today } = useApp()
  const to = range.to > today ? today : range.to
  const tooLong = daysBetween(range.from, to) > 186
  const { data = [] } = useApi('analytics:daily', { from: range.from, to }, { enabled: range.from <= to && !tooLong, keepPrevious: true })
  if (range.from > to) return null
  const avg = data.length ? data.reduce((s, d) => s + d.amount, 0) / data.length : 0
  return (
    <Panel>
      <SectionHeader title="Daily spending" description={tooLong ? 'Shown for periods up to 6 months' : <>Average <Money value={Math.round(avg)} trim /> per day</>} className="py-2" />
      {!tooLong && (
        <div className="h-44 px-2 pb-3">
          <ResponsiveContainer>
            <BarChart data={data} barCategoryGap={1} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.grid} />
              <XAxis dataKey="date" {...axisProps(colors)} tickFormatter={(d: string) => f.shortDate(d)} minTickGap={30} />
              <YAxis {...axisProps(colors)} width={44} tickFormatter={(v: number) => f.compact(v)} />
              <ReferenceLine y={avg} stroke={colors.axis} strokeDasharray="3 3" />
              <RTooltip cursor={{ fill: colors.muted, opacity: 0.6 }} content={<ChartTooltip labelFormatter={(d) => f.date(String(d))} />} />
              <Bar dataKey="amount" name="Spent" fill={colors.accent} radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  )
}

function NetWorthChart({ range }: { range: DateRange }) {
  const colors = useChartColors()
  const f = useFormat()
  const { today } = useApp()
  const now = currentMonth(fromIso(today))
  const to = monthOf(range.to) > now ? now : monthOf(range.to)
  const count = Math.min(60, Math.max(2, monthsBetween(monthOf(range.from), to) + 1))
  const { data = [] } = useApi('networth:history', { to, count }, { keepPrevious: true })
  const first = data[0]?.netWorth ?? 0
  const last = data[data.length - 1]?.netWorth ?? 0
  return (
    <Panel>
      <SectionHeader
        title="Net worth"
        description={
          <>
            <Money value={last} trim /> · <Money value={last - first} sign="always" tone="signed" trim /> over the period
          </>
        }
        className="py-2"
        actions={<Legend items={[{ label: 'Net worth', color: colors.accent }, { label: 'Liabilities', color: colors.negative }]} />}
      />
      <div className="h-60 px-2 pb-3">
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
            <defs>
              <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors.accent} stopOpacity={0.14} />
                <stop offset="100%" stopColor={colors.accent} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke={colors.grid} />
            <XAxis dataKey="month" {...axisProps(colors)} tickFormatter={(m: string) => f.month(m, data.length > 12 ? 'MMM yy' : 'MMM')} />
            <YAxis {...axisProps(colors)} width={48} tickFormatter={(v: number) => f.compact(v)} domain={['auto', 'auto']} />
            <RTooltip content={<ChartTooltip labelFormatter={(m) => f.month(String(m))} />} />
            <Area dataKey="netWorth" name="Net worth" stroke={colors.accent} strokeWidth={1.75} fill="url(#nw-fill)" isAnimationActive={false} />
            <Line dataKey="liabilities" name="Liabilities" stroke={colors.negative} strokeWidth={1.25} strokeDasharray="4 3" dot={false} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  )
}

function BalanceChart({ range }: { range: DateRange }) {
  const colors = useChartColors()
  const f = useFormat()
  const { today } = useApp()
  const [account, setAccount] = useState('all')
  const { data: accounts = [] } = useApi('accounts:list', { includeArchived: true })
  const days = daysBetween(range.from, range.to)
  const step = days > 400 ? 'month' : days > 120 ? 'week' : 'day'
  const enabled = range.from <= today
  const { data } = useApi('analytics:balance', { from: range.from, to: range.to, accountId: account === 'all' ? null : Number(account), step }, { enabled, keepPrevious: true })
  const points = data?.points ?? []
  const currency = data?.currency ?? 'TND'
  return (
    <Panel>
      <SectionHeader
        title="Account balance"
        description={
          data?.missingRates.length
            ? `Accounts in ${data.missingRates.join(', ')} are left out: add an exchange rate in Settings.`
            : account === 'all'
              ? 'All accounts, in TND'
              : `In ${currency}`
        }
        className="py-2"
        actions={
          <Select
            size="sm"
            className="w-48"
            value={account}
            onChange={setAccount}
            options={[{ value: 'all', label: 'All accounts' }, ...accounts.map((a) => ({ value: String(a.id), label: a.name, hint: a.archivedAt ? 'Archived' : a.currency }))]}
          />
        }
      />
      {!enabled ? (
        <p className="border-t border-border px-4 py-6 text-sm text-fg-3">This period hasn’t started yet.</p>
      ) : (
        <div className="h-60 px-2 pb-3">
          <ResponsiveContainer>
            <AreaChart data={points} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="bal-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={colors.accent} stopOpacity={0.14} />
                  <stop offset="100%" stopColor={colors.accent} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={colors.grid} />
              <XAxis dataKey="date" {...axisProps(colors)} tickFormatter={(d: string) => f.shortDate(d)} minTickGap={40} />
              <YAxis {...axisProps(colors)} width={48} tickFormatter={(v: number) => f.compact(v, currency)} domain={['auto', 'auto']} />
              <RTooltip content={<ChartTooltip currency={currency} labelFormatter={(d) => f.date(String(d))} />} />
              <Area dataKey="balance" name="Balance" stroke={colors.accent} strokeWidth={1.75} fill="url(#bal-fill)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </Panel>
  )
}
