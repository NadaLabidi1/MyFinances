import { ArrowLeftRight, CalendarClock, Target } from 'lucide-react'
import { toast } from 'sonner'
import { useApiMutation } from '@/lib/query'
import { Page } from '@/components/shell'
import { Panel } from '@/components/ui/misc'
import { AccountForm } from '../accounts/account-dialog'

/** First run: no fake data, just the one thing needed to start — an account. */
export function Onboarding() {
  const settings = useApiMutation('settings:update')
  return (
    <Page>
      <div className="mx-auto grid max-w-[980px] grid-cols-1 gap-10 pt-6 lg:grid-cols-[1fr_440px]">
        <div className="pt-2">
          <h2 className="text-xl font-semibold tracking-[-0.01em]">Welcome to MyFinance</h2>
          <p className="mt-2 max-w-md text-base text-fg-2">
            Everything stays on this computer. Start with the account you use most, such as your bank account or the cash in your wallet, and enter what it holds today.
          </p>
          <ul className="mt-8 space-y-5">
            {[
              { icon: ArrowLeftRight, title: 'Record what you earn and spend', text: 'Press Ctrl+N anywhere. Transfers between your own accounts never count as spending.' },
              { icon: Target, title: 'Set monthly budgets', text: 'See where you stand by category and get a warning at 80%.' },
              { icon: CalendarClock, title: 'Schedule recurring payments', text: 'Rent, salary and subscriptions show up before they are due.' }
            ].map((i) => (
              <li key={i.title} className="flex gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-fg-3">
                  <i.icon className="size-4" />
                </span>
                <div>
                  <p className="text-sm font-medium">{i.title}</p>
                  <p className="text-sm text-fg-3">{i.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <Panel className="p-5">
          <h3 className="mb-4 text-md font-semibold">Your first account</h3>
          <AccountForm
            submitLabel="Create account and start"
            onDone={(a) => {
              settings.mutate({ defaultAccountId: a.id, onboarded: true })
              toast.success(`${a.name} created`)
            }}
          />
        </Panel>
      </div>
    </Page>
  )
}
