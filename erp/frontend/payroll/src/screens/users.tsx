"use client";
import { useState } from "react";
import { FormModal, type FieldDef } from "@/components/form";
import { Badge, DataTable, PageHeader } from "@/components/ui";
import { day } from "@/lib/format";
import { useAct } from "@/lib/query";
import { options, useCan, useCompany, useList } from "../lib";

interface Member {
  id: string; name: string; email: string; mobile: string | null; userType: "ADMIN" | "USER"; roleId: string | null; role: string | null;
  active: boolean; allowedIps: string[]; createdAt: string; invitePending: boolean; owner: boolean; self: boolean;
}
interface Role { id: string; name: string }

export function Users() {
  const { api } = useCompany();
  const can = useCan();
  const rows = useList<Member>("users");
  const roles = useList<Role>("roles");
  const act = useAct();
  const [form, setForm] = useState<{ row?: Member } | null>(null);
  const row = form?.row;
  const fields: FieldDef[] = [
    ...(row ? [] : [{ name: "name", label: "Full name", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "mobile", label: "Mobile" }] as FieldDef[]),
    { name: "userType", label: "User type", type: "select", required: true, disabled: row?.self, options: [{ value: "USER", label: "User" }, { value: "ADMIN", label: "Admin (full access)" }] },
    { name: "roleId", label: "Role", type: "select", disabled: row?.self, show: (v) => v.userType === "USER", options: options(roles.data, (r) => r.id, (r) => r.name) },
    { name: "allowedIps", label: "Allowed IP addresses (leave blank for any)", wide: true },
    ...(row && !row.self ? [{ name: "active", label: "Active", type: "checkbox" } as FieldDef] : []),
  ];
  return (
    <>
      <PageHeader title="Users" hint="New people get an email to set their password.">
        {can("users.add") && <button className="btn btn-primary" onClick={() => setForm({})}>Invite user</button>}
      </PageHeader>
      <DataTable source={rows} empty="No users." search={(u) => `${u.name} ${u.email}`} columns={[
        { head: "Name", cell: (u) => u.name },
        { head: "Email", cell: (u) => u.email },
        { head: "Type", cell: (u) => (u.owner ? "Owner" : u.userType === "ADMIN" ? "Admin" : "User") },
        { head: "Role", cell: (u) => u.role ?? "—" },
        { head: "Added", cell: (u) => day(u.createdAt) },
        { head: "Status", cell: (u) => <Badge value={u.invitePending ? "INVITED" : u.active ? "ACTIVE" : "INACTIVE"} /> },
        { head: "", cell: (u) => (
          <div className="space-x-3 text-right whitespace-nowrap">
            {can("users.edit") && (!u.owner || u.self) && <button className="link" onClick={() => setForm({ row: u })}>Edit</button>}
            {u.invitePending && can("users.add") && <button className="link" onClick={() => act(`${api}/users/${u.id}/invite`, "POST", undefined, "Invitation sent.")}>Resend invite</button>}
            {!u.owner && !u.self && can("users.delete") && <button className="link link-danger" onClick={() => confirm(`Remove ${u.name}?`) && act(`${api}/users/${u.id}`, "DELETE", undefined, "User removed.")}>Remove</button>}
          </div>
        ) },
      ]} />
      {form && (
        <FormModal title={row ? `Edit ${row.name}` : "Invite user"} path={`${api}/users${row ? `/${row.id}` : ""}`} method={row ? "PATCH" : "POST"}
          submit={row ? "Save" : "Send invitation"} fields={fields} onClose={() => setForm(null)}
          defaults={row ? { ...row, roleId: row.roleId ?? "", allowedIps: row.allowedIps.join(", ") } : { userType: "USER" }} />
      )}
    </>
  );
}
