"use client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { FormModal, type FieldDef } from "@/components/form";
import { DataTable, Modal, type Column } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { Status, Tabs, useRemove } from "../components";
import { display, fieldDefs, title, useCan, useHr, useMeta, useOptions, type FieldSpec } from "../lib";

const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
interface Day { working: boolean; start: string; end: string; breakMinutes: number | string }
interface WorkPolicy { id: string; name: string; type: "FIXED" | "FLEXIBLE"; lateMarkMinutes: number; active: boolean; days: Day[]; employees: number }
type Row = { id: string } & Record<string, unknown>;

const Actions = ({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) => (
  <div className="flex gap-1">
    <button className="btn" aria-label="Edit" onClick={onEdit}><Pencil size={14} /></button>
    <button className="btn btn-danger" aria-label="Delete" onClick={onDelete}><Trash2 size={14} /></button>
  </div>
);

const AddButton = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <div className="mb-3 flex justify-end"><button className="btn btn-primary" onClick={onClick}><Plus size={15} />{label}</button></div>
);

function WorkPolicyForm({ policy, onClose }: { policy: WorkPolicy | null; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const [name, setName] = useState(policy?.name ?? "");
  const [type, setType] = useState(policy?.type ?? "FIXED");
  const [late, setLate] = useState(String(policy?.lateMarkMinutes ?? 0));
  const [active, setActive] = useState(policy?.active ?? true);
  const [days, setDays] = useState<Day[]>(policy?.days ?? DAYS.map((_, i) => ({ working: i < 5, start: "09:00", end: "18:00", breakMinutes: 60 })));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const change = (i: number, next: Partial<Day>) => setDays((d) => d.map((day, x) => (x === i ? { ...day, ...next } : day)));
  const submit = async () => {
    setTried(true);
    if (!name.trim() || days.some((d) => !d.start || !d.end)) return;
    setBusy(true);
    const body = { name, type, lateMarkMinutes: late || 0, active, days: days.map((d) => ({ ...d, breakMinutes: d.breakMinutes || 0 })) };
    if (await act(policy ? `${api}/work-policies/${policy.id}` : `${api}/work-policies`, policy ? "PUT" : "POST", body, "Saved.")) onClose();
    else setBusy(false);
  };
  return (
    <Modal title={policy ? "Edit Work Policy" : "Add Work Policy"} onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">Policy Name *</span><input className="input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />{tried && !name.trim() && <span className="error">Required.</span>}</label>
        <label><span className="label">Type *</span>
          <select className="input" value={type} onChange={(e) => setType(e.target.value as WorkPolicy["type"])}><option value="FIXED">Fixed hours</option><option value="FLEXIBLE">Flexible hours</option></select>
        </label>
        <label><span className="label">Late Mark After (minutes)</span><input className="input" type="number" min={0} max={720} value={late} disabled={type !== "FIXED"} onChange={(e) => setLate(e.target.value)} /></label>
        <label className="flex items-center gap-2 sm:col-span-3"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Active</label>
        <div className="overflow-x-auto sm:col-span-3">
          <table className="table">
            <thead><tr><th>Day</th><th>Working</th><th>Start</th><th>End</th><th>Break (minutes)</th></tr></thead>
            <tbody>
              {days.map((d, i) => (
                <tr key={DAYS[i]}>
                  <td>{DAYS[i]}</td>
                  <td><input type="checkbox" aria-label={`${DAYS[i]} is a working day`} checked={d.working} onChange={(e) => change(i, { working: e.target.checked })} /></td>
                  <td><input className="input !w-32" type="time" aria-label={`${DAYS[i]} start`} value={d.start} disabled={!d.working} onChange={(e) => change(i, { start: e.target.value })} /></td>
                  <td><input className="input !w-32" type="time" aria-label={`${DAYS[i]} end`} value={d.end} disabled={!d.working} onChange={(e) => change(i, { end: e.target.value })} /></td>
                  <td><input className="input !w-24" type="number" min={0} max={720} aria-label={`${DAYS[i]} break`} value={d.breakMinutes} disabled={!d.working} onChange={(e) => change(i, { breakMinutes: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted text-xs sm:col-span-3">Late arrivals are marked only for fixed-hours policies. Breaks are recorded but not deducted from worked hours.</p>
        <div className="flex justify-end gap-2 sm:col-span-3">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Modal>
  );
}

export function WorkPolicies() {
  const { api } = useHr();
  const can = useCan();
  const remove = useRemove();
  const list = useGet<WorkPolicy[]>(`${api}/work-policies`);
  const [editing, setEditing] = useState<WorkPolicy | "new" | null>(null);
  const manage = can("settings.manage");
  return (
    <>
      {manage && <AddButton label="Add Policy" onClick={() => setEditing("new")} />}
      <DataTable source={list} empty="No work policies. Add one, then assign it on an employee's Policy tab." columns={[
        { head: "Policy", cell: (r) => r.name },
        { head: "Type", cell: (r) => title(r.type) },
        { head: "Working Days", cell: (r) => r.days.map((d, i) => (d.working ? DAYS[i]!.slice(0, 3) : null)).filter(Boolean).join(", ") || "—" },
        { head: "Late After", num: true, cell: (r) => (r.type === "FIXED" ? `${r.lateMarkMinutes} min` : "—") },
        { head: "Employees", num: true, cell: (r) => r.employees },
        { head: "Status", cell: (r) => <Status value={r.active ? "Active" : "Inactive"} /> },
        { head: "Action", cell: (r) => manage && <Actions onEdit={() => setEditing(r)} onDelete={() => remove(`${api}/work-policies/${r.id}`, "work policy")} /> },
      ]} />
      {editing && <WorkPolicyForm policy={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

/** A settings table whose form comes from the server's field list. */
function ResourceTable({ path, name, specs, columns, defaults, empty, extraFields }: {
  path: string; name: string; specs: FieldSpec[]; columns: string[]; defaults?: Record<string, unknown>; empty: string; extraFields?: (defs: FieldDef[]) => FieldDef[];
}) {
  const { api } = useHr();
  const can = useCan();
  const remove = useRemove();
  const options = useOptions();
  const list = useGet<Row[]>(`${api}/${path}`);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const manage = can("settings.manage");
  const cells: Column<Row>[] = columns.map((key) => {
    const spec = specs.find((s) => s.name === key)!;
    return { head: spec.label, num: spec.type === "decimal", cell: (r) => display(spec, r[key], options.data) };
  });
  const defs = fieldDefs(specs, options.data);
  return (
    <>
      {manage && <AddButton label={`Add ${name}`} onClick={() => setEditing("new")} />}
      <DataTable source={list} empty={empty} search={(r) => String(r.name)} columns={[
        ...cells,
        { head: "Action", cell: (r) => manage && <Actions onEdit={() => setEditing(r)} onDelete={() => remove(`${api}/${path}/${r.id}`, name.toLowerCase())} /> },
      ]} />
      {editing && (
        <FormModal title={editing === "new" ? `Add ${name}` : `Edit ${name}`} path={editing === "new" ? `${api}/${path}` : `${api}/${path}/${editing.id}`}
          method={editing === "new" ? "POST" : "PUT"} defaults={editing === "new" ? defaults : editing} onClose={() => setEditing(null)}
          fields={extraFields ? extraFields(defs) : defs} />
      )}
    </>
  );
}

export function LeavePolicies() {
  const meta = useMeta();
  if (!meta.data) return null;
  const specs = [...meta.data.fields["leave-policies"]!, ...meta.data.fields.leaveRules!];
  return (
    <>
      <p className="muted mb-3">The proration, progressive and carry-forward rules are recorded but not applied to balances yet. Post an adjustment on the employee&apos;s Leave tab instead.</p>
      <ResourceTable path="leave-policies" name="Leave Policy" specs={specs} columns={["name", "category", "policyCode", "allowance", "countBasis", "active"]}
        defaults={{ active: true, countBasis: "WORKING" }} empty="No leave policies. Add one, then assign it on an employee's Policy tab." />
    </>
  );
}

export function Holidays() {
  const meta = useMeta();
  if (!meta.data) return null;
  return <ResourceTable path="holidays" name="Public Holiday" specs={meta.data.fields.holidays!} columns={["name", "calendarId", "fromDate", "toDate"]} empty="No public holidays yet." />;
}

export function Locations() {
  const meta = useMeta();
  if (!meta.data) return null;
  return (
    <>
      <p className="muted mb-3">Locations are kept for reference. Clock-ins are not checked against them yet.</p>
      <ResourceTable path="locations" name="Location" specs={meta.data.fields.locations!} columns={["name", "radius", "latitude", "longitude"]} empty="No attendance locations yet." />
    </>
  );
}

export function ExpenseTypes() {
  const meta = useMeta();
  const [tab, setTab] = useState<"types" | "tags">("types");
  if (!meta.data) return null;
  return (
    <>
      <Tabs tabs={[["types", "Expense Types"], ["tags", "Expense Tags"]]} value={tab} onChange={setTab} />
      {tab === "types"
        ? <ResourceTable key="types" path="expense-types" name="Expense Type" specs={meta.data.fields["expense-types"]!} columns={["name", "description", "active"]} defaults={{ active: true }} empty="No expense types yet." />
        : <ResourceTable key="tags" path="expense-tags" name="Expense Tag" specs={meta.data.fields["expense-tags"]!} columns={["typeId", "name", "detail"]} empty="No expense tags yet." />}
    </>
  );
}

interface Period { id: string; startDate: string; endDate: string; status: string }

function FinishPeriod({ period, onClose }: { period: Period; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const [holidays, setHolidays] = useState(false);
  const [adjustments, setAdjustments] = useState(false);
  return (
    <Modal title="Finish Leave Period" onClose={onClose}>
      <div className="space-y-3">
        <p>Finishing {period.startDate} to {period.endDate} cannot be undone. No balances are carried forward automatically.</p>
        <label className="flex items-center gap-2"><input type="checkbox" checked={holidays} onChange={(e) => setHolidays(e.target.checked)} />All public holidays are posted.</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={adjustments} onChange={(e) => setAdjustments(e.target.checked)} />All leave adjustments are posted.</label>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-danger" disabled={!holidays || !adjustments} onClick={async () => {
            if (await act(`${api}/leave-periods/${period.id}/finish`, "POST", { holidaysPosted: true, adjustmentsPosted: true }, "Period finished.")) onClose();
          }}>Finish period</button>
        </div>
      </div>
    </Modal>
  );
}

export function LeavePeriods() {
  const { api } = useHr();
  const can = useCan();
  const act = useAct();
  const remove = useRemove();
  const list = useGet<Period[]>(`${api}/leave-periods`);
  const [adding, setAdding] = useState(false);
  const [finishing, setFinishing] = useState<Period | null>(null);
  const manage = can("settings.manage");
  const activate = (p: Period) => askConfirm({
    title: "Set current period", message: `Make ${p.startDate} to ${p.endDate} the current leave period?`, label: "Activate", danger: false,
    run: () => act(`${api}/leave-periods/${p.id}/activate`, "POST", undefined, "Activated."),
  });
  return (
    <>
      {manage && <AddButton label="Add Period" onClick={() => setAdding(true)} />}
      <DataTable source={list} empty="No leave periods." columns={[
        { head: "Start Date", cell: (r) => r.startDate },
        { head: "End Date", cell: (r) => r.endDate },
        { head: "Status", cell: (r) => <Status value={r.status === "ACTIVE" ? "Active" : title(r.status)} /> },
        { head: "Action", cell: (r) => manage && r.status !== "FINISHED" && (
          <div className="flex gap-1">
            {r.status === "OPEN" && <button className="btn" onClick={() => activate(r)}>Set current</button>}
            <button className="btn" onClick={() => setFinishing(r)}>Finish</button>
            {r.status === "OPEN" && <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${api}/leave-periods/${r.id}`, "leave period")}><Trash2 size={14} /></button>}
          </div>
        ) },
      ]} />
      {adding && (
        <FormModal title="Add Leave Period" path={`${api}/leave-periods`} onClose={() => setAdding(false)}
          fields={[{ name: "startDate", label: "Start Date (the period runs for one year)", type: "date", required: true, wide: true }]} />
      )}
      {finishing && <FinishPeriod period={finishing} onClose={() => setFinishing(null)} />}
    </>
  );
}
