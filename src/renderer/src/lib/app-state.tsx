/**
 * App-wide UI state: navigation, the selected month, settings-driven formatting, theme,
 * and the global dialogs (transaction editor, confirmations).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { currentMonth, formatDate, formatMonth, formatRelativeDay, todayIso, type IsoDate, type IsoMonth } from '@shared/dates'
import { formatAmount, formatCompact, formatMoney, minorToMajor, type Currency, type FormatMoneyOptions } from '@shared/money'
import type { AppSettings, PageId, ScheduledOccurrence, Transaction, TransactionType } from '@shared/types'
import { useApi } from './query'
import { call } from './api'

// ─── Navigation ────────────────────────────────────────────────────────────

export interface NavState {
  page: PageId
  params: Record<string, string>
}

export interface TransactionDialogRequest {
  mode: 'create' | 'edit' | 'record'
  transaction?: Transaction
  occurrence?: ScheduledOccurrence
  defaults?: Partial<{ type: TransactionType; accountId: number; categoryId: number; date: IsoDate }>
}

export interface ConfirmRequest {
  title: string
  description?: ReactNode
  confirmLabel?: string
  destructive?: boolean
}

interface AppState {
  nav: NavState
  navigate: (page: PageId, params?: Record<string, string>) => void
  month: IsoMonth
  setMonth: (month: IsoMonth) => void
  today: IsoDate
  settings: AppSettings | undefined
  dark: boolean
  transactionDialog: TransactionDialogRequest | null
  openTransaction: (request?: TransactionDialogRequest) => void
  closeTransaction: () => void
  confirmRequest: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null
  confirm: (request: ConfirmRequest) => Promise<boolean>
  settleConfirm: (ok: boolean) => void
  searchOpen: boolean
  setSearchOpen: (open: boolean) => void
  shortcutsOpen: boolean
  setShortcutsOpen: (open: boolean) => void
}

const Ctx = createContext<AppState | null>(null)

function useSystemDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => setDark(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return dark
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [nav, setNav] = useState<NavState>({ page: 'overview', params: {} })
  const [month, setMonth] = useState<IsoMonth>(currentMonth())
  const [today, setToday] = useState<IsoDate>(todayIso())
  const [transactionDialog, setTransactionDialog] = useState<TransactionDialogRequest | null>(null)
  const [confirmRequest, setConfirmRequest] = useState<AppState['confirmRequest']>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const { data: settings } = useApi('settings:get')
  const systemDark = useSystemDark()
  const dark = settings?.theme === 'dark' || (settings?.theme !== 'light' && systemDark)

  // Keep "today" correct when the app stays open past midnight.
  useEffect(() => {
    const id = setInterval(() => setToday(todayIso()), 60_000)
    return () => clearInterval(id)
  }, [])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    void call('window:titleBarTheme', { dark }).catch(() => undefined)
  }, [dark])

  useEffect(() => {
    if (settings?.accentColor) document.documentElement.style.setProperty('--accent-base', settings.accentColor)
  }, [settings?.accentColor])

  const navigate = useCallback((page: PageId, params: Record<string, string> = {}) => setNav({ page, params }), [])
  const openTransaction = useCallback((request: TransactionDialogRequest = { mode: 'create' }) => setTransactionDialog(request), [])
  const closeTransaction = useCallback(() => setTransactionDialog(null), [])
  const confirm = useCallback(
    (request: ConfirmRequest) => new Promise<boolean>((resolve) => setConfirmRequest({ ...request, resolve })),
    []
  )
  const settleConfirm = useCallback(
    (ok: boolean) => {
      confirmRequest?.resolve(ok)
      setConfirmRequest(null)
    },
    [confirmRequest]
  )

  const value = useMemo<AppState>(
    () => ({
      nav,
      navigate,
      month,
      setMonth,
      today,
      settings,
      dark,
      transactionDialog,
      openTransaction,
      closeTransaction,
      confirmRequest,
      confirm,
      settleConfirm,
      searchOpen,
      setSearchOpen,
      shortcutsOpen,
      setShortcutsOpen
    }),
    [nav, navigate, month, today, settings, dark, transactionDialog, openTransaction, closeTransaction, confirmRequest, confirm, settleConfirm, searchOpen, shortcutsOpen]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useApp(): AppState {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useApp must be used inside AppStateProvider')
  return ctx
}

// ─── Formatting ────────────────────────────────────────────────────────────

export function useFormat() {
  const { settings, today } = useApp()
  const numberFormat = settings?.numberFormat ?? 'fr'
  const dateFormat = settings?.dateFormat ?? 'dd/MM/yyyy'
  return useMemo(
    () => ({
      numberFormat,
      dateFormat,
      money: (minor: number, currency: Currency = 'TND', options: FormatMoneyOptions = {}) => formatMoney(minor, currency, { numberFormat, ...options }),
      amount: (minor: number, currency: Currency = 'TND', options: FormatMoneyOptions = {}) => formatAmount(minor, currency, { numberFormat, ...options }),
      compact: (minor: number, currency: Currency = 'TND') => formatCompact(minorToMajor(minor, currency), numberFormat),
      date: (iso: IsoDate) => formatDate(iso, dateFormat),
      shortDate: (iso: IsoDate) => formatDate(iso, 'd MMM'),
      relative: (iso: IsoDate) => formatRelativeDay(iso, today, dateFormat),
      month: (m: IsoMonth, pattern?: string) => formatMonth(m, pattern)
    }),
    [numberFormat, dateFormat, today]
  )
}
