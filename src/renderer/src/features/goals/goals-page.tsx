import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowDownToLine, ArrowUpFromLine, CircleCheck, Ellipsis, Pencil, PiggyBank, Plus, Trash2, Archive, ArchiveRestore } from 'lucide-react'
import { CURRENCIES, minorToDecimalString, toMinor, type Currency } from '@shared/money'
import { isIsoDate } from '@shared/dates'
import { PALETTE } from '@shared/categories'
import type { ContributionKind, SavingsGoal } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { cn, percent } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { AdornedInput, Field, Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Badge, EmptyState, Panel, ProgressBar, SectionHeader } from '@/components/ui/misc'
import { DropdownMenu, Tooltip } from '@/components/ui/menu'
import { ColorSwatches, Money } from '@/components/finance'

export function GoalsPage() {
  const { nav } = useApp()
  const f = useFormat()
  const { data: goals = [] } = useApi('goals:list')
  const { data: overview } = useApi('analytics:overview', { month: useApp().month })
  const [selectedId, setSelectedId] = useState<number | null>(nav.params.goal ? Number(nav.params.goal) : null)
  const [editing, setEditing] = useState<{ goal?: SavingsGoal } | null>(null)
  const [moving, setMoving] = useState<{ goal: SavingsGoal; kind: ContributionKind } | null>(null)
  const visible = goals.filter((g) => g.status !== 'archived')
  const archived = goals.filter((g) => g.status === 'archived')
  const [showArchived, setShowArchived] = useState(false)
  const selected = goals.find((g) => g.id === selectedId) ?? visible[0] ?? null

  const tndGoals = visible.filter((g) => g.currency === 'TND')
  const saved = tndGoals.reduce((s, g) => s + Math.max(0, g.progress.current), 0)
  const target = tndGoals.reduce((s, g) => s + g.targetAmount, 0)
  const monthly = tndGoals.filter((g) => g.status === 'active').reduce((s, g) => s + (g.progress.recommendedMonthly ?? 0), 0)

  return (
    <Page
      toolbar={
        <>
          <span className="text-sm text-fg-3">Goals earmark money already in your accounts, so they never inflate your balance.</span>
          <div className="flex-1" />
          <Button size="sm" variant="primary" onClick={() => setEditing({})}>
            <Plus /> New goal
          </Button>
        </>
      }
    >
      {goals.length === 0 ? (
        <Panel className="mx-auto max-w-[1200px] border-dashed">
          <EmptyState
            icon={<PiggyBank />}
            title="No savings goals yet"
            description="An emergency fund, a trip, a new computer… Set a target and a date, and MyFinance works out how much to put aside each month."
            action={
              <Button variant="primary" size="sm" onClick={() => setEditing({})}>
                <Plus /> Create a goal
              </Button>
            }
          />
        </Panel>
      ) : (
        <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
          <Panel className="grid grid-cols-2 md:grid-cols-4">
            {[
              { label: 'Saved towards goals', value: <Money value={saved} trim />, sub: `of ${f.money(target, 'TND', { trimZeroDecimals: true })} in TND goals` },
              { label: 'Overall progress', value: percent(target ? saved / target : null), sub: `${visible.length} goal${visible.length === 1 ? '' : 's'}` },
              { label: 'Needed per month', value: <Money value={monthly} trim />, sub: 'To hit every dated goal on time' },
              {
                label: 'Free money',
                value: overview ? <Money value={overview.totalBalance - overview.allocatedToGoals} trim /> : '—',
                sub: 'Total balance not set aside'
              }
            ].map((s, i) => (
              <div key={s.label} className={cn('p-5', i > 0 && 'border-l border-border')}>
                <div className="text-xs text-fg-3">{s.label}</div>
                <div className="mt-1 text-xl font-semibold tnum">{s.value}</div>
                <div className="mt-0.5 text-xs text-fg-3">{s.sub}</div>
              </div>
            ))}
          </Panel>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(380px,1fr)]">
            <Panel className="self-start">
              <SectionHeader title="Goals" className="py-2" />
              <ul className="border-t border-border">
                {[...visible, ...(showArchived ? archived : [])].map((g) => (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedId(g.id)}
                      className={cn('grid w-full grid-cols-[minmax(0,1fr)_200px] items-center gap-6 border-b border-border px-4 py-3 text-left hover:bg-subtle', selected?.id === g.id && 'bg-subtle', g.status === 'archived' && 'opacity-60')}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="size-2.5 rounded-full" style={{ background: g.color }} />
                          <span className="truncate font-medium">{g.name}</span>
                          {g.status === 'completed' && <Badge tone="positive">Reached</Badge>}
                          {g.progress.overdue && <Badge tone="warning">Past date</Badge>}
                          {g.status === 'archived' && <Badge>Archived</Badge>}
                        </div>
                        <div className="mt-2 flex items-center gap-3">
                          <ProgressBar value={g.progress.progress} color={g.color} />
                          <span className="w-10 shrink-0 text-right text-xs text-fg-3 tnum">{percent(g.progress.progress)}</span>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-sm">
                          <Money value={g.progress.current} currency={g.currency} className="font-medium" trim /> <span className="text-fg-3">/ {f.amount(g.targetAmount, g.currency, { trimZeroDecimals: true })}</span>
                        </div>
                        <div className="text-xs text-fg-3">
                          {g.status === 'completed'
                            ? 'Target reached'
                            : g.targetDate
                              ? g.progress.recommendedMonthly !== null
                                ? `${f.money(g.progress.recommendedMonthly, g.currency, { trimZeroDecimals: true })}/mo · by ${f.month(g.targetDate.slice(0, 7), 'MMM yyyy')}`
                                : `By ${f.date(g.targetDate)}`
                              : 'No target date'}
                        </div>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
              {archived.length > 0 && (
                <div className="px-4 py-2">
                  <Button variant="link" size="sm" onClick={() => setShowArchived(!showArchived)}>
                    {showArchived ? 'Hide' : 'Show'} {archived.length} archived
                  </Button>
                </div>
              )}
            </Panel>
            {selected && <GoalDetail goal={selected} onEdit={() => setEditing({ goal: selected })} onMove={(kind) => setMoving({ goal: selected, kind })} />}
          </div>
        </div>
      )}
      {editing && <GoalDialog goal={editing.goal} onClose={() => setEditing(null)} onCreated={(g) => setSelectedId(g.id)} />}
      {moving && <ContributionDialog goal={moving.goal} kind={moving.kind} onClose={() => setMoving(null)} />}
    </Page>
  )
}

function GoalDetail({ goal, onEdit, onMove }: { goal: SavingsGoal; onEdit: () => void; onMove: (k: ContributionKind) => void }) {
  const { confirm } = useApp()
  const f = useFormat()
  const { data: history = [] } = useApi('goals:contributions', { id: goal.id })
  const update = useApiMutation('goals:update')
  const remove = useApiMutation('goals:delete', { success: 'Goal deleted' })
  const removeContribution = useApiMutation('goals:deleteContribution', { success: 'Entry removed' })
  const p = goal.progress
  const setStatus = (status: SavingsGoal['status']) =>
    update.mutate({ id: goal.id, name: goal.name, description: goal.description, targetAmount: goal.targetAmount, currency: goal.currency, targetDate: goal.targetDate, accountId: goal.accountId, color: goal.color, status })

  return (
    <Panel className="flex flex-col self-start">
      <div className="border-b border-border p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ background: goal.color }} />
              <h2 className="truncate text-md font-semibold">{goal.name}</h2>
            </div>
            {goal.description && <p className="mt-1 text-sm text-fg-3">{goal.description}</p>}
          </div>
          <DropdownMenu
            trigger={
              <Button variant="ghost" size="icon" aria-label="Goal actions">
                <Ellipsis />
              </Button>
            }
            items={[
              { label: 'Edit goal', icon: <Pencil />, onSelect: onEdit },
              { label: 'Mark as reached', icon: <CircleCheck />, onSelect: () => setStatus('completed'), hidden: goal.status !== 'active' },
              { label: goal.status === 'archived' ? 'Restore' : 'Archive', icon: goal.status === 'archived' ? <ArchiveRestore /> : <Archive />, onSelect: () => setStatus(goal.status === 'archived' ? 'active' : 'archived') },
              {
                label: 'Delete goal',
                icon: <Trash2 />,
                destructive: true,
                separatorBefore: true,
                onSelect: async () => {
                  const ok = await confirm({ title: `Delete “${goal.name}”?`, description: 'The goal and its contribution history will be removed. Account balances are not affected.', confirmLabel: 'Delete', destructive: true })
                  if (ok) remove.mutate({ id: goal.id })
                }
              }
            ]}
          />
        </div>
        <div className="mt-4 flex items-baseline gap-2">
          <Money value={p.current} currency={goal.currency} className="text-2xl font-semibold tracking-[-0.02em]" />
          <span className="text-sm text-fg-3">of {f.money(goal.targetAmount, goal.currency)}</span>
        </div>
        <ProgressBar className="mt-3 h-2" value={p.progress} color={goal.color} />
        <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
          <div>
            <dt className="text-xs text-fg-3">Remaining</dt>
            <dd className="mt-0.5 font-medium"><Money value={p.remaining} currency={goal.currency} trim /></dd>
          </div>
          <div>
            <dt className="text-xs text-fg-3">Target date</dt>
            <dd className={cn('mt-0.5 font-medium', p.overdue && 'text-warning')}>{goal.targetDate ? f.date(goal.targetDate) : '—'}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-3">{p.overdue ? 'Still needed' : 'Per month'}</dt>
            <dd className="mt-0.5 font-medium">
              {p.recommendedMonthly === null ? '—' : (
                <Tooltip content={p.monthsLeft ? `${f.money(p.remaining, goal.currency)} over ${p.monthsLeft} month${p.monthsLeft === 1 ? '' : 's'}` : undefined}>
                  <span><Money value={p.recommendedMonthly} currency={goal.currency} trim /></span>
                </Tooltip>
              )}
            </dd>
          </div>
        </dl>
        {goal.accountName && <p className="mt-3 text-xs text-fg-3">Kept in {goal.accountName}</p>}
        {goal.status !== 'archived' && (
          <div className="mt-4 flex gap-2">
            <Button variant="primary" size="sm" onClick={() => onMove('deposit')}>
              <ArrowDownToLine /> Add money
            </Button>
            <Button size="sm" onClick={() => onMove('withdrawal')} disabled={p.current <= 0}>
              <ArrowUpFromLine /> Withdraw
            </Button>
          </div>
        )}
      </div>
      <div className="px-4 pb-1 pt-3 text-sm font-semibold">Contribution history</div>
      {history.length === 0 ? (
        <p className="px-4 pb-5 text-sm text-fg-3">No contributions yet.</p>
      ) : (
        <ul className="max-h-[360px] overflow-y-auto">
          {history.map((c) => (
            <li key={c.id} className="group flex h-11 items-center gap-3 border-t border-border px-4 text-sm">
              <span className={cn('flex size-6 items-center justify-center rounded-md', c.kind === 'deposit' ? 'bg-accent-soft text-accent-text' : 'bg-muted text-fg-3')}>
                {c.kind === 'deposit' ? <ArrowDownToLine className="size-3.5" /> : <ArrowUpFromLine className="size-3.5" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate">{c.note || (c.kind === 'deposit' ? 'Deposit' : 'Withdrawal')}</div>
                <div className="text-xs text-fg-3">{f.date(c.date)} · balance {f.money(c.balanceAfter, goal.currency, { trimZeroDecimals: true })}</div>
              </div>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Remove entry"
                className="opacity-0 group-hover:opacity-100"
                onClick={async () => {
                  const ok = await confirm({ title: 'Remove this entry?', description: 'The goal balance will be recalculated.', confirmLabel: 'Remove', destructive: true })
                  if (ok) removeContribution.mutate({ id: c.id })
                }}
              >
                <Trash2 />
              </Button>
              <Money value={c.kind === 'deposit' ? c.amount : -c.amount} currency={goal.currency} sign="always" className="font-medium" />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

const goalSchema = z.object({
  name: z.string().trim().min(1, 'Name the goal').max(60),
  description: z.string().max(500),
  targetAmount: z.string().min(1, 'Enter a target'),
  currency: z.enum(CURRENCIES),
  targetDate: z.string().refine((v) => v === '' || isIsoDate(v), 'Enter a valid date'),
  accountId: z.string(),
  color: z.string()
})

function GoalDialog({ goal, onClose, onCreated }: { goal?: SavingsGoal; onClose: () => void; onCreated: (g: SavingsGoal) => void }) {
  const { data: accounts = [] } = useApi('accounts:list')
  const create = useApiMutation('goals:create', { success: 'Goal created' })
  const update = useApiMutation('goals:update', { success: 'Goal updated' })
  const { register, control, handleSubmit, watch, setError, formState } = useForm<z.infer<typeof goalSchema>>({
    resolver: zodResolver(goalSchema),
    defaultValues: {
      name: goal?.name ?? '',
      description: goal?.description ?? '',
      targetAmount: goal ? minorToDecimalString(goal.targetAmount, goal.currency) : '',
      currency: goal?.currency ?? 'TND',
      targetDate: goal?.targetDate ?? '',
      accountId: goal?.accountId ? String(goal.accountId) : 'none',
      color: goal?.color ?? PALETTE[14]
    }
  })
  const currency = watch('currency') as Currency
  const errors = formState.errors
  const submit = handleSubmit(async (v) => {
    const targetAmount = toMinor(v.targetAmount, v.currency)
    if (targetAmount === null || targetAmount <= 0) return setError('targetAmount', { message: 'Enter a positive amount' })
    const payload = {
      name: v.name,
      description: v.description.trim() || null,
      targetAmount,
      currency: v.currency,
      targetDate: v.targetDate || null,
      accountId: v.accountId === 'none' ? null : Number(v.accountId),
      color: v.color
    }
    try {
      if (goal) await update.mutateAsync({ id: goal.id, status: goal.status, ...payload })
      else onCreated(await create.mutateAsync(payload))
      onClose()
    } catch {
      /* toast already shown */
    }
  })
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={goal ? 'Edit goal' : 'New savings goal'}
      width={500}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()}>
            {goal ? 'Save' : 'Create goal'}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), void submit())} className="flex flex-col gap-4">
        <Field label="Name" error={errors.name?.message}>
          <Input data-autofocus placeholder="e.g. Emergency fund" {...register('name')} />
        </Field>
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <Field label="Target amount" error={errors.targetAmount?.message}>
            <AdornedInput inputMode="decimal" suffix={currency} className="tnum" {...register('targetAmount')} />
          </Field>
          <Field label="Currency">
            <Controller control={control} name="currency" render={({ field }) => <Select value={field.value} onChange={field.onChange} disabled={!!goal && goal.contributionCount > 0} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Target date" optional error={errors.targetDate?.message}>
            <Input type="date" {...register('targetDate')} />
          </Field>
          <Field label="Money kept in" optional>
            <Controller
              control={control}
              name="accountId"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onChange={field.onChange}
                  options={[{ value: 'none', label: 'Not specified' }, ...accounts.filter((a) => !a.archivedAt && a.currency === currency).map((a) => ({ value: String(a.id), label: a.name }))]}
                />
              )}
            />
          </Field>
        </div>
        <Field label="Description" optional>
          <Textarea rows={2} {...register('description')} />
        </Field>
        <Field label="Colour">
          <Controller control={control} name="color" render={({ field }) => <ColorSwatches value={field.value} onChange={field.onChange} />} />
        </Field>
      </form>
    </Dialog>
  )
}

function ContributionDialog({ goal, kind, onClose }: { goal: SavingsGoal; kind: ContributionKind; onClose: () => void }) {
  const { today } = useApp()
  const f = useFormat()
  const add = useApiMutation('goals:contribute', { success: kind === 'deposit' ? 'Money added to the goal' : 'Withdrawal recorded', silentError: true })
  const [amount, setAmount] = useState(kind === 'deposit' && goal.progress.recommendedMonthly ? minorToDecimalString(goal.progress.recommendedMonthly, goal.currency) : '')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    const minor = toMinor(amount, goal.currency)
    if (minor === null || minor <= 0) return setError('Enter a positive amount')
    try {
      await add.mutateAsync({ goalId: goal.id, date, kind, amount: minor, note: note || null })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={kind === 'deposit' ? `Add to ${goal.name}` : `Withdraw from ${goal.name}`}
      description={kind === 'deposit' ? 'Sets aside money that is already in your accounts. No money moves between accounts.' : `Available in this goal: ${f.money(goal.progress.current, goal.currency)}`}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={add.isPending}>
            {kind === 'deposit' ? 'Add money' : 'Withdraw'}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), void submit())} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount" error={error ?? undefined}>
            <AdornedInput data-autofocus inputMode="decimal" suffix={goal.currency} className="tnum" value={amount} onChange={(e) => (setAmount(e.target.value), setError(null))} />
          </Field>
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <Field label="Note" optional>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'deposit' ? 'e.g. March savings' : 'e.g. Car repair'} />
        </Field>
      </form>
    </Dialog>
  )
}
