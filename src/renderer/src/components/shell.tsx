/** Application frame: sidebar, title bar, global dialogs and keyboard shortcuts. */
import { useEffect, useState, type ReactNode } from 'react'
import {
  ArrowLeftRight, Bell, CalendarDays, ChartColumn, ChartNoAxesCombined, ChartPie, ChevronDown, ChevronLeft, ChevronRight, FileText,
  Keyboard, LayoutDashboard, Monitor, Moon, Plus, Repeat, Search, Settings, Sun, Target, Wallet, DatabaseBackup, CircleAlert,
  TriangleAlert, Info
} from 'lucide-react'
import { AlertDialog } from 'radix-ui'
import { addMonthsToMonth, currentMonth, formatMonth } from '@shared/dates'
import type { PageId, ThemeSetting } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { cn, modKey } from '@/lib/utils'
import { Button } from './ui/button'
import { DropdownMenu, Popover, Tooltip } from './ui/menu'
import { Dialog } from './ui/dialog'
import { Kbd } from './ui/misc'

export const NAV: { id: PageId; label: string; icon: typeof Wallet; key: string; group: 'workspace' | 'planning' | 'system' }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, key: '1', group: 'workspace' },
  { id: 'transactions', label: 'Transactions', icon: ArrowLeftRight, key: '2', group: 'workspace' },
  { id: 'accounts', label: 'Accounts', icon: Wallet, key: '3', group: 'workspace' },
  { id: 'budgets', label: 'Budgets', icon: ChartPie, key: '4', group: 'planning' },
  { id: 'goals', label: 'Savings goals', icon: Target, key: '5', group: 'planning' },
  { id: 'recurring', label: 'Recurring', icon: Repeat, key: '6', group: 'planning' },
  { id: 'analytics', label: 'Analytics', icon: ChartColumn, key: '7', group: 'planning' },
  { id: 'reports', label: 'Reports', icon: FileText, key: '8', group: 'planning' },
  { id: 'settings', label: 'Settings', icon: Settings, key: '9', group: 'system' }
]

const GROUP_LABELS = { workspace: 'Workspace', planning: 'Planning & insights', system: 'System' } as const

/** Heading copy for each page. */
export const PAGE_META: Record<PageId, { eyebrow: string; title: string; description: string }> = {
  overview: { eyebrow: 'Your money, in focus', title: 'Financial overview', description: 'A little clarity for your everyday finances.' },
  transactions: { eyebrow: 'Every movement', title: 'Transactions', description: 'Search, filter and edit everything you earn, spend and move.' },
  accounts: { eyebrow: 'Where your money lives', title: 'Accounts', description: 'Balances are calculated from your transactions, never typed in.' },
  budgets: { eyebrow: 'Spending plan', title: 'Budgets', description: 'Set limits per month and see where you stand.' },
  goals: { eyebrow: 'Things worth saving for', title: 'Savings goals', description: 'Put money aside for what matters and track your progress.' },
  recurring: { eyebrow: 'Bills and income on repeat', title: 'Recurring payments', description: 'Know what is coming before it’s due.' },
  analytics: { eyebrow: 'Patterns over time', title: 'Analytics', description: 'Trends, categories and how this period compares with the last.' },
  reports: { eyebrow: 'Take it with you', title: 'Reports', description: 'Export your finances as PDF, Excel or CSV.' },
  settings: { eyebrow: 'Make it yours', title: 'Settings', description: 'Preferences, categories, exchange rates and backups.' }
}

/** Pages whose content follows the month selector. */
const MONTH_PAGES: PageId[] = ['overview', 'transactions', 'budgets']
/** Pages that show the "Add transaction" button in their header. */
const ADD_PAGES: PageId[] = ['overview', 'transactions', 'accounts', 'budgets']

function Logo({ collapsed }: { collapsed: boolean }) {
  return (
    <div className="flex items-center gap-2.5 text-sidebar-fg">
      <ChartNoAxesCombined className="size-[22px] shrink-0" strokeWidth={2.2} />
      {!collapsed && (
        <span className="text-[19px] font-bold tracking-[-0.02em]">
          MyFinance<span className="text-sidebar-dot">.</span>
        </span>
      )}
    </div>
  )
}

export function Sidebar() {
  const { nav, navigate } = useApp()
  const { data: summary } = useApi('networth:summary')
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('sidebar-collapsed') === '1')
  const toggle = () =>
    setCollapsed((c) => {
      localStorage.setItem('sidebar-collapsed', c ? '0' : '1')
      return !c
    })
  const groups = (['workspace', 'planning', 'system'] as const).map((g) => ({ id: g, items: NAV.filter((n) => n.group === g) }))
  return (
    <aside className={cn('relative flex shrink-0 flex-col bg-sidebar text-sidebar-fg transition-[width] duration-200', collapsed ? 'w-[68px]' : 'w-[232px]')}>
      <div className={cn('drag flex h-14 shrink-0 items-center', collapsed ? 'justify-center' : 'px-5')}>
        <Logo collapsed={collapsed} />
      </div>
      <button
        type="button"
        onClick={toggle}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className="no-drag absolute -right-3 top-[18px] z-10 flex size-6 items-center justify-center rounded-full border border-border bg-surface text-fg-3 shadow-card hover:text-fg"
      >
        {collapsed ? <ChevronRight className="size-3.5" /> : <ChevronLeft className="size-3.5" />}
      </button>
      <nav className="flex flex-1 flex-col overflow-y-auto px-3 pb-3 pt-4" aria-label="Main">
        {groups.map((g) => (
          <div key={g.id} className={cn(g.id === 'system' ? 'mt-auto pt-4' : 'mb-5')}>
            {!collapsed && g.id !== 'system' && <div className="mb-2 px-3 text-2xs font-semibold uppercase tracking-[0.08em] text-sidebar-fg-3">{GROUP_LABELS[g.id]}</div>}
            <ul className="flex flex-col gap-1">
              {g.items.map((item) => {
                const active = nav.page === item.id
                const Icon = item.icon
                return (
                  <li key={item.id}>
                    <Tooltip content={<span>{item.label} <span className="opacity-60">{modKey}+{item.key}</span></span>} side="right">
                      <button
                        type="button"
                        onClick={() => navigate(item.id)}
                        aria-current={active ? 'page' : undefined}
                        aria-label={collapsed ? item.label : undefined}
                        className={cn(
                          'flex h-10 w-full items-center gap-3 rounded-lg text-[13.5px] font-medium text-sidebar-fg-2 transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg',
                          collapsed ? 'justify-center' : 'px-3',
                          active && 'bg-sidebar-active text-sidebar-fg hover:bg-sidebar-active'
                        )}
                      >
                        <Icon className="size-[18px] shrink-0" strokeWidth={active ? 2.2 : 1.9} />
                        {!collapsed && <span className="flex-1 truncate text-left">{item.label}</span>}
                        {!collapsed && active && <span className="size-1.5 rounded-full bg-sidebar-dot" />}
                      </button>
                    </Tooltip>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </nav>
      {summary && !collapsed && (
        <button
          type="button"
          onClick={() => navigate('accounts', { tab: 'networth' })}
          className="mx-3 mb-3 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 text-left transition-colors hover:bg-white/[0.08]"
        >
          <div className="text-2xs font-semibold uppercase tracking-[0.08em] text-sidebar-fg-3">Net worth</div>
          <NetWorthFigure value={summary.netWorth} />
        </button>
      )}
    </aside>
  )
}

function NetWorthFigure({ value }: { value: number }) {
  const f = useFormat()
  return <div className="tnum mt-0.5 text-[15px] font-semibold text-sidebar-fg">{f.money(Math.round(value / 1000) * 1000, 'TND', { trimZeroDecimals: true })}</div>
}

function MonthPicker() {
  const { month, setMonth } = useApp()
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(Number(month.slice(0, 4)))
  const now = currentMonth()
  return (
    <div className="flex items-center gap-1">
      <Tooltip content="Previous month (Alt+←)">
        <Button variant="ghost" size="icon" onClick={() => setMonth(addMonthsToMonth(month, -1))} aria-label="Previous month">
          <ChevronLeft />
        </Button>
      </Tooltip>
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (o) setYear(Number(month.slice(0, 4)))
        }}
        align="end"
        className="w-64 p-2"
        trigger={
          <button type="button" className="flex h-10 min-w-40 items-center gap-2.5 rounded-lg border border-border-strong bg-surface px-3.5 text-[13.5px] font-medium shadow-card hover:border-fg-4">
            <CalendarDays className="size-4 text-fg-2" />
            <span className="flex-1 text-left tnum">{formatMonth(month)}</span>
            <ChevronDown className="size-4 text-fg-3" />
          </button>
        }
      >
        <div className="mb-2 flex items-center justify-between">
          <Button variant="ghost" size="icon-sm" onClick={() => setYear(year - 1)} aria-label="Previous year">
            <ChevronLeft />
          </Button>
          <span className="text-sm font-semibold tnum">{year}</span>
          <Button variant="ghost" size="icon-sm" onClick={() => setYear(year + 1)} aria-label="Next year">
            <ChevronRight />
          </Button>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {Array.from({ length: 12 }, (_, i) => {
            const m = `${year}-${String(i + 1).padStart(2, '0')}`
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMonth(m)
                  setOpen(false)
                }}
                className={cn(
                  'h-8 rounded-md text-sm hover:bg-muted',
                  m === month && 'bg-accent text-accent-fg hover:bg-accent-hover',
                  m === now && m !== month && 'font-semibold text-accent-text'
                )}
              >
                {formatMonth(m, 'MMM')}
              </button>
            )
          })}
        </div>
        {month !== now && (
          <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => (setMonth(now), setOpen(false))}>
            Go to current month
          </Button>
        )}
      </Popover>
      <Tooltip content="Next month (Alt+→)">
        <Button variant="ghost" size="icon" onClick={() => setMonth(addMonthsToMonth(month, 1))} aria-label="Next month">
          <ChevronRight />
        </Button>
      </Tooltip>
    </div>
  )
}

function Notifications() {
  const { navigate } = useApp()
  const { data = [] } = useApi('notifications:list')
  const [open, setOpen] = useState(false)
  const count = data.filter((n) => n.severity !== 'info').length
  const icon = { critical: <CircleAlert className="size-4 text-negative" />, warning: <TriangleAlert className="size-4 text-warning" />, info: <Info className="size-4 text-fg-3" /> }
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      className="w-[360px] p-0"
      trigger={
        <Button variant="ghost" size="icon" className="no-drag relative" aria-label={`Notifications${data.length ? ` (${data.length})` : ''}`}>
          <Bell />
          {data.length > 0 && <span className={cn('absolute right-1 top-1 size-1.5 rounded-full', count > 0 ? 'bg-negative' : 'bg-accent')} />}
        </Button>
      }
    >
      <div className="flex h-10 items-center justify-between border-b border-border px-3">
        <span className="text-sm font-semibold">Notifications</span>
        <span className="text-xs text-fg-3">{data.length === 0 ? 'All clear' : `${data.length} item${data.length === 1 ? '' : 's'}`}</span>
      </div>
      {data.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-fg-3">Budgets are on track and nothing is due in the next three days.</p>
      ) : (
        <ul className="max-h-[420px] overflow-y-auto py-1">
          {data.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => {
                  navigate(n.target.page, n.target.params)
                  setOpen(false)
                }}
                className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-subtle"
              >
                <span className="mt-0.5">{icon[n.severity]}</span>
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-fg">{n.title}</span>
                  <span className="block text-xs text-fg-3">{n.detail}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Popover>
  )
}

function ThemeToggle() {
  const { dark } = useApp()
  const update = useApiMutation('settings:update')
  return (
    <Tooltip content={dark ? 'Switch to light theme' : 'Switch to dark theme'}>
      <Button variant="ghost" size="icon" className="no-drag" aria-label="Toggle theme" onClick={() => update.mutate({ theme: dark ? 'light' : 'dark' })}>
        {dark ? <Sun /> : <Moon />}
      </Button>
    </Tooltip>
  )
}

function ProfileMenu() {
  const { navigate, settings, setShortcutsOpen } = useApp()
  const update = useApiMutation('settings:update')
  const backup = useApiMutation('backup:create', { success: 'Backup created' })
  const setTheme = (theme: ThemeSetting) => update.mutate({ theme })
  const theme = settings?.theme ?? 'system'
  return (
    <DropdownMenu
      header="Local profile · data stays on this computer"
      trigger={
        <button
          type="button"
          className="no-drag ml-1 flex size-9 items-center justify-center rounded-full border-2 border-chip-green bg-highlight text-xs font-bold text-chip-green-fg hover:ring-2 hover:ring-border-strong"
          aria-label="Profile and settings"
        >
          MF
        </button>
      }
      items={[
        { label: 'Light theme', icon: <Sun />, onSelect: () => setTheme('light'), shortcut: theme === 'light' ? '✓' : undefined },
        { label: 'Dark theme', icon: <Moon />, onSelect: () => setTheme('dark'), shortcut: theme === 'dark' ? '✓' : undefined },
        { label: 'Match system', icon: <Monitor />, onSelect: () => setTheme('system'), shortcut: theme === 'system' ? '✓' : undefined },
        { label: 'Back up now', icon: <DatabaseBackup />, onSelect: () => backup.mutate(undefined), separatorBefore: true },
        { label: 'Keyboard shortcuts', icon: <Keyboard />, onSelect: () => setShortcutsOpen(true), shortcut: '?' },
        { label: 'Settings', icon: <Settings />, onSelect: () => navigate('settings'), shortcut: `${modKey}+,` }
      ]}
    />
  )
}

export function TopBar() {
  const { nav, navigate, setSearchOpen } = useApp()
  const item = NAV.find((n) => n.id === nav.page)
  return (
    <header className="drag flex h-14 shrink-0 items-center gap-3 border-b border-border bg-surface pl-7 pr-[150px]">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2.5 text-[13.5px]">
        <button type="button" className="no-drag text-fg-3 hover:text-fg" onClick={() => navigate('overview')}>
          {item?.group === 'planning' ? 'Planning' : item?.group === 'system' ? 'System' : 'Workspace'}
        </button>
        <ChevronRight className="size-3.5 text-fg-4" />
        <span className="truncate font-medium text-fg">{item?.label}</span>
      </nav>
      <div className="flex-1" />
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        className="no-drag flex h-9 w-64 items-center gap-2 rounded-lg border border-border bg-subtle px-3 text-sm text-fg-4 transition-colors hover:border-border-strong hover:text-fg-3"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search…</span>
        <Kbd>{modKey} K</Kbd>
      </button>
      <div className="mx-1 h-6 w-px bg-border" />
      <div className="flex items-center gap-0.5">
        <ThemeToggle />
        <Notifications />
        <ProfileMenu />
      </div>
    </header>
  )
}

/** Page title block: eyebrow, title, description and the page's main actions. */
export function PageHeader({ actions }: { actions?: ReactNode }) {
  const { nav, openTransaction } = useApp()
  const meta = PAGE_META[nav.page]
  const month = MONTH_PAGES.includes(nav.page)
  const add = ADD_PAGES.includes(nav.page)
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="text-2xs font-semibold uppercase tracking-[0.08em] text-fg-3">{meta.eyebrow}</div>
        <h1 className="mt-1.5 text-3xl font-bold tracking-[-0.02em] text-fg">{meta.title}</h1>
        <p className="mt-1 text-[13.5px] text-fg-3">{meta.description}</p>
      </div>
      {(month || add || actions) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {month && <MonthPicker />}
          {actions}
          {add && (
            <Tooltip content={<span>New transaction <span className="opacity-60">{modKey}+N</span></span>}>
              <Button variant="primary" className="h-10 rounded-lg px-4 text-[13.5px]" onClick={() => openTransaction({ mode: 'create' })}>
                <Plus strokeWidth={2.4} />
                Add transaction
              </Button>
            </Tooltip>
          )}
        </div>
      )}
    </div>
  )
}

export function ConfirmDialog() {
  const { confirmRequest, settleConfirm } = useApp()
  return (
    <AlertDialog.Root open={!!confirmRequest} onOpenChange={(o) => !o && settleConfirm(false)}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/25 animate-in dark:bg-black/55" />
        <AlertDialog.Content className="fixed left-1/2 top-[22vh] z-50 w-[420px] -translate-x-1/2 rounded-lg border border-border bg-surface p-5 shadow-dialog animate-pop">
          <AlertDialog.Title className="text-md font-semibold">{confirmRequest?.title}</AlertDialog.Title>
          <AlertDialog.Description asChild>
            <div className="mt-1.5 text-sm text-fg-2">{confirmRequest?.description}</div>
          </AlertDialog.Description>
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button>Cancel</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant={confirmRequest?.destructive ? 'danger' : 'primary'} onClick={() => settleConfirm(true)}>
                {confirmRequest?.confirmLabel ?? 'Confirm'}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}

const SHORTCUTS: [string, string][] = [
  ['New transaction', `${modKey} N`],
  ['Search everything', `${modKey} K`],
  ['Settings', `${modKey} ,`],
  ['Go to page 1–9', `${modKey} 1 … 9`],
  ['Previous / next month', 'Alt ← / Alt →'],
  ['Save in a form', `${modKey} Enter`],
  ['Close dialog', 'Esc'],
  ['Show shortcuts', '?']
]

export function ShortcutsDialog() {
  const { shortcutsOpen, setShortcutsOpen } = useApp()
  return (
    <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} title="Keyboard shortcuts" width={400}>
      <ul className="divide-y divide-border">
        {SHORTCUTS.map(([label, keys]) => (
          <li key={label} className="flex items-center justify-between py-2 text-sm">
            <span className="text-fg-2">{label}</span>
            <span className="flex gap-1">
              {keys.split(' ').map((k, i) => (
                <Kbd key={i}>{k}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </Dialog>
  )
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

export function useGlobalShortcuts() {
  const { navigate, openTransaction, setSearchOpen, setShortcutsOpen, month, setMonth, nav, transactionDialog } = useApp()
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      if (mod && !e.shiftKey && !e.altKey) {
        const k = e.key.toLowerCase()
        if (k === 'n') {
          e.preventDefault()
          if (!transactionDialog) openTransaction({ mode: 'create' })
          return
        }
        if (k === 'k') {
          e.preventDefault()
          setSearchOpen(true)
          return
        }
        if (k === ',') {
          e.preventDefault()
          navigate('settings')
          return
        }
        const page = NAV.find((n) => n.key === e.key)
        if (page) {
          e.preventDefault()
          navigate(page.id)
          return
        }
      }
      if (document.querySelector('[role="dialog"]')) return
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && MONTH_PAGES.includes(nav.page)) {
        e.preventDefault()
        setMonth(addMonthsToMonth(month, e.key === 'ArrowLeft' ? -1 : 1))
        return
      }
      if (e.key === '?' && !isTyping(e.target)) {
        e.preventDefault()
        setShortcutsOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navigate, openTransaction, setSearchOpen, setShortcutsOpen, month, setMonth, nav.page, transactionDialog])
}

/** Scrollable page: header, optional toolbar row, then the content. */
export function Page({ children, className, toolbar, actions }: { children: ReactNode; className?: string; toolbar?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={cn('min-h-0 flex-1 overflow-y-auto', className)}>
      <div className="mx-auto flex max-w-[1400px] flex-col gap-5 px-8 pb-10 pt-7">
        <PageHeader actions={actions} />
        {toolbar && <div className="flex min-h-10 flex-wrap items-center gap-2">{toolbar}</div>}
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  )
}
