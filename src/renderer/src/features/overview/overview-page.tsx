import { useMemo, useState, type ReactNode } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { ArrowDownRight, ArrowRight, ArrowUpRight, CircleAlert, Lightbulb, TrendingDown, TrendingUp, Minus, TriangleAlert, Wallet, Plus } from 'lucide-react'
import { addDaysIso, addMonthsToMonth, daysInMonth, monthEnd, monthOf, monthStart } from '@shared/dates'
import { percentChange } from '@shared/finance'
import type { Insight } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi } from '@/lib/query'
import { cn, percent } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, Panel, ProgressBar, SectionHeader, Segmented, Skeleton } from '@/components/ui/misc'
import { Tooltip } from '@/components/ui/menu'
import { CategoryIcon, Delta, Money } from '@/components/finance'
import { ChartTooltip, Legend, axisProps, useChartColors } from '@/components/charts'
import { TransactionTable } from '../transactions/transaction-table'
import { Onboarding } from './onboarding'

export function OverviewPage() {
  const { month, today } = useApp()
  const { data: overview, isLoading } = useApi('analytics:overview', { month })
  const { data: accounts } = useApi('accounts:list')

  if (isLoading || !overview || !accounts) return <OverviewSkeleton />
  if (accounts.length === 0) return <Onboarding />

  const isCurrent = month === monthOf(today)
  return (
    <Page>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        {overview.missingRates.length > 0 && <MissingRatesBanner currencies={overview.missingRates} />}
        <Headline />
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <IncomeExpenseChart />
          <SpendingBreakdown />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <CashFlowChart />
          <Insights />
        </div>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
          <RecentTransactions />
          <div className="flex min-w-0 flex-col gap-4">
            <UpcomingPayments />
            <BudgetOverview isCurrent={isCurrent} />
          </div>
        </div>
      </div>
    </Page>
  )
}

function MissingRatesBanner({ currencies }: { currencies: string[] }) {
  const { navigate } = useApp()
  return (
    <div className="flex items-center gap-3 rounded-lg border border-[color-mix(in_oklab,var(--warning)_35%,var(--border))] bg-[color-mix(in_oklab,var(--warning)_7%,var(--surface))] px-4 py-2.5 text-sm">
      <TriangleAlert className="size-4 shrink-0 text-warning" />
      <span className="flex-1 text-fg-2">
        No exchange rate is configured for {currencies.join(' and ')}. Balances in {currencies.length > 1 ? 'these currencies are' : 'this currency is'} left out of TND totals.
      </span>
      <Button size="sm" onClick={() => navigate('settings', { section: 'rates' })}>
        Add a rate
      </Button>
    </div>
  )
}

function Headline() {
  const { month, navigate } = useApp()
  const f = useFormat()
  const { data: o } = useApi('analytics:overview', { month })
  if (!o) return null
  const unallocated = o.totalBalance - o.allocatedToGoals
  const p = o.projection
  const budgetTone: 'neutral' | 'negative' | 'warning' | 'positive' = o.budget.utilization === null ? 'neutral' : o.budget.utilization > 1 ? 'negative' : o.budget.utilization >= 0.8 ? 'warning' : 'positive'
  const metrics = [
    {
      label: 'Income',
      value: <Money value={o.income} trim />,
      sub: <><Delta value={percentChange(o.income, o.previous.income)} /> <span>vs {f.month(addMonthsToMonth(month, -1), 'MMMM')}</span></>
    },
    {
      label: 'Expenses',
      value: <Money value={o.expense} trim />,
      sub: <><Delta value={percentChange(o.expense, o.previous.expense)} goodWhenUp={false} /> <span>vs {f.month(addMonthsToMonth(month, -1), 'MMMM')}</span></>
    },
    {
      label: 'Net cash flow',
      value: <Money value={o.net} sign="always" tone="signed" trim />,
      sub: <span>{o.net >= 0 ? 'Saved this month' : 'Spent more than earned'}</span>
    },
    {
      label: 'Savings rate',
      value: <span className={cn('tnum', o.savingsRate !== null && o.savingsRate < 0 && 'text-negative')}>{percent(o.savingsRate)}</span>,
      sub: <span>{o.savingsRate === null ? 'No income recorded' : 'Of income kept'}</span>
    },
    {
      label: 'Total savings',
      value: <Money value={o.totalSavings} trim />,
      sub: <span>In savings accounts</span>
    },
    {
      label: 'Budget used',
      value: o.budget.utilization === null ? <span className="text-fg-4">—</span> : <span className="tnum">{percent(o.budget.utilization)}</span>,
      sub:
        o.budget.source === 'none' ? (
          <button type="button" className="text-accent-text hover:underline" onClick={() => navigate('budgets')}>
            Set a budget
          </button>
        ) : (
          <span>
            {f.money(o.budget.spent, 'TND', { trimZeroDecimals: true })} of {f.money(o.budget.available, 'TND', { trimZeroDecimals: true })}
          </span>
        ),
      bar: o.budget.utilization !== null ? { value: o.budget.utilization, tone: budgetTone } : undefined
    }
  ] as const

  const prev = f.month(addMonthsToMonth(month, -1), 'MMMM')
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          highlight
          label="Total balance"
          icon={<Wallet />}
          tone="green"
          value={<Money value={o.totalBalance} code="before" trim />}
          sub={
            <>
              Across {o.accountCount} account{o.accountCount === 1 ? '' : 's'}
              {o.allocatedToGoals > 0 && (
                <>
                  {' · '}
                  <Tooltip content="Money earmarked for savings goals. It stays in your accounts, so it is part of the total, not added to it.">
                    <span className="underline decoration-dotted underline-offset-2">{f.money(unallocated, 'TND', { trimZeroDecimals: true })} free</span>
                  </Tooltip>
                </>
              )}
            </>
          }
        />
        <KpiCard
          label="Monthly income"
          icon={<ArrowDownRight />}
          tone="green"
          value={<Money value={o.income} code="before" trim />}
          sub={<><DeltaPill value={percentChange(o.income, o.previous.income)} /> vs. {prev}</>}
        />
        <KpiCard
          label="Monthly expenses"
          icon={<ArrowUpRight />}
          tone="orange"
          value={<Money value={o.expense} code="before" trim />}
          sub={<><DeltaPill value={percentChange(o.expense, o.previous.expense)} goodWhenUp={false} /> vs. {prev}</>}
        />
        <KpiCard
          label="Net savings"
          icon={<TrendingUp />}
          tone="blue"
          value={<Money value={o.net} code="before" sign="auto" tone={o.net < 0 ? 'signed' : 'none'} trim />}
          sub={o.savingsRate === null ? 'No income recorded' : `${percent(o.savingsRate, 1)} savings rate`}
        />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <MiniCard label={p.applicable ? 'Projected end of month' : 'Balance date'}>
          {p.applicable ? (
            <>
              <Money value={p.projectedBalance} className={cn('text-lg font-semibold', p.projectedBalance < 0 && 'text-negative')} trim />
              <div className="mt-0.5 text-xs text-fg-3">
                {p.scheduledNet !== 0 && <>{f.money(p.scheduledNet, 'TND', { sign: 'always', trimZeroDecimals: true })} scheduled · </>}
                {p.remainingDays > 0 ? <>~{f.money(p.averageDailyVariable, 'TND', { trimZeroDecimals: true })}/day for {p.remainingDays} days</> : 'Last day of the month'}
              </div>
            </>
          ) : (
            <div className="text-sm text-fg-2">Balance shown as of {f.date(o.month < monthOf(o.today) ? monthEnd(o.month) : o.today)}</div>
          )}
        </MiniCard>
        <MiniCard label="Total savings">
          <Money value={o.totalSavings} className="text-lg font-semibold" trim />
          <div className="mt-0.5 text-xs text-fg-3">
            In savings accounts{o.allocatedToGoals > 0 && <> · {f.money(o.allocatedToGoals, 'TND', { trimZeroDecimals: true })} assigned to goals</>}
          </div>
        </MiniCard>
        <MiniCard label="Budget used">
          {o.budget.source === 'none' ? (
            <button type="button" className="text-sm font-medium text-accent-text hover:underline" onClick={() => navigate('budgets')}>
              Set a monthly budget →
            </button>
          ) : (
            <>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-lg font-semibold tnum">{percent(o.budget.utilization)}</span>
                <span className="text-xs text-fg-3 tnum">
                  {f.money(o.budget.spent, 'TND', { trimZeroDecimals: true })} of {f.money(o.budget.available, 'TND', { trimZeroDecimals: true })}
                </span>
              </div>
              <ProgressBar className="mt-2" value={o.budget.utilization ?? 0} tone={budgetTone === 'neutral' ? 'accent' : budgetTone} />
            </>
          )}
        </MiniCard>
      </div>
      {o.transactionCount === 0 && <FreshSlate />}
    </div>
  )
}

const CHIP = {
  green: 'bg-chip-green text-chip-green-fg',
  orange: 'bg-chip-orange text-chip-orange-fg',
  blue: 'bg-chip-blue text-chip-blue-fg',
  amber: 'bg-chip-amber text-chip-amber-fg'
}

function KpiCard({ label, icon, tone, value, sub, highlight }: { label: string; icon: ReactNode; tone: keyof typeof CHIP; value: ReactNode; sub: ReactNode; highlight?: boolean }) {
  return (
    <section className={cn('flex min-w-0 flex-col rounded-xl border p-5 shadow-card', highlight ? 'border-highlight-border bg-highlight' : 'border-border bg-surface')}>
      <div className="flex items-start justify-between gap-3">
        <span className="pt-1.5 text-[13px] font-medium text-fg-2">{label}</span>
        <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg [&_svg]:size-4', highlight ? 'bg-surface/60 text-chip-green-fg' : CHIP[tone])}>{icon}</span>
      </div>
      <div className="mt-3 truncate text-[21px] leading-7 font-bold tracking-[-0.02em] text-fg 2xl:text-2xl">{value}</div>
      <div className="mt-auto flex items-center gap-2 truncate pt-4 text-xs text-fg-3">{sub}</div>
    </section>
  )
}

function DeltaPill({ value, goodWhenUp = true }: { value: number | null; goodWhenUp?: boolean }) {
  return (
    <span className="inline-flex h-5 min-w-7 items-center justify-center rounded bg-muted px-1.5 text-2xs">
      <Delta value={value} goodWhenUp={goodWhenUp} />
    </span>
  )
}

function MiniCard({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-xl border border-border bg-surface px-5 py-4 shadow-card">
      <div className="mb-1 text-xs font-medium text-fg-3">{label}</div>
      {children}
    </section>
  )
}

function FreshSlate() {
  const { openTransaction, navigate } = useApp()
  return (
    <section className="flex flex-wrap items-center gap-4 rounded-xl border border-border border-l-[3px] border-l-accent bg-surface px-5 py-4 shadow-card">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-chip-green text-chip-green-fg">
        <Wallet className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-semibold">Nothing recorded this month yet.</div>
        <div className="text-[13px] text-fg-3">Add what you earned and spent, or set up recurring payments so they appear on their own.</div>
      </div>
      <Button onClick={() => navigate('recurring')}>Recurring payments</Button>
      <Button variant="primary" onClick={() => openTransaction({ mode: 'create' })}>
        Add a transaction <ArrowRight />
      </Button>
    </section>
  )
}

function IncomeExpenseChart() {
  const { month } = useApp()
  const f = useFormat()
  const colors = useChartColors()
  const [range, setRange] = useState<'6' | '12'>('6')
  const from = addMonthsToMonth(month, -(Number(range) - 1))
  const { data = [] } = useApi('analytics:monthly', { from, to: month }, { keepPrevious: true })
  const hasData = data.some((d) => d.income > 0 || d.expense > 0)
  return (
    <Panel>
      <SectionHeader
        title="Income vs expenses"
        description={`${f.month(from, 'MMM yyyy')} – ${f.month(month, 'MMM yyyy')}`}
        actions={
          <>
            <Legend items={[{ label: 'Income', color: colors.positive }, { label: 'Expenses', color: colors.expense }]} />
            <Segmented size="sm" className="ml-3" value={range} onChange={setRange} options={[{ value: '6', label: '6M' }, { value: '12', label: '12M' }]} />
          </>
        }
        className="pt-2"
      />
      <div className="h-[240px] px-2 pb-3">
        {hasData ? (
          <ResponsiveContainer>
            <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={colors.grid} />
              <XAxis dataKey="month" {...axisProps(colors)} tickFormatter={(m: string) => f.month(m, 'MMM')} />
              <YAxis {...axisProps(colors)} width={44} tickFormatter={(v: number) => f.compact(v)} />
              <RTooltip cursor={{ fill: colors.muted, opacity: 0.6 }} content={<ChartTooltip labelFormatter={(m) => f.month(String(m))} />} />
              <Bar dataKey="income" name="Income" fill={colors.positive} radius={[3, 3, 0, 0]} maxBarSize={22} />
              <Bar dataKey="expense" name="Expenses" fill={colors.expense} radius={[3, 3, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState title="No income or expenses yet" description="Your monthly totals appear here as you record transactions." className="py-16" />
        )}
      </div>
    </Panel>
  )
}

function SpendingBreakdown() {
  const { month, navigate } = useApp()
  const f = useFormat()
  const colors = useChartColors()
  const { data = [] } = useApi('analytics:categories', { from: monthStart(month), to: monthEnd(month), kind: 'expense', parentId: null }, { keepPrevious: true })
  const total = data.reduce((s, c) => s + c.amount, 0)
  const top = data.slice(0, 6)
  const rest = data.slice(6)
  const slices = rest.length > 0 ? [...top, { categoryId: -1, name: `${rest.length} more`, color: colors.expense, icon: 'circle-dashed', amount: rest.reduce((s, c) => s + c.amount, 0), share: rest.reduce((s, c) => s + c.share, 0), count: 0, previousAmount: 0 }] : top
  return (
    <Panel className="flex flex-col">
      <SectionHeader
        title="Where your money went"
        description={f.month(month)}
        className="pt-2"
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate('analytics')}>
            Analyze <ArrowRight />
          </Button>
        }
      />
      {total === 0 ? (
        <EmptyState title="No spending this month" description="Expenses by category show up here." className="flex-1 py-10" />
      ) : (
        <div className="flex flex-1 items-center gap-4 px-4 pb-4">
          <div className="relative size-[150px] shrink-0">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={slices} dataKey="amount" nameKey="name" innerRadius={52} outerRadius={72} paddingAngle={1.5} stroke="none" isAnimationActive={false}>
                  {slices.map((s) => (
                    <Cell key={s.categoryId} fill={s.color} />
                  ))}
                </Pie>
                <RTooltip content={<ChartTooltip />} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xs text-fg-3">Spent</span>
              <span className="tnum text-sm font-semibold">{f.amount(total, 'TND', { trimZeroDecimals: true })}</span>
            </div>
          </div>
          <ul className="min-w-0 flex-1 space-y-1">
            {slices.map((s) => (
              <li key={s.categoryId}>
                <button
                  type="button"
                  disabled={s.categoryId < 0}
                  onClick={() => navigate('transactions', { category: String(s.categoryId) })}
                  className="flex w-full items-center gap-2 rounded-sm py-0.5 text-left text-sm hover:text-fg disabled:pointer-events-none"
                >
                  <span className="size-2 shrink-0 rounded-[2px]" style={{ background: s.color }} />
                  <span className="min-w-0 flex-1 truncate text-fg-2">{s.name}</span>
                  <span className="tnum text-xs text-fg-3">{percent(s.share)}</span>
                  <span className="tnum w-20 text-right font-medium">{f.amount(s.amount, 'TND', { trimZeroDecimals: true })}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  )
}

function CashFlowChart() {
  const { month, today } = useApp()
  const f = useFormat()
  const colors = useChartColors()
  const [range, setRange] = useState<'month' | '6m' | '12m'>('month')
  const to = month === monthOf(today) ? today : monthEnd(month)
  const from = range === 'month' ? monthStart(month) : monthStart(addMonthsToMonth(month, range === '6m' ? -5 : -11))
  const { data } = useApi('analytics:balance', { from, to, accountId: null, step: range === 'month' ? 'day' : 'week' }, { keepPrevious: true })
  const points = data?.points ?? []
  const first = points[0]?.balance ?? 0
  const last = points[points.length - 1]?.balance ?? 0
  const change = last - first
  return (
    <Panel>
      <SectionHeader
        title="Balance over time"
        description={
          points.length > 1 ? (
            <>
              <span className={cn('tnum font-medium', change > 0 ? 'text-positive' : change < 0 ? 'text-negative' : '')}>{f.money(change, 'TND', { sign: 'always' })}</span> over the period
            </>
          ) : (
            'All accounts, valued in TND'
          )
        }
        className="pt-2"
        actions={<Segmented size="sm" value={range} onChange={setRange} options={[{ value: 'month', label: 'Month' }, { value: '6m', label: '6M' }, { value: '12m', label: '12M' }]} />}
      />
      <div className="h-[220px] px-2 pb-3">
        {points.length > 1 ? (
          <ResponsiveContainer>
            <AreaChart data={points} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
              <defs>
                <linearGradient id="balanceFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={colors.accent} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={colors.accent} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={colors.grid} />
              <XAxis dataKey="date" {...axisProps(colors)} tickFormatter={(d: string) => f.shortDate(d)} minTickGap={40} />
              <YAxis {...axisProps(colors)} width={48} tickFormatter={(v: number) => f.compact(v)} domain={['auto', 'auto']} />
              <RTooltip content={<ChartTooltip labelFormatter={(d) => f.date(String(d))} />} />
              <Area type="monotone" dataKey="balance" name="Balance" stroke={colors.accent} strokeWidth={1.75} fill="url(#balanceFill)" dot={false} activeDot={{ r: 3 }} />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <EmptyState title="Not enough history yet" description="The balance line appears after a couple of days of data." className="py-14" />
        )}
      </div>
    </Panel>
  )
}

const INSIGHT_ICON: Record<Insight['tone'], React.ReactNode> = {
  positive: <TrendingUp className="size-3.5 text-positive" />,
  negative: <TrendingDown className="size-3.5 text-negative" />,
  warning: <CircleAlert className="size-3.5 text-warning" />,
  neutral: <Minus className="size-3.5 text-fg-3" />
}

function Insights() {
  const { month } = useApp()
  const { data = [], isLoading } = useApi('analytics:insights', { month })
  return (
    <Panel className="flex flex-col">
      <SectionHeader title="Insights" description="Computed from your recorded transactions" className="pt-2" />
      {isLoading ? (
        <div className="space-y-3 px-4 pb-4">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      ) : data.length === 0 ? (
        <EmptyState icon={<Lightbulb />} title="Nothing to report yet" description="Insights appear once there are enough transactions to compare." className="flex-1 py-8" />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {data.map((i) => (
            <li key={i.id} className="flex gap-2.5 px-4 py-2.5">
              <span className="mt-[3px]">{INSIGHT_ICON[i.tone]}</span>
              <div className="min-w-0">
                <p className="text-sm leading-5 text-fg">{i.title}</p>
                {i.detail && <p className="text-xs text-fg-3">{i.detail}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function RecentTransactions() {
  const { month, navigate, openTransaction } = useApp()
  const { data } = useApi('transactions:list', { from: monthStart(month), to: monthEnd(month), limit: 8 })
  return (
    <Panel className="flex flex-col">
      <SectionHeader
        title="Recent transactions"
        className="pt-2"
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate('transactions')}>
            View all <ArrowRight />
          </Button>
        }
      />
      {data && data.items.length > 0 ? (
        <TransactionTable items={data.items} compact />
      ) : (
        <EmptyState
          title="No transactions this month"
          description="Add your first one to see it here."
          action={
            <Button size="sm" variant="primary" onClick={() => openTransaction({ mode: 'create' })}>
              <Plus /> New transaction
            </Button>
          }
          className="flex-1"
        />
      )}
    </Panel>
  )
}

function UpcomingPayments() {
  const { today, navigate, openTransaction } = useApp()
  const f = useFormat()
  const to = useMemo(() => addDaysIso(today, 30), [today])
  const { data = [] } = useApi('recurring:upcoming', { from: today, to, includeOverdue: true })
  const items = data.slice(0, 6)
  return (
    <Panel>
      <SectionHeader
        title="Upcoming payments"
        description="Next 30 days"
        className="pt-2"
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate('recurring')}>
            Manage <ArrowRight />
          </Button>
        }
      />
      {items.length === 0 ? (
        <p className="border-t border-border px-4 py-5 text-sm text-fg-3">Nothing scheduled. Add rent, salary or subscriptions in Recurring Payments.</p>
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {items.map((o) => (
            <li key={`${o.ruleId}-${o.index}`} className="group flex items-center gap-3 px-4 py-2">
              <CategoryIcon icon={o.categoryIcon ?? 'repeat'} color={o.categoryColor ?? '#8a8fc9'} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm">{o.description}</div>
                <div className={cn('text-xs', o.overdue ? 'text-negative' : 'text-fg-3')}>{o.overdue ? `Overdue · ${f.date(o.date)}` : f.relative(o.date)}</div>
              </div>
              <Button size="xs" variant="ghost" className="opacity-0 group-hover:opacity-100" onClick={() => openTransaction({ mode: 'record', occurrence: o })}>
                Record
              </Button>
              <Money value={o.type === 'income' ? o.amount : -o.amount} currency={o.currency} tone="flow" className="text-sm font-medium" />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function BudgetOverview({ isCurrent }: { isCurrent: boolean }) {
  const { month, today, navigate } = useApp()
  const f = useFormat()
  const { data } = useApi('budgets:month', { month })
  const lines = (data?.categories ?? []).slice().sort((a, b) => b.status.utilization - a.status.utilization).slice(0, 5)
  const elapsed = isCurrent ? Number(today.slice(8)) / daysInMonth(month) : undefined
  return (
    <Panel>
      <SectionHeader
        title="Budgets"
        description={elapsed ? `${Math.round(elapsed * 100)}% of the month elapsed` : f.month(month)}
        className="pt-2"
        actions={
          <Button variant="ghost" size="sm" onClick={() => navigate('budgets')}>
            {lines.length ? 'All budgets' : 'Set up'} <ArrowRight />
          </Button>
        }
      />
      {lines.length === 0 ? (
        <p className="border-t border-border px-4 py-5 text-sm text-fg-3">No category budgets for {f.month(month, 'MMMM')}. Budgets warn you at 80% and when exceeded.</p>
      ) : (
        <ul className="space-y-3 border-t border-border px-4 py-3">
          {lines.map((b) => (
            <li key={b.id}>
              <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">{b.categoryName}</span>
                  {b.status.level === 'exceeded' && <Badge tone="negative">Over</Badge>}
                  {b.status.level === 'warning' && <Badge tone="warning">{Math.floor(b.status.utilization * 100)}%</Badge>}
                </span>
                <span className="tnum text-xs text-fg-3">
                  <span className="font-medium text-fg">{f.amount(b.status.spent, 'TND', { trimZeroDecimals: true })}</span> / {f.amount(b.status.available, 'TND', { trimZeroDecimals: true })}
                </span>
              </div>
              <ProgressBar value={b.status.utilization} tone={b.status.level === 'exceeded' ? 'negative' : b.status.level === 'warning' ? 'warning' : 'accent'} marker={elapsed} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

function OverviewSkeleton() {
  return (
    <Page>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
        <Skeleton className="h-[190px] rounded-lg" />
        <div className="grid grid-cols-[1.75fr_1fr] gap-4">
          <Skeleton className="h-[290px] rounded-lg" />
          <Skeleton className="h-[290px] rounded-lg" />
        </div>
      </div>
    </Page>
  )
}
