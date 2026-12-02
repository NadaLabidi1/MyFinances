import { useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Ban, CalendarClock, Check, Ellipsis, Pause, Pencil, Play, Plus, SkipForward, Trash2, Zap } from 'lucide-react'
import { addDaysIso, formatDate, isIsoDate, monthOf } from '@shared/dates'
import { minorToDecimalString, toMinor } from '@shared/money'
import { FREQUENCIES, INTERVAL_UNITS, describeRecurrence, firstIndexOnOrAfter, nextOccurrences, type Frequency, type IntervalUnit } from '@shared/recurrence'
import type { RecurringRule, ScheduledOccurrence, TransactionType } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { cn } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { AdornedInput, Field, Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Badge, EmptyState, Panel, SectionHeader, Segmented, Switch } from '@/components/ui/misc'
import { DropdownMenu, Tooltip } from '@/components/ui/menu'
import { CategoryIcon, CategoryPicker, Money, accountOptions } from '@/components/finance'

const FREQUENCY_LABELS: Record<Frequency, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly', custom: 'Custom…' }

export function RecurringPage() {
  const [dialog, setDialog] = useState<{ rule?: RecurringRule } | null>(null)
  const { data: rules = [] } = useApi('recurring:list')
  const active = rules.filter((r) => r.status === 'active')
  const fixedIncome = active.filter((r) => r.type === 'income').reduce((s, r) => s + (r.monthlyBase ?? 0), 0)
  const fixedExpense = active.filter((r) => r.type === 'expense').reduce((s, r) => s + (r.monthlyBase ?? 0), 0)

  return (
    <Page
      toolbar={
        <>
          <span className="text-sm text-fg-3">Scheduled items are projections until you record them. Each occurrence can only be recorded once.</span>
          <div className="flex-1" />
          <Button size="sm" variant="primary" onClick={() => setDialog({})}>
            <Plus /> New schedule
          </Button>
        </>
      }
    >
      {rules.length === 0 ? (
        <Panel className="mx-auto max-w-[1200px] border-dashed">
          <EmptyState
            icon={<CalendarClock />}
            title="No recurring payments yet"
            description="Add your salary, rent, internet, phone, gym or streaming subscriptions to see what is coming and record each one in a click."
            action={
              <Button variant="primary" size="sm" onClick={() => setDialog({})}>
                <Plus /> New schedule
              </Button>
            }
          />
        </Panel>
      ) : (
        <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
          <Panel className="grid grid-cols-2 md:grid-cols-4">
            {[
              { label: 'Fixed income / month', value: <Money value={fixedIncome} tone="flow" trim /> },
              { label: 'Fixed costs / month', value: <Money value={fixedExpense} trim /> },
              { label: 'Left after fixed costs', value: <Money value={fixedIncome - fixedExpense} sign="always" tone="signed" trim /> },
              { label: 'Active schedules', value: <span className="tnum">{active.length}</span> }
            ].map((s, i) => (
              <div key={s.label} className={cn('p-5', i > 0 && 'border-l border-border')}>
                <div className="text-xs text-fg-3">{s.label}</div>
                <div className="mt-1 text-xl font-semibold">{s.value}</div>
              </div>
            ))}
          </Panel>
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
            <Upcoming />
            <Schedules rules={rules} onEdit={(rule) => setDialog({ rule })} />
          </div>
        </div>
      )}
      {dialog && <RuleDialog rule={dialog.rule} onClose={() => setDialog(null)} />}
    </Page>
  )
}

function Upcoming() {
  const { today, openTransaction } = useApp()
  const f = useFormat()
  const [horizon, setHorizon] = useState<'30' | '60' | '90'>('60')
  const { data = [] } = useApi('recurring:upcoming', { from: today, to: addDaysIso(today, Number(horizon)), includeOverdue: true })
  const post = useApiMutation('recurring:post', { success: (t) => `${t.description} recorded` })
  const skip = useApiMutation('recurring:skip', { success: 'Occurrence skipped' })

  const groups = useMemo(() => {
    const out: { label: string; items: ScheduledOccurrence[] }[] = []
    const overdue = data.filter((o) => o.overdue)
    if (overdue.length) out.push({ label: 'Overdue', items: overdue })
    for (const o of data.filter((x) => !x.overdue)) {
      const label = monthOf(o.date) === monthOf(today) ? 'This month' : f.month(monthOf(o.date))
      const g = out.find((x) => x.label === label)
      if (g) g.items.push(o)
      else out.push({ label, items: [o] })
    }
    return out
  }, [data, today, f])

  return (
    <Panel className="self-start">
      <SectionHeader
        title="Upcoming"
        description="What will be paid or received"
        className="py-2"
        actions={<Segmented size="sm" value={horizon} onChange={setHorizon} options={[{ value: '30', label: '30d' }, { value: '60', label: '60d' }, { value: '90', label: '90d' }]} />}
      />
      {data.length === 0 ? (
        <p className="border-t border-border px-4 py-6 text-sm text-fg-3">Nothing scheduled in the next {horizon} days.</p>
      ) : (
        groups.map((g) => (
          <div key={g.label}>
            <div className={cn('border-t border-border bg-subtle/70 px-4 py-1 text-2xs font-medium uppercase tracking-wide', g.label === 'Overdue' ? 'text-negative' : 'text-fg-3')}>{g.label}</div>
            <ul>
              {g.items.map((o) => (
                <li key={`${o.ruleId}-${o.index}`} className="group flex h-12 items-center gap-3 border-t border-border px-4">
                  <div className={cn('flex w-9 shrink-0 flex-col items-center rounded-md border py-0.5 leading-none', o.overdue ? 'border-negative/40 text-negative' : 'border-border text-fg-2')}>
                    <span className="text-2xs uppercase">{formatDate(o.date, 'MMM')}</span>
                    <span className="text-md font-semibold tnum">{formatDate(o.date, 'd')}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 truncate text-sm font-medium">
                      {o.description}
                      {o.autoPost && (
                        <Tooltip content="Recorded automatically on its date">
                          <Zap className="size-3 text-fg-4" />
                        </Tooltip>
                      )}
                    </div>
                    <div className="truncate text-xs text-fg-3">
                      {o.type === 'transfer' ? `${o.accountName} → ${o.toAccountName}` : `${o.categoryName} · ${o.accountName}`}
                      {' · '}
                      {f.relative(o.date)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <Tooltip content="Skip this occurrence">
                      <Button size="icon-sm" variant="ghost" aria-label="Skip" onClick={() => skip.mutate({ ruleId: o.ruleId, index: o.index })}>
                        <SkipForward />
                      </Button>
                    </Tooltip>
                    <Tooltip content="Record with different values">
                      <Button size="icon-sm" variant="ghost" aria-label="Record with changes" onClick={() => openTransaction({ mode: 'record', occurrence: o })}>
                        <Pencil />
                      </Button>
                    </Tooltip>
                    <Button size="xs" onClick={() => post.mutate({ ruleId: o.ruleId, index: o.index })}>
                      <Check /> {o.type === 'income' ? 'Received' : 'Paid'}
                    </Button>
                  </div>
                  <Money value={o.type === 'expense' ? -o.amount : o.amount} currency={o.currency} sign={o.type === 'income' ? 'always' : 'auto'} tone={o.type === 'transfer' ? 'muted' : 'flow'} className="w-28 text-right text-sm font-medium" />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      <p className="border-t border-border px-4 py-2 text-xs text-fg-4">Only the earliest pending occurrence of a schedule can be recorded or skipped.</p>
    </Panel>
  )
}

function Schedules({ rules, onEdit }: { rules: RecurringRule[]; onEdit: (r: RecurringRule) => void }) {
  const { confirm, nav } = useApp()
  const f = useFormat()
  const setStatus = useApiMutation('recurring:setStatus', { success: (r) => (r.status === 'active' ? `${r.description} resumed` : r.status === 'paused' ? `${r.description} paused` : `${r.description} cancelled`) })
  const remove = useApiMutation('recurring:delete', { success: 'Schedule deleted' })
  const highlight = nav.params.rule ? Number(nav.params.rule) : null
  const typeIcon = (t: TransactionType) => (t === 'income' ? <ArrowDownLeft className="size-3 text-positive" /> : t === 'expense' ? <ArrowUpRight className="size-3 text-fg-3" /> : <ArrowLeftRight className="size-3 text-fg-3" />)
  return (
    <Panel className="self-start">
      <SectionHeader title="Schedules" className="py-2" />
      <table className="w-full table-fixed">
        <colgroup>
          <col />
          <col className="w-[130px]" />
          <col className="w-[120px]" />
          <col className="w-[110px]" />
          <col className="w-10" />
        </colgroup>
        <thead>
          <tr className="border-y border-border text-xs text-fg-3">
            <th className="h-8 pl-4 text-left font-medium">Name</th>
            <th className="px-3 text-left font-medium">Repeats</th>
            <th className="px-3 text-left font-medium">Next</th>
            <th className="px-3 text-right font-medium">Amount</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rules.map((r) => (
            <tr key={r.id} className={cn('group h-12 border-b border-border last:border-b-0 hover:bg-subtle', r.status !== 'active' && 'text-fg-3', highlight === r.id && 'bg-accent-soft')}>
              <td className="pl-4">
                <button type="button" onClick={() => onEdit(r)} className="flex w-full min-w-0 items-center gap-2.5 pr-3 text-left">
                  {r.type === 'transfer' ? (
                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-muted"><ArrowLeftRight className="size-3.5 text-fg-3" /></span>
                  ) : (
                    <CategoryIcon icon={r.categoryIcon} color={r.categoryColor} />
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="truncate">{r.description}</span>
                      {r.status === 'paused' && <Badge tone="warning">Paused</Badge>}
                      {r.status === 'cancelled' && <Badge>Cancelled</Badge>}
                      {r.autoPost && r.status === 'active' && <Badge tone="outline">Auto</Badge>}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-fg-3">
                      {typeIcon(r.type)}
                      <span className="truncate">{r.type === 'transfer' ? `${r.accountName} → ${r.toAccountName}` : `${r.categoryName} · ${r.accountName}`}</span>
                    </span>
                  </span>
                </button>
              </td>
              <td className="px-3 text-sm">{describeRecurrence(r)}</td>
              <td className="px-3 text-sm tnum">
                {r.status !== 'active' ? '—' : r.nextDate ? f.date(r.nextDate) : 'Ended'}
                {r.lastPostedDate && <div className="text-xs text-fg-4">Last {f.shortDate(r.lastPostedDate)}</div>}
              </td>
              <td className="px-3 text-right">
                <Money value={r.type === 'expense' ? -r.amount : r.amount} currency={r.currency} sign={r.type === 'income' ? 'always' : 'auto'} tone={r.status === 'active' && r.type !== 'transfer' ? 'flow' : 'muted'} className="text-sm font-medium" />
              </td>
              <td className="pr-2 text-right opacity-0 group-hover:opacity-100 has-[[data-state=open]]:opacity-100">
                <DropdownMenu
                  trigger={
                    <Button variant="ghost" size="icon-sm" aria-label="Schedule actions">
                      <Ellipsis />
                    </Button>
                  }
                  items={[
                    { label: 'Edit', icon: <Pencil />, onSelect: () => onEdit(r) },
                    { label: 'Pause', icon: <Pause />, onSelect: () => setStatus.mutate({ id: r.id, status: 'paused' }), hidden: r.status !== 'active' },
                    { label: 'Resume', icon: <Play />, onSelect: () => setStatus.mutate({ id: r.id, status: 'active' }), hidden: r.status === 'active' },
                    {
                      label: 'Cancel schedule',
                      icon: <Ban />,
                      hidden: r.status === 'cancelled',
                      onSelect: async () => {
                        const ok = await confirm({ title: `Cancel “${r.description}”?`, description: 'No further occurrences will be scheduled. Transactions already recorded are kept.', confirmLabel: 'Cancel schedule' })
                        if (ok) setStatus.mutate({ id: r.id, status: 'cancelled' })
                      }
                    },
                    {
                      label: 'Delete',
                      icon: <Trash2 />,
                      destructive: true,
                      separatorBefore: true,
                      onSelect: async () => {
                        const ok = await confirm({
                          title: `Delete “${r.description}”?`,
                          description: `The schedule is removed. ${r.postedCount > 0 ? `The ${r.postedCount} transaction${r.postedCount === 1 ? '' : 's'} already recorded stay in your history.` : ''}`,
                          confirmLabel: 'Delete',
                          destructive: true
                        })
                        if (ok) remove.mutate({ id: r.id })
                      }
                    }
                  ]}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

const ruleSchema = z.object({
  type: z.enum(['expense', 'income', 'transfer']),
  description: z.string().trim().min(1, 'Name the payment').max(140),
  amount: z.string().min(1, 'Enter an amount'),
  accountId: z.string().min(1, 'Choose an account'),
  toAccountId: z.string(),
  toAmount: z.string(),
  categoryId: z.number().nullable(),
  frequency: z.enum(FREQUENCIES),
  interval: z.string(),
  intervalUnit: z.enum(INTERVAL_UNITS),
  startDate: z.string().refine(isIsoDate, 'Enter a valid date'),
  endDate: z.string().refine((v) => v === '' || isIsoDate(v), 'Enter a valid date'),
  autoPost: z.boolean(),
  notes: z.string().max(1000)
})
type RuleValues = z.infer<typeof ruleSchema>

function RuleDialog({ rule, onClose }: { rule?: RecurringRule; onClose: () => void }) {
  const { today, settings } = useApp()
  const f = useFormat()
  const { data: accounts = [] } = useApi('accounts:list')
  const { data: categories = [] } = useApi('categories:list')
  const create = useApiMutation('recurring:create', { success: 'Schedule created', silentError: true })
  const update = useApiMutation('recurring:update', { success: 'Schedule updated', silentError: true })
  const firstAccount = settings?.defaultAccountId ?? accounts.find((a) => !a.archivedAt)?.id
  const { register, control, handleSubmit, watch, setError, setValue, formState } = useForm<RuleValues>({
    resolver: zodResolver(ruleSchema),
    defaultValues: rule
      ? {
          type: rule.type,
          description: rule.description,
          amount: minorToDecimalString(rule.amount, rule.currency),
          accountId: String(rule.accountId),
          toAccountId: rule.toAccountId ? String(rule.toAccountId) : '',
          toAmount: rule.toAmount !== null && rule.toCurrency ? minorToDecimalString(rule.toAmount, rule.toCurrency) : '',
          categoryId: rule.categoryId,
          frequency: rule.frequency,
          interval: String(rule.interval),
          intervalUnit: rule.intervalUnit,
          startDate: rule.startDate,
          endDate: rule.endDate ?? '',
          autoPost: rule.autoPost,
          notes: rule.notes ?? ''
        }
      : {
          type: 'expense',
          description: '',
          amount: '',
          accountId: firstAccount ? String(firstAccount) : '',
          toAccountId: '',
          toAmount: '',
          categoryId: null,
          frequency: 'monthly',
          interval: '1',
          intervalUnit: 'month',
          startDate: today,
          endDate: '',
          autoPost: false,
          notes: ''
        }
  })
  const errors = formState.errors
  const v = watch()
  const account = accounts.find((a) => a.id === Number(v.accountId))
  const toAccount = accounts.find((a) => a.id === Number(v.toAccountId))
  const cross = v.type === 'transfer' && account && toAccount && account.currency !== toAccount.currency

  const preview = useMemo(() => {
    if (!isIsoDate(v.startDate)) return []
    const r = { frequency: v.frequency, interval: Math.max(1, Number(v.interval) || 1), intervalUnit: v.intervalUnit, startDate: v.startDate, endDate: v.endDate && isIsoDate(v.endDate) ? v.endDate : null }
    const from = v.startDate >= today ? 0 : firstIndexOnOrAfter(r, today)
    return nextOccurrences(r, from, 3)
  }, [v.startDate, v.frequency, v.interval, v.intervalUnit, v.endDate, today])

  const submit = handleSubmit(async (values) => {
    if (!account) return setError('accountId', { message: 'Choose an account' })
    const amount = toMinor(values.amount, account.currency)
    if (amount === null || amount <= 0) return setError('amount', { message: 'Enter a positive amount' })
    let toAmount: number | null = null
    if (values.type === 'transfer') {
      if (!toAccount || toAccount.id === account.id) return setError('toAccountId', { message: 'Choose a different account' })
      if (cross) {
        toAmount = toMinor(values.toAmount, toAccount.currency)
        if (toAmount === null || toAmount <= 0) return setError('toAmount', { message: `Enter the amount received in ${toAccount.currency}` })
      }
    } else if (values.categoryId === null) return setError('categoryId', { message: 'Choose a category' })
    const interval = Math.max(1, Math.min(365, Number(values.interval) || 1))
    const data = {
      type: values.type,
      description: values.description,
      amount,
      accountId: account.id,
      toAccountId: values.type === 'transfer' ? toAccount!.id : null,
      toAmount,
      categoryId: values.type === 'transfer' ? null : values.categoryId,
      notes: values.notes || null,
      frequency: values.frequency,
      interval,
      intervalUnit: values.intervalUnit,
      startDate: values.startDate,
      endDate: values.endDate || null,
      autoPost: values.autoPost
    }
    try {
      if (rule) await update.mutateAsync({ id: rule.id, data })
      else await create.mutateAsync(data)
      onClose()
    } catch (e) {
      setError('root', { message: e instanceof Error ? e.message : 'Could not save' })
    }
  })

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={rule ? 'Edit schedule' : 'New recurring payment'}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()} disabled={create.isPending || update.isPending}>
            {rule ? 'Save' : 'Create schedule'}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), void submit())} className="flex flex-col gap-4">
        <Controller
          control={control}
          name="type"
          render={({ field }) => (
            <Segmented
              className="self-start"
              value={field.value}
              onChange={(t) => {
                field.onChange(t)
                setValue('categoryId', null)
              }}
              options={[
                { value: 'expense', label: <><ArrowUpRight />Expense</> },
                { value: 'income', label: <><ArrowDownLeft />Income</> },
                { value: 'transfer', label: <><ArrowLeftRight />Transfer</> }
              ]}
            />
          )}
        />
        <div className="grid grid-cols-[1fr_180px] gap-3">
          <Field label="Name" error={errors.description?.message}>
            <Input data-autofocus placeholder="e.g. Rent, Salary, Netflix" {...register('description')} />
          </Field>
          <Field label="Amount" error={errors.amount?.message}>
            <AdornedInput inputMode="decimal" suffix={account?.currency ?? 'TND'} className="tnum" {...register('amount')} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={v.type === 'transfer' ? 'From account' : 'Account'} error={errors.accountId?.message}>
            <Controller control={control} name="accountId" render={({ field }) => <Select value={field.value} onChange={field.onChange} options={accountOptions(accounts, f.money, rule?.accountId)} />} />
          </Field>
          {v.type === 'transfer' ? (
            <Field label="To account" error={errors.toAccountId?.message}>
              <Controller
                control={control}
                name="toAccountId"
                render={({ field }) => <Select value={field.value} onChange={field.onChange} placeholder="Choose an account" options={accountOptions(accounts, f.money, rule?.toAccountId).filter((o) => o.value !== v.accountId)} />}
              />
            </Field>
          ) : (
            <Field label="Category" error={errors.categoryId?.message}>
              <Controller control={control} name="categoryId" render={({ field }) => <CategoryPicker categories={categories} kind={v.type as 'income' | 'expense'} value={field.value} onChange={field.onChange} />} />
            </Field>
          )}
        </div>
        {cross && toAccount && (
          <Field label={`Amount received in ${toAccount.currency}`} error={errors.toAmount?.message}>
            <AdornedInput inputMode="decimal" suffix={toAccount.currency} className="tnum" {...register('toAmount')} />
          </Field>
        )}
        <div className="grid grid-cols-3 gap-3">
          <Field label="Repeats">
            <Controller control={control} name="frequency" render={({ field }) => <Select value={field.value} onChange={field.onChange} options={FREQUENCIES.map((x) => ({ value: x, label: FREQUENCY_LABELS[x] }))} />} />
          </Field>
          <Field label="Starts on" error={errors.startDate?.message}>
            <Input type="date" {...register('startDate')} />
          </Field>
          <Field label="Ends on" optional error={errors.endDate?.message}>
            <Input type="date" {...register('endDate')} />
          </Field>
        </div>
        {v.frequency === 'custom' && (
          <div className="grid grid-cols-3 items-end gap-3">
            <Field label="Every">
              <Input type="number" min={1} max={365} className="tnum" {...register('interval')} />
            </Field>
            <Controller
              control={control}
              name="intervalUnit"
              render={({ field }) => (
                <Select value={field.value} onChange={(u) => field.onChange(u as IntervalUnit)} options={INTERVAL_UNITS.map((u) => ({ value: u, label: `${u}${Number(v.interval) === 1 ? '' : 's'}` }))} />
              )}
            />
          </div>
        )}
        {preview.length > 0 && (
          <p className="text-xs text-fg-3">
            Next: {preview.map((o) => f.date(o.date)).join(' · ')}
            {rule && ' (changing the schedule restarts from the next date after the last one recorded)'}
          </p>
        )}
        <label className="flex items-start gap-3 rounded-md border border-border p-3">
          <Controller control={control} name="autoPost" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
          <span>
            <span className="block text-sm font-medium">Record automatically</span>
            <span className="block text-xs text-fg-3">
              On its date, the transaction is added to your ledger when MyFinance is open. Leave off for amounts that vary, like electricity bills, so you can confirm each one.
            </span>
          </span>
        </label>
        <Field label="Notes" optional>
          <Textarea rows={2} {...register('notes')} />
        </Field>
        {errors.root && <p className="text-sm text-negative">{errors.root.message}</p>}
      </form>
    </Dialog>
  )
}
