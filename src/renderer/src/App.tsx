import { Component, type ReactNode } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'sonner'
import { queryClient } from './lib/query'
import { AppStateProvider, useApp } from './lib/app-state'
import { ConfirmDialog, ShortcutsDialog, Sidebar, TopBar, useGlobalShortcuts } from './components/shell'
import { CommandPalette } from './components/command-palette'
import { TooltipProvider } from './components/ui/menu'
import { Button } from './components/ui/button'
import { TransactionDialog } from './features/transactions/transaction-dialog'
import { OverviewPage } from './features/overview/overview-page'
import { TransactionsPage } from './features/transactions/transactions-page'
import { AccountsPage } from './features/accounts/accounts-page'
import { BudgetsPage } from './features/budgets/budgets-page'
import { GoalsPage } from './features/goals/goals-page'
import { RecurringPage } from './features/recurring/recurring-page'
import { AnalyticsPage } from './features/analytics/analytics-page'
import { ReportsPage } from './features/reports/reports-page'
import { SettingsPage } from './features/settings/settings-page'

class ErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  override state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  override componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }
  override render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-10 text-center">
        <p className="text-md font-semibold">This page ran into a problem</p>
        <p className="max-w-md text-sm text-fg-3">Your data is safe. {this.state.error.message}</p>
        <Button onClick={() => this.setState({ error: null })}>Try again</Button>
      </div>
    )
  }
}

function CurrentPage() {
  const { nav } = useApp()
  switch (nav.page) {
    case 'overview':
      return <OverviewPage />
    case 'transactions':
      return <TransactionsPage key={JSON.stringify(nav.params)} />
    case 'accounts':
      return <AccountsPage />
    case 'budgets':
      return <BudgetsPage />
    case 'goals':
      return <GoalsPage />
    case 'recurring':
      return <RecurringPage />
    case 'analytics':
      return <AnalyticsPage />
    case 'reports':
      return <ReportsPage />
    case 'settings':
      return <SettingsPage />
  }
}

function Shell() {
  const { nav, dark } = useApp()
  useGlobalShortcuts()
  return (
    <div className="flex h-full">
      <Sidebar />
      <main className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <ErrorBoundary resetKey={nav.page}>
          <CurrentPage />
        </ErrorBoundary>
      </main>
      <TransactionDialog />
      <CommandPalette />
      <ConfirmDialog />
      <ShortcutsDialog />
      <Toaster
        theme={dark ? 'dark' : 'light'}
        position="bottom-right"
        toastOptions={{ className: '!rounded-lg !border-border !bg-surface !text-fg !shadow-pop !text-sm !font-sans' }}
      />
    </div>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AppStateProvider>
        <TooltipProvider>
          <Shell />
        </TooltipProvider>
      </AppStateProvider>
    </QueryClientProvider>
  )
}
