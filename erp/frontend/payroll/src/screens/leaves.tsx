"use client";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { FormModal } from "@/components/form";
import { DataTable, PageHeader } from "@/components/ui";
import { day, fullName, monthName, trim } from "@/lib/format";
import { useAct } from "@/lib/query";
import { ImportAttendance } from "../leaves/import-attendance";
import { RecordAttendance } from "../leaves/record-attendance";
import { options, useCompany, useList, type Leave, type Master } from "../lib";

export function Leaves() {
  const { api } = useCompany();
  const rows = useList<Leave>("leaves");
  const act = useAct();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Leave | null>(null);
  const [importing, setImporting] = useState(false);
  const [month, setMonth] = useState("");
  const [department, setDepartment] = useState("");
  const departments = useList<Master>("departments");
  const data = rows.data?.filter((l) => (!month || l.month.startsWith(month)) && (!department || l.employee.department?.name === department));
  return (
    <>
      <PageHeader title="Unpaid leaves & late arrivals" hint="Record a month's attendance before creating its payroll.">
        <input type="month" className="input !w-44" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <select className="input !w-44" aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">All departments</option>
          {options(departments.data, (d) => d.name, (d) => d.name).map((o) => <option key={o.value}>{o.label}</option>)}
        </select>
        {<button className="btn" onClick={() => setImporting(true)}>Import</button>}
        {<button className="btn btn-primary" onClick={() => setAdding(true)}>Record attendance</button>}
      </PageHeader>
      <DataTable source={{ ...rows, data }} empty="Nothing recorded yet." search={(l) => `${l.employee.code} ${fullName(l.employee)}`} columns={[
        { head: "Month", cell: (l) => monthName(l.month) },
        { head: "Employee", cell: (l) => `${l.employee.code} · ${fullName(l.employee)}` },
        { head: "Department", cell: (l) => l.employee.department?.name ?? "—" },
        { head: "Unpaid days", num: true, cell: (l) => trim(l.unpaidDays) },
        { head: "Lates allowed", num: true, cell: (l) => l.lateAllowed },
        { head: "Lates", num: true, cell: (l) => l.lateActual },
        { head: "Recorded", cell: (l) => day(l.recordDate) },
        { head: "", cell: (l) => (
          <div className="space-x-3 text-right">
            {<button className="link" onClick={() => setEditing(l)}>Edit</button>}
            {<button className="link link-danger" onClick={() => askConfirm({ title: "Delete attendance entry?", message: "This action cannot be undone.", label: "Delete entry", run: () => act(`${api}/leaves/${l.id}`, "DELETE", undefined, "Deleted.") })}>Delete</button>}
          </div>
        ) },
      ]} />
      {adding && <RecordAttendance existing={rows.data ?? []} onClose={() => setAdding(false)} />}
      {importing && <ImportAttendance onClose={() => setImporting(false)} />}
      {editing && (
        <FormModal title={`Edit · ${fullName(editing.employee)}`} path={`${api}/leaves/${editing.id}`} method="PUT" onClose={() => setEditing(null)}
          defaults={{ unpaidDays: trim(editing.unpaidDays), lateAllowed: String(editing.lateAllowed), lateActual: String(editing.lateActual) }}
          fields={[
            { name: "unpaidDays", label: "Unpaid days", type: "decimal", required: true, max: 31 },
            { name: "lateAllowed", label: "Late arrivals allowed", type: "integer", required: true, max: 31 },
            { name: "lateActual", label: "Late arrivals", type: "integer", required: true, max: 99 },
          ]} />
      )}
    </>
  );
}
