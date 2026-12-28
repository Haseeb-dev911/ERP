"use client";
import { useQuery, useQueryClient, type Query, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuthStore } from "@/features/auth/store/auth-store";
import { api, ApiError } from "./api";

// Lookup data that changes only when someone edits it.
const STABLE = new Set(["departments", "designations", "accounts", "components", "rates", "business", "print-templates", "signatures"]);
const COMPANY = /^\/payroll\/companies\/([^/?]+)\/([^/?]+)/;

/**
 * ["api", user, "payroll", "companies", company, resource, …]. The user and company are part of
 * the key, so one account or company can never be served another's cached data.
 */
function queryKey(userId: string | undefined, path: string) {
  const [route, search] = path.split("?");
  return ["api", userId, ...route!.split("/").filter(Boolean), ...(search ? [search] : [])];
}

/** `fresh` refetches on every mount: for screens that copy the data into a form. */
export function useGet<T>(path: string, enabled = true, { fresh = false } = {}) {
  const userId = useAuthStore((s) => s.user?.id);
  const resource = COMPANY.exec(path)?.[2];
  return useQuery({
    queryKey: queryKey(userId, path),
    queryFn: () => api<T>(path),
    enabled,
    ...(fresh ? { staleTime: 0 } : resource && STABLE.has(resource) ? { staleTime: 5 * 60_000 } : {}),
  });
}

// What a write to each resource can change elsewhere. The audit log changes with all of them.
const AFFECTS: Record<string, string[]> = {
  accounts: ["accounts", "components"],
  advances: ["advances", "dashboard", "runs"],
  business: ["business"],
  components: ["components", "employees", "runs"],
  departments: ["departments", "employees", "dashboard"],
  designations: ["designations", "employees", "dashboard"],
  employees: ["employees", "departments", "designations", "dashboard", "runs"],
  leaves: ["leaves", "runs"],
  loans: ["loans", "dashboard", "runs"],
  "print-templates": ["print-templates"],
  rates: ["rates", "runs"],
  runs: ["runs", "loans", "advances", "dashboard", "leaves"],
  signatures: ["signatures", "print-templates"],
};

/** After a write: cached copies it may have changed are dropped, and those on screen reload. */
export async function invalidateAfter(client: QueryClient, path: string) {
  const match = COMPANY.exec(path);
  if (!match) {
    if (path === "/companies") await client.invalidateQueries({ predicate: (q) => q.queryKey[2] === "companies" });
    return;
  }
  const [, companyId, resource] = match;
  const affected = AFFECTS[resource!] && [...AFFECTS[resource!]!, "logs"];
  const predicate = (q: Query) => q.queryKey[4] === companyId && (!affected || affected.includes(String(q.queryKey[5])));
  client.removeQueries({ type: "inactive", predicate });
  await client.invalidateQueries({ predicate });
}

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
      await invalidateAfter(client, path);
    }
  };
}
