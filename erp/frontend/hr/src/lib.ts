"use client";
import { useParams } from "next/navigation";
import type { FieldDef } from "@/components/form";
import { useGet } from "@/lib/query";
import type { FieldType } from "@/lib/validation";

/** Base API path and page path of the HR company in the URL. */
export function useHr() {
  const { companyId } = useParams<{ companyId: string }>();
  return { companyId, api: `/hr/companies/${companyId}`, page: `/hr/${companyId}` };
}

export interface FieldSpec {
  name: string; label: string; type?: FieldType; required?: boolean; options?: string[]; source?: string; max?: number; wide?: boolean;
}
export interface Kind { label: string; fields: FieldSpec[]; columns: string[]; access: "profile" | "bank" | "medical" | "policy"; parent?: string; files?: boolean; immutable?: boolean }
export interface Meta {
  owner: boolean;
  permissions: string[];
  permissionGroups: { key: string; label: string; permissions: [string, string][] }[];
  lists: { key: string; label: string; system: boolean }[];
  fields: Record<string, FieldSpec[]>;
  kinds: Record<string, Kind>;
  leaveTypes: string[];
  timeZone: string;
  content: { employees: string[]; leaves: string[]; expenses: string[]; tabs: string[] };
}
export interface Named { id: string; name: string; active?: boolean }
export interface Options {
  employees: { id: string; code: string; name: string; active: boolean; expenseApproverId: string | null }[];
  lists: Record<string, Named[]>;
  workPolicies: Named[];
  leavePolicies: (Named & { category: string })[];
  expenseTypes: (Named & { tags: Named[] })[];
}

export const useMeta = () => useGet<Meta>(`${useHr().api}/meta`);
export const useOptions = () => useGet<Options>(`${useHr().api}/options`);

/** Whether the user may do something. Only hides controls: the server checks every request. */
export function useCan() {
  const meta = useMeta();
  return (permission: string) => !!meta.data?.permissions.includes(permission);
}

export type Choice = { value: string; label: string };
export const choices = (rows: Named[] | undefined): Choice[] => (rows ?? []).filter((r) => r.active !== false).map((r) => ({ value: r.id, label: r.name }));
export const names = (values: readonly string[]): Choice[] => values.map((v) => ({ value: v, label: v }));
export const employeeChoices = (options: Options | undefined, activeOnly = false): Choice[] =>
  (options?.employees ?? []).filter((e) => !activeOnly || e.active).map((e) => ({ value: e.id, label: `${e.name} (${e.code})` }));

function choicesFor(spec: FieldSpec, options: Options | undefined, parents: Choice[]): Choice[] | undefined {
  // Stored codes such as ACTIVE read as "Active".
  if (spec.options) return spec.options.map((v) => ({ value: v, label: /^[A-Z]{4,}$/.test(v) ? title(v) : v }));
  const source = spec.source;
  if (!source) return undefined;
  if (source === "employee") return employeeChoices(options);
  if (source === "parent") return parents;
  if (source === "policy:work") return choices(options?.workPolicies);
  if (source === "policy:any") return choices(options?.leavePolicies);
  if (source.startsWith("policy:")) return choices(options?.leavePolicies.filter((p) => p.category === source.slice(7)));
  if (source === "list:expense_typeId") return choices(options?.expenseTypes);
  // A field named ...Id holds the value's id; any other holds its name.
  const rows = options?.lists[source.slice(5)];
  return spec.name.endsWith("Id") ? choices(rows) : names(choices(rows).map((c) => c.label));
}

/** Turns the server's field descriptions into the form component's fields. */
export const fieldDefs = (specs: FieldSpec[], options?: Options, parents: Choice[] = []): FieldDef[] =>
  specs.map((s) => ({
    name: s.name, label: s.label, type: s.type ?? "text", required: s.type === "checkbox" ? false : s.required, wide: s.wide,
    ...(s.type === "select" ? { options: choicesFor(s, options, parents) ?? [] } : {}),
  }));

/** How a stored value reads in a table. */
export function display(spec: FieldSpec, value: unknown, options?: Options, parents: Choice[] = []): string {
  if (spec.type === "checkbox") return value ? "Yes" : "No";
  if (value === null || value === undefined || value === "") return "—";
  const found = spec.type === "select" ? choicesFor(spec, options, parents)?.find((c) => c.value === value) : undefined;
  return found?.label ?? String(value);
}

export const title = (v: string) => (v === "TOIL" ? v : v.charAt(0) + v.slice(1).toLowerCase());
export const hours = (minutes: number) => `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`;
/** Today on the company's calendar, as yyyy-mm-dd. */
export const todayIn = (timeZone: string | undefined) => new Date().toLocaleDateString("en-CA", timeZone ? { timeZone } : undefined);
export const CATEGORY_COLOURS: Record<string, string> = { ANNUAL: "#1f9d55", SICK: "#d64541", CASUAL: "#e8871e", OTHER: "#7a4fd1", TOIL: "#3aa6dd" };
