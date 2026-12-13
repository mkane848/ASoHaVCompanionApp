import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 10_000,
      // Must be at least the persister's maxAge, or a query is garbage-collected (and dropped
      // from the saved cache) long before the saved copy would expire (queryPersist.ts).
      gcTime: 24 * 60 * 60 * 1000,
    },
  },
});
