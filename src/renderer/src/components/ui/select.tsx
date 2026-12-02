import type { ReactNode } from 'react'
import { Select as S } from 'radix-ui'
import { Check, ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface SelectOption<V extends string = string> {
  value: V
  label: ReactNode
  /** Text shown in the trigger when different from the option label. */
  display?: ReactNode
  hint?: ReactNode
  disabled?: boolean
  group?: string
}

export function Select<V extends string>({
  value,
  onChange,
  options,
  placeholder = 'Select…',
  className,
  invalid,
  disabled,
  id,
  size = 'md',
  align = 'start'
}: {
  value: V | null | undefined
  onChange: (value: V) => void
  options: SelectOption<V>[]
  placeholder?: string
  className?: string
  invalid?: boolean
  disabled?: boolean
  id?: string
  size?: 'sm' | 'md'
  align?: 'start' | 'end'
}) {
  const selected = options.find((o) => o.value === value)
  const groups = [...new Set(options.map((o) => o.group ?? ''))]
  return (
    <S.Root value={value ?? undefined} onValueChange={(v) => onChange(v as V)} disabled={disabled}>
      <S.Trigger
        id={id}
        aria-invalid={invalid || undefined}
        className={cn(
          'flex w-full items-center justify-between gap-2 rounded-md border border-border-strong bg-surface px-2.5 text-left text-fg transition-colors hover:border-fg-4 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50 aria-invalid:border-negative data-[placeholder]:text-fg-4',
          size === 'sm' ? 'h-7 text-sm' : 'h-8 text-base',
          className
        )}
      >
        <span className="min-w-0 flex-1 truncate">{selected ? (selected.display ?? selected.label) : <S.Value placeholder={placeholder} />}</span>
        <S.Icon>
          <ChevronDown className="size-3.5 text-fg-3" />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          position="popper"
          align={align}
          sideOffset={4}
          className="z-50 max-h-[min(360px,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-lg border border-border bg-surface shadow-pop animate-pop"
        >
          <S.Viewport className="p-1">
            {groups.map((g) => (
              <S.Group key={g}>
                {g && <S.Label className="px-2 pb-1 pt-2 text-2xs font-medium uppercase tracking-wide text-fg-4">{g}</S.Label>}
                {options
                  .filter((o) => (o.group ?? '') === g)
                  .map((o) => (
                    <S.Item
                      key={o.value}
                      value={o.value}
                      disabled={o.disabled}
                      className="relative flex h-7 items-center gap-2 rounded-sm pl-2 pr-7 text-base text-fg outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-muted"
                    >
                      <S.ItemText>{o.label}</S.ItemText>
                      {o.hint && <span className="ml-auto pl-4 text-xs text-fg-3 tnum">{o.hint}</span>}
                      <S.ItemIndicator className="absolute right-2">
                        <Check className="size-3.5 text-accent" />
                      </S.ItemIndicator>
                    </S.Item>
                  ))}
              </S.Group>
            ))}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  )
}
