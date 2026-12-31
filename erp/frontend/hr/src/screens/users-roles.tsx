"use client";
import { Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { askConfirm } from "@/components/confirm";
import { DataTable, Modal, Pending } from "@/components/ui";
import { api as call } from "@/lib/api";
import { errorText, invalidateAfter, useAct, useGet } from "@/lib/query";
import { problem } from "@/lib/validation";
import { Panel, Status, useRemove } from "../components";
import { useHr, useMeta, type Meta } from "../lib";
import { DASHBOARD_NAMES, DashboardPicker, OnlineAccess, useDeliver, when, type Grant, type Role } from "./online-access";

interface Person {
  id: string; name: string; email: string | null; isOwner: boolean; role: string; employeeId: string | null; employee: string;
  access: (Grant & { roleName: string })[];
}
interface Invitation { id: string; email: string; employee: string; dashboards: string; sentAt: string; expiresAt: string; expired: boolean; invitedBy: string }

function RoleForm({ role, meta, onClose }: { role: Role | null; meta: Meta; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const dashboard = role?.dashboard ?? "HR";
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
    <Modal title={role ? `Edit ${DASHBOARD_NAMES[dashboard]} role` : "Add HR role"} onClose={onClose} wide>
      <div className="space-y-3">
        {/* The built-in Manager and Employee roles keep their names. */}
        <label className="block"><span className="label">Role name *</span><input className="input" maxLength={60} value={name} disabled={dashboard !== "HR"} onChange={(e) => setName(e.target.value)} /></label>
        {Object.entries(meta.permissionGroups[dashboard]).map(([group, permissions]) => {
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

/** HR staff who are not on the employee list: invite them, or change the role they hold. */
function StaffAccess({ person, roles, onClose }: { person: Person | null; roles: Role[]; onClose: () => void }) {
  const { api } = useHr();
  const owner = !!useMeta().data?.owner;
  const act = useAct();
  const client = useQueryClient();
  const deliver = useDeliver();
  const [email, setEmail] = useState("");
  const [grants, setGrants] = useState<Grant[]>(person?.access ?? [{ dashboard: "HR" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    const invalid = !person && problem({ type: "email", required: true }, email);
    if (invalid) return setError(invalid);
    if (!grants[0]?.roleId) return setError("Choose the HR role.");
    setBusy(true);
    setError("");
    try {
      if (person) {
        await call(`${api}/users/${person.id}/access`, "PUT", { access: grants.map(({ dashboard, roleId }) => ({ dashboard, roleId })) });
        toast.success("Access updated.");
        await invalidateAfter(client, `${api}/users`);
      } else await deliver(`${api}/invitations`, "POST", { email, access: grants }, `Invitation sent to ${email}.`);
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Modal title={person ? `Access — ${person.name}` : "Invite HR staff"} onClose={onClose}>
      <div className="space-y-3">
        {!person && (
          <label className="block"><span className="label">Email *</span>
            <input className="input" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
            <span className="muted text-xs">For someone who is also an employee, use Online Access on the employee instead.</span>
          </label>
        )}
        <DashboardPicker value={grants} onChange={setGrants} roles={roles} owner={owner} allowed={["HR"]} />
        {error && <p className="error" role="alert">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {person && (
            <button className="btn btn-danger mr-auto" disabled={busy} onClick={() => askConfirm({
              title: "Remove online access", message: `${person.name} will no longer be able to open this company.`, label: "Remove access",
              run: async () => {
                const done = await act(`${api}/users/${person.id}/access`, "DELETE", undefined, "Access removed.");
                if (done) onClose();
                return done;
              },
            })}>Remove access</button>
          )}
          <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !grants.length} onClick={save}>{busy ? "Please wait…" : person ? "Save" : "Send invitation"}</button>
        </div>
      </div>
    </Modal>
  );
}

export function UsersAndRoles() {
  const { api } = useHr();
  const meta = useMeta();
  const act = useAct();
  const remove = useRemove();
  const deliver = useDeliver();
  const roles = useGet<Role[]>(`${api}/roles`);
  const users = useGet<Person[]>(`${api}/users`, true, { fresh: true });
  const invitations = useGet<Invitation[]>(`${api}/invitations`, true, { fresh: true });
  const [editing, setEditing] = useState<Role | "new" | null>(null);
  const [person, setPerson] = useState<Person | "invite" | null>(null);
  const owner = !!meta.data?.owner;
  if (!meta.data) return <Pending error={meta.error} />;

  // Someone on the employee list is managed through that employee; HR staff who are not, here.
  const editable = (u: Person) => !u.isOwner && (u.employeeId ? true : owner);

  return (
    <div className="space-y-4">
      <Panel title="Users" actions={owner && <button className="btn btn-primary" onClick={() => setPerson("invite")}><UserPlus size={15} />Invite HR staff</button>}>
        <DataTable controls source={users} empty="No users." search={(u) => `${u.name} ${u.email} ${u.employee}`} columns={[
          { head: "Name", cell: (u) => u.name }, { head: "Email", cell: (u) => u.email ?? "—" }, { head: "Employee", cell: (u) => u.employee || "—" },
          { head: "Access", cell: (u) => u.role },
          { head: "Action", cell: (u) => editable(u) && <button className="btn" aria-label={`Change access of ${u.name}`} onClick={() => setPerson(u)}><Pencil size={14} /></button> },
        ]} />
        <p className="muted mt-2 text-xs">To give an employee or manager access, open Employees and choose Online Access in the row’s menu.</p>
      </Panel>
      <Panel title="Invitations waiting to be accepted">
        <DataTable controls source={invitations} empty="No invitations are waiting." columns={[
          { head: "Email", cell: (i) => i.email }, { head: "Employee", cell: (i) => i.employee || "—" }, { head: "Access", cell: (i) => i.dashboards },
          { head: "Sent", sort: (i) => i.sentAt, cell: (i) => when(i.sentAt) }, { head: "Expires", sort: (i) => i.expiresAt, cell: (i) => when(i.expiresAt) },
          { head: "Status", cell: (i) => <Status value={i.expired ? "Expired" : "Pending"} /> },
          { head: "Action", cell: (i) => (
            <div className="flex gap-1">
              <button className="btn" onClick={() => deliver(`${api}/invitations/${i.id}/resend`, "POST", {}, "Invitation sent again.").catch((e) => toast.error(errorText(e)))}>Resend</button>
              <button className="btn btn-danger" onClick={() => askConfirm({
                title: "Revoke invitation", message: `The link sent to ${i.email} will stop working.`, label: "Revoke",
                run: () => act(`${api}/invitations/${i.id}`, "DELETE", undefined, "Invitation revoked."),
              })}>Revoke</button>
            </div>
          ) },
        ]} />
      </Panel>
      <Panel title="Roles" actions={<button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add HR role</button>}>
        <DataTable controls source={roles} empty="No roles yet." columns={[
          { head: "Role", cell: (r) => r.name }, { head: "Dashboard", cell: (r) => DASHBOARD_NAMES[r.dashboard] },
          { head: "Permissions", num: true, cell: (r) => r.permissions.length }, { head: "Users", num: true, cell: (r) => r.users },
          { head: "Action", cell: (r) => (
            <div className="flex gap-1">
              <button className="btn" aria-label={`Edit ${r.name}`} onClick={() => setEditing(r)}><Pencil size={14} /></button>
              {r.dashboard === "HR" && <button className="btn btn-danger" aria-label={`Delete ${r.name}`} onClick={() => remove(`${api}/roles/${r.id}`, `role ${r.name}`)}><Trash2 size={14} /></button>}
            </div>
          ) },
        ]} />
        <p className="muted mt-2 text-xs">Job titles and designations give no permissions. Only these roles do.</p>
      </Panel>
      {editing && <RoleForm role={editing === "new" ? null : editing} meta={meta.data} onClose={() => setEditing(null)} />}
      {person && roles.data && (person !== "invite" && person.employeeId
        ? <OnlineAccess employeeId={person.employeeId} name={person.name} onClose={() => setPerson(null)} />
        : <StaffAccess person={person === "invite" ? null : person} roles={roles.data} onClose={() => setPerson(null)} />)}
    </div>
  );
}
