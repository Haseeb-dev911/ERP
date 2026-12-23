"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "./api";

export const useGet = <T>(path: string, enabled = true) => useQuery({ queryKey: [path], queryFn: () => api<T>(path), enabled });

export const errorText = (e: unknown) =>
  e instanceof ApiError && e.errors.length ? e.errors.map((x) => x.message).join(" ") : (e as Error).message;

/** Runs a write, reports the outcome and refreshes what is on screen. */
export function useAct() {
  const client = useQueryClient();
  return async (path: string, method: string, body?: unknown, done?: string) => {
    try {
      await api(path, method, body);
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    } finally {
      await client.invalidateQueries();
    }
  };
}
