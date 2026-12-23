"use client";
import { useState } from "react";
import { toast } from "sonner";
import { ImportModal } from "@/components/files";
import { FormModal } from "@/components/form";
import { DataTable, Modal, PageHeader } from "@/components/ui";
import { day, fullName, monthName, today, trim } from "@/lib/format";
import { useAct } from "@/lib/query";
import { options, useCan, useCompany, useList, type Employee, type Leave, type Master } from "../lib";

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
  const can = useCan();
  const data = rows.data?.filter((l) => (!month || l.month.startsWith(month)) && (!department || l.employee.department.name === department));
  return (
    <>
      <PageHeader title="Unpaid leaves & late arrivals" hint="Record a month's attendance before creating its payroll.">
        <input type="month" className="input !w-44" aria-label="Month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <select className="input !w-44" aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}>
          <option value="">All departments</option>
          {options(departments.data, (d) => d.name, (d) => d.name).map((o) => <option key={o.value}>{o.label}</option>)}
        </select>
        {can("leaves.import") && <button className="btn" onClick={() => setImporting(true)}>Import</button>}
        {can("leaves.add") && <button className="btn btn-primary" onClick={() => setAdding(true)}>Record attendance</button>}
      </PageHeader>
      <DataTable source={{ ...rows, data }} empty="Nothing recorded yet." search={(l) => `${l.employee.code} ${fullName(l.employee)}`} columns={[
        { head: "Month", cell: (l) => monthName(l.month) },
        { head: "Employee", cell: (l) => `${l.employee.code} · ${fullName(l.employee)}` },
        { head: "Department", cell: (l) => l.employee.department.name },
        { head: "Unpaid days", num: true, cell: (l) => trim(l.unpaidDays) },
        { head: "Lates allowed", num: true, cell: (l) => l.lateAllowed },
        { head: "Lates", num: true, cell: (l) => l.lateActual },
        { head: "Recorded", cell: (l) => day(l.recordDate) },
        { head: "", cell: (l) => (
          <div className="space-x-3 text-right">
            {can("leaves.edit") && <button className="link" onClick={() => setEditing(l)}>Edit</button>}
            {can("leaves.delete") && <button className="link link-danger" onClick={() => confirm("Delete this entry?") && act(`${api}/leaves/${l.id}`, "DELETE", undefined, "Deleted.")}>Delete</button>}
          </div>
        ) },
      ]} />
      {adding && <Record existing={rows.data ?? []} onClose={() => setAdding(false)} />}
      {importing && <Import onClose={() => setImporting(false)} />}
      {editing && (
        <FormModal title={`Edit · ${fullName(editing.employee)}`} path={`${api}/leaves/${editing.id}`} method="PUT" onClose={() => setEditing(null)}
          defaults={{ unpaidDays: trim(editing.unpaidDays), lateAllowed: String(editing.lateAllowed), lateActual: String(editing.lateActual) }}
          fields={[
            { name: "unpaidDays", label: "Unpaid days", type: "decimal", required: true },
            { name: "lateAllowed", label: "Late arrivals allowed", type: "decimal", required: true },
            { name: "lateActual", label: "Late arrivals", type: "decimal", required: true },
          ]} />
      )}
    </>
  );
}

function Record({ existing, onClose }: { existing: Leave[]; onClose: () => void }) {
  const { api } = useCompany();
  const employees = useList<Employee>("employees");
  const act = useAct();
  const [month, setMonth] = useState(today().slice(0, 7));
  const [values, setValues] = useState<Record<string, { unpaidDays?: string; lateActual?: string }>>({});
  const recorded = new Set(existing.filter((l) => l.month.startsWith(month)).map((l) => l.employeeId));
  const list = (employees.data ?? []).filter((e) => e.status === "ACTIVE" && !recorded.has(e.id));
  const set = (id: string, key: "unpaidDays" | "lateActual", value: string) => setValues((v) => ({ ...v, [id]: { ...v[id], [key]: value } }));

  const save = async () => {
    const rows = list
      .filter((e) => values[e.id]?.unpaidDays || values[e.id]?.lateActual)
      .map((e) => ({ employeeId: e.id, unpaidDays: values[e.id]!.unpaidDays || "0", lateAllowed: e.lateAllowed, lateActual: values[e.id]!.lateActual || "0" }));
    if (!rows.length) return toast.error("Enter unpaid days or late arrivals for at least one employee.");
    if (await act(`${api}/leaves`, "POST", { month, recordDate: today(), rows }, "Attendance saved.")) onClose();
  };

  return (
    <Modal title="Record attendance" wide onClose={onClose}>
      <label className="mb-3 block w-48"><span className="label">Month</span><input type="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
      <div className="max-h-96 overflow-auto">
        <table className="table">
          <thead><tr><th>Employee</th><th>Unpaid days</th><th>Late arrivals</th><th className="num">Allowed</th></tr></thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id}>
                <td>{e.code} · {fullName(e)}</td>
                <td><input className="input !w-24" inputMode="decimal" aria-label={`Unpaid days for ${fullName(e)}`} onChange={(ev) => set(e.id, "unpaidDays", ev.target.value)} /></td>
                <td><input className="input !w-24" inputMode="numeric" aria-label={`Late arrivals for ${fullName(e)}`} onChange={(ev) => set(e.id, "lateActual", ev.target.value)} /></td>
                <td className="num">{e.lateAllowed}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="muted p-3">No active employees left to record for this month.</p>}
      </div>
      <div className="mt-4 flex justify-end"><button className="btn btn-primary" onClick={save} disabled={!list.length}>Save</button></div>
    </Modal>
  );
}

function Import({ onClose }: { onClose: () => void }) {
  const { api } = useCompany();
  const [month, setMonth] = useState(today().slice(0, 7));
  return (
    <ImportModal title="Import attendance" path={`${api}/leaves/import`} templatePath={`${api}/leaves/import/template`}
      extra={{ month, recordDate: today() }} onClose={onClose}>
      <label className="block"><span className="label">Payroll month</span><input type="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
    </ImportModal>
  );
}
