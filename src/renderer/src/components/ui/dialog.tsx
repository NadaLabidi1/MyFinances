import type { ReactNode } from 'react'
import { Dialog as D } from 'radix-ui'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from './button'

export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = 480,
  className
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  footer?: ReactNode
  width?: number
  className?: string
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/25 animate-in dark:bg-black/55" />
        <D.Content
          style={{ width }}
          className={cn(
            'fixed left-1/2 top-[12vh] z-50 flex max-h-[80vh] max-w-[calc(100vw-48px)] -translate-x-1/2 flex-col rounded-lg border border-border bg-surface shadow-dialog animate-pop focus:outline-none',
            className
          )}
          onOpenAutoFocus={(e) => {
            const target = (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[data-autofocus]')
            if (target) {
              e.preventDefault()
              target.focus()
            }
          }}
        >
          <div className="flex items-start justify-between gap-4 px-5 pb-1 pt-4">
            <div className="min-w-0">
              <D.Title className="text-md font-semibold text-fg">{title}</D.Title>
              {description ? (
                <D.Description className="mt-0.5 text-sm text-fg-3">{description}</D.Description>
              ) : (
                <D.Description className="sr-only">{typeof title === 'string' ? title : 'Dialog'}</D.Description>
              )}
            </div>
            <D.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Close" className="-mr-1.5">
                <X />
              </Button>
            </D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">{children}</div>
          {footer && <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}

/** Right-hand detail panel. */
export function Sheet({
  open,
  onOpenChange,
  title,
  children,
  actions,
  width = 420
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  children: ReactNode
  actions?: ReactNode
  width?: number
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-black/10 animate-in dark:bg-black/40" />
        <D.Content
          style={{ width }}
          className="fixed bottom-2 right-2 top-[52px] z-50 flex flex-col rounded-lg border border-border bg-surface shadow-dialog animate-sheet focus:outline-none"
        >
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border px-4">
            <D.Title className="min-w-0 truncate text-md font-semibold">{title}</D.Title>
            <D.Description className="sr-only">Details</D.Description>
            <div className="flex items-center gap-1">
              {actions}
              <D.Close asChild>
                <Button variant="ghost" size="icon" aria-label="Close">
                  <X />
                </Button>
              </D.Close>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  )
}
