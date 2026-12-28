"use client";
import { PageLink } from "@/components/page-link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { Badge, DataTable, DownloadButton, PageHeader, Pending } from "@/components/ui";
import { money, monthName, trim } from "@/lib/format";
import { useAct, useGet } from "@/lib/query";
import { BulkModal, type Holders } from "../bulk";
import { ImportComponentsModal } from "../import-components";
import { useCompany, type Component, type Payslip, type Run } from "../lib";
import { AddEmployeesDialog } from "../payroll/add-employees";
import { deletePayroll } from "../payroll/delete-payroll";
import { PayslipModal } from "../payroll/payslip";
import { PayrollInfoCard, PayrollSummaryCards } from "../payroll/summary";

type Detail = Run & { canReopen: boolean; payslips: Payslip[] };

export function PayrollDetail() {
  const { api, page } = useCompany();
  const router = useRouter();
  const { runId } = useParams<{ runId: string }>();
  const base = `${api}/runs/${runId}`;
  const q = useGet<Detail>(base);
  const act = useAct();
  const [dialog, setDialog] = useState<"add" | "bulk" | "import" | null>(null);
  const [department, setDepartment] = useState("");
  const [busy, setBusy] = useState(false);
  const [slipId, setSlipId] = useState<string | null>(null);
  const run = q.data;
  if (!run) return <Pending error={q.error} />;

  const open = run.status === "OPEN";
  const month = monthName(run.month);
  const slip = run.payslips.find((p) => p.id === slipId);
  const departments = [...new Set(run.payslips.map((p) => p.snapshot.department))].sort();
  const shown = run.payslips.filter((p) => !department || p.snapshot.department === department);
  const step = async (path: string, method: string, done: string) => {
    setBusy(true);
    const ok = await act(base + path, method, undefined, done);
    setBusy(false);
    return ok;
  };
  const holders = (component: Component): Holders => Object.fromEntries(run.payslips.flatMap((p) => {
    const line = p.lines.find((l) => l.code === component.code && l.kind !== "EMPLOYER");
    return line ? [[p.employeeId, { unit: trim(line.unit), rate: trim(line.rate) }]] : [];
  }));

  return (
    <>
      <nav aria-label="Breadcrumb" className="no-print mb-2 flex flex-wrap items-center gap-2 text-sm">
        <PageLink className="btn" href={`${page}/payrolls`} aria-label="Back to payrolls">← Back</PageLink>
        <PageLink className="link" href={page}>Home</PageLink><span className="muted">›</span>
        <PageLink className="link" href={`${page}/payrolls`}>Payroll</PageLink><span className="muted">›</span>
        <span aria-current="page">{month}</span>
      </nav>
      <PageHeader title={month} hint={`Payroll ${run.number}`}>
        <span className="self-center"><Badge value={run.status} /></span>
        <DownloadButton path={`${base}/export`} fileName={`payroll-${run.number}.xlsx`}>Export Excel</DownloadButton>
        {open ? (
          <>
            {run.calculatedAt && (
              <button className="btn" disabled={busy} onClick={() => askConfirm({
                title: "Remove calculated deductions?",
                message: "Tax, statutory, loan, advance, leave and late deductions are removed. Entered amounts stay.",
                label: "Remove deductions",
                run: () => step("/calculation", "DELETE", "Calculated deductions removed."),
              })}>Remove Calculated Deductions</button>
            )}
            <button className={`btn ${run.calculatedAt ? "" : "btn-primary"}`} disabled={busy || !run.employees}
              onClick={() => step("/calculate", "POST", "Payroll calculated.")}>{busy ? "Working…" : "Calculate Payroll"}</button>
            {run.calculatedAt && (
              <button className="btn btn-primary" disabled={busy || !run.employees} onClick={() => askConfirm({
                title: "Approve payroll?", danger: false,
                message: `Approve the ${month} payroll? Loan and advance deductions will be recorded.`,
                label: "Approve Payroll",
                run: () => step("/approve", "POST", "Payroll approved."),
              })}>Approve Payroll</button>
            )}
            <button className="btn btn-danger" disabled={busy} onClick={() => askConfirm(deletePayroll(async () => {
              const ok = await act(base, "DELETE", undefined, "Payroll deleted.");
              if (ok) router.push(`${page}/payrolls`);
              return ok;
            }))}>Delete Payroll</button>
          </>
        ) : (
          <>
            <DownloadButton className="btn btn-primary" path={`${base}/pdf`} fileName={`payslips-${run.number}.pdf`}>All Payslips</DownloadButton>
            <DownloadButton path={`${base}/journal`} fileName={`journal-${run.number}.csv`}>Export Journal</DownloadButton>
            {run.canReopen && (
              <button className="btn btn-danger" disabled={busy} onClick={() => askConfirm({
                title: "Reopen payroll?",
                message: `Reopen the ${month} payroll? Loan and advance deductions will be reversed.`,
                label: "Reopen Payroll",
                run: () => step("/reopen", "POST", "Payroll reopened."),
              })}>Reopen Payroll</button>
            )}
          </>
        )}
      </PageHeader>

      <PayrollInfoCard run={run} />
      <PayrollSummaryCards run={run} />

      <h2 className="mb-2 font-semibold">Employees</h2>
      <DataTable source={{ data: shown, error: null, isLoading: false }}
        search={(p) => `${p.snapshot.code} ${p.snapshot.name}`}
        toolbar={(
          <>
            <select className="input !w-44" aria-label="Department" value={department} onChange={(e) => setDepartment(e.target.value)}>
              <option value="">All departments</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            {open && (
              <>
                <button className="btn" disabled={!run.employees} onClick={() => setDialog("bulk")}>Bulk Actions</button>
                <button className="btn" disabled={!run.employees} onClick={() => setDialog("import")}>Import Components</button>
                <button className="btn btn-primary" onClick={() => setDialog("add")}>Add Employees</button>
              </>
            )}
          </>
        )}
        empty={department ? "No employees in this department." : (
          <>
            <p>No employees in this payroll. Add eligible employees to start processing.</p>
            {open && <button className="btn btn-primary mt-3" onClick={() => setDialog("add")}>Add Employees</button>}
          </>
        )}
        columns={[
          { head: "Employee", cell: (p) => <button className="link" onClick={() => setSlipId(p.id)}>{p.snapshot.code} · {p.snapshot.name}</button> },
          { head: "Department", cell: (p) => p.snapshot.department },
          { head: "Designation", cell: (p) => p.snapshot.designation },
          { head: "Earnings", num: true, cell: (p) => money(p.earnings) },
          { head: "Deductions", num: true, cell: (p) => money(p.deductions) },
          { head: "Employer", num: true, cell: (p) => money(run.calculatedAt || !open ? p.employerCost : null) },
          { head: "Net pay", num: true, cell: (p) => money(p.net) },
          { head: "Warnings", cell: (p) => p.snapshot.warnings?.map((w, i) => <p key={`${p.id}-${i}`} className="error">{w}</p>) },
          { head: "", cell: (p) => open && (
            <button className="link link-danger" onClick={() => askConfirm({
              title: "Remove employee?",
              message: `Remove ${p.snapshot.name} from this payroll? Changes made to their payslip are lost.`,
              label: "Remove",
              run: () => act(`${base}/payslips/${p.id}`, "DELETE", undefined, "Employee removed."),
            })}>Remove</button>
          ) },
        ]} />

      {dialog === "add" && <AddEmployeesDialog base={base} onClose={() => setDialog(null)} />}
      {dialog === "bulk" && (
        <BulkModal path={`${base}/components/bulk`} holders={holders} onClose={() => setDialog(null)}
          people={run.payslips.map((p) => ({ id: p.employeeId, code: p.snapshot.code, name: p.snapshot.name, department: p.snapshot.department, designation: p.snapshot.designation }))} />
      )}
      {dialog === "import" && <ImportComponentsModal title="Import Components" base={`${base}/components`} onClose={() => setDialog(null)} />}
      {slip && <PayslipModal base={base} run={run} slip={slip} onClose={() => setSlipId(null)} />}
    </>
  );
}
