"use client";
import { Check, Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { FormModal } from "@/components/form";
import { DataTable, Modal, PageHeader, type Column } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { Attachments, useRemove } from "../components";
import { names, useCan, useHr, useOptions } from "../lib";

interface Document {
  id: string; title: string; type: string; issuer: string | null; issuedOn: string; expiresOn: string; description: string | null; mandatory: boolean;
  reminderDate: string; reminderMessage: string | null; expired: boolean; reminderDue: boolean; read: boolean;
  readers: { name: string; readAt: string }[]; files: { id: string }[];
}

export function CompanyDocuments() {
  const { api } = useHr();
  const can = useCan();
  const act = useAct();
  const options = useOptions();
  const remove = useRemove();
  const list = useGet<Document[]>(`${api}/documents`);
  const [editing, setEditing] = useState<Document | "new" | null>(null);
  const [filesOf, setFilesOf] = useState<string | null>(null);
  const [readers, setReaders] = useState<Document | null>(null);
  const manage = can("documents.manage");
  const due = list.data?.filter((d) => d.reminderDue) ?? [];
  const columns: Column<Document>[] = [
    { head: "Title", sort: (d) => d.title, cell: (d) => <>{d.title}{d.description && <span className="muted block text-xs">{d.description}</span>}</> },
    { head: "Type", cell: (d) => d.type },
    { head: "Issued On", cell: (d) => d.issuedOn || "—" },
    { head: "Expire On", sort: (d) => d.expiresOn ?? "", cell: (d) => d.expiresOn ? <>{d.expiresOn}{d.expired && <span className="badge ml-2" style={{ color: "var(--danger)" }}>Expired</span>}</> : "—" },
    { head: "Mandatory", cell: (d) => (d.mandatory ? "Yes" : "No") },
    { head: "Read Status", cell: (d) => (
      <span className="flex items-center gap-2">
        {d.read ? <span className="badge badge-good">Read</span> : <button className="btn" onClick={() => act(`${api}/documents/${d.id}/read`, "POST", undefined, "Marked as read.")}><Check size={14} />Mark read</button>}
        {manage && <button className="link text-xs" onClick={() => setReaders(d)}>{d.readers.length} reader(s)</button>}
      </span>
    ) },
    { head: "Actions", cell: (d) => (
      <div className="flex gap-1">
        <button className="btn" aria-label={`Files of ${d.title}`} onClick={() => setFilesOf(d.id)}><Paperclip size={14} />{d.files.length || ""}</button>
        {manage && (
          <>
            <button className="btn" aria-label="Edit" onClick={() => setEditing(d)}><Pencil size={14} /></button>
            <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${api}/documents/${d.id}`, "document", "The document and its files are removed.")}><Trash2 size={14} /></button>
          </>
        )}
      </div>
    ) },
  ];
  return (
    <>
      <PageHeader title="Company Documents" hint="Policies and certificates, with expiry dates and who has read them.">
        {manage && <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add Document</button>}
      </PageHeader>
      {due.length > 0 && (
        <div className="draft-notice mb-3">
          <span>Reminders due: {due.map((d) => `${d.title}${d.reminderMessage ? ` (${d.reminderMessage})` : ""}`).join("; ")}</span>
        </div>
      )}
      <DataTable controls source={list} columns={columns} empty="No documents yet." search={(d) => `${d.title} ${d.type} ${d.issuer}`}
        bulk={manage ? (selected, clear) => (
          <button type="button" className="btn btn-danger" onClick={() => askConfirm({
            title: "Delete documents", message: `${selected.length} document(s) and their files are removed. This cannot be undone.`, label: "Delete",
            run: async () => {
              const done = await act(`${api}/documents/delete`, "POST", { ids: selected.map((d) => d.id) }, "Deleted.");
              if (done) clear();
              return done;
            },
          })}><Trash2 size={14} />Delete selected</button>
        ) : undefined} />
      {editing && (
        <FormModal title={editing === "new" ? "Add Document" : "Edit Document"} path={editing === "new" ? `${api}/documents` : `${api}/documents/${editing.id}`}
          method={editing === "new" ? "POST" : "PUT"} defaults={editing === "new" ? undefined : editing} onClose={() => setEditing(null)}
          fields={[
            { name: "title", label: "Title", required: true },
            { name: "type", label: "Document Type", type: "select", required: true, options: names([...new Set([...(options.data?.lists.document_type ?? []).map((t) => t.name), "Policy", "Certificate"])]) },
            { name: "issuer", label: "Issuer Name" },
            { name: "issuedOn", label: "Issued On", type: "date" }, { name: "expiresOn", label: "Expired On", type: "date" },
            { name: "description", label: "Description", type: "textarea" },
            { name: "mandatory", label: "Mandatory for all users", type: "checkbox" },
            { name: "reminderDate", label: "Reminder Date", type: "date" }, { name: "reminderMessage", label: "Reminder Message", wide: true },
          ]} />
      )}
      {filesOf && <Attachments ownerType="document" ownerId={filesOf} canEdit={manage} onClose={() => setFilesOf(null)} />}
      {readers && (
        <Modal title={`Read by: ${readers.title}`} onClose={() => setReaders(null)}>
          {!readers.readers.length ? <p className="muted">No one has marked it as read.</p> : (
            <ul>{readers.readers.map((r) => <li key={r.name + r.readAt}>{r.name} · <span className="muted">{new Date(r.readAt).toLocaleString("en-GB")}</span></li>)}</ul>
          )}
        </Modal>
      )}
    </>
  );
}
