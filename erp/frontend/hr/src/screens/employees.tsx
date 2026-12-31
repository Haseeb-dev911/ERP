"use client";
import { Eye, KeyRound, Plus, Trash2, Upload } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FormModal } from "@/components/form";
import { readDataUrl } from "@/components/files";
import { PageLink } from "@/components/page-link";
import { DataTable, DownloadButton, Modal, PageHeader, type Column } from "@/components/ui";
import { api as call } from "@/lib/api";
import { errorText, invalidateAfter, useGet } from "@/lib/query";
import { distinct, Filter, RowMenu, Status, useRemove } from "../components";
import { arranged, choices, fieldDefs, useCan, useHr, useMeta, useOptions } from "../lib";
import { OnlineAccess } from "./online-access";

interface Row {
  id: string; code: string; roles?: string; refNo: string | null; preferredName: string; mobile: string | null; email: string | null; department: string;
  departmentId: string | null; jobTitle: string; designationId: string | null; team: string; teamId: string | null; locationId: string | null;
  managers: string; isManager: boolean; title: string | null; firstName: string; lastName: string | null; joiningDate: string; status: string;
  online: boolean; payrollMissing: string[];
}

interface Checked { total: number; valid: number; invalid: number; imported: number; errors: { row: number; message: string }[] }

/** Template, then validate, then import: nothing is written unless every row passes. */
export function ValidatedImport({ title, path, templatePath, fileName, onClose }: { title: string; path: string; templatePath: string; fileName: string; onClose: () => void }) {
  const client = useQueryClient();
  const [file, setFile] = useState<{ fileName: string; data: string } | null>(null);
  const [result, setResult] = useState<Checked | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const choose = async (chosen?: File) => {
    setResult(null);
    setFile(null);
    setError("");
    if (!chosen) return;
    if (!/\.(xlsx|csv)$/i.test(chosen.name) || chosen.size > 2 * 1024 * 1024) return setError("Choose an .xlsx or .csv file of at most 2 MB.");
    setFile({ fileName: chosen.name, data: (await readDataUrl(chosen)).split(",")[1] ?? "" });
  };
  const send = async (validateOnly: boolean) => {
    setBusy(true);
    setError("");
    try {
      const checked = await call<Checked>(path, "POST", { ...file, validateOnly });
      setResult(checked);
      if (!validateOnly && checked.imported) {
        toast.success(`Imported ${checked.imported} row(s).`);
        await invalidateAfter(client, path);
        onClose();
      }
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };
  return (
    <Modal title={title} onClose={() => !busy && onClose()} wide>
      <div className="space-y-3">
        <p>1. Download the template and fill it in. 2. Upload and validate it. 3. Import.</p>
        <DownloadButton path={templatePath} fileName={fileName}>Download Import Template</DownloadButton>
        <label className="block"><span className="label">File (.xlsx or .csv, up to 2 MB)</span>
          <input type="file" accept=".xlsx,.csv" className="input" onChange={(e) => void choose(e.target.files?.[0])} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {result && (
          <div>
            <p className="font-semibold">Total {result.total} · Valid {result.valid} · Invalid {result.invalid}</p>
            {result.errors.length > 0 && (
              <ul className="error max-h-48 overflow-auto">{result.errors.map((e) => <li key={e.row}>Row {e.row}: {e.message}</li>)}</ul>
            )}
            {!result.invalid && <p className="muted">Every row is valid.</p>}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn" disabled={busy || !file} onClick={() => send(true)}>Validate File</button>
          <button className="btn btn-primary" disabled={busy || !result || result.invalid > 0} onClick={() => send(false)}>Import</button>
        </div>
      </div>
    </Modal>
  );
}

export function Employees() {
  const { api, page } = useHr();
  const can = useCan();
  const remove = useRemove();
  const router = useRouter();
  const meta = useMeta();
  const options = useOptions();
  const list = useGet<Row[]>(`${api}/employees`);
  const [adding, setAdding] = useState(useSearchParams().get("add") === "1");
  const [importing, setImporting] = useState(false);
  const [access, setAccess] = useState<Row | null>(null);
  const [filter, setFilter] = useState({ department: "", team: "", location: "", manager: "", job: "" });

  /** Adds the employee, then invites them when an email was given. */
  const add = async ({ onlineAccessEmail, ...employee }: Record<string, unknown>) => {
    const made = await call<{ id: string }>(`${api}/employees`, "POST", employee);
    if (!onlineAccessEmail) return;
    try {
      const sent = await call<{ emailSent: boolean }>(`${api}/invitations`, "POST", { email: onlineAccessEmail, employeeId: made.id, access: [{ dashboard: "EMPLOYEE" }] });
      if (!sent.emailSent) toast.warning("Employee added, but the invitation email could not be sent. Use Online Access to resend it.");
    } catch (e) {
      // The employee exists now, so the form must not be sent again.
      toast.error(`Employee added without online access: ${errorText(e)}`);
    }
  };
  const set = (key: keyof typeof filter) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));

  const rows = list.data?.filter((r) =>
    (!filter.department || r.departmentId === filter.department) && (!filter.team || r.teamId === filter.team)
    && (!filter.location || r.locationId === filter.location) && (!filter.job || r.designationId === filter.job)
    && (!filter.manager || r.isManager === (filter.manager === "yes")));

  const all: (Column<Row> & { key: string })[] = [
    { key: "id", head: "ID", cell: (r) => r.code },
    { key: "refNo", head: "Ref No.", cell: (r) => r.refNo ?? "—" },
    { key: "preferredName", head: "Preferred Name", sort: (r) => r.preferredName, cell: (r) => <PageLink className="link" href={`${page}/employees/${r.id}`}>{r.preferredName}</PageLink> },
    { key: "mobile", head: "Mobile", cell: (r) => r.mobile ?? "—" },
    { key: "email", head: "Email", cell: (r) => r.email ?? "—" },
    { key: "department", head: "Department", cell: (r) => r.department || "—" },
    { key: "team", head: "Team", cell: (r) => r.team || "—" },
    { key: "manager", head: "Manager", cell: (r) => r.managers || "—" },
    { key: "title", head: "Title", cell: (r) => r.title ?? "—" },
    { key: "firstName", head: "First Name", cell: (r) => r.firstName },
    { key: "lastName", head: "Last Name", cell: (r) => r.lastName ?? "—" },
    { key: "jobTitle", head: "Job Title", cell: (r) => r.jobTitle || "—" },
    { key: "joiningDate", head: "Joining Date", cell: (r) => r.joiningDate || "—" },
    ...(can("roles.manage") ? [{ key: "roles", head: "Roles", cell: (r: Row) => r.roles || "—" }] : []),
    { key: "status", head: "Status", sort: (r) => r.status, cell: (r) => (
      <span className="flex items-center gap-1">
        <Status value={r.status} />
        {r.online && <span className="badge badge-info">Online access</span>}
        {r.payrollMissing.length > 0 && <span className="badge" style={{ color: "var(--warn)" }} title={`Missing for payroll: ${r.payrollMissing.join(", ")}`}>Payroll incomplete</span>}
      </span>
    ) },
  ];
  // Order, names and hidden columns as set under Settings → Content Settings.
  const shown = arranged(meta.data?.content, "employees", all, (c) => c.key, (c, head) => ({ ...c, head }));
  const columns: Column<Row>[] = [
    ...shown,
    { head: "Action", cell: (r) => (
      <div className="flex gap-1">
        {can("profile.view") && <PageLink className="btn" aria-label={`View ${r.preferredName}`} href={`${page}/employees/${r.id}`}><Eye size={14} /></PageLink>}
        {(can("roles.manage") || can("employees.delete")) && (
          <RowMenu label={`Actions for ${r.preferredName}`} items={[
            ...(can("roles.manage") ? [{ label: "Online Access", icon: <KeyRound size={14} />, run: () => setAccess(r) }] : []),
            ...(can("employees.delete") ? [{
              label: "Delete", icon: <Trash2 size={14} />, danger: true,
              run: () => remove(`${api}/employees/${r.id}`, "employee", `Delete ${r.preferredName}? An employee with payroll or HR history is kept; record a termination instead.`),
            }] : []),
          ]} />
        )}
      </div>
    ) },
  ];

  return (
    <>
      <PageHeader title="Employees" hint="The same employee records payroll uses.">
        {can("employees.import") && <button className="btn" onClick={() => setImporting(true)}><Upload size={15} />Import</button>}
        {can("employees.add") && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={15} />Add Employee</button>}
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Filter label="Department" value={filter.department} onChange={set("department")} options={choices(options.data?.lists.department)} />
        <Filter label="Team" value={filter.team} onChange={set("team")} options={choices(options.data?.lists.team)} />
        <Filter label="Location" value={filter.location} onChange={set("location")} options={choices(options.data?.lists.work_location)} />
        <Filter label="Is Manager" value={filter.manager} onChange={set("manager")} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} />
        <Filter label="Job Title" value={filter.job} onChange={set("job")} options={distinct(list.data, (r) => r.designationId, (r) => r.jobTitle)} />
        <button className="btn" onClick={() => setFilter({ department: "", team: "", location: "", manager: "", job: "" })}>Reset</button>
      </div>
      <DataTable controls source={{ data: rows, error: list.error, isLoading: list.isLoading }} columns={columns} empty="No employees yet. Add the first one."
        search={(r) => `${r.code} ${r.refNo} ${r.preferredName} ${r.firstName} ${r.lastName} ${r.email} ${r.mobile}`} />
      {adding && can("employees.add") && meta.data && (
        <FormModal title="Add Employee" path={`${api}/employees`} submit="Add" save={add} onClose={() => { setAdding(false); router.replace(`${page}/employees`); }}
          fields={[
            ...fieldDefs(meta.data.fields.personal!.filter((f) => ["firstName", "middleName", "lastName", "groupId"].includes(f.name)), options.data),
            ...(can("roles.manage") ? [{ name: "onlineAccessEmail", label: "Email for online access (optional)", type: "email" as const, wide: true, hint: "Sends an invitation to set a password and sign in as this employee." }] : []),
          ]} />
      )}
      {access && <OnlineAccess employeeId={access.id} name={access.preferredName} onClose={() => setAccess(null)} />}
      {importing && <ValidatedImport title="Import employees" path={`${api}/employees/import`} templatePath={`${api}/employees/import/template`} fileName="employees-template.xlsx" onClose={() => setImporting(false)} />}
    </>
  );
}
