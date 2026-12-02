import type { ReactNode } from 'react'
import { Checkbox as CB, Switch as SW } from 'radix-ui'
import { Check, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'positive' | 'negative' | 'warning' | 'accent' | 'outline'; className?: string }) {
  const tones = {
    neutral: 'bg-muted text-fg-2',
    positive: 'bg-[color-mix(in_oklab,var(--positive)_13%,transparent)] text-positive',
    negative: 'bg-[color-mix(in_oklab,var(--negative)_13%,transparent)] text-negative',
    warning: 'bg-[color-mix(in_oklab,var(--warning)_15%,transparent)] text-warning',
    accent: 'bg-accent-soft text-accent-text',
    outline: 'border border-border-strong text-fg-3'
  }
  return <span className={cn('inline-flex h-[18px] items-center gap-1 whitespace-nowrap rounded-sm px-1.5 text-2xs font-medium', tones[tone], className)}>{children}</span>
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd className={cn('inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-xs border border-border-strong bg-surface px-1 font-sans text-2xs font-medium text-fg-3', className)}>
      {children}
    </kbd>
  )
}

export function ProgressBar({
  value,
  tone = 'accent',
  className,
  color,
  marker
}: {
  /** 0..1+, values above 1 render full. */
  value: number
  tone?: 'accent' | 'positive' | 'warning' | 'negative' | 'neutral'
  className?: string
  color?: string
  /** Optional marker position 0..1 (e.g. how far through the month we are). */
  marker?: number
}) {
  const tones = { accent: 'bg-accent', positive: 'bg-positive', warning: 'bg-warning', negative: 'bg-negative', neutral: 'bg-fg-3' }
  const width = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1)) * 100
  return (
    <div className={cn('relative h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}>
      <div className={cn('h-full rounded-full transition-[width] duration-300', !color && tones[tone])} style={{ width: `${width}%`, background: color }} />
      {marker !== undefined && marker > 0 && marker < 1 && <div className="absolute inset-y-0 w-px bg-fg-3/70" style={{ left: `${marker * 100}%` }} />}
    </div>
  )
}

export function Spinner({ className }: { className?: string }) {
  return <span className={cn('inline-block size-4 animate-spin rounded-full border-2 border-border-strong border-t-fg-2', className)} aria-label="Loading" />
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-sm bg-muted', className)} />
}

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-12 text-center', className)}>
      {icon && <div className="mb-3 flex size-9 items-center justify-center rounded-md border border-border bg-subtle text-fg-3 [&_svg]:size-4.5">{icon}</div>}
      <p className="text-md font-medium text-fg">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-fg-3">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Switch({ checked, onCheckedChange, id, disabled }: { checked: boolean; onCheckedChange: (v: boolean) => void; id?: string; disabled?: boolean }) {
  return (
    <SW.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className="relative inline-flex h-[18px] w-8 shrink-0 items-center rounded-full bg-border-strong transition-colors data-[state=checked]:bg-accent disabled:opacity-50"
    >
      <SW.Thumb className="block size-3.5 translate-x-0.5 rounded-full bg-white shadow-sm transition-transform data-[state=checked]:translate-x-[15px]" />
    </SW.Root>
  )
}

export function Checkbox({ checked, onCheckedChange, id, 'aria-label': ariaLabel }: { checked: boolean | 'indeterminate'; onCheckedChange: (v: boolean) => void; id?: string; 'aria-label'?: string }) {
  return (
    <CB.Root
      id={id}
      aria-label={ariaLabel}
      checked={checked}
      onCheckedChange={(v) => onCheckedChange(v === true)}
      onClick={(e) => e.stopPropagation()}
      className="flex size-3.5 shrink-0 items-center justify-center rounded-xs border border-border-strong bg-surface data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=indeterminate]:border-accent data-[state=indeterminate]:bg-accent"
    >
      <CB.Indicator className="text-accent-fg">{checked === 'indeterminate' ? <Minus className="size-3" /> : <Check className="size-3" strokeWidth={3} />}</CB.Indicator>
    </CB.Root>
  )
}

export function Segmented<V extends string>({
  value,
  onChange,
  options,
  className,
  size = 'md'
}: {
  value: V
  onChange: (v: V) => void
  options: { value: V; label: ReactNode; title?: string }[]
  className?: string
  size?: 'sm' | 'md'
}) {
  return (
    <div role="radiogroup" className={cn('inline-flex items-center gap-0.5 rounded-md bg-muted p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          title={o.title}
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'inline-flex items-center justify-center gap-1.5 rounded-[5px] px-2.5 font-medium text-fg-3 transition-colors hover:text-fg [&_svg]:size-3.5',
            size === 'sm' ? 'h-6 text-xs' : 'h-7 text-sm',
            value === o.value && 'bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/0.08)] dark:bg-border-strong'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Section header used across pages: title on the left, actions on the right. */
export function SectionHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-h-10 items-center justify-between gap-3 px-4', className)}>
      <div className="min-w-0">
        <h2 className="truncate text-sm font-semibold text-fg">{title}</h2>
        {description && <p className="truncate text-xs text-fg-3">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
    </div>
  )
}

/** Bordered surface. Used for primary blocks of a page; contents use dividers, not nested panels. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn('min-w-0 rounded-xl border border-border bg-surface shadow-card', className)}>{children}</section>
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span className={cn('inline-block size-2 shrink-0 rounded-full', className)} style={{ background: color }} />
}
