/** Chart theming: Recharts needs concrete colours, so tokens are read from the live CSS. */
import { useEffect, useState, type ReactNode } from 'react'
import { useApp, useFormat } from '@/lib/app-state'
import type { Currency } from '@shared/money'

export interface ChartColors {
  accent: string
  positive: string
  negative: string
  warning: string
  grid: string
  axis: string
  fg: string
  muted: string
  surface: string
  expense: string
}

function read(): ChartColors {
  const s = getComputedStyle(document.documentElement)
  const v = (name: string) => s.getPropertyValue(name).trim()
  return {
    accent: v('--accent') || '#1f6b4f',
    positive: v('--positive'),
    negative: v('--negative'),
    warning: v('--warning'),
    grid: v('--border'),
    axis: v('--fg-3'),
    fg: v('--fg'),
    muted: v('--muted'),
    surface: v('--surface'),
    expense: v('--border-strong')
  }
}

export function useChartColors(): ChartColors {
  const { dark, settings } = useApp()
  const [colors, setColors] = useState<ChartColors>(read)
  useEffect(() => {
    // color-mix() values resolve after the class/variable change is applied.
    const id = requestAnimationFrame(() => setColors(read()))
    return () => cancelAnimationFrame(id)
  }, [dark, settings?.accentColor])
  return colors
}

export const axisProps = (colors: ChartColors) => ({
  stroke: colors.grid,
  tick: { fill: colors.axis, fontSize: 11 },
  tickLine: false,
  axisLine: false
})

export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
  currency = 'TND',
  valueFormatter
}: {
  active?: boolean
  payload?: { name?: string; value?: number; color?: string; dataKey?: string; payload?: Record<string, unknown> }[]
  label?: string | number
  labelFormatter?: (label: string | number) => ReactNode
  currency?: Currency
  valueFormatter?: (value: number, name?: string) => ReactNode
}) {
  const f = useFormat()
  if (!active || !payload?.length) return null
  return (
    <div className="min-w-40 rounded-md border border-border bg-surface px-2.5 py-2 text-xs shadow-pop">
      {label !== undefined && <div className="mb-1 font-medium text-fg">{labelFormatter ? labelFormatter(label) : label}</div>}
      {payload.map((p, i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-px">
          <span className="flex items-center gap-1.5 text-fg-3">
            <span className="size-2 rounded-[2px]" style={{ background: p.color }} />
            {p.name}
          </span>
          <span className="tnum font-medium text-fg">{valueFormatter ? valueFormatter(p.value ?? 0, p.name) : f.money(p.value ?? 0, currency)}</span>
        </div>
      ))}
    </div>
  )
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean }[] }) {
  return (
    <div className="flex items-center gap-3 text-xs text-fg-3">
      {items.map((i) => (
        <span key={i.label} className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-[2px]" style={{ background: i.color }} />
          {i.label}
        </span>
      ))}
    </div>
  )
}
