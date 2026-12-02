/**
 * Add / edit / record transaction. Optimised for speed: amount is focused first, the last-used
 * category for a description is suggested, Ctrl+Enter saves, Ctrl+Shift+Enter saves and starts another.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Repeat } from 'lucide-react'
import { toast } from 'sonner'
import { formatRate, minorToDecimalString, parseRate, toBase, toMinor, type Currency } from '@shared/money'
import { isIsoDate } from '@shared/dates'
import type { TransactionType } from '@shared/types'
import { useApp, useFormat } from '@/lib/app-state'
import { useApi, useApiMutation } from '@/lib/query'
import { call, ApiError } from '@/lib/api'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { AdornedInput, Field, Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Kbd, Segmented } from '@/components/ui/misc'
import { CategoryPicker, accountOptions } from '@/components/finance'
import { modKey } from '@/lib/utils'

const formSchema = z.object({
  type: z.enum(['expense', 'income', 'transfer']),
  amount: z.string().trim().min(1, 'Enter an amount'),
  accountId: z.string().min(1, 'Choose an account'),
  toAccountId: z.string(),
  toAmount: z.string(),
  categoryId: z.number().nullable(),
  date: z.string().refine(isIsoDate, 'Enter a valid date'),
  description: z.string().trim().min(1, 'Add a short description').max(140),
  notes: z.string().max(2000),
  tags: z.string().max(400),
  exchangeRate: z.string()
})
type FormValues = z.infer<typeof formSchema>

export function TransactionDialog() {
  const { transactionDialog: request, closeTransaction, today, settings } = useApp()
  const open = request !== null
  return open ? <TransactionForm key={JSON.stringify(request)} onClose={closeTransaction} today={today} defaultAccountId={settings?.defaultAccountId ?? null} /> : null
}

function TransactionForm({ onClose, today, defaultAccountId }: { onClose: () => void; today: string; defaultAccountId: number | null }) {
  const { transactionDialog: request, settings } = useApp()
  const f = useFormat()
  const { data: accounts = [] } = useApi('accounts:list')
  const { data: categories = [] } = useApi('categories:list')
  const { data: rules = [] } = useApi('recurring:list', undefined, { enabled: request?.mode === 'record' })
  const activeAccounts = accounts.filter((a) => !a.archivedAt)
  const editing = request?.mode === 'edit' ? request.transaction! : null
  const occurrence = request?.mode === 'record' ? request.occurrence! : null
  const rule = occurrence ? rules.find((r) => r.id === occurrence.ruleId) : null
  const amountRef = useRef<HTMLInputElement | null>(null)
  const [addAnother, setAddAnother] = useState(false)

  const initial = useMemo<FormValues>(() => {
    if (editing) {
      return {
        type: editing.type,
        amount: minorToDecimalString(editing.amount, editing.currency),
        accountId: String(editing.accountId),
        toAccountId: editing.toAccountId ? String(editing.toAccountId) : '',
        toAmount: editing.toAmount !== null && editing.toCurrency ? minorToDecimalString(editing.toAmount, editing.toCurrency) : '',
        categoryId: editing.categoryId,
        date: editing.date,
        description: editing.description,
        notes: editing.notes ?? '',
        tags: editing.tags.join(', '),
        exchangeRate: editing.exchangeRate ? formatRate(editing.exchangeRate) : ''
      }
    }
    const d = request?.defaults ?? {}
    const type: TransactionType = d.type ?? 'expense'
    const fallbackAccount = d.accountId ?? defaultAccountId ?? activeAccounts[0]?.id
    const defaultCategory = type === 'income' ? settings?.defaultIncomeCategoryId : type === 'expense' ? settings?.defaultExpenseCategoryId : null
    return {
      type,
      amount: '',
      accountId: fallbackAccount && activeAccounts.some((a) => a.id === fallbackAccount) ? String(fallbackAccount) : activeAccounts[0] ? String(activeAccounts[0].id) : '',
      toAccountId: '',
      toAmount: '',
      categoryId: d.categoryId ?? defaultCategory ?? null,
      date: d.date ?? today,
      description: '',
      notes: '',
      tags: '',
      exchangeRate: ''
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts.length, categories.length])

  const form = useForm<FormValues>({ resolver: zodResolver(formSchema), defaultValues: initial })
  const { register, control, handleSubmit, watch, setValue, setError, reset, formState } = form
  const errors = formState.errors

  // Accounts load asynchronously: re-seed the defaults once they arrive (create mode only).
  useEffect(() => {
    if (!editing && !occurrence && !form.getValues('accountId') && initial.accountId) reset(initial)
  }, [initial, editing, occurrence, reset, form])

  // Prefill from the schedule when recording a recurring occurrence.
  useEffect(() => {
    if (!occurrence || !rule) return
    reset({
      type: rule.type,
      amount: minorToDecimalString(rule.amount, rule.currency),
      accountId: String(rule.accountId),
      toAccountId: rule.toAccountId ? String(rule.toAccountId) : '',
      toAmount: rule.toAmount !== null && rule.toCurrency ? minorToDecimalString(rule.toAmount, rule.toCurrency) : '',
      categoryId: rule.categoryId,
      date: occurrence.date,
      description: rule.description,
      notes: rule.notes ?? '',
      tags: '',
      exchangeRate: ''
    })
  }, [occurrence, rule, reset])

  const type = watch('type')
  const accountId = Number(watch('accountId')) || null
  const toAccountId = Number(watch('toAccountId')) || null
  const date = watch('date')
  const amountText = watch('amount')
  const rateText = watch('exchangeRate')
  const account = accounts.find((a) => a.id === accountId)
  const toAccount = accounts.find((a) => a.id === toAccountId)
  const currency: Currency = account?.currency ?? 'TND'
  const foreign = type !== 'transfer' && currency !== 'TND'
  const crossCurrency = type === 'transfer' && !!toAccount && !!account && toAccount.currency !== account.currency

  // Suggest the configured rate for foreign-currency entries; never invent one.
  const { data: configuredRate } = useApi('rates:lookup', { currency, date: isIsoDate(date) ? date : today }, { enabled: foreign })
  const userTouchedRate = useRef(!!editing?.exchangeRate)
  useEffect(() => {
    if (!foreign || userTouchedRate.current) return
    setValue('exchangeRate', configuredRate ? formatRate(configuredRate) : '')
  }, [configuredRate, foreign, setValue])

  const amountMinor = toMinor(amountText || '', currency)
  const rateMicros = parseRate(rateText || '')
  const preview = foreign && amountMinor && amountMinor > 0 && rateMicros ? toBase(amountMinor, currency, rateMicros) : null

  const create = useApiMutation('transactions:create', { silentError: true })
  const update = useApiMutation('transactions:update', { silentError: true })
  const busy = create.isPending || update.isPending

  // Learn the category from the last transaction with the same description.
  const suggestCategory = async (description: string) => {
    if (editing || type === 'transfer' || form.getValues('categoryId') !== null || description.trim().length < 2) return
    try {
      const page = await call('transactions:list', { search: description.trim(), types: [type], limit: 5 })
      const match = page.items.find((t) => t.description.toLowerCase() === description.trim().toLowerCase()) ?? null
      if (match?.categoryId && form.getValues('categoryId') === null) setValue('categoryId', match.categoryId)
    } catch {
      // Suggestions are best effort.
    }
  }

  const onSubmit = handleSubmit(async (v) => {
    if (!account) return setError('accountId', { message: 'Choose an account' })
    const amount = toMinor(v.amount, account.currency)
    if (amount === null || amount <= 0) {
      return setError('amount', { message: `Enter a positive amount with at most ${account.currency === 'TND' ? 3 : 2} decimals` })
    }
    let toAmount: number | null = null
    if (v.type === 'transfer') {
      if (!toAccount) return setError('toAccountId', { message: 'Choose the destination account' })
      if (toAccount.id === account.id) return setError('toAccountId', { message: 'Choose a different account' })
      if (crossCurrency) {
        toAmount = toMinor(v.toAmount, toAccount.currency)
        if (toAmount === null || toAmount <= 0) return setError('toAmount', { message: `Enter the amount received in ${toAccount.currency}` })
      }
    } else if (v.categoryId === null) {
      return setError('categoryId', { message: 'Choose a category' })
    }
    let exchangeRate: number | null = null
    if (foreign) {
      exchangeRate = parseRate(v.exchangeRate)
      if (exchangeRate === null) return setError('exchangeRate', { message: 'Enter the rate used (TND per unit)' })
    }
    const payload = {
      type: v.type,
      date: v.date,
      amount,
      accountId: account.id,
      toAccountId: v.type === 'transfer' ? toAccount!.id : null,
      toAmount,
      categoryId: v.type === 'transfer' ? null : v.categoryId,
      exchangeRate,
      description: v.description.trim(),
      notes: v.notes.trim() || null,
      tags: v.tags.split(',').map((t) => t.trim()).filter(Boolean),
      recurring: occurrence ? { ruleId: occurrence.ruleId, index: occurrence.index } : null
    }
    try {
      if (editing) {
        await update.mutateAsync({ id: editing.id, data: payload })
        toast.success('Transaction updated')
        onClose()
      } else {
        await create.mutateAsync(payload)
        toast.success(occurrence ? `${v.description} recorded` : 'Transaction added')
        if (addAnother && !occurrence) {
          reset({ ...v, amount: '', description: '', notes: '', tags: '', toAmount: '', categoryId: v.type === 'transfer' ? null : v.categoryId })
          setAddAnother(false)
          setTimeout(() => amountRef.current?.focus(), 0)
        } else onClose()
      }
    } catch (error) {
      if (error instanceof ApiError && error.field && error.field in v) setError(error.field as keyof FormValues, { message: error.message })
      else toast.error(error instanceof Error ? error.message : 'Could not save the transaction')
    }
  })

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      setAddAnother(e.shiftKey && !editing && !occurrence)
      void onSubmit()
    }
  }

  const title = editing ? 'Edit transaction' : occurrence ? `Record ${occurrence.description}` : 'New transaction'
  const noAccounts = activeAccounts.length === 0 && !editing

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={occurrence ? `Scheduled for ${f.date(occurrence.date)}. Adjust anything that differs, then record it.` : undefined}
      width={540}
      footer={
        noAccounts ? (
          <Button onClick={onClose}>Close</Button>
        ) : (
          <>
            <span className="mr-auto flex items-center gap-1 text-xs text-fg-4">
              <Kbd>{modKey}</Kbd>
              <Kbd>Enter</Kbd> to save
              {!editing && !occurrence && (
                <>
                  <span className="mx-1">·</span>
                  <Kbd>Shift</Kbd> to add another
                </>
              )}
            </span>
            <Button onClick={onClose}>Cancel</Button>
            <Button variant="primary" disabled={busy} onClick={() => (setAddAnother(false), void onSubmit())}>
              {editing ? 'Save changes' : occurrence ? 'Record' : 'Add transaction'}
            </Button>
          </>
        )
      }
    >
      {noAccounts ? (
        <p className="py-6 text-center text-sm text-fg-3">Create an account first in Accounts, then come back to add transactions.</p>
      ) : (
        <form onSubmit={(e) => (e.preventDefault(), void onSubmit())} onKeyDown={onKeyDown} className="flex flex-col gap-4" noValidate>
          <Controller
            control={control}
            name="type"
            render={({ field }) => (
              <Segmented
                value={field.value}
                onChange={(t) => {
                  field.onChange(t)
                  if (t !== 'transfer') {
                    const current = categories.find((c) => c.id === form.getValues('categoryId'))
                    if (current && current.kind !== t) setValue('categoryId', t === 'income' ? (settings?.defaultIncomeCategoryId ?? null) : (settings?.defaultExpenseCategoryId ?? null))
                  }
                }}
                className="self-start"
                options={[
                  { value: 'expense', label: <><ArrowUpRight />Expense</> },
                  { value: 'income', label: <><ArrowDownLeft />Income</> },
                  { value: 'transfer', label: <><ArrowLeftRight />Transfer</> }
                ]}
              />
            )}
          />

          <div className="grid grid-cols-[1.1fr_1fr] gap-3">
            <Field label="Amount" htmlFor="tx-amount" error={errors.amount?.message}>
              <AdornedInput
                id="tx-amount"
                data-autofocus
                inputMode="decimal"
                autoComplete="off"
                placeholder={currency === 'TND' ? '0.000' : '0.00'}
                suffix={currency}
                invalid={!!errors.amount}
                className="h-9 text-lg font-semibold tnum"
                {...register('amount')}
                ref={(el) => {
                  register('amount').ref(el)
                  amountRef.current = el
                }}
              />
            </Field>
            <Field label="Date" htmlFor="tx-date" error={errors.date?.message}>
              <Input id="tx-date" type="date" className="h-9" invalid={!!errors.date} {...register('date')} />
            </Field>
          </div>

          <Field label="Description" htmlFor="tx-desc" error={errors.description?.message}>
            <Input
              id="tx-desc"
              autoComplete="off"
              placeholder={type === 'income' ? 'e.g. March salary' : type === 'transfer' ? 'e.g. Monthly savings' : 'e.g. Groceries at Carrefour'}
              invalid={!!errors.description}
              {...register('description', { onBlur: (e) => void suggestCategory(e.target.value) })}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label={type === 'transfer' ? 'From account' : 'Account'} htmlFor="tx-account" error={errors.accountId?.message}>
              <Controller
                control={control}
                name="accountId"
                render={({ field }) => (
                  <Select id="tx-account" value={field.value} onChange={field.onChange} invalid={!!errors.accountId} options={accountOptions(accounts, f.money, editing?.accountId)} placeholder="Choose an account" />
                )}
              />
            </Field>
            {type === 'transfer' ? (
              <Field label="To account" htmlFor="tx-to" error={errors.toAccountId?.message}>
                <Controller
                  control={control}
                  name="toAccountId"
                  render={({ field }) => (
                    <Select
                      id="tx-to"
                      value={field.value}
                      onChange={field.onChange}
                      invalid={!!errors.toAccountId}
                      options={accountOptions(accounts, f.money, editing?.toAccountId).filter((o) => o.value !== String(accountId))}
                      placeholder="Choose an account"
                    />
                  )}
                />
              </Field>
            ) : (
              <Field label="Category" error={errors.categoryId?.message}>
                <Controller
                  control={control}
                  name="categoryId"
                  render={({ field }) => <CategoryPicker categories={categories} kind={type} value={field.value} onChange={field.onChange} invalid={!!errors.categoryId} />}
                />
              </Field>
            )}
          </div>

          {crossCurrency && toAccount && (
            <Field
              label={`Amount received in ${toAccount.name}`}
              htmlFor="tx-to-amount"
              error={errors.toAmount?.message}
              hint="Enter exactly what arrived, so the rate your bank applied is preserved."
            >
              <AdornedInput id="tx-to-amount" inputMode="decimal" suffix={toAccount.currency} className="tnum" invalid={!!errors.toAmount} {...register('toAmount')} />
            </Field>
          )}

          {foreign && (
            <Field
              label={`Exchange rate · TND per 1 ${currency}`}
              htmlFor="tx-rate"
              error={errors.exchangeRate?.message}
              hint={
                preview !== null ? (
                  <>
                    Recorded as <span className="tnum font-medium text-fg-2">{f.money(preview, 'TND')}</span>
                    {configuredRate ? ' · prefilled from your configured rates' : ''}
                  </>
                ) : configuredRate === null ? (
                  'No rate is configured for this date. Enter the rate you used.'
                ) : undefined
              }
            >
              <Input
                id="tx-rate"
                inputMode="decimal"
                className="tnum"
                invalid={!!errors.exchangeRate}
                {...register('exchangeRate', { onChange: () => (userTouchedRate.current = true) })}
              />
            </Field>
          )}

          <div className="grid grid-cols-[1fr_1fr] gap-3">
            <Field label="Notes" htmlFor="tx-notes" optional>
              <Textarea id="tx-notes" rows={2} className="min-h-[52px]" {...register('notes')} />
            </Field>
            <Field label="Tags" htmlFor="tx-tags" optional hint="Separate with commas">
              <Input id="tx-tags" autoComplete="off" placeholder="e.g. family, work" {...register('tags')} />
            </Field>
          </div>

          {(occurrence || editing?.recurringId) && (
            <p className="flex items-center gap-1.5 text-xs text-fg-3">
              <Repeat className="size-3.5" />
              {occurrence ? 'This records the scheduled occurrence once; it cannot be recorded twice.' : 'Recorded from a recurring schedule.'}
            </p>
          )}
        </form>
      )}
    </Dialog>
  )
}
