import { QueryClient, useMutation, useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query'
import { toast } from 'sonner'
import { call, errorMessage, type Channel, type Input, type Output } from './api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false, retry: false },
    mutations: { retry: false }
  }
})

/** Read hook: one query per channel + input. */
export function useApi<K extends Channel>(channel: K, input?: Input<K>, options: { enabled?: boolean; keepPrevious?: boolean } = {}) {
  return useQuery<Output<K>>({
    queryKey: [channel, input ?? null],
    queryFn: () => (call as (c: K, i?: Input<K>) => Promise<Output<K>>)(channel, input),
    enabled: options.enabled,
    placeholderData: options.keepPrevious ? keepPreviousData : undefined
  })
}

/**
 * Write hook. Every successful write invalidates all cached reads: the database is local and
 * queries are fast, and it guarantees no view ever shows a stale balance.
 */
export function useApiMutation<K extends Channel>(
  channel: K,
  options: { success?: string | ((data: Output<K>) => string | null); silentError?: boolean; onSuccess?: (data: Output<K>) => void } = {}
) {
  const client = useQueryClient()
  return useMutation<Output<K>, Error, Input<K>>({
    mutationFn: (input) => (call as (c: K, i?: Input<K>) => Promise<Output<K>>)(channel, input),
    onSuccess: async (data) => {
      await client.invalidateQueries()
      const message = typeof options.success === 'function' ? options.success(data) : options.success
      if (message) toast.success(message)
      options.onSuccess?.(data)
    },
    onError: (error) => {
      if (!options.silentError) toast.error(errorMessage(error))
    }
  })
}
