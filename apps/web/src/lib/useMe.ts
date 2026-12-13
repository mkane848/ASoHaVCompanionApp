import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from './api.js';

export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: api.auth.me,
    retry: false,
    // A failed refetch over a restored or earlier copy (bad wifi, a server restart) keeps the copy
    // on screen; only a first load with nothing to show goes to the error boundary. A 401 never
    // throws: App reads it as signed out.
    throwOnError: (err, query) => query.state.data === undefined && !isUnauthorized(err),
  });
}
