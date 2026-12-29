"use client";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { PageLink } from "@/components/page-link";
import { DataTable, Modal, PageHeader, Pending } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { Panel, Status, Tabs, useRemove } from "../components";
import { title, useCan, useHr, useMeta, type Meta } from "../lib";
import { ExpenseTypes, Holidays, LeavePeriods, LeavePolicies, Locations, WorkPolicies } from "./settings-policies";

type Note = { enabled: boolean; subject: string; text: string };
interface Settings {
  timeZone: string;
  leaveTypes: Record<"hr" | "manager" | "employee", string[]>;
  toilExpiryMonths: number;
  attendance: { scope: "GLOBAL" | "EMPLOYEE"; mode: string; lockDate: string | null };
  notifications: Record<string, Note>;
  content: Record<"employees" | "leaves" | "expenses" | "tabs", string[]>;
}

const CATEGORIES = ["ANNUAL", "CASUAL", "SICK", "OTHER", "TOIL"];
const MODES = ["Onsite", "Flexible", "Flexible Check-out"];
const TIME_ZONES = ["Asia/Karachi", "Europe/London"];

/** Saves one part of the company's HR settings. */
function useSave() {
  const { api } = useHr();
  const act = useAct();
  const can = useCan();
  return { manage: can("settings.manage"), save: (change: Partial<Settings>) => act(`${api}/settings`, "PATCH", change, "Saved.") };
}

function SaveButton({ onClick, show }: { onClick: () => Promise<unknown>; show: boolean }) {
  const [busy, setBusy] = useState(false);
  if (!show) return null;
  return (
    <div className="mt-3 flex justify-end">
      <button className="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); await onClick(); setBusy(false); }}>{busy ? "Saving…" : "Save"}</button>
    </div>
  );
}

function Global({ settings }: { settings: Settings }) {
  const { manage, save } = useSave();
  const [timeZone, setZone] = useState(settings.timeZone);
  const [leaveTypes, setTypes] = useState(settings.leaveTypes);
  const [expiry, setExpiry] = useState(String(settings.toilExpiryMonths));
  const views = [["hr", "HR view"], ["manager", "Manager view"], ["employee", "Employee view"]] as const;
  return (
    <Panel title="Global Settings">
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Time zone</span>
          <select className="input" value={timeZone} disabled={!manage} onChange={(e) => setZone(e.target.value)}>{TIME_ZONES.map((z) => <option key={z}>{z}</option>)}</select>
        </label>
        <label><span className="label">TOIL expires after</span>
          <select className="input" value={expiry} disabled={!manage} onChange={(e) => setExpiry(e.target.value)}>
            <option value="0">Never</option>
            {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{i + 1} month(s)</option>)}
          </select>
        </label>
        <div className="overflow-x-auto sm:col-span-2">
          <p className="label">Leave types each view may book</p>
          <table className="table">
            <thead><tr><th>Leave type</th>{views.map(([key, label]) => <th key={key}>{label}</th>)}</tr></thead>
            <tbody>
              {CATEGORIES.map((c) => (
                <tr key={c}>
                  <td>{title(c)}</td>
                  {views.map(([key, label]) => (
                    <td key={key}>
                      <input type="checkbox" aria-label={`${title(c)} in ${label}`} disabled={!manage} checked={leaveTypes[key].includes(c)}
                        onChange={(e) => setTypes((t) => ({ ...t, [key]: e.target.checked ? [...t[key], c] : t[key].filter((x) => x !== c) }))} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted text-xs">The manager and employee views arrive with user invitations.</p>
        </div>
      </div>
      <SaveButton show={manage} onClick={() => save({ timeZone, leaveTypes, toilExpiryMonths: Number(expiry) })} />
    </Panel>
  );
}

function EmployeeModes() {
  const { api } = useHr();
  const can = useCan();
  const act = useAct();
  const list = useGet<{ id: string; code: string; employee: string; department: string; mode: string }[]>(`${api}/attendance-modes`);
  const [changed, setChanged] = useState<Record<string, string>>({});
  const count = Object.keys(changed).length;
  return (
    <>
      <DataTable source={list} empty="No active employees." search={(r) => `${r.employee} ${r.code}`}
        toolbar={can("settings.manage") && (
          <button className="btn btn-primary" disabled={!count} onClick={async () => {
            const modes = Object.entries(changed).map(([employeeId, mode]) => ({ employeeId, mode }));
            if (await act(`${api}/attendance-modes`, "PUT", { modes }, "Saved.")) setChanged({});
          }}>Save {count || ""} change(s)</button>
        )}
        columns={[
          { head: "ID", cell: (r) => r.code }, { head: "Employee", cell: (r) => r.employee }, { head: "Department", cell: (r) => r.department || "—" },
          { head: "Attendance Mode", cell: (r) => (
            <select className="input !w-52" aria-label={`Mode of ${r.employee}`} disabled={!can("settings.manage")} value={changed[r.id] ?? r.mode}
              onChange={(e) => setChanged((c) => ({ ...c, [r.id]: e.target.value }))}>
              {MODES.map((m) => <option key={m}>{m}</option>)}
            </select>
          ) },
        ]} />
    </>
  );
}

function AttendanceSettings({ settings }: { settings: Settings }) {
  const { manage, save } = useSave();
  const [value, setValue] = useState({ ...settings.attendance, lockDate: settings.attendance.lockDate ?? "" });
  return (
    <div className="space-y-4">
      <Panel title="Attendance Settings">
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className="label">Mode applies</span>
            <select className="input" disabled={!manage} value={value.scope} onChange={(e) => setValue({ ...value, scope: e.target.value as "GLOBAL" })}>
              <option value="GLOBAL">To everyone</option><option value="EMPLOYEE">Per employee</option>
            </select>
          </label>
          <label><span className="label">Default mode</span>
            <select className="input" disabled={!manage} value={value.mode} onChange={(e) => setValue({ ...value, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</select>
          </label>
          <label><span className="label">Lock attendance up to</span><input className="input" type="date" disabled={!manage} value={value.lockDate} onChange={(e) => setValue({ ...value, lockDate: e.target.value })} /></label>
        </div>
        <p className="muted mt-2 text-xs">Records on or before the lock date cannot be added, changed or deleted. The mode is recorded and reported; location checks are not enforced yet.</p>
        <SaveButton show={manage} onClick={() => save({ attendance: { ...value, lockDate: value.lockDate || null } })} />
      </Panel>
      {settings.attendance.scope === "EMPLOYEE" && <EmployeeModes />}
    </div>
  );
}

const NOTES: [key: string, label: string][] = [
  ["leaveRequest", "Leave request"], ["leaveDecision", "Leave approved or rejected"], ["claimRequest", "Expense claim submitted"], ["claimDecision", "Expense claim decided"],
];

function Notifications({ settings }: { settings: Settings }) {
  const { manage, save } = useSave();
  const [notes, setNotes] = useState(settings.notifications);
  const change = (key: string, next: Partial<Note>) => setNotes((n) => ({ ...n, [key]: { ...n[key]!, ...next } }));
  return (
    <div className="space-y-4">
      <p className="muted">Emails are off until you switch them on. They use the email settings of the server. Placeholders in braces, such as {"{employee_name}"}, are filled in when sent.</p>
      {NOTES.map(([key, label]) => (
        <Panel key={key} title={label}>
          <label className="mb-2 flex items-center gap-2"><input type="checkbox" disabled={!manage} checked={notes[key]!.enabled} onChange={(e) => change(key, { enabled: e.target.checked })} />Send this email</label>
          <label className="mb-2 block"><span className="label">Subject</span><input className="input" maxLength={150} disabled={!manage} value={notes[key]!.subject} onChange={(e) => change(key, { subject: e.target.value })} /></label>
          <label className="block"><span className="label">Message</span><textarea className="input" rows={3} maxLength={2000} disabled={!manage} value={notes[key]!.text} onChange={(e) => change(key, { text: e.target.value })} /></label>
        </Panel>
      ))}
      <SaveButton show={manage} onClick={() => save({ notifications: notes })} />
    </div>
  );
}

const CONTENT: [key: keyof Settings["content"], label: string, items: [string, string][]][] = [
  ["employees", "Employee list columns", [["refNo", "Ref No."], ["preferredName", "Preferred Name"], ["mobile", "Mobile"], ["email", "Email"], ["department", "Department"], ["team", "Team"], ["manager", "Manager"], ["title", "Title"], ["firstName", "First Name"], ["lastName", "Last Name"], ["jobTitle", "Job Title"], ["joiningDate", "Joining Date"], ["status", "Status"]]],
  ["leaves", "Leave list columns", [["department", "Department"], ["team", "Team"], ["jobTitle", "Job Title"], ["leaveType", "Leave Type"], ["units", "Units Consumed"], ["decidedBy", "Approved / Rejected By"]]],
  ["expenses", "Expense list columns", [["department", "Department"], ["team", "Team"], ["tag", "Expense Tag"], ["amount", "Amount"], ["tax", "Tax Amount"]]],
  ["tabs", "Employee profile tabs", [["emergency", "Emergency Contact"], ["note", "Notes"], ["training", "Training"], ["membership", "Membership"], ["education", "Education"], ["appraisal", "Appraisal"], ["objective", "Objective"], ["deliverable", "Deliverable"], ["medical", "Medical Fact"], ["grievance", "Grievance"], ["document", "Documents"], ["equipment", "Equipment"], ["previousEmployment", "Previous Employment"]]],
];

function Content({ settings }: { settings: Settings }) {
  const { manage, save } = useSave();
  const [hidden, setHidden] = useState(settings.content);
  return (
    <div className="space-y-4">
      <p className="muted">Unticked items are hidden from the screens. This tidies the screens only; who may see data is set by roles.</p>
      {CONTENT.map(([key, label, items]) => (
        <Panel key={key} title={label}>
          <div className="grid gap-1 sm:grid-cols-3">
            {items.map(([item, name]) => (
              <label key={item} className="flex items-center gap-2">
                <input type="checkbox" disabled={!manage} checked={!hidden[key].includes(item)}
                  onChange={(e) => setHidden((h) => ({ ...h, [key]: e.target.checked ? h[key].filter((x) => x !== item) : [...h[key], item] }))} />
                {name}
              </label>
            ))}
          </div>
        </Panel>
      ))}
      <SaveButton show={manage} onClick={() => save({ content: hidden })} />
    </div>
  );
}

interface ListValue { id: string; code: string; name: string; detail: string | null; active: boolean }

function Lists() {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const remove = useRemove();
  const [list, setList] = useState("department");
  const [editing, setEditing] = useState<ListValue | "new" | null>(null);
  const values = useGet<ListValue[]>(`${api}/lists/${list}`);
  const current = meta.data?.lists.find((l) => l.key === list);
  const manage = can("settings.manage") && !current?.system;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <label><span className="label">Predefined list</span>
          <select className="input !w-64" value={list} onChange={(e) => setList(e.target.value)}>
            {meta.data?.lists.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
          </select>
        </label>
        {manage && <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add Value</button>}
      </div>
      {current?.system && <p className="muted mb-3">These values are shared with payroll and cannot be changed.</p>}
      <DataTable source={values} empty="No values yet." search={(r) => `${r.code} ${r.name}`} columns={[
        { head: "Code", cell: (r) => r.code }, { head: "Name", cell: (r) => r.name }, { head: "Detail", cell: (r) => r.detail ?? "—" },
        { head: "Status", cell: (r) => <Status value={r.active ? "Active" : "Inactive"} /> },
        { head: "Action", cell: (r) => manage && (
          <div className="flex gap-1">
            <button className="btn" aria-label="Edit" onClick={() => setEditing(r)}><Pencil size={14} /></button>
            <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${api}/lists/${list}/${r.id}`, r.name)}><Trash2 size={14} /></button>
          </div>
        ) },
      ]} />
      {editing && (
        <FormModal title={editing === "new" ? `Add ${current?.label}` : `Edit ${current?.label}`} path={editing === "new" ? `${api}/lists/${list}` : `${api}/lists/${list}/${editing.id}`}
          method={editing === "new" ? "POST" : "PUT"} defaults={editing === "new" ? { active: true } : editing} onClose={() => setEditing(null)}
          fields={[
            { name: "name", label: "Name", required: true, wide: true },
            ...(list === "department" || list === "job_title" ? [] : [{ name: "detail", label: "Detail", type: "textarea" as const }]),
            ...(editing === "new" ? [] : [{ name: "active", label: "Active", type: "checkbox" as const }]),
          ]} />
      )}
    </>
  );
}

interface Role { id: string; name: string; permissions: string[]; users: number }

function RoleForm({ role, groups, onClose }: { role: Role | null; groups: Meta["permissionGroups"] | Record<string, Record<string, string>>; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const [name, setName] = useState(role?.name ?? "");
  const [chosen, setChosen] = useState(new Set(role?.permissions));
  const [busy, setBusy] = useState(false);
  const toggle = (keys: string[], on: boolean) => setChosen((c) => {
    const next = new Set(c);
    for (const key of keys) {
      if (on) next.add(key);
      else next.delete(key);
    }
    return next;
  });
  return (
    <Modal title={role ? "Edit Role" : "Add Role"} onClose={onClose} wide>
      <div className="space-y-3">
        <label className="block"><span className="label">Role name *</span><input className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {Object.entries(groups as Record<string, Record<string, string>>).map(([group, permissions]) => {
          const keys = Object.keys(permissions);
          return (
            <fieldset key={group} className="rounded-lg border p-3" style={{ borderColor: "var(--line)" }}>
              <legend className="label">
                <label className="flex items-center gap-2"><input type="checkbox" checked={keys.every((k) => chosen.has(k))} onChange={(e) => toggle(keys, e.target.checked)} />{group}</label>
              </legend>
              <div className="grid gap-1 sm:grid-cols-2">
                {Object.entries(permissions).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={chosen.has(key)} onChange={(e) => toggle([key], e.target.checked)} />{label}</label>
                ))}
              </div>
            </fieldset>
          );
        })}
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !name.trim() || !chosen.size} onClick={async () => {
            setBusy(true);
            const body = { name, permissions: [...chosen] };
            if (await act(role ? `${api}/roles/${role.id}` : `${api}/roles`, role ? "PUT" : "POST", body, "Role saved.")) onClose();
            else setBusy(false);
          }}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Modal>
  );
}

function UsersAndRoles() {
  const { api } = useHr();
  const meta = useMeta();
  const remove = useRemove();
  const roles = useGet<Role[]>(`${api}/roles`);
  const users = useGet<{ id: string; name: string; email: string | null; mobile: string | null; role: string }[]>(`${api}/users`);
  const [editing, setEditing] = useState<Role | "new" | null>(null);
  return (
    <div className="space-y-4">
      <Panel title="Users">
        <DataTable source={users} empty="No users." columns={[
          { head: "Name", cell: (u) => u.name }, { head: "Email", cell: (u) => u.email ?? "—" }, { head: "Mobile", cell: (u) => u.mobile ?? "—" }, { head: "Role", cell: (u) => u.role },
        ]} />
        <p className="muted mt-2 text-xs">Inviting employees and managers to sign in is not available yet. Roles defined here will apply to them when it is.</p>
      </Panel>
      <Panel title="Roles" actions={<button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add Role</button>}>
        <DataTable source={roles} empty="No roles yet." columns={[
          { head: "Role", cell: (r) => r.name }, { head: "Permissions", num: true, cell: (r) => r.permissions.length }, { head: "Users", num: true, cell: (r) => r.users },
          { head: "Action", cell: (r) => (
            <div className="flex gap-1">
              <button className="btn" aria-label="Edit" onClick={() => setEditing(r)}><Pencil size={14} /></button>
              <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${api}/roles/${r.id}`, `role ${r.name}`)}><Trash2 size={14} /></button>
            </div>
          ) },
        ]} />
      </Panel>
      {editing && meta.data && <RoleForm role={editing === "new" ? null : editing} groups={meta.data.permissionGroups} onClose={() => setEditing(null)} />}
    </div>
  );
}

interface Log { id: string; event: string; record: string; summary: string; userName: string; createdAt: string; ip: string | null }

function Logs() {
  const { api } = useHr();
  const [filter, setFilter] = useState({ event: "", user: "", search: "", from: "", to: "" });
  const [page, setPage] = useState(1);
  const query = new URLSearchParams(Object.entries({ ...filter, page: String(page) }).filter(([, v]) => v)).toString();
  const logs = useGet<{ rows: Log[]; pages: number }>(`${api}/logs?${query}`, true, { keepPrevious: true, fresh: true });
  const set = (key: keyof typeof filter, value: string) => {
    setFilter((f) => ({ ...f, [key]: value }));
    setPage(1);
  };
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <label><span className="label">Event</span>
          <select className="input !w-36" value={filter.event} onChange={(e) => set("event", e.target.value)}>
            <option value="">All</option>{["Created", "Updated", "Deleted", "Action", "Import", "Export"].map((e) => <option key={e}>{e}</option>)}
          </select>
        </label>
        {([["user", "User", "text"], ["search", "Record", "search"], ["from", "From", "date"], ["to", "To", "date"]] as const).map(([key, label, type]) => (
          <label key={key}><span className="label">{label}</span><input className="input !w-40" type={type} value={filter[key]} onChange={(e) => set(key, e.target.value)} /></label>
        ))}
      </div>
      {!logs.data ? <Pending error={logs.error} /> : (
        <>
          <DataTable key={page} source={{ data: logs.data.rows, error: null, isLoading: false }} empty="Nothing has been logged." columns={[
            { head: "When", cell: (r) => new Date(r.createdAt).toLocaleString("en-GB") }, { head: "Event", cell: (r) => r.event }, { head: "Record", cell: (r) => r.record },
            { head: "Summary", cell: (r) => r.summary }, { head: "User", cell: (r) => r.userName },
          ]} />
          <div className="mt-2 flex items-center justify-end gap-2">
            <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button>
            <span className="muted">Page {page} of {logs.data.pages}</span>
            <button className="btn" disabled={page >= logs.data.pages} onClick={() => setPage(page + 1)}>Older</button>
          </div>
        </>
      )}
    </>
  );
}

function WithSettings({ children }: { children: (settings: Settings) => React.ReactNode }) {
  const { api } = useHr();
  const settings = useGet<Settings>(`${api}/settings`, true, { fresh: true });
  return settings.data ? children(settings.data) : <Pending error={settings.error} />;
}

export function HrSettings() {
  const { page } = useHr();
  const can = useCan();
  const meta = useMeta();
  const wanted = useSearchParams().get("section");
  const sections = ([
    ["work", "Work Policy", "settings.view"], ["leave", "Leave Policy", "settings.view"], ["holidays", "Public Holidays", "settings.view"],
    ["periods", "Leave Period", "settings.view"], ["global", "Global Settings", "settings.view"], ["attendance", "Attendance Settings", "settings.view"],
    ["locations", "Attendance Locations", "settings.view"], ["expenses", "Expense Types and Tags", "settings.view"], ["lists", "Predefined Lists", "settings.view"],
    ["notifications", "Notification Templates", "settings.view"], ["content", "Content Settings", "settings.view"], ["roles", "Users and Roles", "roles.manage"], ["logs", "Logs", "logs.view"],
  ] as const).filter(([, , permission]) => can(permission));
  const [picked, setPicked] = useState<string | null>(wanted);
  if (!meta.data) return <Pending error={meta.error} />;
  if (!sections.length) return <p className="card muted p-6">Your role has no settings.</p>;
  const section = sections.find(([key]) => key === picked)?.[0] ?? sections[0]![0];
  return (
    <>
      <PageHeader title="Settings" />
      <Tabs tabs={sections.map(([key, label]) => [key, label] as [string, string])} value={section} onChange={setPicked} />
      {section === "work" ? <WorkPolicies />
        : section === "leave" ? <LeavePolicies />
        : section === "holidays" ? <Holidays />
        : section === "periods" ? <LeavePeriods />
        : section === "global" ? <WithSettings>{(s) => <Global settings={s} />}</WithSettings>
        : section === "attendance" ? <WithSettings>{(s) => <AttendanceSettings key={s.attendance.scope} settings={s} />}</WithSettings>
        : section === "locations" ? <Locations />
        : section === "expenses" ? <ExpenseTypes />
        : section === "lists" ? <Lists />
        : section === "notifications" ? <WithSettings>{(s) => <Notifications settings={s} />}</WithSettings>
        : section === "content" ? <WithSettings>{(s) => <Content settings={s} />}</WithSettings>
        : section === "roles" ? <UsersAndRoles />
        : <Logs />}
      {meta.data.owner && (
        <Panel title="Company, signatures and printing" className="mt-6">
          <p className="muted mb-2">These are shared with payroll.</p>
          <div className="flex flex-wrap gap-2">
            {([["business", "Business Information"], ["signatures", "E-Signature"], ["printing", "Payroll Printing"]] as const).map(([path, label]) => (
              <PageLink key={path} className="btn" href={`${page}/payroll/${path}`}>{label}</PageLink>
            ))}
          </div>
        </Panel>
      )}
    </>
  );
}
