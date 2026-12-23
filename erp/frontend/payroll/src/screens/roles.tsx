"use client";
import { useState } from "react";
import { DataTable, Modal, PageHeader } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { useCan, useCompany, useList } from "../lib";

interface Role { id: string; name: string; permissions: string[]; users: number }
const title = (v: string) => (v.charAt(0).toUpperCase() + v.slice(1)).replaceAll("_", " ");

export function Roles() {
  const { api } = useCompany();
  const can = useCan();
  const rows = useList<Role>("roles");
  const act = useAct();
  const [form, setForm] = useState<{ row?: Role } | null>(null);
  return (
    <>
      <PageHeader title="Roles" hint="A role is a set of permissions you give to users.">
        {can("roles.add") && <button className="btn btn-primary" onClick={() => setForm({})}>New role</button>}
      </PageHeader>
      <DataTable source={rows} empty="No roles yet." search={(r) => r.name} columns={[
        { head: "Name", cell: (r) => r.name },
        { head: "Permissions", num: true, cell: (r) => r.permissions.length },
        { head: "Users", num: true, cell: (r) => r.users },
        { head: "", cell: (r) => (
          <div className="space-x-3 text-right">
            {can("roles.edit") && <button className="link" onClick={() => setForm({ row: r })}>Edit</button>}
            {!r.users && can("roles.delete") && <button className="link link-danger" onClick={() => confirm(`Delete ${r.name}?`) && act(`${api}/roles/${r.id}`, "DELETE", undefined, "Deleted.")}>Delete</button>}
          </div>
        ) },
      ]} />
      {form && <RoleForm role={form.row} onClose={() => setForm(null)} />}
    </>
  );
}

function RoleForm({ role, onClose }: { role?: Role; onClose: () => void }) {
  const { api } = useCompany();
  const catalogue = useGet<Record<string, string[]>>(`${api}/permissions`);
  const act = useAct();
  const [name, setName] = useState(role?.name ?? "");
  const [picked, setPicked] = useState(new Set(role?.permissions ?? []));
  const set = (keys: string[], on: boolean) => setPicked((s) => {
    const next = new Set(s);
    keys.forEach((k) => (on ? next.add(k) : next.delete(k)));
    return next;
  });
  const all = Object.entries(catalogue.data ?? {}).flatMap(([r, actions]) => actions.map((a) => `payroll.${r}.${a}`));
  const save = async () => {
    if (await act(`${api}/roles${role ? `/${role.id}` : ""}`, role ? "PUT" : "POST", { name, permissions: [...picked] }, "Role saved.")) onClose();
  };
  return (
    <Modal title={role ? `Edit ${role.name}` : "New role"} wide onClose={onClose}>
      <label className="block"><span className="label">Role name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="mt-3 flex items-center gap-2 font-semibold">
        <input type="checkbox" checked={all.length > 0 && picked.size === all.length} onChange={(e) => set(all, e.target.checked)} />Select all
      </label>
      <div className="mt-2 max-h-96 space-y-3 overflow-y-auto">
        {Object.entries(catalogue.data ?? {}).map(([resource, actions]) => (
          <fieldset key={resource}>
            <legend className="label">{title(resource)}</legend>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {actions.map((action) => {
                const key = `payroll.${resource}.${action}`;
                return (
                  <label key={key} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={picked.has(key)} onChange={(e) => set([key], e.target.checked)} />{title(action)}
                  </label>
                );
              })}
            </div>
          </fieldset>
        ))}
      </div>
      <div className="mt-4 flex justify-end"><button className="btn btn-primary" onClick={save}>Save role</button></div>
    </Modal>
  );
}
