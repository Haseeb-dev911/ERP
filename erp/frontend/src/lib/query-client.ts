import { QueryClient } from "@tanstack/react-query";

/** The one place that sets caching behaviour. Writes invalidate (see query.ts), so reads can be trusted for a while. */
export const makeQueryClient = () =>
  new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: 10 * 60_000, refetchOnWindowFocus: false } },
  });
