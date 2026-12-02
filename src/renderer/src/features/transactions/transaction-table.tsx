import { useState } from 'react'
import { ArrowDown, ArrowLeftRight, ArrowUp, Copy, MessageSquareText, Pencil, Repeat, Trash2 } from 'lucide-react'
import type { Transaction } from '@shared/types'
import { formatRate } from '@shared/money'
import { useApp, useFormat } from '@/lib/app-state'
import { useApiMutation } from '@/lib/query'
import { cn } from '@/lib/utils'
import { CategoryIcon, Money } from '@/components/finance'
import { ContextMenu, Tooltip } from '@/components/ui/menu'
import { Checkbox } from '@/components/ui/misc'
import { Sheet } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

export type SortKey = 'date' | 'amount' | 'description' | 'category' | 'account'

export function useTransactionActions() {
  const { openTransaction, confirm } = useApp()
  const duplicate = useApiMutation('transactions:duplicate', { success: 'Transaction duplicated to today' })
  const remove = useApiMutation('transactions:delete', { success: (n) => (n === 1 ? 'Transaction deleted' : `${n} transactions deleted`) })
  return {
    edit: (t: Transaction) => openTransaction({ mode: 'edit', transaction: t }),
    duplicate: (t: Transaction) => duplicate.mutate({ id: t.id }),
    remove: async (items: Transaction[]) => {
      const one = items.length === 1
      const ok = await confirm({
        title: one ? 'Delete this transaction?' : `Delete ${items.length} transactions?`,
        description: one
          ? `“${items[0].description}” will be removed and account balances recalculated. This cannot be undone.`
          : 'They will be removed and account balances recalculated. This cannot be undone.',
        confirmLabel: 'Delete',
        destructive: true
      })
      if (ok) await remove.mutateAsync({ ids: items.map((t) => t.id) })
      return ok
    }
  }
}

export function TransactionTable({
  items,
  compact,
  narrow,
  selected,
  onSelectedChange,
  sort,
  onSort
}: {
  items: Transaction[]
  compact?: boolean
  /** For side panels: no category column (it moves under the description) and short dates. */
  narrow?: boolean
  selected?: Set<number>
  onSelectedChange?: (s: Set<number>) => void
  sort?: { key: SortKey; direction: 'asc' | 'desc' }
  onSort?: (key: SortKey) => void
}) {
  const f = useFormat()
  const actions = useTransactionActions()
  const [detail, setDetail] = useState<Transaction | null>(null)
  const selectable = !!selected && !!onSelectedChange
  const allSelected = selectable && items.length > 0 && items.every((t) => selected!.has(t.id))
  const someSelected = selectable && items.some((t) => selected!.has(t.id))

  const header = (key: SortKey, label: string, className?: string) => (
    <th className={cn('h-8 overflow-hidden px-3 text-left text-xs font-medium whitespace-nowrap text-ellipsis text-fg-3', className)}>
      {onSort ? (
        <button type="button" onClick={() => onSort(key)} className={cn('inline-flex items-center gap-1 hover:text-fg', sort?.key === key && 'text-fg')}>
          {label}
          {sort?.key === key && (sort.direction === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
        </button>
      ) : (
        label
      )}
    </th>
  )

  /** Category cell, or "From → To" for transfers. In narrow mode it is shown under the description. */
  const category = (t: Transaction) =>
    t.type === 'transfer' ? (
      <span className={cn('flex min-w-0 items-center gap-2 text-fg-2', narrow ? 'text-xs' : 'text-sm')}>
        <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-fg-3">
          <ArrowLeftRight className="size-3" />
        </span>
        <span className="truncate">{compact || narrow ? `${t.accountName} → ${t.toAccountName}` : `To ${t.toAccountName}`}</span>
      </span>
    ) : (
      <span className={cn('flex min-w-0 items-center gap-2 text-fg-2', narrow ? 'text-xs' : 'text-sm')}>
        <CategoryIcon icon={t.categoryIcon} color={t.categoryColor} size="sm" />
        <span className="truncate">
          {t.parentCategoryName && <span className="text-fg-3">{t.parentCategoryName} › </span>}
          {t.categoryName}
        </span>
      </span>
    )

  return (
    <>
      <table className="w-full table-fixed border-collapse">
        <colgroup>
          {selectable && <col className="w-10" />}
          <col className={narrow ? 'w-[76px]' : 'w-[108px]'} />
          <col />
          {!narrow && <col className={compact ? 'w-[26%]' : 'w-[22%]'} />}
          {!compact && !narrow && <col className="w-[16%]" />}
          <col className={narrow ? 'w-[132px]' : 'w-[150px]'} />
        </colgroup>
        <thead className="sticky top-0 z-[1] bg-surface">
          <tr className="border-y border-border">
            {selectable && (
              <th className="h-8 pl-4">
                <Checkbox
                  aria-label="Select all"
                  checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                  onCheckedChange={(v) => onSelectedChange!(v ? new Set(items.map((t) => t.id)) : new Set())}
                />
              </th>
            )}
            {header('date', 'Date', selectable ? 'pl-2' : 'pl-4')}
            {header('description', 'Description')}
            {!narrow && header('category', 'Category')}
            {!compact && !narrow && header('account', 'Account')}
            {header('amount', 'Amount', 'pr-4 text-right [&>button]:flex-row-reverse')}
          </tr>
        </thead>
        <tbody>
          {items.map((t) => {
            const isSelected = selected?.has(t.id) ?? false
            const signed = t.type === 'expense' ? -t.amount : t.amount
            return (
              <ContextMenu
                key={t.id}
                items={[
                  { label: 'View details', onSelect: () => setDetail(t) },
                  { label: 'Edit', icon: <Pencil />, onSelect: () => actions.edit(t) },
                  { label: 'Duplicate', icon: <Copy />, onSelect: () => actions.duplicate(t) },
                  { label: 'Delete', icon: <Trash2 />, destructive: true, separatorBefore: true, onSelect: () => void actions.remove([t]) }
                ]}
              >
                <tr
                  onClick={() => setDetail(t)}
                  onDoubleClick={() => actions.edit(t)}
                  className={cn('group border-b border-border text-base transition-colors last:border-b-0 hover:bg-subtle', narrow ? 'h-12' : 'h-10', isSelected && 'bg-accent-soft hover:bg-accent-soft')}
                >
                  {selectable && (
                    <td className="pl-4">
                      <Checkbox
                        aria-label={`Select ${t.description}`}
                        checked={isSelected}
                        onCheckedChange={(v) => {
                          const next = new Set(selected)
                          if (v) next.add(t.id)
                          else next.delete(t.id)
                          onSelectedChange!(next)
                        }}
                      />
                    </td>
                  )}
                  <td className={cn('truncate pr-3 text-sm text-fg-3 tnum', selectable ? 'pl-2' : 'pl-4')}>{narrow ? f.shortDate(t.date) : f.date(t.date)}</td>
                  <td className={cn('px-3', narrow && 'py-1.5')}>
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-fg">{t.description}</span>
                      {t.recurringId && (
                        <Tooltip content="From a recurring schedule">
                          <Repeat className="size-3 shrink-0 text-fg-4" />
                        </Tooltip>
                      )}
                      {t.notes && (
                        <Tooltip content={t.notes}>
                          <MessageSquareText className="size-3 shrink-0 text-fg-4" />
                        </Tooltip>
                      )}
                      {!compact &&
                        t.tags.slice(0, 2).map((tag) => (
                          <span key={tag} className="shrink-0 rounded-xs border border-border px-1 text-2xs text-fg-3">
                            {tag}
                          </span>
                        ))}
                    </div>
                    {narrow && <div className="mt-0.5 min-w-0">{category(t)}</div>}
                  </td>
                  {!narrow && <td className="px-3">{category(t)}</td>}
                  {!compact && !narrow && <td className="truncate px-3 text-sm text-fg-2">{t.accountName}</td>}
                  <td className="pr-4 text-right">
                    {t.type === 'transfer' ? (
                      <Money value={t.amount} currency={t.currency} tone="muted" className="text-base" />
                    ) : (
                      <Money value={signed} currency={t.currency} sign={t.type === 'income' ? 'always' : 'auto'} tone="flow" className="text-base font-medium" />
                    )}
                  </td>
                </tr>
              </ContextMenu>
            )
          })}
        </tbody>
      </table>
      <TransactionDetail transaction={detail} onClose={() => setDetail(null)} />
    </>
  )
}

export function TransactionDetail({ transaction: t, onClose }: { transaction: Transaction | null; onClose: () => void }) {
  const f = useFormat()
  const actions = useTransactionActions()
  const row = (label: string, value: React.ReactNode) => (
    <div className="grid grid-cols-[120px_1fr] gap-3 border-b border-border py-2.5 text-sm last:border-b-0">
      <dt className="text-fg-3">{label}</dt>
      <dd className="min-w-0 break-words text-fg selectable">{value}</dd>
    </div>
  )
  return (
    <Sheet
      open={!!t}
      onOpenChange={(o) => !o && onClose()}
      title={t?.description ?? ''}
      actions={
        t && (
          <>
            <Button size="sm" onClick={() => (onClose(), actions.edit(t))}>
              <Pencil /> Edit
            </Button>
            <Tooltip content="Duplicate to today">
              <Button variant="ghost" size="icon" aria-label="Duplicate" onClick={() => (actions.duplicate(t), onClose())}>
                <Copy />
              </Button>
            </Tooltip>
            <Tooltip content="Delete">
              <Button variant="ghost" size="icon" aria-label="Delete" onClick={async () => (await actions.remove([t])) && onClose()}>
                <Trash2 />
              </Button>
            </Tooltip>
          </>
        )
      }
    >
      {t && (
        <div className="px-4 py-4">
          <div className="mb-4">
            <div className="text-xs capitalize text-fg-3">{t.type}</div>
            <div className="mt-1 text-2xl font-semibold tracking-[-0.02em]">
              <Money value={t.type === 'expense' ? -t.amount : t.amount} currency={t.currency} sign={t.type === 'income' ? 'always' : 'auto'} tone={t.type === 'transfer' ? 'none' : 'flow'} />
            </div>
            {t.baseAmount !== null && t.currency !== 'TND' && (
              <div className="text-sm text-fg-3">
                Recorded as {f.money(t.baseAmount, 'TND')} at {t.exchangeRate ? formatRate(t.exchangeRate) : '—'} TND/{t.currency}
              </div>
            )}
          </div>
          <dl>
            {row('Date', f.date(t.date))}
            {t.type === 'transfer' ? (
              <>
                {row('From', t.accountName)}
                {row('To', t.toAccountName)}
                {t.toAmount !== null && t.toCurrency && t.toCurrency !== t.currency && row('Received', f.money(t.toAmount, t.toCurrency))}
              </>
            ) : (
              <>
                {row('Category', t.parentCategoryName ? `${t.parentCategoryName} › ${t.categoryName}` : t.categoryName)}
                {row('Account', t.accountName)}
              </>
            )}
            {row('Tags', t.tags.length ? t.tags.join(', ') : <span className="text-fg-4">None</span>)}
            {row('Notes', t.notes ?? <span className="text-fg-4">None</span>)}
            {t.recurringId !== null && row('Source', 'Recorded from a recurring schedule')}
            {row('Created', new Date(t.createdAt).toLocaleString())}
            {t.updatedAt !== t.createdAt && row('Last edited', new Date(t.updatedAt).toLocaleString())}
            {row('Reference', <span className="tnum text-fg-3">#{t.id}</span>)}
          </dl>
        </div>
      )}
    </Sheet>
  )
}
