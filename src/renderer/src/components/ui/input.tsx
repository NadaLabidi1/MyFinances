import { forwardRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export const inputClass =
  'h-8 w-full rounded-md border border-border-strong bg-surface px-2.5 text-base text-fg placeholder:text-fg-4 transition-colors hover:border-fg-4 focus-visible:border-accent focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40 disabled:opacity-50 aria-invalid:border-negative aria-invalid:focus-visible:ring-negative/25'

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  ({ className, invalid, ...props }, ref) => (
    <input ref={ref} aria-invalid={invalid || undefined} spellCheck={false} className={cn(inputClass, className)} {...props} />
  )
)
Input.displayName = 'Input'

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  ({ className, invalid, ...props }, ref) => (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(inputClass, 'h-auto min-h-16 resize-none py-1.5 leading-5', className)}
      {...props}
    />
  )
)
Textarea.displayName = 'Textarea'

/** Input with a trailing adornment such as a currency code. */
export const AdornedInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { suffix?: ReactNode; prefix?: ReactNode; invalid?: boolean }>(
  ({ className, suffix, prefix, invalid, ...props }, ref) => (
    <div className="relative">
      {prefix && <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-fg-3">{prefix}</span>}
      <Input ref={ref} invalid={invalid} className={cn(prefix && 'pl-7', suffix && 'pr-12', className)} {...props} />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs font-medium text-fg-3">{suffix}</span>}
    </div>
  )
)
AdornedInput.displayName = 'AdornedInput'

export function Label({ children, htmlFor, className }: { children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn('text-xs font-medium text-fg-2', className)}>
      {children}
    </label>
  )
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  children,
  className,
  optional
}: {
  label?: ReactNode
  htmlFor?: string
  error?: string
  hint?: ReactNode
  children: ReactNode
  className?: string
  optional?: boolean
}) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {label && (
        <Label htmlFor={htmlFor}>
          {label}
          {optional && <span className="ml-1 font-normal text-fg-4">optional</span>}
        </Label>
      )}
      {children}
      {error ? <p className="text-xs text-negative">{error}</p> : hint ? <p className="text-xs text-fg-3">{hint}</p> : null}
    </div>
  )
}
