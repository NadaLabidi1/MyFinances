/**
 * Typed client for the main-process router. Types come from the router itself
 * (type-only import), so inputs and outputs can never drift from the implementation.
 */
import type { z } from 'zod'
import type { AppRouter } from '../../../main/ipc/router'

export type Channel = keyof AppRouter
export type Input<K extends Channel> = z.input<AppRouter[K]['schema']>
export type Output<K extends Channel> = Awaited<ReturnType<AppRouter[K]['handler']>>

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string; field?: string } }

export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly field?: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

type Args<K extends Channel> = undefined extends Input<K> ? [input?: Input<K>] : [input: Input<K>]

export async function call<K extends Channel>(channel: K, ...args: Args<K>): Promise<Output<K>> {
  const bridge = window.myfinance
  if (!bridge) throw new ApiError('INTERNAL', 'MyFinance must run inside its desktop application.')
  const result = (await bridge.invoke(channel, args[0])) as Envelope<Output<K>>
  if (!result.ok) throw new ApiError(result.error.code, result.error.message, result.error.field)
  return result.data
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof Error) return error.message
  return 'Something went wrong.'
}
