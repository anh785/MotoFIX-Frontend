import { QueryClient } from '@tanstack/react-query';
import { ApiError, normalizeApiError } from './errorHandler';

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  const normalized = error instanceof ApiError ? error : normalizeApiError(error);
  if (normalized.isCanceled) return false;
  if (normalized.status >= 400 && normalized.status < 500) return false;
  return normalized.isNetworkError || normalized.isTimeout || normalized.status >= 500;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 300_000,
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
    mutations: {
      // Never auto-retry write operations blindly to avoid duplicate side effects
      retry: false,
    },
  },
});

export function clearPrivateQueryCache(): void {
  queryClient.cancelQueries();
  queryClient.clear();
}
