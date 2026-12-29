"use client";
import { Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { DataTable, type Column } from "@/components/ui";
import { useGet } from "@/lib/query";
import { Attachments, Status, useRemove } from "../components";
import { display, fieldDefs, useCan, useHr, useMeta, useOptions, type Choice } from "../lib";

interface Row { id: string; createdAt: string; files: { id: string }[]; [key: string]: unknown }

/** What names a record in another tab's "belongs to" select. */
const describe = (kind: string, row: Row) =>
  kind === "appraisal" ? `${row.type} · ${row.date}` : String(row.title ?? row.id);

/** One of the profile's list tabs, drawn from the server's description of it. */
export function RecordTab({ employeeId, kind }: { employeeId: string; kind: string }) {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const options = useOptions();
  const remove = useRemove();
  const def = meta.data?.kinds[kind];
  const base = `${api}/employees/${employeeId}/records`;
  const rows = useGet<Row[]>(`${base}/${kind}`, !!def);
  const parents = useGet<Row[]>(`${base}/${def?.parent}`, !!def?.parent);
  const [editing, setEditing] = useState<Row | "new" | null>(null);
  const [filesOf, setFilesOf] = useState<string | null>(null);
  if (!def) return <div className="skeleton h-40" />;

  const parentChoices: Choice[] = (parents.data ?? []).map((p) => ({ value: p.id, label: describe(def.parent!, p) }));
  // Which permission writes this tab mirrors the server's rule.
  const editable = def.access === "policy" ? can("employees.edit") : can(`${def.access}.edit`) && (kind !== "termination" || can("employees.edit"));

  const columns: Column<Row>[] = def.columns.map((name) => {
    const spec = def.fields.find((f) => f.name === name)
      ?? (name === "oldPolicyId" ? { name, label: "Old Leave Policy", type: "select" as const, source: "policy:any" } : null)
      ?? { name, label: name === "status" ? "Status" : name === "totalContribution" ? "Total Contribution" : name };
    return {
      head: spec.label,
      cell: (row) => name === "status" && kind === "bank" ? <Status value={String(row.status)} /> : display(spec, row[name], options.data, parentChoices),
    };
  });
  if (kind === "bank") columns.push({ head: "Added On", cell: (row) => new Date(row.createdAt).toLocaleDateString("en-GB") });
  columns.push({ head: "Action", cell: (row) => (
    <div className="flex gap-1">
      {def.files && <button className="btn" aria-label="Attachments" onClick={() => setFilesOf(row.id)}><Paperclip size={14} />{row.files.length || ""}</button>}
      {editable && !def.immutable && <button className="btn" aria-label="Edit" onClick={() => setEditing(row)}><Pencil size={14} /></button>}
      {editable && <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${base}/${kind}/${row.id}`, def.label.toLowerCase())}><Trash2 size={14} /></button>}
    </div>
  ) });

  return (
    <>
      <DataTable source={rows} columns={columns} empty={`No ${def.label.toLowerCase()} records yet.`}
        toolbar={editable && <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={14} />Add</button>} />
      {editing && (
        <FormModal
          title={editing === "new" ? `Add ${def.label}` : `Edit ${def.label}`}
          path={editing === "new" ? `${base}/${kind}` : `${base}/${kind}/${editing.id}`}
          method={editing === "new" ? "POST" : "PUT"}
          noDraft={def.access !== "profile"}
          defaults={editing === "new" ? undefined : editing}
          fields={fieldDefs(def.fields, options.data, parentChoices)}
          onClose={() => setEditing(null)}
        />
      )}
      {filesOf && <Attachments ownerType="record" ownerId={filesOf} canEdit={editable} onClose={() => setFilesOf(null)} />}
    </>
  );
}
