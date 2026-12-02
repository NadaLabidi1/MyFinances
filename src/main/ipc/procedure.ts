import type { BrowserWindow } from 'electron'
import { z } from 'zod'
import { AppError, translateDbError } from '../errors'

export interface Context {
  window: BrowserWindow | null
}

export interface Procedure<S extends z.ZodType, R> {
  schema: S
  handler: (input: z.output<S>, ctx: Context) => R | Promise<R>
}

export function procedure<S extends z.ZodType, R>(schema: S, handler: (input: z.output<S>, ctx: Context) => R | Promise<R>): Procedure<S, R> {
  return { schema, handler }
}

/** For channels that take no input. */
export const none = z.undefined()

export type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string; field?: string } }

export async function execute(proc: Procedure<z.ZodType, unknown>, raw: unknown, ctx: Context): Promise<Envelope<unknown>> {
  const parsed = proc.schema.safeParse(raw)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return {
      ok: false,
      error: { code: 'VALIDATION', message: issue?.message ?? 'Invalid input.', field: issue?.path.join('.') || undefined }
    }
  }
  try {
    return { ok: true, data: await proc.handler(parsed.data, ctx) }
  } catch (error) {
    const known = error instanceof AppError ? error : translateDbError(error)
    if (known) return { ok: false, error: { code: known.code, message: known.message, field: known.field } }
    console.error('[ipc] unexpected error', error)
    return { ok: false, error: { code: 'INTERNAL', message: 'Something went wrong. Your data was not changed.' } }
  }
}
