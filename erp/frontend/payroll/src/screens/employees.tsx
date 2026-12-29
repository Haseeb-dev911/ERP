"use client";
import { askConfirm } from "@/components/confirm";
import { PageLink } from "@/components/page-link";
import { useState } from "react";
import { ImportModal } from "@/components/files";
import { BulkModal } from "../bulk";
import { ImportComponentsModal } from "../import-components";
import { Badge, DataTable, DownloadButton, PageHeader } from "@/components/ui";
import { day, fullName } from "@/lib/format";
import { useAct } from "@/lib/query";
import { options, useCompany, useList, type Employee, type Master } from "../lib";

export function Employees() {
  const { api, page } = useCompany();
  const rows = useList<Employee>("employees");
  const departments = useList<Master>("departments");
  const designations = useList<Master>("designations");
  const act = useAct();
  const [filter, setFilter] = useState({ departmentId: "", designationId: "", status: "" });
  const [dialog, setDialog] = useState<"import" | "bulk" | "components" | null>(null);
  const data = rows.data?.filter((e) => Object.entries(filter).every(([k, v]) => !v || e[k] === v));
  const select = (key: keyof typeof filter, label: string, list: { value: string; label: string }[]) => (
    <select className="input !w-44" aria-label={label} value={filter[key]} onChange={(e) => setFilter({ ...filter, [key]: e.target.value })}>
      <option value="">{label}</option>
      {list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
  return (
    <>
      <PageHeader title="Employees">
        <DownloadButton path={`${api}/employees/export`} fileName="employees.xlsx">Export Excel</DownloadButton>
        {<button className="btn" onClick={() => setDialog("import")}>Import employees</button>}
        {<button className="btn" onClick={() => setDialog("components")}>Import components</button>}
        {<button className="btn" onClick={() => setDialog("bulk")}>Bulk Actions</button>}
        {<PageLink className="btn btn-primary" href={`${page}/employees/new`}>New employee</PageLink>}
      </PageHeader>
      <div className="mb-2 flex flex-wrap gap-2">
        {select("departmentId", "All departments", options(departments.data, (d) => d.id, (d) => d.name))}
        {select("designationId", "All designations", options(designations.data, (d) => d.id, (d) => d.name))}
        {select("status", "All statuses", [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }, { value: "TERMINATED", label: "Terminated" }])}
      </div>
      <DataTable source={{ ...rows, data }} empty="No employees found." search={(e) => `${e.code} ${fullName(e)} ${e.cnic ?? ""} ${e.mobile ?? ""}`} columns={[
        { head: "ID", cell: (e) => e.code },
        { head: "Name", cell: (e) => <PageLink className="link" href={`${page}/employees/${e.id}`}>{fullName(e)}</PageLink> },
        { head: "Department", cell: (e) => e.department?.name ?? "—" },
        { head: "Designation", cell: (e) => e.designation?.name ?? "—" },
        { head: "Joined", cell: (e) => day(e.joiningDate) },
        { head: "Status", cell: (e) => <Badge value={e.status} /> },
        { head: "", cell: (e) => (
          <button className="link link-danger" onClick={() => askConfirm({ title: "Delete employee?", message: `Delete ${fullName(e)}? Employees with payroll or loan history cannot be deleted. This action cannot be undone.`, label: "Delete employee", run: () => act(`${api}/employees/${e.id}`, "DELETE", undefined, "Employee deleted.") })}>Delete</button>
        ) },
      ]} />
      {dialog === "import" && (
        <ImportModal title="Import employees" path={`${api}/employees/import`} templatePath={`${api}/employees/import/template`} onClose={() => setDialog(null)}>
          <p className="muted">Give departments and designations by code or name, dates as dd/mm/yyyy and yes/no fields as Yes or No.</p>
        </ImportModal>
      )}
      {dialog === "components" && <ImportComponentsModal title="Import components" base={`${api}/employees/components`} onClose={() => setDialog(null)} />}
      {dialog === "bulk" && (
        <BulkModal path={`${api}/employees/components/bulk`} onClose={() => setDialog(null)}
          people={(rows.data ?? []).map((e) => ({
            id: e.id, code: e.code, name: fullName(e), department: e.department?.name ?? "", designation: e.designation?.name ?? "",
            note: e.status === "ACTIVE" ? undefined : e.status.toLowerCase(),
          }))} />
      )}
    </>
  );
}
