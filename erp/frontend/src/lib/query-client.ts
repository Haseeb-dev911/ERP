import { QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "./api";

/**
 * A failed read is always reported, including a lookup behind a dropdown or a background refresh
 * that leaves older data on screen. 401 sends the user to sign in; 404 is shown by the screen.
 */
const report = (error: Error) => {
  const status = error instanceof ApiError ? error.status : 0;
  if (status !== 401 && status !== 404) toast.error(error.message, { id: error.message });
};

/** The one place that sets caching behaviour. Writes invalidate (see query.ts), so reads can be trusted for a while. */
export const makeQueryClient = () =>
  new QueryClient({
    queryCache: new QueryCache({ onError: report }),
    defaultOptions: { queries: { retry: false, staleTime: 30_000, gcTime: 10 * 60_000, refetchOnWindowFocus: false } },
  });
