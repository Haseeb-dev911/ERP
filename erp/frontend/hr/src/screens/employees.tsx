"use client";
import { Eye, Plus, Trash2, Upload } from "lucide-react";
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
import { distinct, Filter, Status, useRemove } from "../components";
import { choices, fieldDefs, useCan, useHr, useMeta, useOptions } from "../lib";

interface Row {
  id: string; code: string; refNo: string | null; preferredName: string; mobile: string | null; email: string | null; department: string;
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
  const [filter, setFilter] = useState({ department: "", team: "", location: "", manager: "", job: "" });
  const set = (key: keyof typeof filter) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));

  const rows = list.data?.filter((r) =>
    (!filter.department || r.departmentId === filter.department) && (!filter.team || r.teamId === filter.team)
    && (!filter.location || r.locationId === filter.location) && (!filter.job || r.designationId === filter.job)
    && (!filter.manager || r.isManager === (filter.manager === "yes")));

  const all: (Column<Row> & { key: string })[] = [
    { key: "id", head: "ID", cell: (r) => r.code },
    { key: "refNo", head: "Ref No.", cell: (r) => r.refNo ?? "—" },
    { key: "preferredName", head: "Preferred Name", cell: (r) => <PageLink className="link" href={`${page}/employees/${r.id}`}>{r.preferredName}</PageLink> },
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
    { key: "status", head: "Status", cell: (r) => (
      <span className="flex items-center gap-1">
        <Status value={r.status} />
        {r.payrollMissing.length > 0 && <span className="badge" style={{ color: "var(--warn)" }} title={`Missing for payroll: ${r.payrollMissing.join(", ")}`}>Payroll incomplete</span>}
      </span>
    ) },
  ];
  // Columns hidden under Settings → Content Settings.
  const hidden = new Set(meta.data?.content.employees);
  const columns: Column<Row>[] = [
    ...all.filter((c) => !hidden.has(c.key)),
    { head: "Action", cell: (r) => (
      <div className="flex gap-1">
        {can("profile.view") && <PageLink className="btn" aria-label={`View ${r.preferredName}`} href={`${page}/employees/${r.id}`}><Eye size={14} /></PageLink>}
        {can("employees.delete") && (
          <button className="btn btn-danger" aria-label={`Delete ${r.preferredName}`}
            onClick={() => remove(`${api}/employees/${r.id}`, "employee", `Delete ${r.preferredName}? An employee with payroll or HR history is kept; record a termination instead.`)}>
            <Trash2 size={14} />
          </button>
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
      <DataTable source={{ data: rows, error: list.error, isLoading: list.isLoading }} columns={columns} empty="No employees yet. Add the first one."
        search={(r) => `${r.code} ${r.refNo} ${r.preferredName} ${r.firstName} ${r.lastName} ${r.email} ${r.mobile}`} />
      {adding && can("employees.add") && meta.data && (
        <FormModal title="Add Employee" path={`${api}/employees`} submit="Add" onClose={() => { setAdding(false); router.replace(`${page}/employees`); }}
          fields={fieldDefs(meta.data.fields.personal!.filter((f) => ["firstName", "middleName", "lastName", "groupId"].includes(f.name)), options.data)} />
      )}
      {importing && <ValidatedImport title="Import employees" path={`${api}/employees/import`} templatePath={`${api}/employees/import/template`} fileName="employees-template.xlsx" onClose={() => setImporting(false)} />}
    </>
  );
}
