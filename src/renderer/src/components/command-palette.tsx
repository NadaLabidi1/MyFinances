import { useEffect, useState } from 'react'
import { Command } from 'cmdk'
import { Dialog as D } from 'radix-ui'
import { ArrowLeftRight, CalendarClock, Folder, PiggyBank, Plus, Search, Wallet, DatabaseBackup, Moon, Sun } from 'lucide-react'
import type { SearchResult } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { call } from '@/lib/api'
import { useApi, useApiMutation } from '@/lib/query'
import { NAV } from './shell'
import { Money } from './finance'
import { Kbd } from './ui/misc'

const KIND_ICON = { transaction: ArrowLeftRight, account: Wallet, category: Folder, goal: PiggyBank, recurring: CalendarClock }

export function CommandPalette() {
  const { searchOpen, setSearchOpen, navigate, openTransaction, settings } = useApp()
  const f = useFormat()
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  const update = useApiMutation('settings:update')
  const backup = useApiMutation('backup:create', { success: 'Backup created' })

  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 120)
    return () => clearTimeout(id)
  }, [query])
  useEffect(() => {
    if (!searchOpen) setQuery('')
  }, [searchOpen])

  const { data: results = [], isFetching } = useApi('search:global', { query: debounced }, { enabled: debounced.length > 0, keepPrevious: true })
  const visible = debounced.length > 0 ? results : []

  const close = () => setSearchOpen(false)
  const openResult = async (r: SearchResult) => {
    close()
    switch (r.kind) {
      case 'transaction': {
        const transaction = await call('transactions:get', { id: r.id })
        openTransaction({ mode: 'edit', transaction })
        break
      }
      case 'account':
        navigate('accounts', { account: String(r.id) })
        break
      case 'category':
        navigate('transactions', { category: String(r.id) })
        break
      case 'goal':
        navigate('goals', { goal: String(r.id) })
        break
      case 'recurring':
        navigate('recurring', { rule: String(r.id) })
        break
    }
  }

  const item = 'flex h-9 items-center gap-2.5 rounded-md px-2.5 text-base text-fg data-[selected=true]:bg-muted [&>svg]:size-4 [&>svg]:text-fg-3'
  const groupHeading = '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-2xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-fg-4'

  return (
    <D.Root open={searchOpen} onOpenChange={setSearchOpen}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/20 animate-in dark:bg-black/50" />
        <D.Content className="fixed left-1/2 top-[14vh] z-50 w-[620px] -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-dialog animate-pop">
          <D.Title className="sr-only">Search</D.Title>
          <D.Description className="sr-only">Search transactions, accounts, categories and actions</D.Description>
          <Command shouldFilter={false} loop className="flex flex-col">
            <div className="flex items-center gap-2 border-b border-border px-4">
              <Search className="size-4 text-fg-3" />
              <Command.Input
                value={query}
                onValueChange={setQuery}
                autoFocus
                placeholder="Search transactions, accounts, categories, or type a command…"
                className="h-12 flex-1 bg-transparent text-md outline-none placeholder:text-fg-4"
              />
              {isFetching && debounced && <span className="text-xs text-fg-4">Searching…</span>}
            </div>
            <Command.List className={`max-h-[420px] overflow-y-auto p-1.5 ${groupHeading}`}>
              {debounced && !isFetching && visible.length === 0 && (
                <div className="px-4 py-8 text-center text-sm text-fg-3">Nothing matches “{debounced}”.</div>
              )}
              {visible.length > 0 && (
                <Command.Group heading="Results">
                  {visible.map((r) => {
                    const Icon = KIND_ICON[r.kind]
                    return (
                      <Command.Item key={`${r.kind}-${r.id}`} value={`${r.kind}-${r.id}`} onSelect={() => void openResult(r)} className={item}>
                        <Icon />
                        <span className="min-w-0 flex-1 truncate">
                          {r.title}
                          <span className="ml-2 text-sm text-fg-3">{r.subtitle}</span>
                        </span>
                        {r.date && <span className="text-xs text-fg-3 tnum">{f.date(r.date)}</span>}
                        {r.amount !== undefined && r.currency && <Money value={r.amount} currency={r.currency} tone="flow" className="w-32 text-right text-sm" />}
                      </Command.Item>
                    )
                  })}
                </Command.Group>
              )}
              {!debounced && (
                <>
                  <Command.Group heading="Actions">
                    <Command.Item value="new" onSelect={() => (close(), openTransaction({ mode: 'create' }))} className={item}>
                      <Plus /> New transaction <Kbd className="ml-auto">Ctrl N</Kbd>
                    </Command.Item>
                    <Command.Item value="transfer" onSelect={() => (close(), openTransaction({ mode: 'create', defaults: { type: 'transfer' } }))} className={item}>
                      <ArrowLeftRight /> Transfer between accounts
                    </Command.Item>
                    <Command.Item value="backup" onSelect={() => (close(), backup.mutate(undefined))} className={item}>
                      <DatabaseBackup /> Back up the database now
                    </Command.Item>
                    <Command.Item
                      value="theme"
                      onSelect={() => (close(), update.mutate({ theme: document.documentElement.classList.contains('dark') ? 'light' : 'dark' }))}
                      className={item}
                    >
                      {settings?.theme === 'dark' ? <Sun /> : <Moon />} Toggle light / dark theme
                    </Command.Item>
                  </Command.Group>
                  <Command.Group heading="Go to">
                    {NAV.map((n) => (
                      <Command.Item key={n.id} value={`go-${n.id}`} onSelect={() => (close(), navigate(n.id))} className={item}>
                        <n.icon /> {n.label} <Kbd className="ml-auto">Ctrl {n.key}</Kbd>
                      </Command.Item>
                    ))}
                  </Command.Group>
                </>
              )}
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
