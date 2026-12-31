"use client";
import { Check, Pencil, Plus, Printer, Trash2, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { FormModal, type FieldDef } from "@/components/form";
import { DataTable, PageHeader, type Column } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { distinct, Filter, printDocument, Status, useRemove } from "../components";
import { employeeChoices, title, useCan, useHr, useOptions } from "../lib";

interface Row {
  id: string; employeeId: string; employee: string; code: string; department: string; departmentId: string | null; team: string; teamId: string | null;
  entryDate: string; fromDate: string; toDate: string; detail: string | null; status: string; decidedByName: string | null;
  allowance?: string; consumed?: string; expiresOn?: string;
  requested?: string; approved?: string; requestedHours?: number; requestedMins?: number; approvedMinutes?: number | null;
}

const QUARTERS = ["0", "15", "30", "45"].map((v) => ({ value: v, label: v.padStart(2, "0") }));
const overtimeFields: FieldDef[] = [
  { name: "requestedHours", label: "Requested Hours", type: "integer", required: true, max: 744 },
  { name: "requestedMinutes", label: "Requested Minutes", type: "select", required: true, options: QUARTERS },
  { name: "approvedHours", label: "Approved Hours", type: "integer", max: 744 },
  { name: "approvedMinutes", label: "Approved Minutes", type: "select", options: QUARTERS },
];

/** TOIL and overtime share their shape; only what is counted differs. */
export function TimeRequests({ kind }: { kind: "toil" | "overtime" }) {
  const { api } = useHr();
  const can = useCan();
  const act = useAct();
  const options = useOptions();
  const remove = useRemove();
  const base = `${api}/${kind}`;
  const name = kind === "toil" ? "TOIL" : "Overtime";
  const list = useGet<Row[]>(base);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [approving, setApproving] = useState<Row | null>(null);
  const [filter, setFilter] = useState({ department: "", team: "", employee: "", status: useSearchParams().get("status") ?? "" });
  const set = (key: keyof typeof filter) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));
  const rows = list.data?.filter((r) =>
    (!filter.department || r.departmentId === filter.department) && (!filter.team || r.teamId === filter.team)
    && (!filter.employee || r.employeeId === filter.employee) && (!filter.status || r.status === filter.status));

  const approve = (row: Row) =>
    kind === "overtime" ? setApproving(row) : askConfirm({
      title: "Approve TOIL", message: `Give ${row.employee} ${row.allowance} day(s) of TOIL?`, label: "Approve", danger: false,
      run: () => act(`${base}/${row.id}/approve`, "POST", {}, "Approved."),
    });
  const reject = (row: Row) => askConfirm({
    title: `Reject ${name}`, message: `Reject ${row.employee}'s request from ${row.fromDate}?`, label: "Reject",
    run: () => act(`${base}/${row.id}/reject`, "POST", {}, "Rejected."),
  });

  const columns: Column<Row>[] = [
    { head: "Employee", cell: (r) => r.employee },
    { head: "Department", cell: (r) => r.department || "—" },
    { head: "Team", cell: (r) => r.team || "—" },
    { head: "Entry Date", cell: (r) => r.entryDate },
    { head: "From Date", cell: (r) => r.fromDate },
    { head: "To Date", cell: (r) => r.toDate },
    ...(kind === "toil"
      ? [{ head: "Allowance (days)", num: true, cell: (r: Row) => r.allowance }, { head: "Consumed", num: true, cell: (r: Row) => r.consumed }, { head: "Expires", cell: (r: Row) => r.expiresOn || "—" }]
      : [{ head: "Requested", num: true, cell: (r: Row) => r.requested }, { head: "Approved", num: true, cell: (r: Row) => r.approved || "—" }]),
    { head: "Detail", cell: (r) => r.detail ?? "—" },
    { head: "Status", sort: (r) => r.status, cell: (r) => <Status value={r.status} /> },
    { head: "Approved / Rejected by", cell: (r) => r.decidedByName ?? "—" },
    { head: "Action", cell: (r) => (
      <div className="flex gap-1">
        {r.status === "PENDING" && can("time.approve") && (
          <>
            <button className="btn" aria-label={`Approve ${r.employee}`} title="Approve" onClick={() => approve(r)}><Check size={14} /></button>
            <button className="btn" aria-label={`Reject ${r.employee}`} title="Reject" onClick={() => reject(r)}><X size={14} /></button>
          </>
        )}
        <button className="btn" aria-label={`Print ${name} of ${r.employee}`} title="Print this employee's entries" onClick={() => printDocument(api, kind, { employeeId: r.employeeId })}><Printer size={14} /></button>
        {r.status === "PENDING" && can("time.add") && <button className="btn" aria-label="Edit" onClick={() => setEditing(r)}><Pencil size={14} /></button>}
        {can("time.delete") && <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${base}/${r.id}`, name)}><Trash2 size={14} /></button>}
      </div>
    ) },
  ];

  return (
    <>
      <PageHeader title={name} hint={kind === "toil" ? "Extra time worked, taken back as leave." : "Extra hours, with requested and approved kept apart."}>
        {can("time.add") && <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add New</button>}
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Filter label="Department" value={filter.department} onChange={set("department")} options={distinct(list.data, (r) => r.departmentId, (r) => r.department)} />
        <Filter label="Team" value={filter.team} onChange={set("team")} options={distinct(list.data, (r) => r.teamId, (r) => r.team)} />
        <Filter label="Employee" value={filter.employee} onChange={set("employee")} options={distinct(list.data, (r) => r.employeeId, (r) => r.employee)} />
        <Filter label="Status" value={filter.status} onChange={set("status")} options={["PENDING", "APPROVED", "REJECTED"].map((v) => ({ value: v, label: title(v) }))} />
      </div>
      <DataTable controls source={{ data: rows, error: list.error, isLoading: list.isLoading }} columns={columns} empty={`No ${name} entries.`} search={(r) => `${r.employee} ${r.code} ${r.detail}`} />
      {editing && (
        <FormModal title={editing === "new" ? `Add ${name}` : `Edit ${name}`} path={editing === "new" ? base : `${base}/${editing.id}`} method={editing === "new" ? "POST" : "PUT"}
          onClose={() => setEditing(null)}
          defaults={editing === "new" ? { requestedMinutes: "0" } : {
            ...editing, requestedMinutes: editing.requestedMins,
            approvedHours: editing.approvedMinutes == null ? "" : Math.floor(editing.approvedMinutes / 60),
            approvedMinutes: editing.approvedMinutes == null ? "" : editing.approvedMinutes % 60,
          }}
          fields={[
            { name: "employeeId", label: "Employee", type: "select", required: true, wide: true, options: employeeChoices(options.data, editing === "new"), disabled: editing !== "new" },
            { name: "fromDate", label: "From Date", type: "date", required: true },
            { name: "toDate", label: "To Date", type: "date", required: true, check: (v, all) => (v < String(all.fromDate) ? "Cannot be before the from date." : undefined) },
            ...(kind === "toil" ? [{ name: "allowance", label: "Allowance (days)", type: "decimal" as const, required: true, positive: true, max: 99 }]
              : overtimeFields.filter((f) => can("time.approve") || !f.name.startsWith("approved"))),
            { name: "detail", label: "Detail", type: "textarea" },
          ]}
          extra={editing === "new" ? undefined : () => ({ employeeId: editing.employeeId })} />
      )}
      {approving && (
        <FormModal title={`Approve overtime of ${approving.employee}`} path={`${base}/${approving.id}/approve`} submit="Approve" onClose={() => setApproving(null)}
          defaults={{ approvedHours: approving.requestedHours, approvedMinutes: approving.requestedMins }}
          fields={[
            { name: "approvedHours", label: "Approved Hours", type: "integer", required: true, max: 744 },
            { name: "approvedMinutes", label: "Approved Minutes", type: "select", required: true, options: QUARTERS },
          ]} />
      )}
    </>
  );
}
