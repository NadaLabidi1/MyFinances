import { useState } from 'react'
import { CopyPlus, Ellipsis, Pencil, Plus, Redo2, Target, Trash2 } from 'lucide-react'
import { addMonthsToMonth, daysInMonth, monthOf, monthRange } from '@shared/dates'
import { minorToDecimalString, toMinor } from '@shared/money'
import type { BudgetLine } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { cn, percent } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { AdornedInput, Field } from '@/components/ui/input'
import { Badge, EmptyState, Panel, ProgressBar, SectionHeader, Segmented, Switch } from '@/components/ui/misc'
import { DropdownMenu, Tooltip } from '@/components/ui/menu'
import { CategoryIcon, CategoryPicker, Money } from '@/components/finance'

type DialogState = { categoryId: number | null; line?: BudgetLine; suggested?: number } | null

export function BudgetsPage() {
  const [tab, setTab] = useState<'month' | 'compare'>('month')
  const [dialog, setDialog] = useState<DialogState>(null)
  const { month } = useApp()
  const f = useFormat()
  const { data } = useApi('budgets:month', { month })
  const copy = useApiMutation('budgets:copyPrevious', { success: (r) => `${r.copied} budget${r.copied === 1 ? '' : 's'} copied from ${f.month(addMonthsToMonth(month, -1), 'MMMM')}` })
  return (
    <Page
      toolbar={
        <>
          <Segmented size="sm" value={tab} onChange={setTab} options={[{ value: 'month', label: f.month(month) }, { value: 'compare', label: 'Compare months' }]} />
          <div className="flex-1" />
          {tab === 'month' && (
            <>
              {data?.hasPreviousMonthBudgets && (
                <Tooltip content="Adds last month's budgets that are not set yet. Existing budgets are kept.">
                  <Button size="sm" onClick={() => copy.mutate({ month, overwrite: false })}>
                    <CopyPlus /> Copy from {f.month(addMonthsToMonth(month, -1), 'MMMM')}
                  </Button>
                </Tooltip>
              )}
              <Button size="sm" variant="primary" onClick={() => setDialog({ categoryId: -1 })}>
                <Plus /> Add budget
              </Button>
            </>
          )}
        </>
      }
    >
      {tab === 'month' ? <MonthView onEdit={setDialog} /> : <CompareView />}
      {dialog && <BudgetDialog state={dialog} onClose={() => setDialog(null)} />}
    </Page>
  )
}

function MonthView({ onEdit }: { onEdit: (s: DialogState) => void }) {
  const { month, today, confirm } = useApp()
  const f = useFormat()
  const { data } = useApi('budgets:month', { month })
  const remove = useApiMutation('budgets:delete', { success: 'Budget removed' })
  if (!data) return null
  const isCurrent = month === monthOf(today)
  const elapsed = isCurrent ? Number(today.slice(8)) / daysInMonth(month) : month < monthOf(today) ? 1 : 0
  const daysLeft = isCurrent ? daysInMonth(month) - Number(today.slice(8)) : 0
  const overall = data.overall
  const catSpent = data.categories.reduce((s, c) => s + c.status.spent, 0)
  const catRemaining = data.totalBudgeted - catSpent

  const tone = (l: BudgetLine) => (l.status.level === 'exceeded' ? 'negative' : l.status.level === 'warning' ? 'warning' : 'accent')

  const menu = (l: BudgetLine) => (
    <DropdownMenu
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="Budget actions">
          <Ellipsis />
        </Button>
      }
      items={[
        { label: 'Edit', icon: <Pencil />, onSelect: () => onEdit({ categoryId: l.categoryId, line: l }) },
        {
          label: 'Remove budget',
          icon: <Trash2 />,
          destructive: true,
          onSelect: async () => {
            const ok = await confirm({ title: `Remove the ${l.categoryName} budget for ${f.month(month)}?`, description: 'Transactions are not affected.', confirmLabel: 'Remove', destructive: true })
            if (ok) remove.mutate({ id: l.id })
          }
        }
      ]}
    />
  )

  return (
    <div className="mx-auto flex max-w-[1200px] flex-col gap-4">
      <Panel className="grid grid-cols-1 overflow-hidden md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="border-b border-border p-5 md:border-b-0 md:border-r">
          <div className="flex items-center justify-between">
            <span className="text-xs text-fg-3">Overall monthly budget</span>
            {overall ? (
              <span className="flex items-center gap-1">
                {overall.status.level === 'exceeded' && <Badge tone="negative">Exceeded</Badge>}
                {overall.status.level === 'warning' && <Badge tone="warning">80% used</Badge>}
                {menu(overall)}
              </span>
            ) : null}
          </div>
          {overall ? (
            <>
              <div className="mt-1 flex items-baseline gap-1.5">
                <Money value={overall.status.spent} className="text-xl font-semibold" />
                <span className="text-sm text-fg-3">of {f.money(overall.status.available)}</span>
              </div>
              <ProgressBar className="mt-3 h-2" value={overall.status.utilization} tone={tone(overall)} marker={isCurrent ? elapsed : undefined} />
              <div className="mt-2 text-xs text-fg-3">
                {overall.status.remaining >= 0 ? `${f.money(overall.status.remaining)} left` : `${f.money(-overall.status.remaining)} over`}
                {isCurrent && daysLeft > 0 && overall.status.remaining > 0 && ` · ${f.money(Math.floor(overall.status.remaining / (daysLeft + 1)))} per day for ${daysLeft + 1} days`}
              </div>
            </>
          ) : (
            <div className="mt-2">
              <p className="text-sm text-fg-2">A single cap on all spending this month.</p>
              <Button size="sm" className="mt-3" onClick={() => onEdit({ categoryId: null, suggested: data.totalBudgeted || undefined })}>
                Set overall budget
              </Button>
            </div>
          )}
        </div>
        {[
          { label: 'Budgeted by category', value: data.totalBudgeted },
          { label: 'Spent in those categories', value: catSpent },
          { label: catRemaining >= 0 ? 'Remaining' : 'Over budget', value: Math.abs(catRemaining), className: catRemaining < 0 ? 'text-negative' : '' }
        ].map((s, i) => (
          <div key={s.label} className={cn('p-5', i > 0 && 'md:border-l border-border')}>
            <div className="text-xs text-fg-3">{s.label}</div>
            <Money value={s.value} className={cn('mt-1 block text-xl font-semibold', s.className)} trim />
            {i === 0 && <div className="mt-1 text-xs text-fg-3">All expenses: {f.money(data.totalSpent, 'TND', { trimZeroDecimals: true })}</div>}
          </div>
        ))}
      </Panel>

      <Panel>
        <SectionHeader title="Category budgets" description={isCurrent ? `${Math.round(elapsed * 100)}% of the month elapsed · the tick marks today` : undefined} className="py-2" />
        {data.categories.length === 0 ? (
          <EmptyState
            icon={<Target />}
            title={`No category budgets for ${f.month(month)}`}
            description="Set limits for the categories that matter. You will be warned at 80% and when a budget is exceeded."
            action={
              <Button size="sm" variant="primary" onClick={() => onEdit({ categoryId: -1 })}>
                <Plus /> Add budget
              </Button>
            }
            className="border-t border-border"
          />
        ) : (
          <table className="w-full table-fixed">
            <colgroup>
              <col className="w-[26%]" />
              <col className="w-[14%]" />
              <col className="w-[14%]" />
              <col className="w-[14%]" />
              <col />
              <col className="w-10" />
            </colgroup>
            <thead>
              <tr className="border-y border-border text-xs text-fg-3">
                <th className="h-8 pl-4 text-left font-medium">Category</th>
                <th className="px-3 text-right font-medium">Budget</th>
                <th className="px-3 text-right font-medium">Spent</th>
                <th className="px-3 text-right font-medium">Remaining</th>
                <th className="px-3 text-left font-medium">Progress</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.categories.map((l) => (
                <tr key={l.id} className="group h-12 border-b border-border last:border-b-0 hover:bg-subtle">
                  <td className="pl-4">
                    <button type="button" className="flex items-center gap-2 text-left" onClick={() => onEdit({ categoryId: l.categoryId, line: l })}>
                      <CategoryIcon icon={l.icon} color={l.color} size="sm" />
                      <span className="truncate font-medium">{l.categoryName}</span>
                      {l.rollover && (
                        <Tooltip content={l.status.carriedIn > 0 ? `Includes ${f.money(l.status.carriedIn)} unused from last month` : 'Unused money rolls over to next month'}>
                          <Redo2 className="size-3.5 text-fg-4" />
                        </Tooltip>
                      )}
                    </button>
                  </td>
                  <td className="px-3 text-right">
                    <Money value={l.status.available} code={false} />
                  </td>
                  <td className="px-3 text-right">
                    <Money value={l.status.spent} code={false} className="font-medium" />
                  </td>
                  <td className="px-3 text-right">
                    <Money value={l.status.remaining} code={false} className={l.status.remaining < 0 ? 'text-negative' : 'text-fg-2'} />
                  </td>
                  <td className="px-3">
                    <div className="flex items-center gap-2.5">
                      <ProgressBar value={l.status.utilization} tone={tone(l)} marker={isCurrent ? elapsed : undefined} />
                      <span className={cn('w-11 shrink-0 text-right text-xs tnum', l.status.level === 'exceeded' ? 'text-negative' : l.status.level === 'warning' ? 'text-warning' : 'text-fg-3')}>
                        {percent(l.status.utilization)}
                      </span>
                    </div>
                  </td>
                  <td className="pr-2 text-right opacity-0 group-hover:opacity-100 has-[[data-state=open]]:opacity-100">{menu(l)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      {data.unbudgeted.length > 0 && (
        <Panel>
          <SectionHeader title="Spending without a budget" description="Categories with expenses this month and no limit" className="py-2" />
          <ul className="border-t border-border">
            {data.unbudgeted.map((u) => (
              <li key={u.categoryId} className="group flex h-10 items-center gap-2 border-b border-border px-4 last:border-b-0">
                <CategoryIcon icon={u.icon} color={u.color} size="sm" />
                <span className="flex-1 text-sm">{u.categoryName}</span>
                <Button size="xs" variant="ghost" className="opacity-0 group-hover:opacity-100" onClick={() => onEdit({ categoryId: u.categoryId, suggested: u.spent })}>
                  Set budget
                </Button>
                <Money value={u.spent} className="w-32 text-right text-sm" />
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  )
}

function BudgetDialog({ state, onClose }: { state: NonNullable<DialogState>; onClose: () => void }) {
  const { month } = useApp()
  const f = useFormat()
  const { data: categories = [] } = useApi('categories:list')
  const { data } = useApi('budgets:month', { month })
  const save = useApiMutation('budgets:save', { success: 'Budget saved' })
  const isOverall = state.categoryId === null
  const [categoryId, setCategoryId] = useState<number | null>(state.categoryId === -1 ? null : state.categoryId)
  const initial = state.line?.status.amount ?? state.suggested
  const [amount, setAmount] = useState(initial !== undefined ? minorToDecimalString(initial, 'TND') : '')
  const [rollover, setRollover] = useState(state.line?.rollover ?? false)
  const [error, setError] = useState<string | null>(null)
  const budgeted = new Set(data?.categories.map((c) => c.categoryId))
  const choosable = categories.filter((c) => c.parentId === null && c.kind === 'expense' && (!budgeted.has(c.id) || c.id === state.categoryId))

  const submit = async () => {
    if (!isOverall && categoryId === null) return setError('Choose a category')
    const minor = toMinor(amount, 'TND')
    if (minor === null || minor < 0) return setError('Enter an amount in TND')
    await save.mutateAsync({ month, categoryId: isOverall ? null : categoryId, amount: minor, rollover })
    onClose()
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={isOverall ? 'Overall monthly budget' : state.line ? `${state.line.categoryName} budget` : 'New budget'}
      description={`For ${f.month(month)}. Budgets are set in TND.`}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={save.isPending}>
            Save budget
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), void submit())} className="flex flex-col gap-4">
        {!isOverall && !state.line && (
          <Field label="Category" hint="Subcategory spending counts towards its main category.">
            <CategoryPicker categories={choosable} kind="expense" value={categoryId} onChange={setCategoryId} allowParentsOnly />
          </Field>
        )}
        <Field label="Monthly limit" error={error ?? undefined}>
          <AdornedInput data-autofocus inputMode="decimal" suffix="TND" className="tnum" value={amount} onChange={(e) => (setAmount(e.target.value), setError(null))} />
        </Field>
        <label className="flex items-start gap-3 rounded-md border border-border p-3">
          <Switch checked={rollover} onCheckedChange={setRollover} />
          <span>
            <span className="block text-sm font-medium">Roll over unused money</span>
            <span className="block text-xs text-fg-3">If last month's budget for this {isOverall ? 'cap' : 'category'} was not fully used, add the remainder to this month. Off by default; overspending is never carried.</span>
          </span>
        </label>
      </form>
    </Dialog>
  )
}

function CompareView() {
  const { month } = useApp()
  const f = useFormat()
  const from = addMonthsToMonth(month, -5)
  const { data = [] } = useApi('budgets:compare', { from, to: month })
  const months = monthRange(from, month)
  if (data.length === 0) {
    return (
      <Panel className="mx-auto max-w-[1200px] border-dashed">
        <EmptyState icon={<Target />} title="Nothing to compare yet" description="Budget vs spending appears here for the six months up to the selected month." />
      </Panel>
    )
  }
  return (
    <Panel className="mx-auto max-w-[1200px] overflow-x-auto">
      <SectionHeader title="Budget vs actual" description={`${f.month(from)} – ${f.month(month)} · spent / budget`} className="py-2" />
      <table className="w-full min-w-[760px]">
        <thead>
          <tr className="border-y border-border text-xs text-fg-3">
            <th className="h-8 pl-4 text-left font-medium">Category</th>
            {months.map((m) => (
              <th key={m} className="px-3 text-right font-medium">
                {f.month(m, 'MMM yy')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.categoryId ?? 'overall'} className="h-12 border-b border-border last:border-b-0">
              <td className="pl-4">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <span className="size-2 rounded-full" style={{ background: row.color }} />
                  {row.categoryName}
                </span>
              </td>
              {row.months.map((m) => {
                const over = m.budget !== null && m.spent > m.budget
                const ratio = m.budget ? m.spent / m.budget : null
                return (
                  <td key={m.month} className="px-3 text-right">
                    <div className={cn('tnum text-sm font-medium', over && 'text-negative')}>{f.amount(m.spent, 'TND', { trimZeroDecimals: true })}</div>
                    <div className="tnum text-xs text-fg-3">
                      {m.budget === null ? 'no budget' : `/ ${f.amount(m.budget, 'TND', { trimZeroDecimals: true })}`}
                      {ratio !== null && <span className={cn('ml-1', over ? 'text-negative' : ratio >= 0.8 ? 'text-warning' : '')}>{percent(ratio)}</span>}
                    </div>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}
