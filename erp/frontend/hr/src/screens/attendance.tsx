"use client";
import { LogIn, LogOut, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { DataTable, Modal, PageHeader, type Column } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { distinct, Filter, Status, Tabs, useRemove } from "../components";
import { employeeChoices, todayIn, useCan, useHr, useMeta, useOptions } from "../lib";
import { ValidatedImport } from "./employees";

interface Who { code: string; employee: string; department: string; departmentId: string | null; team: string; teamId: string | null }
interface Shift extends Who {
  id: string; employeeId: string; date: string; inDate: string; inTime: string; inBy: string; inSource: string; outDate: string; outTime: string;
  outBy: string | null; outSource: string | null; note: string | null; totalHours: string; status: string;
  /** The day's figures, on its first shift only. */
  breakMinutes?: number | null; netHours?: string;
}
interface Waiting extends Who { id: string; ready: boolean }
interface Board { today: string; clockIn: Waiting[]; clockOut: Shift[] }
type Tab = "in" | "out" | "timesheet";

/** Clocks the chosen people in or out, now or at a typed date and time. */
function Punch({ mode, ids, count, onClose, onDone }: { mode: "in" | "out"; ids: string[]; count: number; onClose: () => void; onDone: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const [value, setValue] = useState({ date: "", time: "", note: "" });
  const [busy, setBusy] = useState(false);
  const label = mode === "in" ? "Clock In" : "Clock Out";
  const half = !value.date !== !value.time;
  const submit = async () => {
    setBusy(true);
    const when = value.date ? { date: value.date, time: value.time } : {};
    const done = await act(`${api}/attendance/clock-${mode}`, "POST", mode === "in" ? { employeeIds: ids, ...when, note: value.note } : { ids, ...when }, `${label} saved.`);
    if (done) {
      onDone();
      onClose();
    } else setBusy(false);
  };
  return (
    <Modal title={`${label} ${count} employee(s)`} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Date</span><input className="input" type="date" value={value.date} onChange={(e) => setValue({ ...value, date: e.target.value })} /></label>
        <label><span className="label">Time</span><input className="input" type="time" value={value.time} onChange={(e) => setValue({ ...value, time: e.target.value })} /></label>
        <p className="muted text-xs sm:col-span-2">Leave both empty to use the current time.</p>
        {mode === "in" && <label className="sm:col-span-2"><span className="label">Note</span><input className="input" maxLength={300} value={value.note} onChange={(e) => setValue({ ...value, note: e.target.value })} /></label>}
        {half && <p className="error sm:col-span-2">Enter both the date and the time, or neither.</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || half} onClick={submit}>{busy ? "Saving…" : label}</button>
        </div>
      </div>
    </Modal>
  );
}

export function Attendance() {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const options = useOptions();
  const remove = useRemove();
  const wanted = useSearchParams().get("tab");
  const [tab, setTab] = useState<Tab>(wanted === "out" || wanted === "timesheet" ? wanted : "in");
  const [filter, setFilter] = useState({ department: "", team: "", employee: "" });
  const [range, setRange] = useState({ from: "", to: "" });
  const [ticked, setTicked] = useState<string[]>([]);
  const [punching, setPunching] = useState<{ mode: "in" | "out"; ids: string[] } | null>(null);
  const [editing, setEditing] = useState<Shift | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const board = useGet<Board>(`${api}/attendance/board`, true, { fresh: true });
  const today = todayIn(meta.data?.timeZone);
  const from = range.from || `${today.slice(0, 7)}-01`;
  const sheet = useGet<Shift[]>(`${api}/attendance/timesheet?from=${from}&to=${range.to || today}`, tab === "timesheet" && !!meta.data, { keepPrevious: true });
  const manage = can("attendance.manage");
  const set = (key: keyof typeof filter) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));

  const matching = <T extends Who & { id: string; employeeId?: string }>(rows: T[] | undefined) => rows?.filter((r) =>
    (!filter.department || r.departmentId === filter.department) && (!filter.team || r.teamId === filter.team)
    && (!filter.employee || (r.employeeId ?? r.id) === filter.employee));
  const current = tab === "in" ? matching(board.data?.clockIn) : tab === "out" ? matching(board.data?.clockOut) : undefined;
  // Only rows still on screen can be acted on.
  const selected = ticked.filter((id) => current?.some((r) => r.id === id));
  const tick = <T extends { id: string; employee: string; ready?: boolean }>(): Column<T> => ({
    head: "", cell: (r) => manage && r.ready !== false && (
      <input type="checkbox" aria-label={`Select ${r.employee}`} checked={ticked.includes(r.id)}
        onChange={(e) => setTicked((t) => (e.target.checked ? [...t, r.id] : t.filter((x) => x !== r.id)))} />
    ),
  });
  const bulk = (mode: "in" | "out") => manage && (
    <>
      <button className="btn" onClick={() => setTicked((current ?? []).filter((r) => !("ready" in r) || r.ready !== false).map((r) => r.id))}>Select all</button>
      <button className="btn btn-primary" disabled={!selected.length} onClick={() => setPunching({ mode, ids: selected })}>
        {mode === "in" ? <LogIn size={14} /> : <LogOut size={14} />}{mode === "in" ? "Clock In" : "Clock Out"} ({selected.length})
      </button>
    </>
  );
  const people = <T extends Who>(): Column<T>[] => [
    { head: "ID", cell: (r) => r.code }, { head: "Employee", cell: (r) => r.employee },
    { head: "Department", cell: (r) => r.department || "—" }, { head: "Team", cell: (r) => r.team || "—" },
  ];

  return (
    <>
      <PageHeader title="Attendance">
        {tab === "timesheet" && manage && (
          <>
            <button className="btn" onClick={() => setImporting(true)}><Upload size={15} />Import</button>
            <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add New</button>
          </>
        )}
      </PageHeader>
      <Tabs tabs={[["in", "Clock In"], ["out", "Clock Out"], ["timesheet", "Timesheet"]]} value={tab} onChange={(t) => { setTab(t); setTicked([]); }} />
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Filter label="Department" value={filter.department} onChange={set("department")} options={distinct([...(board.data?.clockIn ?? []), ...(board.data?.clockOut ?? [])], (r) => r.departmentId, (r) => r.department)} />
        <Filter label="Team" value={filter.team} onChange={set("team")} options={distinct([...(board.data?.clockIn ?? []), ...(board.data?.clockOut ?? [])], (r) => r.teamId, (r) => r.team)} />
        <Filter label="Employee" value={filter.employee} onChange={set("employee")} options={employeeChoices(options.data)} />
        {tab === "timesheet" && (["from", "to"] as const).map((key) => (
          <label key={key}><span className="label">{key === "from" ? "From" : "To"}</span>
            <input className="input w-40!" type="date" value={key === "from" ? from : range.to || today} onChange={(e) => setRange((r) => ({ ...r, [key]: e.target.value }))} />
          </label>
        ))}
      </div>

      {tab === "in" && (
        <DataTable controls source={{ data: matching(board.data?.clockIn), error: board.error, isLoading: board.isLoading }} empty="Everyone active is clocked in." toolbar={bulk("in")}
          columns={[tick<Waiting>(), ...people<Waiting>(), { head: "Action", cell: (r) => manage && (r.ready
            ? <button className="btn" onClick={() => setPunching({ mode: "in", ids: [r.id] })}>Clock In</button>
            : <span className="muted text-xs">Set a joining date first</span>) }]} />
      )}
      {tab === "out" && (
        <DataTable controls source={{ data: matching(board.data?.clockOut), error: board.error, isLoading: board.isLoading }} empty="No one is clocked in." toolbar={bulk("out")}
          columns={[tick<Shift>(), ...people<Shift>().slice(1),
            { head: "Clock-in Time", cell: (r) => (r.inDate === board.data?.today ? r.inTime : `${r.inDate} ${r.inTime}`) },
            { head: "Clock-in By", cell: (r) => r.inBy }, { head: "Source", cell: (r) => r.inSource }, { head: "Status", cell: (r) => <Status value={r.status} /> },
            { head: "Action", cell: (r) => manage && <button className="btn" onClick={() => setPunching({ mode: "out", ids: [r.id] })}>Clock Out</button> }]} />
      )}
      {tab === "timesheet" && (
        <DataTable controls source={{ data: matching(sheet.data), error: sheet.error, isLoading: sheet.isLoading }} empty="No records in these dates." search={(r) => `${r.employee} ${r.code}`}
          columns={[...people<Shift>(),
            { head: "Date", cell: (r) => r.date },
            { head: "Clock-in", cell: (r) => <>{r.inTime}<span className="muted block text-xs">{r.inBy} · {r.inSource}</span></> },
            { head: "Clock-out", cell: (r) => r.outTime ? <>{r.outDate === r.date ? r.outTime : `${r.outDate} ${r.outTime}`}<span className="muted block text-xs">{r.outBy} · {r.outSource}</span></> : "—" },
            { head: "Total Hours", num: true, cell: (r) => r.totalHours || "—" },
            { head: "Day Net Hours", num: true, cell: (r) => r.netHours ? <>{r.netHours}{!!r.breakMinutes && <span className="muted block text-xs">after {r.breakMinutes} min break</span>}</> : "—" },
            { head: "Status", cell: (r) => <Status value={r.status} /> },
            { head: "Action", cell: (r) => manage && (
              <div className="flex gap-1">
                {r.outTime && <button className="btn" aria-label="Edit" onClick={() => setEditing(r)}><Pencil size={14} /></button>}
                <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${api}/attendance/${r.id}`, "attendance record")}><Trash2 size={14} /></button>
              </div>
            ) }]} />
      )}

      {punching && <Punch mode={punching.mode} ids={punching.ids} count={punching.ids.length} onClose={() => setPunching(null)} onDone={() => setTicked([])} />}
      {editing && (
        <FormModal title={editing === "new" ? "Add Timesheet Record" : "Edit Timesheet Record"}
          path={editing === "new" ? `${api}/attendance` : `${api}/attendance/${editing.id}`} method={editing === "new" ? "POST" : "PUT"}
          defaults={editing === "new" ? { inDate: today, outDate: today } : editing} onClose={() => setEditing(null)}
          fields={[
            { name: "employeeId", label: "Employee", type: "select", required: true, wide: true, options: employeeChoices(options.data), disabled: editing !== "new" },
            { name: "inDate", label: "Clock-in Date", type: "date", required: true }, { name: "inTime", label: "Clock-in Time", type: "time", required: true },
            { name: "outDate", label: "Clock-out Date", type: "date", required: true }, { name: "outTime", label: "Clock-out Time", type: "time", required: true },
            { name: "note", label: "Note", type: "textarea" },
          ]}
          // A disabled field is not sent, so the record's employee is added back.
          extra={editing === "new" ? undefined : () => ({ employeeId: editing.employeeId })} />
      )}
      {importing && <ValidatedImport title="Import Attendance" path={`${api}/attendance/import`} templatePath={`${api}/attendance/import/template`} fileName="attendance-template.xlsx" onClose={() => setImporting(false)} />}
    </>
  );
}
