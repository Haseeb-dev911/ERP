"use client";
import { askConfirm } from "@/components/confirm";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { Badge, DataTable, PageHeader } from "@/components/ui";
import { useAct } from "@/lib/query";
import { useCompany, useList } from "../lib";

interface Template { id: string; name: string; isDefault: boolean; active: boolean; settings: { pageSize: string; orientation: string } }

export function Printing() {
  const { api, page } = useCompany();
  const rows = useList<Template>("print-templates");
  const act = useAct();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const change = (t: Template, body: object) => act(`${api}/print-templates/${t.id}`, "PUT", body, "Saved.");
  return (
    <>
      <PageHeader title="Payslip design" hint="The default template is used for payslip PDFs. Without one, a standard layout is used.">
        {<button className="btn btn-primary" onClick={() => setAdding(true)}>New template</button>}
      </PageHeader>
      <DataTable source={rows} empty="No templates yet." columns={[
        { head: "Name", cell: (t) => <><Link className="link" href={`${page}/printing/${t.id}`}>{t.name}</Link>{t.isDefault && <span className="badge badge-info ml-2">Default</span>}</> },
        { head: "Page", cell: (t) => `${t.settings.pageSize} ${t.settings.orientation}` },
        { head: "Status", cell: (t) => <Badge value={t.active ? "ACTIVE" : "INACTIVE"} /> },
        { head: "", cell: (t) => (
          <div className="space-x-3 text-right whitespace-nowrap">
            {!t.isDefault && <button className="link" onClick={() => change(t, { isDefault: true, active: true })}>Make default</button>}
            {<button className="link" onClick={() => change(t, { active: !t.active, ...(t.active ? { isDefault: false } : {}) })}>{t.active ? "Deactivate" : "Activate"}</button>}
            {<button className="link" onClick={() => act(`${api}/print-templates/${t.id}/copy`, "POST", undefined, "Copied.")}>Copy</button>}
            {<button className="link link-danger" onClick={() => askConfirm({ title: "Delete template?", message: `Delete ${t.name}? This action cannot be undone.`, label: "Delete template", run: () => act(`${api}/print-templates/${t.id}`, "DELETE", undefined, "Deleted.") })}>Delete</button>}
          </div>
        ) },
      ]} />
      {adding && <FormModal title="New template" path={`${api}/print-templates`} fields={[{ name: "name", label: "Template name", required: true, wide: true }]}
        onClose={() => { setAdding(false); router.refresh(); }} />}
    </>
  );
}
