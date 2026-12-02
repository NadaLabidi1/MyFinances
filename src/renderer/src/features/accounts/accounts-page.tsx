import { useState } from 'react'
import { Area, AreaChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis, CartesianGrid } from 'recharts'
import { Archive, ArchiveRestore, ArrowLeftRight, Ellipsis, List, Pencil, Plus, Trash2, Wallet } from 'lucide-react'
import { addDaysIso } from '@shared/dates'
import { ACCOUNT_TYPE_LABELS, ACCOUNT_TYPES, type Account } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { cn } from '@/lib/utils'
import { Page } from '@/components/shell'
import { Button } from '@/components/ui/button'
import { Badge, EmptyState, Panel, SectionHeader, Segmented } from '@/components/ui/misc'
import { DropdownMenu, Tooltip } from '@/components/ui/menu'
import { Money } from '@/components/finance'
import { ChartTooltip, axisProps, useChartColors } from '@/components/charts'
import { AccountDialog } from './account-dialog'
import { NetWorthTab } from './net-worth'
import { TransactionTable } from '../transactions/transaction-table'

export function AccountsPage() {
  const { nav } = useApp()
  const [tab, setTab] = useState<'accounts' | 'networth'>(nav.params.tab === 'networth' ? 'networth' : 'accounts')
  return (
    <Page
      toolbar={
        <Segmented
          size="sm"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'accounts', label: 'Accounts' },
            { value: 'networth', label: 'Net worth' }
          ]}
        />
      }
    >
      {tab === 'accounts' ? <AccountsTab /> : <NetWorthTab />}
    </Page>
  )
}

function AccountsTab() {
  const { nav, openTransaction, navigate, confirm } = useApp()
  const f = useFormat()
  const { data: accounts = [] } = useApi('accounts:list')
  const [dialog, setDialog] = useState<{ open: boolean; account?: Account }>({ open: false })
  const [selectedId, setSelectedId] = useState<number | null>(nav.params.account ? Number(nav.params.account) : null)
  const [showArchived, setShowArchived] = useState(false)
  const archive = useApiMutation('accounts:archive', { success: (a) => (a.archivedAt ? `${a.name} archived` : `${a.name} restored`) })
  const remove = useApiMutation('accounts:delete', { success: 'Account deleted' })

  const active = accounts.filter((a) => !a.archivedAt)
  const archived = accounts.filter((a) => a.archivedAt)
  const selected = accounts.find((a) => a.id === selectedId) ?? active[0] ?? null
  const total = accounts.reduce((s, a) => s + (a.baseBalance ?? 0), 0)
  const missing = accounts.some((a) => a.baseBalance === null)

  const onArchive = async (a: Account) => {
    if (!a.archivedAt && a.balance !== 0) {
      const ok = await confirm({
        title: `Archive ${a.name}?`,
        description: `It still holds ${f.money(a.balance, a.currency)}. Archived accounts stay in your totals and history but are hidden from forms. Active schedules on it will be paused.`,
        confirmLabel: 'Archive'
      })
      if (!ok) return
    }
    archive.mutate({ id: a.id, archived: !a.archivedAt })
  }
  const onDelete = async (a: Account) => {
    const ok = await confirm({ title: `Delete ${a.name}?`, description: 'The account has no transactions. It will be removed permanently.', confirmLabel: 'Delete', destructive: true })
    if (ok) remove.mutate({ id: a.id })
  }

  const menu = (a: Account) => (
    <DropdownMenu
      trigger={
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${a.name}`} onClick={(e) => e.stopPropagation()}>
          <Ellipsis />
        </Button>
      }
      items={[
        { label: 'Edit', icon: <Pencil />, onSelect: () => setDialog({ open: true, account: a }) },
        { label: 'View transactions', icon: <List />, onSelect: () => navigate('transactions', { account: String(a.id) }) },
        { label: 'New transaction', icon: <Plus />, onSelect: () => openTransaction({ mode: 'create', defaults: { accountId: a.id } }), hidden: !!a.archivedAt },
        { label: a.archivedAt ? 'Restore' : 'Archive', icon: a.archivedAt ? <ArchiveRestore /> : <Archive />, onSelect: () => void onArchive(a), separatorBefore: true },
        {
          label: 'Delete',
          icon: <Trash2 />,
          destructive: true,
          disabled: a.transactionCount > 0,
          onSelect: () => void onDelete(a)
        }
      ]}
    />
  )

  const row = (a: Account) => (
    <tr
      key={a.id}
      onClick={() => setSelectedId(a.id)}
      className={cn('group h-12 border-b border-border last:border-b-0 hover:bg-subtle', selected?.id === a.id && 'bg-subtle')}
    >
      <td className="pl-4 pr-3">
        <div className="flex items-center gap-2.5">
          <span className="size-2.5 shrink-0 rounded-full" style={{ background: a.color }} />
          <div className="min-w-0">
            <div className="truncate font-medium">{a.name}</div>
            {a.description && <div className="truncate text-xs text-fg-3">{a.description}</div>}
          </div>
          {a.archivedAt && <Badge>Archived</Badge>}
        </div>
      </td>
      <td className="px-3 text-sm text-fg-2">{ACCOUNT_TYPE_LABELS[a.type]}</td>
      <td className="px-3 text-right">
        <Money value={a.balance} currency={a.currency} className={cn('font-medium', a.balance < 0 && 'text-negative')} />
      </td>
      <td className="px-3 text-right text-sm text-fg-3">
        {a.currency === 'TND' ? '' : a.baseBalance === null ? <Tooltip content="Add an exchange rate in Settings to value this account in TND."><span className="text-warning">No rate</span></Tooltip> : <Money value={a.baseBalance} />}
      </td>
      <td className="w-10 pr-2 text-right opacity-0 group-hover:opacity-100 has-[[data-state=open]]:opacity-100">{menu(a)}</td>
    </tr>
  )

  if (accounts.length === 0) {
    return (
      <Panel className="border-dashed">
        <EmptyState
          icon={<Wallet />}
          title="No accounts yet"
          description="Add your bank accounts, cash, savings and digital wallets. Each one can have its own currency."
          action={<Button variant="primary" size="sm" onClick={() => setDialog({ open: true })}><Plus /> New account</Button>}
        />
        <AccountDialog open={dialog.open} onOpenChange={(o) => setDialog({ open: o })} />
      </Panel>
    )
  }

  return (
    <div className="mx-auto grid max-w-[1400px] grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(360px,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <Panel>
          <SectionHeader
            title="All accounts"
            description={
              <>
                Total <span className="tnum font-medium text-fg-2">{f.money(total)}</span>
                {missing && ' · some balances lack an exchange rate'}
              </>
            }
            className="py-2"
            actions={
              <>
                <Button size="sm" onClick={() => openTransaction({ mode: 'create', defaults: { type: 'transfer' } })}>
                  <ArrowLeftRight /> Transfer
                </Button>
                <Button size="sm" variant="primary" onClick={() => setDialog({ open: true })}>
                  <Plus /> New account
                </Button>
              </>
            }
          />
          <table className="w-full table-fixed">
            <colgroup>
              <col />
              <col className="w-[140px]" />
              <col className="w-[170px]" />
              <col className="w-[140px]" />
              <col className="w-10" />
            </colgroup>
            <thead>
              <tr className="border-y border-border text-xs text-fg-3">
                <th className="h-8 pl-4 text-left font-medium">Account</th>
                <th className="px-3 text-left font-medium">Type</th>
                <th className="px-3 text-right font-medium">Balance</th>
                <th className="px-3 text-right font-medium">In TND</th>
                <th />
              </tr>
            </thead>
            {ACCOUNT_TYPES.filter((t) => active.some((a) => a.type === t)).map((t) => (
              <tbody key={t}>{active.filter((a) => a.type === t).map(row)}</tbody>
            ))}
            {showArchived && <tbody className="opacity-70">{archived.map(row)}</tbody>}
          </table>
          {archived.length > 0 && (
            <div className="border-t border-border px-4 py-2">
              <Button variant="link" size="sm" onClick={() => setShowArchived(!showArchived)}>
                {showArchived ? 'Hide' : 'Show'} {archived.length} archived account{archived.length === 1 ? '' : 's'}
              </Button>
            </div>
          )}
        </Panel>
      </div>
      {selected && <AccountDetail account={selected} onEdit={() => setDialog({ open: true, account: selected })} />}
      <AccountDialog open={dialog.open} onOpenChange={(o) => setDialog({ open: o, account: o ? dialog.account : undefined })} account={dialog.account} />
    </div>
  )
}

function AccountDetail({ account, onEdit }: { account: Account; onEdit: () => void }) {
  const { today, openTransaction, navigate } = useApp()
  const f = useFormat()
  const colors = useChartColors()
  const from = addDaysIso(today, -89) < account.openingDate ? account.openingDate : addDaysIso(today, -89)
  const { data: series } = useApi('analytics:balance', { from, to: today, accountId: account.id, step: 'day' })
  const { data: recent } = useApi('transactions:list', { accountIds: [account.id], limit: 6 })
  const points = series?.points ?? []
  return (
    <Panel className="flex min-w-0 flex-col self-start">
      <div className="flex items-start justify-between gap-3 border-b border-border p-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm text-fg-3">
            <span className="size-2 rounded-full" style={{ background: account.color }} />
            {ACCOUNT_TYPE_LABELS[account.type]} · {account.currency}
          </div>
          <div className="mt-1 truncate text-md font-semibold">{account.name}</div>
          <div className="mt-2 text-2xl font-semibold tracking-[-0.02em]">
            <Money value={account.balance} currency={account.currency} className={account.balance < 0 ? 'text-negative' : ''} />
          </div>
          <div className="mt-0.5 text-xs text-fg-3">
            Opened {f.date(account.openingDate)} with {f.money(account.initialBalance, account.currency)} · {account.transactionCount} transactions
          </div>
        </div>
        <Button size="sm" variant="ghost" onClick={onEdit}>
          <Pencil /> Edit
        </Button>
      </div>
      <div className="h-[160px] px-2 pt-3">
        {points.length > 1 ? (
          <ResponsiveContainer>
            <AreaChart data={points} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="accFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={account.color} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={account.color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke={colors.grid} />
              <XAxis dataKey="date" {...axisProps(colors)} tickFormatter={(d: string) => f.shortDate(d)} minTickGap={36} />
              <YAxis {...axisProps(colors)} width={44} tickFormatter={(v: number) => f.compact(v, account.currency)} domain={['auto', 'auto']} />
              <RTooltip content={<ChartTooltip currency={account.currency} labelFormatter={(d) => f.date(String(d))} />} />
              <Area type="stepAfter" dataKey="balance" name="Balance" stroke={account.color} strokeWidth={1.75} fill="url(#accFill)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <p className="pt-12 text-center text-sm text-fg-3">The balance history appears as you record transactions.</p>
        )}
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-border px-4 py-2">
        <span className="text-sm font-semibold">Latest activity</span>
        <div className="flex gap-1">
          {!account.archivedAt && (
            <Button size="xs" variant="ghost" onClick={() => openTransaction({ mode: 'create', defaults: { accountId: account.id } })}>
              <Plus /> Add
            </Button>
          )}
          <Button size="xs" variant="ghost" onClick={() => navigate('transactions', { account: String(account.id) })}>
            View all
          </Button>
        </div>
      </div>
      {recent && recent.items.length > 0 ? <TransactionTable items={recent.items} compact narrow /> : <p className="px-4 pb-5 text-sm text-fg-3">No transactions yet.</p>}
    </Panel>
  )
}
