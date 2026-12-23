"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useFieldArray, useForm, type FieldValues } from "react-hook-form";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ImportModal } from "@/components/files";
import { Field, type FieldDef } from "@/components/form";
import { BulkModal } from "../bulk";
import { Badge, DataTable, DownloadButton, Modal, PageHeader } from "@/components/ui";
import { api as call, ApiError } from "@/lib/api";
import { day, fullName, trim } from "@/lib/format";
import { useAct, useGet } from "@/lib/query";
import { accountOptions, options, useCan, useCompany, useList, type Account, type Component, type Employee, type Master } from "../lib";

export function Employees() {
  const { api, page } = useCompany();
  const can = useCan();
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
        {can("employees.import") && <button className="btn" onClick={() => setDialog("import")}>Import employees</button>}
        {can("employees.import") && <button className="btn" onClick={() => setDialog("components")}>Import components</button>}
        {can("employees.bulk") && <button className="btn" onClick={() => setDialog("bulk")}>Bulk change</button>}
        {can("employees.add") && <Link className="btn btn-primary" href={`${page}/employees/new`}>New employee</Link>}
      </PageHeader>
      <div className="mb-2 flex flex-wrap gap-2">
        {select("departmentId", "All departments", options(departments.data, (d) => d.id, (d) => d.name))}
        {select("designationId", "All designations", options(designations.data, (d) => d.id, (d) => d.name))}
        {select("status", "All statuses", [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }, { value: "TERMINATED", label: "Terminated" }])}
      </div>
      <DataTable source={{ ...rows, data }} empty="No employees found." search={(e) => `${e.code} ${fullName(e)} ${e.cnic ?? ""} ${e.mobile ?? ""}`} columns={[
        { head: "ID", cell: (e) => e.code },
        { head: "Name", cell: (e) => <Link className="link" href={`${page}/employees/${e.id}`}>{fullName(e)}</Link> },
        { head: "Department", cell: (e) => e.department.name },
        { head: "Designation", cell: (e) => e.designation.name },
        { head: "Joined", cell: (e) => day(e.joiningDate) },
        { head: "Status", cell: (e) => <Badge value={e.status} /> },
        { head: "", cell: (e) => can("employees.delete") && (
          <button className="link link-danger" onClick={() => confirm(`Delete ${fullName(e)}? Employees with payroll or loan history cannot be deleted.`) && act(`${api}/employees/${e.id}`, "DELETE", undefined, "Employee deleted.")}>Delete</button>
        ) },
      ]} />
      {dialog === "import" && (
        <ImportModal title="Import employees" path={`${api}/employees/import`} templatePath={`${api}/employees/import/template`} onClose={() => setDialog(null)}>
          <p className="muted">Give departments and designations by code or name, dates as dd/mm/yyyy and yes/no fields as Yes or No.</p>
        </ImportModal>
      )}
      {dialog === "components" && <ComponentImport onClose={() => setDialog(null)} />}
      {dialog === "bulk" && (
        <BulkModal path={`${api}/employees/components/bulk`} onClose={() => setDialog(null)}
          people={(data ?? []).map((e) => ({ id: e.id, label: `${e.code} · ${fullName(e)}` }))} />
      )}
    </>
  );
}

function ComponentImport({ onClose }: { onClose: () => void }) {
  const { api } = useCompany();
  const components = useList<Component>("components");
  const [picked, setPicked] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  if (ready) {
    return (
      <ImportModal title="Import components" path={`${api}/employees/components/import`} templatePath={`${api}/employees/components/template?componentIds=${picked.join(",")}`} onClose={onClose}>
        <p className="muted">Enter monthly amounts. A blank cell changes nothing; 0 removes the component.</p>
      </ImportModal>
    );
  }
  return (
    <Modal title="Choose components" onClose={onClose}>
      {components.data?.filter((c) => c.kind !== "SYSTEM" && c.active).map((c) => (
        <label key={c.id} className="flex items-center gap-2 py-1">
          <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))} />
          {c.name}
        </label>
      ))}
      <div className="mt-4 flex justify-end"><button className="btn btn-primary" disabled={!picked.length} onClick={() => setReady(true)}>Continue</button></div>
    </Modal>
  );
}

const TABS = ["Personal", "Employment", "Salary", "Tax & payment"] as const;
const CHECKS = ["incomeTax", "eobi", "socialSecurity", "providentFund", "taxMonthlyOnly"];
const DATES = ["dateOfBirth", "joiningDate", "payrollStartDate", "leavingDate", "openingTaxDate"];
const TEXT = ["externalCode", "title", "firstName", "lastName", "fatherName", "gender", "cnic", "mobile", "email", "address", "remarks",
  "departmentId", "designationId", "netSalaryAccountId", "status", "lateAllowed", "lateRate", "ntn", "eobiNumber", "ssNumber", "province",
  "openingTaxable", "openingTax", "paymentMethod", "bankName", "accountTitle", "accountNumber"];
const DEFAULTS: FieldValues = { status: "ACTIVE", lateAllowed: "0", lateRate: "0", openingTaxable: "0", openingTax: "0" };
const PROVINCES = ["AZAD JAMMU AND KASHMIR", "BALOCHISTAN", "CAPITAL TERRITORY", "GILGIT BALTISTAN", "KHYBER PAKHTUNKHWA", "PUNJAB", "SINDH"];
const same = (v: string) => ({ value: v, label: v });

function toForm(e: Employee | undefined, components: Component[]): FieldValues {
  const values: FieldValues = {};
  for (const k of TEXT) values[k] = String(e?.[k] ?? DEFAULTS[k] ?? "");
  for (const k of DATES) values[k] = String(e?.[k] ?? "").slice(0, 10);
  for (const k of CHECKS) values[k] = Boolean(e?.[k]);
  values.lateRate = trim(values.lateRate);
  const basic = components.find((c) => c.code === "E001");
  values.components = e
    ? e.components.map((c) => ({ componentId: c.componentId, unit: trim(c.unit), rate: trim(c.rate) }))
    : [{ componentId: basic?.id ?? "", unit: "1", rate: "" }];
  return values;
}

export function EmployeeEditor() {
  const { api } = useCompany();
  const { employeeId } = useParams<{ employeeId: string }>();
  const isNew = employeeId === "new";
  const employee = useGet<Employee>(`${api}/employees/${employeeId}`, !isNew);
  const departments = useList<Master>("departments");
  const designations = useList<Master>("designations");
  const accounts = useList<Account>("accounts");
  const components = useList<Component>("components");

  const error = employee.error ?? departments.error ?? designations.error ?? accounts.error ?? components.error;
  if (error) return <p className="error">{error.message}</p>;
  if ((!isNew && !employee.data) || !departments.data || !designations.data || !accounts.data || !components.data) return <p className="muted">Loading…</p>;
  return (
    <EmployeeForm key={employeeId} employee={employee.data} departments={departments.data} designations={designations.data}
      accounts={accounts.data} components={components.data} />
  );
}

function EmployeeForm({ employee, departments, designations, accounts, components }: {
  employee?: Employee; departments: Master[]; designations: Master[]; accounts: Account[]; components: Component[];
}) {
  const { api, page } = useCompany();
  const can = useCan();
  const router = useRouter();
  const client = useQueryClient();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Personal");
  const [problems, setProblems] = useState<string[]>([]);
  const { register, handleSubmit, setError, control, formState } = useForm<FieldValues>({ defaultValues: toForm(employee, components) });
  const rows = useFieldArray({ control, name: "components" });
  const active = (list: Master[]) => options(list.filter((m) => m.active || m.id === employee?.departmentId || m.id === employee?.designationId), (m) => m.id, (m) => m.name);
  const salary = components.filter((c) => c.kind !== "SYSTEM");

  const groups: Record<string, FieldDef[]> = {
    Personal: [
      { name: "title", label: "Title" }, { name: "firstName", label: "First name", required: true }, { name: "lastName", label: "Last name" },
      { name: "fatherName", label: "Father's name" }, { name: "gender", label: "Gender", type: "select", required: true, options: ["Male", "Female", "Other"].map(same) },
      { name: "dateOfBirth", label: "Date of birth", type: "date", required: true }, { name: "cnic", label: "CNIC" }, { name: "mobile", label: "Mobile" },
      { name: "email", label: "Email", type: "email" }, { name: "externalCode", label: "External code" },
      { name: "address", label: "Address", type: "textarea" }, { name: "remarks", label: "Remarks", type: "textarea" },
    ],
    Employment: [
      { name: "departmentId", label: "Department", type: "select", required: true, options: active(departments) },
      { name: "designationId", label: "Designation", type: "select", required: true, options: active(designations) },
      { name: "joiningDate", label: "Joining date", type: "date", required: true },
      { name: "payrollStartDate", label: "Payroll start date", type: "date", required: true },
      { name: "status", label: "Status", type: "select", required: true, options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive" }, { value: "TERMINATED", label: "Terminated" }] },
      { name: "leavingDate", label: "Leaving date", type: "date" },
      { name: "lateAllowed", label: "Late arrivals allowed per month", type: "decimal" },
      { name: "lateRate", label: "Deduction per extra late arrival", type: "decimal" },
    ],
    "Tax & payment": [
      { name: "netSalaryAccountId", label: "Net salary account", type: "select", required: true, options: accountOptions(accounts) },
      { name: "paymentMethod", label: "Payment method", type: "select", options: ["Bank transfer", "Cash", "Cheque"].map(same) },
      { name: "bankName", label: "Bank name" }, { name: "accountTitle", label: "Account title" }, { name: "accountNumber", label: "Account number / IBAN" },
      { name: "incomeTax", label: "Deduct income tax", type: "checkbox" },
      { name: "taxMonthlyOnly", label: "Tax on monthly pay only (no year-to-date catch-up)", type: "checkbox" },
      { name: "ntn", label: "NTN" },
      { name: "openingTaxDate", label: "Opening tax figures as of", type: "date" },
      { name: "openingTaxable", label: "Opening taxable income", type: "decimal" },
      { name: "openingTax", label: "Opening tax already paid", type: "decimal" },
      { name: "eobi", label: "EOBI member", type: "checkbox" }, { name: "eobiNumber", label: "EOBI number" },
      { name: "socialSecurity", label: "Social security member", type: "checkbox" }, { name: "ssNumber", label: "Social security number" },
      { name: "province", label: "Province", type: "select", options: PROVINCES.map(same) },
      { name: "providentFund", label: "Provident fund member", type: "checkbox" },
    ],
  };

  const onSubmit = handleSubmit(async (values) => {
    setProblems([]);
    try {
      await call(`${api}/employees${employee ? `/${employee.id}` : ""}`, employee ? "PUT" : "POST", values);
      toast.success("Employee saved.");
      await client.invalidateQueries();
      router.push(`${page}/employees`);
    } catch (e) {
      const errors = e instanceof ApiError ? e.errors : [];
      errors.forEach((x) => x.field && setError(x.field, { message: x.message }));
      setProblems(errors.length ? errors.map((x) => {
        const name = x.field?.split(".")[0];
        const label = Object.values(groups).flat().find((f) => f.name === name)?.label ?? "Salary";
        return `${label}: ${x.message}`;
      }) : [(e as Error).message]);
    }
  });

  return (
    <>
      <Link className="link" href={`${page}/employees`}>← Employees</Link>
      <PageHeader title={employee ? `${employee.code} · ${fullName(employee)}` : "New employee"} />
      <div className="mb-3 flex flex-wrap gap-2">
        {TABS.map((t) => <button type="button" key={t} className={`btn ${tab === t ? "btn-primary" : ""}`} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <form onSubmit={onSubmit} noValidate className="card max-w-3xl p-5">
        {Object.entries(groups).map(([name, fields]) => (
          <div key={name} className={tab === name ? "grid gap-3 sm:grid-cols-2" : "hidden"}>
            {fields.map((f) => <Field key={f.name} def={f} input={register(f.name)} error={formState.errors[f.name]?.message as string} />)}
          </div>
        ))}
        <div className={tab === "Salary" ? "space-y-2" : "hidden"}>
          <p className="muted">Monthly amounts. Each line is unit × rate; Basic Salary is required.</p>
          {rows.fields.map((row, i) => (
            <div key={row.id} className="flex flex-wrap items-end gap-2">
              <label className="min-w-48 flex-1">
                <span className="label">Component</span>
                <select className="input" {...register(`components.${i}.componentId`)}>
                  <option value="">Select…</option>
                  {salary.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.kind.toLowerCase()})</option>)}
                </select>
              </label>
              <label className="w-24"><span className="label">Unit</span><input className="input" inputMode="decimal" {...register(`components.${i}.unit`)} /></label>
              <label className="w-36"><span className="label">Rate</span><input className="input" inputMode="decimal" {...register(`components.${i}.rate`)} /></label>
              <button type="button" className="btn btn-danger" disabled={rows.fields.length === 1} onClick={() => rows.remove(i)}>Remove</button>
            </div>
          ))}
          <button type="button" className="btn" onClick={() => rows.append({ componentId: "", unit: "1", rate: "" })}>Add component</button>
        </div>
        {problems.length > 0 && <ul className="mt-4" role="alert">{problems.map((p) => <li key={p} className="error">{p}</li>)}</ul>}
        <div className="mt-5 flex justify-end gap-2">
          <Link className="btn" href={`${page}/employees`}>Cancel</Link>
          {can(employee ? "employees.edit" : "employees.add") && <button className="btn btn-primary" disabled={formState.isSubmitting}>{formState.isSubmitting ? "Saving…" : "Save employee"}</button>}
        </div>
      </form>
    </>
  );
}
