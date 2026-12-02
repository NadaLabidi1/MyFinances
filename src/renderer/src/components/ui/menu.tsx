import type { ReactNode } from 'react'
import { ContextMenu as CM, DropdownMenu as DM, Popover as P, Tooltip as T } from 'radix-ui'
import { cn } from '@/lib/utils'

const panel = 'z-50 min-w-44 overflow-hidden rounded-lg border border-border bg-surface p-1 shadow-pop animate-pop'
const item =
  'relative flex h-7 items-center gap-2 rounded-sm px-2 text-base text-fg outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-muted [&_svg]:size-3.5 [&_svg]:text-fg-3'

export interface MenuItem {
  label: ReactNode
  icon?: ReactNode
  shortcut?: string
  onSelect?: () => void
  destructive?: boolean
  disabled?: boolean
  separatorBefore?: boolean
  hidden?: boolean
}

export function DropdownMenu({ trigger, items, align = 'end', header }: { trigger: ReactNode; items: MenuItem[]; align?: 'start' | 'end'; header?: ReactNode }) {
  return (
    <DM.Root modal={false}>
      <DM.Trigger asChild>{trigger}</DM.Trigger>
      <DM.Portal>
        <DM.Content align={align} sideOffset={4} className={panel} onCloseAutoFocus={(e) => e.preventDefault()}>
          {header && <div className="px-2 pb-1.5 pt-1 text-xs text-fg-3">{header}</div>}
          {items
            .filter((i) => !i.hidden)
            .map((i, idx) => (
              <div key={idx}>
                {i.separatorBefore && <DM.Separator className="-mx-1 my-1 h-px bg-border" />}
                <DM.Item disabled={i.disabled} onSelect={i.onSelect} className={cn(item, i.destructive && 'text-negative [&_svg]:text-negative')}>
                  {i.icon}
                  <span className="flex-1">{i.label}</span>
                  {i.shortcut && <span className="ml-4 text-xs text-fg-4">{i.shortcut}</span>}
                </DM.Item>
              </div>
            ))}
        </DM.Content>
      </DM.Portal>
    </DM.Root>
  )
}

export function ContextMenu({ children, items }: { children: ReactNode; items: MenuItem[] }) {
  return (
    <CM.Root modal={false}>
      <CM.Trigger asChild>{children}</CM.Trigger>
      <CM.Portal>
        <CM.Content className={panel}>
          {items
            .filter((i) => !i.hidden)
            .map((i, idx) => (
              <div key={idx}>
                {i.separatorBefore && <CM.Separator className="-mx-1 my-1 h-px bg-border" />}
                <CM.Item disabled={i.disabled} onSelect={i.onSelect} className={cn(item, i.destructive && 'text-negative [&_svg]:text-negative')}>
                  {i.icon}
                  <span className="flex-1">{i.label}</span>
                  {i.shortcut && <span className="ml-4 text-xs text-fg-4">{i.shortcut}</span>}
                </CM.Item>
              </div>
            ))}
        </CM.Content>
      </CM.Portal>
    </CM.Root>
  )
}

export function Popover({
  trigger,
  children,
  align = 'start',
  className,
  open,
  onOpenChange,
  side
}: {
  trigger: ReactNode
  children: ReactNode
  align?: 'start' | 'center' | 'end'
  className?: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
  side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  return (
    <P.Root open={open} onOpenChange={onOpenChange}>
      <P.Trigger asChild>{trigger}</P.Trigger>
      <P.Portal>
        <P.Content align={align} side={side} sideOffset={4} className={cn('z-50 rounded-lg border border-border bg-surface shadow-pop animate-pop focus:outline-none', className)}>
          {children}
        </P.Content>
      </P.Portal>
    </P.Root>
  )
}

export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <T.Provider delayDuration={450} skipDelayDuration={150}>
      {children}
    </T.Provider>
  )
}

export function Tooltip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  if (!content) return <>{children}</>
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
          sideOffset={5}
          className="z-[60] max-w-72 rounded-md bg-fg px-2 py-1 text-xs text-bg shadow-pop animate-in dark:bg-[#2b2b30] dark:text-fg"
        >
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  )
}
