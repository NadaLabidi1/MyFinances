import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, ChevronLeft, ChevronRight, ListFilter, Plus, Search, SlidersHorizontal, Trash2, X } from 'lucide-react'
import { monthEnd, monthStart } from '@shared/dates'
import { toMinor } from '@shared/money'
import type { TransactionType } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi } from '@/lib/query'
import { cn, pluralize } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Input, Field } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { EmptyState, Panel, Segmented, Skeleton } from '@/components/ui/misc'
import { Popover } from '@/components/ui/menu'
import { Money } from '@/components/finance'
import { TransactionTable, useTransactionActions, type SortKey } from './transaction-table'

const PAGE_SIZE = 100
type Scope = 'month' | 'all' | 'custom'

export function TransactionsPage() {
  const { month, nav, openTransaction } = useApp()
  const f = useFormat()
  const { data: accounts = [] } = useApi('accounts:list')
  const { data: categories = [] } = useApi('categories:list')
  const { data: tags = [] } = useApi('tags:list')
  const actions = useTransactionActions()

  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [type, setType] = useState<'all' | TransactionType>('all')
  const [accountId, setAccountId] = useState<string>(nav.params.account ?? 'all')
  const [categoryId, setCategoryId] = useState<string>(nav.params.category ?? 'all')
  const [scope, setScope] = useState<Scope>(nav.params.category || nav.params.account ? 'all' : 'month')
  const [custom, setCustom] = useState({ from: monthStart(month), to: monthEnd(month) })
  const [minAmount, setMinAmount] = useState('')
  const [maxAmount, setMaxAmount] = useState('')
  const [tag, setTag] = useState('all')
  const [sort, setSort] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({ key: 'date', direction: 'desc' })
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Set<number>>(new Set())

  // Deep links from other pages (e.g. a category in the spending chart).
  useEffect(() => {
    if (nav.params.category) setCategoryId(nav.params.category)
    if (nav.params.account) setAccountId(nav.params.account)
    if (nav.params.category || nav.params.account) setScope('all')
  }, [nav.params])

  useEffect(() => {
    const id = setTimeout(() => setDebounced(search.trim()), 180)
    return () => clearTimeout(id)
  }, [search])

  const range = scope === 'month' ? { from: monthStart(month), to: monthEnd(month) } : scope === 'custom' ? custom : {}
  const min = minAmount ? toMinor(minAmount, 'TND') : null
  const max = maxAmount ? toMinor(maxAmount, 'TND') : null
  const filter = {
    search: debounced || undefined,
    types: type === 'all' ? undefined : [type],
    accountIds: accountId === 'all' ? undefined : [Number(accountId)],
    categoryIds: categoryId === 'all' ? undefined : [Number(categoryId)],
    tag: tag === 'all' ? undefined : tag,
    minAmount: min ?? undefined,
    maxAmount: max ?? undefined,
    ...range,
    sort: sort.key,
    direction: sort.direction,
    limit: PAGE_SIZE,
    offset: page * PAGE_SIZE
  }
  const filterKey = JSON.stringify({ ...filter, offset: 0 })
  useEffect(() => {
    setPage(0)
    setSelected(new Set())
  }, [filterKey])

  const { data, isLoading } = useApi('transactions:list', filter, { keepPrevious: true })

  const categoryOptions = useMemo(() => {
    const opts: { value: string; label: React.ReactNode; group?: string }[] = [{ value: 'all', label: 'All categories' }]
    for (const kind of ['expense', 'income'] as const) {
      for (const p of categories.filter((c) => c.kind === kind && c.parentId === null)) {
        opts.push({ value: String(p.id), label: p.name, group: kind === 'expense' ? 'Expenses' : 'Income' })
        for (const c of categories.filter((x) => x.parentId === p.id))
          opts.push({ value: String(c.id), label: <span className="pl-3 text-fg-2">{c.name}</span>, group: kind === 'expense' ? 'Expenses' : 'Income' })
      }
    }
    return opts
  }, [categories])

  const activeExtra = [minAmount, maxAmount].filter(Boolean).length + (tag !== 'all' ? 1 : 0)
  const anyFilter = debounced || type !== 'all' || accountId !== 'all' || categoryId !== 'all' || activeExtra > 0
  const clear = () => {
    setSearch('')
    setType('all')
    setAccountId('all')
    setCategoryId('all')
    setMinAmount('')
    setMaxAmount('')
    setTag('all')
  }
  const onSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, direction: s.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: key === 'date' || key === 'amount' ? 'desc' : 'asc' }))

  const total = data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const selectedItems = data?.items.filter((t) => selected.has(t.id)) ?? []

  return (
    <Page
      toolbar={
        <>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-4" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search description, notes, tags…" className="h-7 pl-8 text-sm" />
          </div>
          <Segmented
            size="sm"
            value={type}
            onChange={setType}
            options={[
              { value: 'all', label: 'All' },
              { value: 'expense', label: 'Expenses' },
              { value: 'income', label: 'Income' },
              { value: 'transfer', label: 'Transfers' }
            ]}
          />
          <div className="w-44">
            <Select
              size="sm"
              value={accountId}
              onChange={setAccountId}
              options={[{ value: 'all', label: 'All accounts' }, ...accounts.map((a) => ({ value: String(a.id), label: a.name + (a.archivedAt ? ' (archived)' : '') }))]}
            />
          </div>
          <div className="w-48">
            <Select size="sm" value={categoryId} onChange={setCategoryId} options={categoryOptions} />
          </div>
          <Popover
            align="start"
            className="w-72 p-3"
            trigger={
              <Button size="sm" variant={activeExtra ? 'subtle' : 'secondary'}>
                <SlidersHorizontal /> More{activeExtra ? ` · ${activeExtra}` : ''}
              </Button>
            }
          >
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Min (TND)">
                  <Input value={minAmount} onChange={(e) => setMinAmount(e.target.value)} inputMode="decimal" className="h-7 tnum" />
                </Field>
                <Field label="Max (TND)">
                  <Input value={maxAmount} onChange={(e) => setMaxAmount(e.target.value)} inputMode="decimal" className="h-7 tnum" />
                </Field>
              </div>
              <Field label="Tag">
                <Select size="sm" value={tag} onChange={setTag} options={[{ value: 'all', label: 'Any tag' }, ...tags.map((t) => ({ value: t.name, label: t.name, hint: String(t.count) }))]} />
              </Field>
              <p className="text-xs text-fg-3">Amount filters compare the TND value of each transaction.</p>
            </div>
          </Popover>
          {anyFilter && (
            <Button size="sm" variant="ghost" onClick={clear}>
              <X /> Clear
            </Button>
          )}
          <div className="flex-1" />
          <Segmented
            size="sm"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'month', label: f.month(month, 'MMM yyyy') },
              { value: 'all', label: 'All time' },
              { value: 'custom', label: 'Range' }
            ]}
          />
          {scope === 'custom' && (
            <div className="flex items-center gap-1">
              <Input type="date" value={custom.from} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} className="h-7 w-[130px] text-sm" />
              <span className="text-fg-4">–</span>
              <Input type="date" value={custom.to} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} className="h-7 w-[130px] text-sm" />
            </div>
          )}
        </>
      }
    >
      <Panel className="overflow-hidden">
        <div className="flex h-11 shrink-0 items-center gap-4 border-b border-border px-4 text-sm">
          {selected.size > 0 ? (
            <>
              <span className="font-medium">{pluralize(selected.size, 'transaction')} selected</span>
              <Button size="xs" variant="danger-ghost" onClick={async () => (await actions.remove(selectedItems)) && setSelected(new Set())}>
                <Trash2 /> Delete
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setSelected(new Set())}>
                Deselect
              </Button>
            </>
          ) : (
            <>
              <span className="text-fg-3">{pluralize(total, 'transaction')}</span>
              {data && (data.income > 0 || data.expense > 0) && (
                <>
                  <span className="text-fg-3">
                    In <Money value={data.income} tone="flow" className="font-medium" />
                  </span>
                  <span className="text-fg-3">
                    Out <Money value={data.expense} className="font-medium text-fg" />
                  </span>
                  <span className="text-fg-3">
                    Net <Money value={data.income - data.expense} sign="always" tone="signed" className="font-medium" />
                  </span>
                </>
              )}
            </>
          )}
          <div className="flex-1" />
          {pages > 1 && (
            <div className="flex items-center gap-1 text-xs text-fg-3">
              <span className="tnum">
                {page * PAGE_SIZE + 1}–{Math.min(total, (page + 1) * PAGE_SIZE)} of {total}
              </span>
              <Button size="icon-sm" variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">
                <ChevronLeft />
              </Button>
              <Button size="icon-sm" variant="ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)} aria-label="Next page">
                <ChevronRight />
              </Button>
            </div>
          )}
        </div>
        <div>
          {isLoading ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-7" />
              ))}
            </div>
          ) : data && data.items.length > 0 ? (
            <TransactionTable items={data.items} selected={selected} onSelectedChange={setSelected} sort={sort} onSort={onSort} />
          ) : (
            <div>
              {anyFilter ? (
                <EmptyState icon={<ListFilter />} title="No transactions match these filters" action={<Button size="sm" onClick={clear}>Clear filters</Button>} />
              ) : (
                <EmptyState
                  icon={<ArrowLeftRight />}
                  title={scope === 'month' ? `No transactions in ${f.month(month)}` : 'No transactions yet'}
                  description="Record income, expenses and transfers between your accounts."
                  action={
                    <Button variant="primary" size="sm" onClick={() => openTransaction({ mode: 'create' })}>
                      <Plus /> New transaction
                    </Button>
                  }
                />
              )}
            </div>
          )}
        </div>
      </Panel>
    </Page>
  )
}
