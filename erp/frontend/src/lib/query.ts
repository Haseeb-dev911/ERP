"use client";
import { useQuery, useQueryClient, type Query, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAuthStore } from "@/features/auth/store/auth-store";
import { api, apiFile, ApiError } from "./api";

// Lookup data that changes only when someone edits it.
const STABLE = new Set(["departments", "designations", "accounts", "components", "rates", "business", "print-templates", "signatures"]);
const COMPANY = /^\/(payroll|hr)\/companies\/([^/?]+)\/([^/?]+)/;

/**
 * ["api", user, "payroll", "companies", company, resource, …]. The user and company are part of
 * the key, so one account or company can never be served another's cached data.
 */
function queryKey(userId: string | undefined, path: string) {
  const [route, search] = path.split("?");
  return ["api", userId, ...route!.split("/").filter(Boolean), ...(search ? [search] : [])];
}

const staleTime = (path: string) => {
  const resource = COMPANY.exec(path)?.[3];
  return resource && STABLE.has(resource) ? { staleTime: 5 * 60_000 } : {};
};

/**
 * `fresh` refetches on every mount: for screens that copy the data into a form.
 * `keepPrevious` shows the last page of the same company while the next one loads.
 */
export function useGet<T>(path: string, enabled = true, { fresh = false, keepPrevious = false } = {}) {
  const userId = useAuthStore((s) => s.user?.id);
  const key = queryKey(userId, path);
  return useQuery<T>({
    queryKey: key,
    queryFn: () => api<T>(path),
    enabled,
    ...(fresh ? { staleTime: 0 } : staleTime(path)),
    // Never across accounts, companies or resources.
    placeholderData: keepPrevious
      ? (previous, query) => ([1, 4, 5].every((i) => query?.queryKey[i] === key[i]) ? previous : undefined)
      : undefined,
  });
}

/** An image from the API as an object URL, cached like any other read. */
export function useFileUrl(path: string, enabled = true) {
  const userId = useAuthStore((s) => s.user?.id);
  const { data, error } = useQuery({ queryKey: queryKey(userId, path), queryFn: () => apiFile(path), enabled, ...staleTime(path) });
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!data || !enabled) return;
    const made = URL.createObjectURL(data);
    setUrl(made);
    return () => {
      URL.revokeObjectURL(made);
      setUrl("");
    };
  }, [data, enabled]);
  return { url, error };
}

// What a write to each resource can change elsewhere. The audit log changes with all of them.
const AFFECTS: Record<string, string[]> = {
  accounts: ["accounts", "components"],
  advances: ["advances", "dashboard", "runs"],
  business: ["business"],
  components: ["components", "employees", "runs"],
  departments: ["departments", "employees", "dashboard", "leaves"],
  designations: ["designations", "employees", "dashboard"],
  // Loans, advances and attendance rows show the employee's name and code.
  employees: ["employees", "departments", "designations", "dashboard", "runs", "loans", "advances", "leaves"],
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
    if (path === "/hr/companies") await client.invalidateQueries({ predicate: (q) => q.queryKey[2] === "hr" && q.queryKey[3] === "companies" });
    return;
  }
  const [, module, companyId, resource] = match;
  // HR writes reach many screens (both modules share the employees), so they refresh the whole company.
  const affected = module === "payroll" && AFFECTS[resource!] ? [...AFFECTS[resource!]!, "logs"] : undefined;
  const predicate = (q: Query) => q.queryKey[4] === companyId && (!affected || affected.includes(String(q.queryKey[5])));
  client.removeQueries({ type: "inactive", predicate });
  await client.invalidateQueries({ predicate });
}

export const errorText = (e: unknown) =>
  e instanceof ApiError && e.errors.length ? e.errors.map((x) => x.message).join(" ") : (e as Error).message;

// Writes under way, so a second click cannot send the same thing twice. A different body is a different action.
const running = new Set<string>();

/** Runs a write, reports the outcome and refreshes what is on screen. */
export function useAct() {
  const client = useQueryClient();
  return async (path: string, method: string, body?: unknown, done?: string) => {
    const key = `${method} ${path} ${JSON.stringify(body)}`;
    if (running.has(key)) return false;
    running.add(key);
    try {
      await api(path, method, body);
      if (done) toast.success(done);
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    } finally {
      await invalidateAfter(client, path);
      running.delete(key);
    }
  };
}
