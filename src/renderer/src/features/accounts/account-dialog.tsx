import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { CURRENCIES, CURRENCY_META, minorToDecimalString, toMinor, type Currency } from '@shared/money'
import { ACCOUNT_TYPES, ACCOUNT_TYPE_LABELS, type Account, type AccountType } from '@shared/types'
import { isIsoDate } from '@shared/dates'
import { PALETTE } from '@shared/categories'
import { useApp } from '@/lib/app-state'
import { useApiMutation } from '@/lib/query'
import { ApiError } from '@/lib/api'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { AdornedInput, Field, Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { ColorSwatches } from '@/components/finance'

const schema = z.object({
  name: z.string().trim().min(1, 'Give the account a name').max(60),
  type: z.enum(ACCOUNT_TYPES),
  currency: z.enum(CURRENCIES),
  initialBalance: z.string(),
  openingDate: z.string().refine(isIsoDate, 'Enter a valid date'),
  description: z.string().max(500),
  color: z.string()
})
type Values = z.infer<typeof schema>

export function AccountForm({ account, onDone, onCancel, submitLabel }: { account?: Account; onDone: (a: Account) => void; onCancel?: () => void; submitLabel?: string }) {
  const { today } = useApp()
  const create = useApiMutation('accounts:create', { silentError: true })
  const update = useApiMutation('accounts:update', { silentError: true })
  const used = (account?.transactionCount ?? 0) > 0
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: account
      ? {
          name: account.name,
          type: account.type,
          currency: account.currency,
          initialBalance: minorToDecimalString(account.initialBalance, account.currency),
          openingDate: account.openingDate,
          description: account.description ?? '',
          color: account.color
        }
      : { name: '', type: 'bank', currency: 'TND', initialBalance: '', openingDate: today, description: '', color: PALETTE[3] }
  })
  const { register, control, handleSubmit, setError, watch, formState } = form
  const currency = watch('currency') as Currency
  const errors = formState.errors

  const submit = handleSubmit(async (v) => {
    const initialBalance = v.initialBalance.trim() === '' ? 0 : toMinor(v.initialBalance, v.currency)
    if (initialBalance === null) return setError('initialBalance', { message: `Use at most ${CURRENCY_META[v.currency].decimals} decimals` })
    const payload = { ...v, initialBalance, description: v.description.trim() || null }
    try {
      const saved = account ? await update.mutateAsync({ id: account.id, ...payload }) : await create.mutateAsync(payload)
      onDone(saved)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save the account'
      if (error instanceof ApiError && error.field && error.field in v) setError(error.field as keyof Values, { message })
      else if (/name/.test(message)) setError('name', { message })
      else if (/opening date/i.test(message)) setError('openingDate', { message })
      else setError('root', { message })
    }
  })

  return (
    <form onSubmit={(e) => (e.preventDefault(), void submit())} className="flex flex-col gap-4" noValidate>
      <Field label="Name" htmlFor="acc-name" error={errors.name?.message}>
        <Input id="acc-name" data-autofocus placeholder="e.g. BIAT current account" invalid={!!errors.name} {...register('name')} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <Select value={field.value} onChange={(v) => field.onChange(v as AccountType)} options={ACCOUNT_TYPES.map((t) => ({ value: t, label: ACCOUNT_TYPE_LABELS[t] }))} />
            )}
          />
        </Field>
        <Field label="Currency" hint={used ? 'Locked: the account has transactions' : undefined}>
          <Controller
            control={control}
            name="currency"
            render={({ field }) => (
              <Select
                value={field.value}
                onChange={field.onChange}
                disabled={used}
                options={CURRENCIES.map((c) => ({ value: c, label: `${c} · ${CURRENCY_META[c].name}` , display: c }))}
              />
            )}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Balance on opening date" htmlFor="acc-balance" error={errors.initialBalance?.message} hint="What the account held that day">
          <AdornedInput id="acc-balance" inputMode="decimal" placeholder="0" suffix={currency} className="tnum" invalid={!!errors.initialBalance} {...register('initialBalance')} />
        </Field>
        <Field label="Opening date" htmlFor="acc-date" error={errors.openingDate?.message} hint="Transactions start from this date">
          <Input id="acc-date" type="date" invalid={!!errors.openingDate} {...register('openingDate')} />
        </Field>
      </div>
      <Field label="Description" htmlFor="acc-desc" optional>
        <Textarea id="acc-desc" rows={2} {...register('description')} />
      </Field>
      <Field label="Colour">
        <Controller control={control} name="color" render={({ field }) => <ColorSwatches value={field.value} onChange={field.onChange} />} />
      </Field>
      {errors.root && <p className="text-sm text-negative">{errors.root.message}</p>}
      <div className="flex justify-end gap-2 pt-1">
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
        <Button type="submit" variant="primary" disabled={create.isPending || update.isPending}>
          {submitLabel ?? (account ? 'Save changes' : 'Create account')}
        </Button>
      </div>
    </form>
  )
}

export function AccountDialog({ open, onOpenChange, account }: { open: boolean; onOpenChange: (o: boolean) => void; account?: Account }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={account ? `Edit ${account.name}` : 'New account'} width={500}>
      {open && <AccountForm account={account} onDone={() => onOpenChange(false)} onCancel={() => onOpenChange(false)} />}
    </Dialog>
  )
}
