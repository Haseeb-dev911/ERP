"use client";
import { useState } from "react";
import { FormModal, type FieldDef } from "@/components/form";
import { Badge, DataTable, DownloadButton, PageHeader, type Column } from "@/components/ui";
import { useAct } from "@/lib/query";
import { accountOptions, useCan, useCompany, useList, type Account, type Component, type Master } from "../lib";

const activeField: FieldDef = { name: "active", label: "Active", type: "checkbox" };
const status = (active: boolean) => <Badge value={active ? "ACTIVE" : "INACTIVE"} />;

export function Organisation({ kind }: { kind: "departments" | "designations" }) {
  const { api } = useCompany();
  const can = useCan();
  const rows = useList<Master>(kind);
  const act = useAct();
  const [form, setForm] = useState<{ row?: Master } | null>(null);
  const noun = kind.slice(0, -1);
  const title = kind.charAt(0).toUpperCase() + kind.slice(1);
  return (
    <>
      <PageHeader title={title}>{can(`${kind}.add`) && <button className="btn btn-primary" onClick={() => setForm({})}>New {noun}</button>}</PageHeader>
      <DataTable source={rows} empty={`No ${kind} yet.`} search={(r) => `${r.code} ${r.name}`} columns={[
        { head: "Code", cell: (r) => r.code },
        { head: "Name", cell: (r) => r.name },
        { head: "Employees", num: true, cell: (r) => r.employees },
        { head: "Status", cell: (r) => status(r.active) },
        { head: "", cell: (r) => (
          <div className="space-x-3 text-right">
            {can(`${kind}.edit`) && <button className="link" onClick={() => setForm({ row: r })}>Edit</button>}
            {!r.employees && can(`${kind}.delete`) && <button className="link link-danger" onClick={() => confirm(`Delete ${r.name}?`) && act(`${api}/${kind}/${r.id}`, "DELETE", undefined, "Deleted.")}>Delete</button>}
          </div>
        ) },
      ]} />
      {form && (
        <FormModal title={form.row ? `Edit ${noun}` : `New ${noun}`} onClose={() => setForm(null)} defaults={form.row}
          path={`${api}/${kind}${form.row ? `/${form.row.id}` : ""}`} method={form.row ? "PATCH" : "POST"}
          fields={[{ name: "name", label: "Name", required: true, wide: true }, ...(form.row ? [activeField] : [])]} />
      )}
    </>
  );
}

export function Accounts() {
  const { api } = useCompany();
  const can = useCan();
  const [filter, setFilter] = useState("");
  const rows = useList<Account>("accounts");
  const [form, setForm] = useState<{ row?: Account } | null>(null);
  return (
    <>
      <PageHeader title="Chart of accounts" hint="Accounts used by the payroll journal.">
        <select className="input !w-36" aria-label="Status" value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All statuses</option><option value="true">Active</option><option value="false">Inactive</option>
        </select>
        {can("accounts.export") && <DownloadButton path={`${api}/accounts/export`} fileName="chart-of-accounts.xlsx">Export Excel</DownloadButton>}
        <button className="btn" disabled title="Available when the Accounts module is built">Link &amp; Sync</button>
        {can("accounts.add") && <button className="btn btn-primary" onClick={() => setForm({})}>New account</button>}
      </PageHeader>
      <DataTable source={{ ...rows, data: rows.data?.filter((a) => !filter || String(a.active) === filter) }} empty="No accounts yet." search={(a) => `${a.number} ${a.name}`} columns={[
        { head: "Number", cell: (r) => r.number },
        { head: "Name", cell: (r) => r.name },
        { head: "Type", cell: (r) => (r.isBank ? "Bank / cash" : "Nominal") },
        { head: "Status", cell: (r) => status(r.active) },
        { head: "", cell: (r) => can("accounts.edit") && <button className="link" onClick={() => setForm({ row: r })}>Edit</button> },
      ]} />
      {form && (
        <FormModal title={form.row ? `Edit account ${form.row.number}` : "New account"} onClose={() => setForm(null)} defaults={form.row}
          path={`${api}/accounts${form.row ? `/${form.row.id}` : ""}`} method={form.row ? "PATCH" : "POST"}
          fields={[
            ...(form.row ? [] : [{ name: "number", label: "Account number", required: true } as FieldDef]),
            { name: "name", label: "Name", required: true },
            { name: "isBank", label: "Bank or cash account", type: "checkbox" },
            ...(form.row ? [activeField] : []),
          ]} />
      )}
    </>
  );
}

const KINDS = [["EARNING", "Earnings"], ["DEDUCTION", "Deductions"], ["SYSTEM", "System"]] as const;

export function Components() {
  const { api } = useCompany();
  const can = useCan();
  const rows = useList<Component>("components");
  const accounts = useList<Account>("accounts");
  const [tab, setTab] = useState<Component["kind"]>("EARNING");
  const [form, setForm] = useState<{ row?: Component } | null>(null);
  const system = tab === "SYSTEM";
  const yes = (v: boolean) => (v ? "Yes" : "—");
  const resource = { EARNING: "components_earnings", DEDUCTION: "components_deductions", SYSTEM: "components_system" }[tab];
  const columns: Column<Component>[] = [
    { head: "Code", cell: (c) => c.code },
    { head: "Name", cell: (c) => c.name },
    { head: "Account", cell: (c) => (c.account ? `${c.account.number} · ${c.account.name}` : "—") },
    ...(tab === "DEDUCTION" ? [{ head: "Type", cell: (c: Component) => (c.deductionType === "PRE_TAX" ? "Pre-tax" : "Post-tax") }] : []),
    { head: "Income tax", cell: (c) => yes(c.incomeTax) },
    { head: "Social security", cell: (c) => yes(c.socialSecurity) },
    { head: "EOBI", cell: (c) => yes(c.eobi) },
    { head: "Status", cell: (c) => status(c.active) },
    { head: "", cell: (c) => can(`${resource}.edit`) && <button className="link" onClick={() => setForm({ row: c })}>Edit</button> },
  ];
  const editingSystem = form?.row?.kind === "SYSTEM";
  return (
    <>
      <PageHeader title="Salary components" hint="Tick the bases each component counts towards.">
        {!system && can(`${resource}.add`) && <button className="btn btn-primary" onClick={() => setForm({})}>New {tab === "EARNING" ? "earning" : "deduction"}</button>}
      </PageHeader>
      <div className="mb-3 flex gap-2">
        {KINDS.map(([kind, label]) => <button key={kind} className={`btn ${tab === kind ? "btn-primary" : ""}`} onClick={() => setTab(kind)}>{label}</button>)}
      </div>
      <DataTable source={{ ...rows, data: rows.data?.filter((c) => c.kind === tab) }} empty="Nothing here yet." columns={columns} />
      {form && (
        <FormModal title={form.row ? `Edit ${form.row.name}` : `New ${tab === "EARNING" ? "earning" : "deduction"}`} onClose={() => setForm(null)}
          defaults={{ ...form.row, accountId: form.row?.accountId ?? "" }}
          path={`${api}/components${form.row ? `/${form.row.id}` : ""}`} method={form.row ? "PATCH" : "POST"}
          extra={form.row ? undefined : () => ({ kind: tab })}
          fields={[
            ...(editingSystem ? [] : [{ name: "name", label: "Name", required: true } as FieldDef]),
            { name: "accountId", label: "Account", type: "select", required: true, options: accountOptions(accounts.data) },
            ...(tab === "DEDUCTION" ? [{ name: "deductionType", label: "Deduction type", type: "select", required: true, options: [{ value: "PRE_TAX", label: "Pre-tax" }, { value: "POST_TAX", label: "Post-tax" }] } as FieldDef] : []),
            { name: "incomeTax", label: "Counts for income tax", type: "checkbox" },
            { name: "socialSecurity", label: "Counts for social security", type: "checkbox" },
            { name: "eobi", label: "Counts for EOBI", type: "checkbox" },
            ...(tab === "EARNING" ? [{ name: "medicalExempt", label: "Medical allowance (tax free up to 10% of basic)", type: "checkbox", wide: true } as FieldDef] : []),
            ...(form.row && !editingSystem && form.row.code !== "E001" ? [activeField] : []),
          ]} />
      )}
    </>
  );
}
