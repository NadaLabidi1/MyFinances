/** Finance-specific building blocks shared by every page. */
import { useMemo, useState, type ReactNode } from 'react'
import { Command } from 'cmdk'
import {
  Baby, BookOpen, Briefcase, Building2, Bus, Car, Check, ChevronDown, CircleDashed, Clapperboard, Coffee, Dumbbell, Fuel,
  Gamepad2, Gift, GraduationCap, HandCoins, HeartPulse, House, Landmark, Laptop, Music, PawPrint, PiggyBank, Pill, Plane,
  Receipt, Repeat, Shirt, ShoppingBag, ShoppingBasket, Smartphone, Sparkles, TrendingUp, Utensils, Wallet, Wifi, Wrench, Zap,
  type LucideIcon
} from 'lucide-react'
import type { Currency } from '@shared/money'
import type { Account, Category, CategoryKind } from '@shared/types'
import { PALETTE } from '@shared/categories'
import { useFormat } from '@/lib/app-state'
import { cn } from '@/lib/utils'
import { Popover } from './ui/menu'

export const ICONS: Record<string, LucideIcon> = {
  home: House, 'shopping-basket': ShoppingBasket, utensils: Utensils, coffee: Coffee, car: Car, fuel: Fuel, bus: Bus,
  'shopping-bag': ShoppingBag, shirt: Shirt, 'heart-pulse': HeartPulse, pill: Pill, dumbbell: Dumbbell, clapperboard: Clapperboard,
  music: Music, 'gamepad-2': Gamepad2, repeat: Repeat, plane: Plane, sparkles: Sparkles, 'graduation-cap': GraduationCap,
  'book-open': BookOpen, receipt: Receipt, zap: Zap, wifi: Wifi, smartphone: Smartphone, gift: Gift, baby: Baby,
  'paw-print': PawPrint, wrench: Wrench, landmark: Landmark, briefcase: Briefcase, laptop: Laptop, 'building-2': Building2,
  'trending-up': TrendingUp, 'piggy-bank': PiggyBank, 'hand-coins': HandCoins, 'circle-dashed': CircleDashed, wallet: Wallet
}

export function CategoryIcon({ icon, color, size = 'md', className }: { icon: string | null | undefined; color: string | null | undefined; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const Icon = ICONS[icon ?? ''] ?? CircleDashed
  const dims = { sm: 'size-5 [&_svg]:size-3', md: 'size-6 [&_svg]:size-3.5', lg: 'size-8 [&_svg]:size-4' }[size]
  const c = color ?? '#9a9690'
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-md', dims, className)}
      style={{ background: `color-mix(in oklab, ${c} 16%, transparent)`, color: c }}
    >
      <Icon strokeWidth={2} />
    </span>
  )
}

/**
 * Amount display. Tabular figures; the currency code is quieter than the number.
 * `tone="flow"` colours positive amounts green (money in) and leaves outflows neutral.
 */
export function Money({
  value,
  currency = 'TND',
  sign = 'auto',
  tone = 'none',
  code = true,
  className,
  trim
}: {
  value: number
  currency?: Currency
  sign?: 'auto' | 'always' | 'never'
  tone?: 'none' | 'flow' | 'signed' | 'muted'
  /** Show the currency code after the number (default) or before it, as in a headline figure. */
  code?: boolean | 'before'
  className?: string
  trim?: boolean
}) {
  const f = useFormat()
  const text = f.amount(value, currency, { sign, trimZeroDecimals: trim })
  const color =
    tone === 'flow' ? (value > 0 ? 'text-positive' : '') : tone === 'signed' ? (value > 0 ? 'text-positive' : value < 0 ? 'text-negative' : '') : tone === 'muted' ? 'text-fg-3' : ''
  return (
    <span className={cn('tnum whitespace-nowrap', color, className)}>
      {code === 'before' && <span className="mr-1.5">{currency}</span>}
      {text}
      {code === true && <span className="ml-1 text-[0.82em] font-normal opacity-60">{currency}</span>}
    </span>
  )
}

export function ColorSwatches({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {PALETTE.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Colour ${c}`}
          onClick={() => onChange(c)}
          className={cn('flex size-5 items-center justify-center rounded-full ring-offset-2 ring-offset-surface transition-shadow', value === c && 'ring-2 ring-fg-3')}
          style={{ background: c }}
        >
          {value === c && <Check className="size-3 text-white" strokeWidth={3} />}
        </button>
      ))}
    </div>
  )
}

/** Searchable category picker, grouped by parent, with subcategories indented. */
export function CategoryPicker({
  categories,
  kind,
  value,
  onChange,
  invalid,
  id,
  placeholder = 'Choose a category',
  allowParentsOnly
}: {
  categories: Category[]
  kind: CategoryKind
  value: number | null
  onChange: (id: number) => void
  invalid?: boolean
  id?: string
  placeholder?: string
  allowParentsOnly?: boolean
}) {
  const [open, setOpen] = useState(false)
  const list = useMemo(() => categories.filter((c) => c.kind === kind && (!c.archivedAt || c.id === value)), [categories, kind, value])
  const parents = list.filter((c) => c.parentId === null)
  const selected = categories.find((c) => c.id === value)
  const parentOf = selected?.parentId ? categories.find((c) => c.id === selected.parentId) : null
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      className="w-[var(--radix-popover-trigger-width)] min-w-64 p-0"
      trigger={
        <button
          id={id}
          type="button"
          aria-invalid={invalid || undefined}
          className="flex h-8 w-full items-center gap-2 rounded-md border border-border-strong bg-surface px-2 text-left text-base transition-colors hover:border-fg-4 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-negative"
        >
          {selected ? (
            <>
              <CategoryIcon icon={selected.icon} color={selected.color} size="sm" />
              <span className="min-w-0 flex-1 truncate">
                {parentOf && <span className="text-fg-3">{parentOf.name} › </span>}
                {selected.name}
              </span>
            </>
          ) : (
            <span className="flex-1 pl-0.5 text-fg-4">{placeholder}</span>
          )}
          <ChevronDown className="size-3.5 text-fg-3" />
        </button>
      }
    >
      <Command className="flex max-h-80 flex-col" loop>
        <Command.Input autoFocus placeholder="Search categories…" className="h-9 border-b border-border bg-transparent px-3 text-base outline-none placeholder:text-fg-4" />
        <Command.List className="overflow-y-auto p-1">
          <Command.Empty className="px-3 py-6 text-center text-sm text-fg-3">No category found.</Command.Empty>
          {parents.map((p) => {
            const children = allowParentsOnly ? [] : list.filter((c) => c.parentId === p.id)
            return (
              <Command.Group key={p.id}>
                {[p, ...children].map((c) => (
                  <Command.Item
                    key={c.id}
                    value={`${c.id} ${c.name} ${c.parentId ? p.name : ''}`}
                    onSelect={() => {
                      onChange(c.id)
                      setOpen(false)
                    }}
                    className={cn('flex h-8 items-center gap-2 rounded-sm px-2 text-base data-[selected=true]:bg-muted', c.parentId && 'pl-8')}
                  >
                    {c.parentId ? <span className="size-1.5 rounded-full" style={{ background: c.color }} /> : <CategoryIcon icon={c.icon} color={c.color} size="sm" />}
                    <span className="flex-1 truncate">{c.name}</span>
                    {c.id === value && <Check className="size-3.5 text-accent" />}
                  </Command.Item>
                ))}
              </Command.Group>
            )
          })}
        </Command.List>
      </Command>
    </Popover>
  )
}

export function accountOptions(accounts: Account[], money: (v: number, c: Currency) => string, current?: number | null) {
  return accounts
    .filter((a) => !a.archivedAt || a.id === current)
    .map((a) => ({
      value: String(a.id),
      label: (
        <span className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ background: a.color }} />
          {a.name}
        </span>
      ),
      hint: money(a.balance, a.currency)
    }))
}

export function Stat({ label, value, sub, className, title }: { label: ReactNode; value: ReactNode; sub?: ReactNode; className?: string; title?: string }) {
  return (
    <div className={cn('min-w-0', className)} title={title}>
      <div className="truncate text-xs text-fg-3">{label}</div>
      <div className="mt-1 truncate text-xl font-semibold tracking-[-0.01em] text-fg">{value}</div>
      {sub && <div className="mt-0.5 truncate text-xs text-fg-3">{sub}</div>}
    </div>
  )
}

/** "+12%" style delta with direction-aware colour. `goodWhenUp=false` for expenses. */
export function Delta({ value, goodWhenUp = true, className }: { value: number | null; goodWhenUp?: boolean; className?: string }) {
  if (value === null || !Number.isFinite(value)) return <span className={cn('text-fg-4', className)}>—</span>
  const up = value > 0
  const flat = Math.abs(value) < 0.005
  const good = flat ? null : up === goodWhenUp
  return (
    <span className={cn('tnum font-medium', good === null ? 'text-fg-3' : good ? 'text-positive' : 'text-negative', className)}>
      {flat ? '±0%' : `${up ? '+' : '−'}${Math.abs(value * 100).toFixed(Math.abs(value) < 0.1 ? 1 : 0)}%`}
    </span>
  )
}
