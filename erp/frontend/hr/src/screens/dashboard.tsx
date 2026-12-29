"use client";
import { Clock, LayoutGrid, LogIn, LogOut, Pencil, Plus, ReceiptText, Timer, Trash2, UserPlus, Plane, Hourglass } from "lucide-react";
import { useState } from "react";
import { PageLink } from "@/components/page-link";
import { Modal, PageHeader, Pending } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { CheckList, Panel, Tabs, useRemove } from "../components";
import { title, useCan, useHr } from "../lib";

const WIDGETS: [string, string][] = [
  ["quickActions", "Quick Actions"], ["employeeOverview", "Employee Overview"], ["pendingApprovals", "Pending Approvals"],
  ["attendance", "Attendance"], ["leaveStatus", "Leave Status"],
];

interface Entry { id: string; employee: string; department: string; time: string; late?: boolean; open?: boolean }
interface LeaveRow { id: string; employee: string; category: string; from: string; to: string }
interface Data {
  date: string;
  overview: { total: number; online: number; onLeave: number; late: number } | null;
  pending: { leaves: number | null; toil: number | null; overtime: number | null; expenses: number | null };
  attendance: { clockIn: Entry[]; clockOut: Entry[] } | null;
  leave: { today: LeaveRow[]; tomorrow: LeaveRow[]; week: LeaveRow[] } | null;
}
interface Layout { id: string; name: string; widgets: string[]; isDefault: boolean }

function QuickActions() {
  const { page } = useHr();
  const can = useCan();
  const actions = ([
    ["Add New Employee", "/employees?add=1", UserPlus, "employees.add"],
    ["Leave Listing", "/leaves", Plane, "leaves.view"],
    ["Claim Listing", "/claims", ReceiptText, "expenses.view"],
    ["Overtime", "/overtime", Timer, "time.view"],
    ["TOIL", "/toil", Hourglass, "time.view"],
    ["Clock In", "/attendance?tab=in", LogIn, "attendance.manage"],
    ["Clock Out", "/attendance?tab=out", LogOut, "attendance.manage"],
  ] as const).filter(([, , , permission]) => can(permission));
  return (
    <Panel title="Quick Actions" className="lg:col-span-2">
      <div className="flex flex-wrap gap-2">
        {actions.map(([label, href, Icon]) => <PageLink key={label} className="btn" href={page + href}><Icon size={15} />{label}</PageLink>)}
        {!actions.length && <p className="muted">Your role has no actions here.</p>}
      </div>
    </Panel>
  );
}

const Figure = ({ label, value }: { label: string; value: number }) => (
  <div className="rounded-xl p-3" style={{ background: "var(--surface-2)" }}>
    <p className="muted text-xs">{label}</p>
    <p className="text-2xl font-bold tabular-nums">{value}</p>
  </div>
);

function Overview({ data }: { data: Data }) {
  if (!data.overview) return null;
  return (
    <Panel title="Employee Overview">
      <div className="grid grid-cols-2 gap-2">
        <Figure label="Total Employees" value={data.overview.total} />
        <Figure label="Online Access" value={data.overview.online} />
        <Figure label="On Leave Today" value={data.overview.onLeave} />
        <Figure label="Late Arrivals Today" value={data.overview.late} />
      </div>
    </Panel>
  );
}

function PendingApprovals({ data }: { data: Data }) {
  const { page } = useHr();
  const items = ([
    ["Leave Requests", data.pending.leaves, "/leaves?status=PENDING"],
    ["TOIL", data.pending.toil, "/toil?status=PENDING"],
    ["Overtime", data.pending.overtime, "/overtime?status=PENDING"],
    ["Expenses", data.pending.expenses, "/claims?status=SUBMITTED"],
  ] as const).filter(([, count]) => count !== null);
  if (!items.length) return null;
  return (
    <Panel title="Pending Approvals">
      <ul className="space-y-1">
        {items.map(([label, count, href]) => (
          <li key={label}>
            <PageLink className="flex items-center justify-between rounded-lg px-3 py-2 hover:underline" style={{ background: "var(--surface-2)" }} href={page + href}>
              <span>{label}</span><span className="badge badge-info">{count}</span>
            </PageLink>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Attendance({ data }: { data: Data }) {
  const { page } = useHr();
  const [tab, setTab] = useState<"clockIn" | "clockOut">("clockIn");
  if (!data.attendance) return null;
  const rows = data.attendance[tab];
  return (
    <Panel title="Attendance" actions={<PageLink className="btn" href={`${page}/attendance`}><Clock size={14} />Open</PageLink>}>
      <Tabs tabs={[["clockIn", "Clock In List"], ["clockOut", "Clock Out List"]]} value={tab} onChange={setTab} />
      {!rows.length ? <p className="muted">No one {tab === "clockIn" ? "has clocked in" : "has clocked out"} today.</p> : (
        <div className="max-h-72 overflow-auto">
          <table className="table">
            <thead><tr><th>Employee</th><th>Department</th><th>Time</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}><td>{r.employee}</td><td>{r.department || "—"}</td><td>{r.time}{r.late && <span className="badge ml-2" style={{ color: "var(--danger)" }}>Late</span>}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function LeaveStatus({ data }: { data: Data }) {
  const [tab, setTab] = useState<"today" | "tomorrow" | "week">("today");
  if (!data.leave) return null;
  const leave = data.leave;
  return (
    <Panel title="Leave Status">
      <Tabs tabs={[["today", `Today (${leave.today.length})`], ["tomorrow", `Tomorrow (${leave.tomorrow.length})`], ["week", `This Week (${leave.week.length})`]]} value={tab} onChange={setTab} />
      {!leave[tab].length ? <p className="muted">No approved leave.</p> : (
        <ul className="max-h-72 space-y-1 overflow-auto">
          {leave[tab].map((l) => (
            <li key={l.id} className="flex justify-between gap-3 rounded-lg px-3 py-2" style={{ background: "var(--surface-2)" }}>
              <span>{l.employee} <span className="muted">· {title(l.category)}</span></span>
              <span className="muted whitespace-nowrap">{l.from === l.to ? l.from : `${l.from} to ${l.to}`}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function LayoutForm({ layout, onClose }: { layout: Layout | null; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const [name, setName] = useState(layout?.name ?? "");
  const [isDefault, setDefault] = useState(layout?.isDefault ?? false);
  const [widgets, setWidgets] = useState<string[]>(layout?.widgets ?? WIDGETS.map(([key]) => key));
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!name.trim() || !widgets.length) return;
    setBusy(true);
    if (await act(layout ? `${api}/layouts/${layout.id}` : `${api}/layouts`, layout ? "PUT" : "POST", { name, widgets, isDefault }, "Saved.")) onClose();
    else setBusy(false);
  };
  return (
    <Modal title={layout ? "Edit dashboard" : "Add dashboard"} onClose={onClose}>
      <form onSubmit={save} noValidate className="space-y-3">
        <label className="block"><span className="label">Layout Name *</span>
          <input className="input" value={name} maxLength={60} aria-invalid={tried && !name.trim()} onChange={(e) => setName(e.target.value)} />
          {tried && !name.trim() && <p className="error" role="alert">This field is required.</p>}
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={isDefault} onChange={(e) => setDefault(e.target.checked)} />Set as default</label>
        <CheckList label="Widgets" options={WIDGETS.map(([value, label]) => ({ value, label }))} value={widgets} onChange={setWidgets}
          error={tried && !widgets.length ? "Choose at least one widget." : undefined} />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </form>
    </Modal>
  );
}

function Layouts({ layouts, active, onPick, onClose }: { layouts: Layout[]; active?: string; onPick: (id: string) => void; onClose: () => void }) {
  const { api } = useHr();
  const remove = useRemove();
  const [editing, setEditing] = useState<Layout | "new" | null>(null);
  return (
    <Modal title="Dashboards" onClose={onClose} wide>
      <div className="mb-3 flex justify-end"><button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={14} />Add Dashboard</button></div>
      {!layouts.length ? <p className="muted">No saved dashboards yet. Every widget is shown until you save one.</p> : (
        <table className="table">
          <thead><tr><th>Name</th><th>Widgets</th><th>Default</th><th>Actions</th></tr></thead>
          <tbody>
            {layouts.map((l) => (
              <tr key={l.id}>
                <td>{l.name}{l.id === active && <span className="badge badge-info ml-2">Showing</span>}</td>
                <td>{l.widgets.map((w) => WIDGETS.find(([key]) => key === w)?.[1]).join(", ")}</td>
                <td>{l.isDefault ? "Yes" : "No"}</td>
                <td>
                  <div className="flex gap-1">
                    <button className="btn" onClick={() => { onPick(l.id); onClose(); }}>Switch</button>
                    <button className="btn" aria-label={`Edit ${l.name}`} onClick={() => setEditing(l)}><Pencil size={14} /></button>
                    <button className="btn btn-danger" aria-label={`Delete ${l.name}`} onClick={() => remove(`${api}/layouts/${l.id}`, "dashboard")}><Trash2 size={14} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && <LayoutForm layout={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Modal>
  );
}

export function Dashboard() {
  const { api } = useHr();
  const data = useGet<Data>(`${api}/dashboard`, true, { fresh: true });
  const layouts = useGet<Layout[]>(`${api}/layouts`);
  const [picked, setPicked] = useState<string>();
  const [managing, setManaging] = useState(false);
  const layout = layouts.data?.find((l) => l.id === picked) ?? layouts.data?.find((l) => l.isDefault);
  const shown = new Set(layout?.widgets ?? WIDGETS.map(([key]) => key));
  return (
    <>
      <PageHeader title="Dashboard" hint={data.data ? `${new Date(data.data.date).toLocaleDateString("en-GB", { dateStyle: "full", timeZone: "UTC" })}${layout ? ` · ${layout.name}` : ""}` : undefined}>
        <button className="btn" onClick={() => setManaging(true)}><LayoutGrid size={15} />Dashboards</button>
      </PageHeader>
      {!data.data ? <Pending error={data.error} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.has("quickActions") && <QuickActions />}
          {shown.has("employeeOverview") && <Overview data={data.data} />}
          {shown.has("pendingApprovals") && <PendingApprovals data={data.data} />}
          {shown.has("attendance") && <Attendance data={data.data} />}
          {shown.has("leaveStatus") && <LeaveStatus data={data.data} />}
        </div>
      )}
      {managing && <Layouts layouts={layouts.data ?? []} active={layout?.id} onPick={setPicked} onClose={() => setManaging(false)} />}
    </>
  );
}
