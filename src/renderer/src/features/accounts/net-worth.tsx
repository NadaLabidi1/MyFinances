import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts'
import { Archive, ArchiveRestore, Ellipsis, History, Landmark, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { CURRENCIES, toMinor, type Currency } from '@shared/money'
import { isIsoDate, monthOf } from '@shared/dates'
import { ASSET_CATEGORIES, LIABILITY_CATEGORIES, NET_WORTH_CATEGORY_LABELS, type NetWorthCategory, type NetWorthItem, type NetWorthKind } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { AdornedInput, Field, Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Badge, EmptyState, Panel, SectionHeader, Segmented } from '@/components/ui/misc'
import { DropdownMenu } from '@/components/ui/menu'
import { Money } from '@/components/finance'
import { ChartTooltip, Legend, axisProps, useChartColors } from '@/components/charts'

export function NetWorthTab() {
  const { today } = useApp()
  const f = useFormat()
  const colors = useChartColors()
  const [range, setRange] = useState<'12' | '24' | '60'>('12')
  const { data: summary } = useApi('networth:summary')
  const { data: history = [] } = useApi('networth:history', { to: monthOf(today), count: Number(range) }, { keepPrevious: true })
  const { data: items = [] } = useApi('networth:items')
  const [dialog, setDialog] = useState<{ kind: NetWorthKind; item?: NetWorthItem } | null>(null)
  const [valuing, setValuing] = useState<NetWorthItem | null>(null)
  const [historyOf, setHistoryOf] = useState<NetWorthItem | null>(null)
  if (!summary) return null

  return (
    <div className="mx-auto flex max-w-[1400px] flex-col gap-4">
      <Panel className="grid grid-cols-1 overflow-hidden lg:grid-cols-[minmax(280px,0.8fr)_2fr]">
        <div className="border-b border-border p-5 lg:border-b-0 lg:border-r">
          <div className="text-xs text-fg-3">Net worth today</div>
          <div className="mt-1.5 text-2xl font-semibold tracking-[-0.02em]">
            <Money value={summary.netWorth} className={summary.netWorth < 0 ? 'text-negative' : ''} />
          </div>
          <dl className="mt-5 space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-fg-3">Accounts</dt>
              <dd><Money value={summary.accounts} /></dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-fg-3">Other assets</dt>
              <dd><Money value={summary.assets} /></dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-fg-3">Liabilities</dt>
              <dd><Money value={-summary.liabilities} /></dd>
            </div>
            <div className="flex justify-between border-t border-border pt-2 font-medium">
              <dt>Net worth</dt>
              <dd><Money value={summary.netWorth} /></dd>
            </div>
          </dl>
          {summary.missingRates.length > 0 && <p className="mt-3 text-xs text-warning">Balances in {summary.missingRates.join(', ')} are excluded: no exchange rate configured.</p>}
        </div>
        <div>
          <SectionHeader
            title="Evolution"
            description="Month-end values; the current month is valued today"
            className="pt-2"
            actions={
              <>
                <Legend items={[{ label: 'Net worth', color: colors.accent }, { label: 'Liabilities', color: colors.negative }]} />
                <Segmented size="sm" className="ml-3" value={range} onChange={setRange} options={[{ value: '12', label: '1Y' }, { value: '24', label: '2Y' }, { value: '60', label: '5Y' }]} />
              </>
            }
          />
          <div className="h-[220px] px-2 pb-3">
            <ResponsiveContainer>
              <LineChart data={history} margin={{ top: 8, right: 12, left: 4, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={colors.grid} />
                <XAxis dataKey="month" {...axisProps(colors)} tickFormatter={(m: string) => f.month(m, 'MMM yy')} minTickGap={24} />
                <YAxis {...axisProps(colors)} width={48} tickFormatter={(v: number) => f.compact(v)} />
                <RTooltip content={<ChartTooltip labelFormatter={(m) => f.month(String(m))} />} />
                <Line type="monotone" dataKey="netWorth" name="Net worth" stroke={colors.accent} strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="liabilities" name="Liabilities" stroke={colors.negative} strokeWidth={1.25} strokeDasharray="4 3" dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {(['asset', 'liability'] as const).map((kind) => {
          const list = items.filter((i) => i.kind === kind)
          const total = list.filter((i) => !i.archivedAt).reduce((s, i) => s + (i.baseValue ?? 0), 0)
          return (
            <Panel key={kind}>
              <SectionHeader
                title={kind === 'asset' ? 'Assets outside your accounts' : 'Liabilities'}
                description={kind === 'asset' ? 'Investments, property, vehicles…' : 'Loans, mortgages, card debt…'}
                className="py-2"
                actions={
                  <Button size="sm" onClick={() => setDialog({ kind })}>
                    <Plus /> Add {kind}
                  </Button>
                }
              />
              {list.length === 0 ? (
                <p className="border-t border-border px-4 py-6 text-sm text-fg-3">
                  {kind === 'asset' ? 'Track things you own that are not bank or cash accounts.' : 'Track what you owe to see your true net worth.'}
                </p>
              ) : (
                <table className="w-full">
                  <tbody>
                    {list.map((i) => (
                      <tr key={i.id} className="group h-11 border-t border-border">
                        <td className="pl-4">
                          <div className="flex items-center gap-2">
                            <span className="font-medium">{i.name}</span>
                            {i.archivedAt && <Badge>Archived</Badge>}
                          </div>
                          <div className="text-xs text-fg-3">
                            {NET_WORTH_CATEGORY_LABELS[i.category]}
                            {i.valueDate && ` · updated ${f.date(i.valueDate)}`}
                          </div>
                        </td>
                        <td className="px-3 text-right">
                          <Money value={i.value} currency={i.currency} className="font-medium" />
                          {i.currency !== 'TND' && <div className="text-xs text-fg-3">{i.baseValue === null ? 'No rate' : f.money(i.baseValue)}</div>}
                        </td>
                        <td className="w-24 pr-2 text-right">
                          <span className="inline-flex opacity-0 group-hover:opacity-100 has-[[data-state=open]]:opacity-100">
                            <Button size="xs" variant="ghost" onClick={() => setValuing(i)}>
                              <RefreshCw /> Update
                            </Button>
                            <ItemMenu item={i} onEdit={() => setDialog({ kind, item: i })} onHistory={() => setHistoryOf(i)} />
                          </span>
                        </td>
                      </tr>
                    ))}
                    <tr className="h-10 border-t border-border bg-subtle/60 text-sm">
                      <td className="pl-4 font-medium">Total</td>
                      <td className="px-3 text-right font-medium">
                        <Money value={total} />
                      </td>
                      <td />
                    </tr>
                  </tbody>
                </table>
              )}
            </Panel>
          )
        })}
      </div>

      {dialog && <ItemDialog kind={dialog.kind} item={dialog.item} onClose={() => setDialog(null)} />}
      {valuing && <ValuationDialog item={valuing} onClose={() => setValuing(null)} />}
      {historyOf && <HistoryDialog item={historyOf} onClose={() => setHistoryOf(null)} />}
    </div>
  )
}

function ItemMenu({ item, onEdit, onHistory }: { item: NetWorthItem; onEdit: () => void; onHistory: () => void }) {
  const { confirm } = useApp()
  const archive = useApiMutation('networth:archiveItem')
  const remove = useApiMutation('networth:deleteItem', { success: 'Item deleted' })
  return (
    <DropdownMenu
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label="More">
          <Ellipsis />
        </Button>
      }
      items={[
        { label: 'Edit', icon: <Pencil />, onSelect: onEdit },
        { label: 'Value history', icon: <History />, onSelect: onHistory },
        {
          label: item.archivedAt ? 'Restore' : 'Archive (sold / repaid)',
          icon: item.archivedAt ? <ArchiveRestore /> : <Archive />,
          onSelect: () => archive.mutate({ id: item.id, archived: !item.archivedAt }),
          separatorBefore: true
        },
        {
          label: 'Delete',
          icon: <Trash2 />,
          destructive: true,
          onSelect: async () => {
            const ok = await confirm({ title: `Delete ${item.name}?`, description: 'The item and its value history will be removed, including from past net worth figures.', confirmLabel: 'Delete', destructive: true })
            if (ok) remove.mutate({ id: item.id })
          }
        }
      ]}
    />
  )
}

const itemSchema = z.object({
  name: z.string().trim().min(1, 'Required').max(60),
  category: z.string(),
  currency: z.enum(CURRENCIES),
  value: z.string(),
  valueDate: z.string().refine(isIsoDate, 'Enter a valid date'),
  notes: z.string().max(500)
})

function ItemDialog({ kind, item, onClose }: { kind: NetWorthKind; item?: NetWorthItem; onClose: () => void }) {
  const { today } = useApp()
  const create = useApiMutation('networth:createItem', { success: 'Saved' })
  const update = useApiMutation('networth:updateItem', { success: 'Saved' })
  const categories = kind === 'asset' ? ASSET_CATEGORIES : LIABILITY_CATEGORIES
  const { register, control, handleSubmit, watch, setError, formState } = useForm<z.infer<typeof itemSchema>>({
    resolver: zodResolver(itemSchema),
    defaultValues: { name: item?.name ?? '', category: item?.category ?? categories[0], currency: item?.currency ?? 'TND', value: '', valueDate: today, notes: item?.notes ?? '' }
  })
  const currency = watch('currency') as Currency
  const submit = handleSubmit(async (v) => {
    if (item) {
      await update.mutateAsync({ id: item.id, name: v.name, category: v.category as NetWorthCategory, notes: v.notes || null })
      return onClose()
    }
    const value = toMinor(v.value || '0', v.currency)
    if (value === null || value < 0) return setError('value', { message: 'Enter a valid amount' })
    await create.mutateAsync({ kind, category: v.category as NetWorthCategory, name: v.name, currency: v.currency, notes: v.notes || null, value, valueDate: v.valueDate })
    onClose()
  })
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={item ? `Edit ${item.name}` : kind === 'asset' ? 'Add an asset' : 'Add a liability'}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()}>
            {item ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), void submit())} className="flex flex-col gap-4">
        <Field label="Name" error={formState.errors.name?.message}>
          <Input data-autofocus placeholder={kind === 'asset' ? 'e.g. Car, Stock portfolio' : 'e.g. Car loan'} {...register('name')} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <Controller control={control} name="category" render={({ field }) => <Select value={field.value} onChange={field.onChange} options={categories.map((c) => ({ value: c, label: NET_WORTH_CATEGORY_LABELS[c] }))} />} />
          </Field>
          <Field label="Currency">
            <Controller control={control} name="currency" render={({ field }) => <Select value={field.value} onChange={field.onChange} disabled={!!item} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />} />
          </Field>
        </div>
        {!item && (
          <div className="grid grid-cols-2 gap-3">
            <Field label={kind === 'asset' ? 'Current value' : 'Amount owed'} error={formState.errors.value?.message}>
              <AdornedInput inputMode="decimal" suffix={currency} className="tnum" {...register('value')} />
            </Field>
            <Field label="As of" error={formState.errors.valueDate?.message}>
              <Input type="date" {...register('valueDate')} />
            </Field>
          </div>
        )}
        <Field label="Notes" optional>
          <Textarea rows={2} {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}

function ValuationDialog({ item, onClose }: { item: NetWorthItem; onClose: () => void }) {
  const { today } = useApp()
  const save = useApiMutation('networth:saveValuation', { success: `${item.name} updated` })
  const [value, setValue] = useState('')
  const [date, setDate] = useState(today)
  const [error, setError] = useState<string | null>(null)
  const submit = async () => {
    const minor = toMinor(value, item.currency)
    if (minor === null || minor < 0) return setError('Enter a valid amount')
    await save.mutateAsync({ itemId: item.id, date, value: minor })
    onClose()
  }
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Update ${item.name}`}
      description="Record the value on a date. Earlier values are kept for the net worth history."
      width={420}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={() => void submit()}>
            Save value
          </Button>
        </>
      }
    >
      <form onSubmit={(e) => (e.preventDefault(), void submit())} className="grid grid-cols-2 gap-3">
        <Field label={item.kind === 'asset' ? 'Value' : 'Amount owed'} error={error ?? undefined}>
          <AdornedInput data-autofocus inputMode="decimal" suffix={item.currency} className="tnum" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field label="Date">
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
      </form>
    </Dialog>
  )
}

function HistoryDialog({ item, onClose }: { item: NetWorthItem; onClose: () => void }) {
  const f = useFormat()
  const { data = [] } = useApi('networth:valuations', { id: item.id })
  const remove = useApiMutation('networth:deleteValuation', { success: 'Value removed' })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={`${item.name} · value history`} width={440}>
      {data.length === 0 ? (
        <EmptyState icon={<Landmark />} title="No values recorded" />
      ) : (
        <ul className="divide-y divide-border">
          {data.map((v) => (
            <li key={v.id} className="group flex h-10 items-center justify-between text-sm">
              <span className="text-fg-2">{f.date(v.date)}</span>
              <span className="flex items-center gap-2">
                <Money value={v.value} currency={item.currency} className="font-medium" />
                <Button size="icon-sm" variant="ghost" className="opacity-0 group-hover:opacity-100" aria-label="Remove value" disabled={data.length <= 1} onClick={() => remove.mutate({ id: v.id })}>
                  <Trash2 />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  )
}
