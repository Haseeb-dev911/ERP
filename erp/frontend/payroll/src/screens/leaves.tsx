"use client";
import { askConfirm } from "@/components/confirm";
import { useRef, useState } from "react";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, FieldError, RequiredNote, Star } from "@/components/field";
import { ImportModal } from "@/components/files";
import { Drafted, FormModal, useSend } from "@/components/form";
import { DataTable, Modal, PageHeader } from "@/components/ui";
import { day, fullName, monthName, today, trim } from "@/lib/format";
import { useAct } from "@/lib/query";
import type { FormDraft } from "@/lib/use-draft";
import { serverErrors, useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { options, useCompany, useList, type Employee, type Leave, type Master } from "../lib";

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
  const data = rows.data?.filter((l) => (!month || l.month.startsWith(month)) && (!department || l.employee.department.name === department));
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
        { head: "Department", cell: (l) => l.employee.department.name },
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
      {adding && <Record existing={rows.data ?? []} onClose={() => setAdding(false)} />}
      {importing && <Import onClose={() => setImporting(false)} />}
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

type Entry = { unpaidDays?: string; lateActual?: string };
interface Sheet { month: string; values: Record<string, Entry> }

function Record({ existing, onClose }: { existing: Leave[]; onClose: () => void }) {
  const { api } = useCompany();
  return (
    <Modal title="Record attendance" wide onClose={onClose}>
      <Drafted<Sheet> form={`${api}/leaves/new`} initial={{ month: today().slice(0, 7), values: {} }}>
        {(draft) => <Attendance draft={draft} existing={existing} onClose={onClose} />}
      </Drafted>
    </Modal>
  );
}

function Attendance({ draft, existing, onClose }: { draft: FormDraft<Sheet>; existing: Leave[]; onClose: () => void }) {
  const { api } = useCompany();
  const employees = useList<Employee>("employees");
  const send = useSend();
  const form = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState(draft.value);
  const [failure, setFailure] = useState("");
  const { errors, check, show, clear } = useErrors();
  const { month, values } = sheet;
  const recorded = new Set(existing.filter((l) => l.month.startsWith(month)).map((l) => l.employeeId));
  const list = (employees.data ?? []).filter((e) => e.status === "ACTIVE" && !recorded.has(e.id));
  const change = (next: Sheet) => {
    setSheet(next);
    draft.save(next);
  };
  const set = (id: string, key: keyof Entry, value: string) => change({ month, values: { ...values, [id]: { ...values[id], [key]: value } } });

  const save = async () => {
    setFailure("");
    const filled = list.filter((e) => values[e.id]?.unpaidDays || values[e.id]?.lateActual);
    const ok = check({
      month: problem({ type: "month", required: true }, month),
      ...Object.fromEntries(filled.flatMap((e) => [
        [`unpaidDays.${e.id}`, problem({ type: "decimal", max: 31 }, values[e.id]!.unpaidDays)],
        [`lateActual.${e.id}`, problem({ type: "integer", max: 99 }, values[e.id]!.lateActual)],
      ])),
    }, form.current);
    if (!ok) return;
    if (!filled.length) return setFailure("Enter unpaid days or late arrivals for at least one employee.");
    const rows = filled.map((e) => ({ employeeId: e.id, unpaidDays: values[e.id]!.unpaidDays || "0", lateAllowed: e.lateAllowed, lateActual: values[e.id]!.lateActual || "0" }));
    try {
      await send(`${api}/leaves`, "POST", { month, recordDate: today(), rows }, "Attendance saved.");
      draft.complete();
      onClose();
    } catch (e) {
      // "rows.2.lateActual" belongs to the third employee that was sent.
      const found = Object.fromEntries(Object.entries(serverErrors(e)).map(([field, message]) =>
        [field.replace(/^rows\.(\d+)\.(\w+)$/, (_, i, name) => `${name}.${filled[Number(i)]?.id}`), message]));
      if (Object.keys(found).length) show(found, form.current);
      else setFailure((e as Error).message);
    }
  };

  const cell = (e: Employee, key: keyof Entry, label: string) => {
    const id = `${key}.${e.id}`;
    return (
      <td>
        <input className="input !w-24" inputMode={key === "lateActual" ? "numeric" : "decimal"} aria-label={`${label} for ${fullName(e)}`}
          value={values[e.id]?.[key] ?? ""} onChange={(ev) => set(e.id, key, ev.target.value)} {...controlProps(id, errors[id])} />
        <FieldError id={id} error={errors[id]} />
      </td>
    );
  };

  return (
    <div ref={form}>
      <DraftNotice show={draft.restored} className="mb-3" onDiscard={() => { draft.discard(); setSheet({ month: today().slice(0, 7), values: {} }); clear(); }} />
      <Box id="month" label="Month" required error={errors.month} className="mb-3 w-48">
        <input type="month" className="input" value={month} onChange={(e) => change({ month: e.target.value, values })} {...controlProps("month", errors.month, true)} />
      </Box>
      <div className="max-h-96 overflow-auto">
        <table className="table">
          <thead><tr><th>Employee</th><th>Unpaid days</th><th>Late arrivals</th><th className="num">Allowed</th></tr></thead>
          <tbody>
            {list.map((e) => (
              <tr key={e.id}>
                <td>{e.code} · {fullName(e)}</td>
                {cell(e, "unpaidDays", "Unpaid days")}
                {cell(e, "lateActual", "Late arrivals")}
                <td className="num">{e.lateAllowed}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!list.length && <p className="muted p-3">No active employees left to record for this month.</p>}
      </div>
      {failure && <p className="error" role="alert">{failure}</p>}
      <div className="mt-4 flex items-center justify-between">
        <RequiredNote />
        <button className="btn btn-primary" onClick={save} disabled={!list.length}>Save</button>
      </div>
    </div>
  );
}

function Import({ onClose }: { onClose: () => void }) {
  const { api } = useCompany();
  const [month, setMonth] = useState(today().slice(0, 7));
  return (
    <ImportModal title="Import attendance" path={`${api}/leaves/import`} templatePath={`${api}/leaves/import/template`}
      extra={{ month, recordDate: today() }} onClose={onClose}>
      <label className="block"><span className="label">Payroll month<Star /></span><input type="month" className="input" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
    </ImportModal>
  );
}
