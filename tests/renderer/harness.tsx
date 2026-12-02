/**
 * Renders a component inside the real app providers, with the preload bridge replaced by an
 * in-memory handler. Only the bridge is swapped: query hooks, formatting and state are real.
 */
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { vi } from 'vitest'
import type { AppSettings } from '@shared/types'
import { AppStateProvider } from '@/lib/app-state'
import { TooltipProvider } from '@/components/ui/menu'

export const TEST_SETTINGS: AppSettings = {
  defaultCurrency: 'TND',
  dateFormat: 'dd/MM/yyyy',
  numberFormat: 'fr',
  theme: 'light',
  accentColor: '#1f6b4f',
  weekStartsOn: 1,
  defaultAccountId: null,
  defaultExpenseCategoryId: null,
  defaultIncomeCategoryId: null,
  autoBackup: true,
  backupRetention: 14,
  lastAutoBackupAt: null,
  onboarded: true
}

export type Handler = (channel: string, input: unknown) => unknown

export function renderWithApp(ui: ReactNode, handler: Handler = () => null, settings: Partial<AppSettings> = {}) {
  const invoke = vi.fn(async (channel: string, input: unknown) => {
    if (channel === 'settings:get') return { ok: true, data: { ...TEST_SETTINGS, ...settings } }
    try {
      return { ok: true, data: (await handler(channel, input)) ?? null }
    } catch (e) {
      return { ok: false, error: { code: 'INVALID', message: e instanceof Error ? e.message : String(e) } }
    }
  })
  ;(window as unknown as { myfinance: unknown }).myfinance = { invoke, platform: 'win32' }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  const result = render(
    <QueryClientProvider client={client}>
      <AppStateProvider>
        <TooltipProvider>{ui}</TooltipProvider>
      </AppStateProvider>
    </QueryClientProvider>
  )
  return { ...result, invoke }
}
