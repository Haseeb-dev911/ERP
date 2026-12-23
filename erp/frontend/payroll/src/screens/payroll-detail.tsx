"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { ImportModal } from "@/components/files";
import { FormModal } from "@/components/form";
import { BulkModal } from "../bulk";
import { Badge, DataTable, DownloadButton, Modal, PageHeader } from "@/components/ui";
import { day, money, monthName, trim } from "@/lib/format";
import { useAct, useGet } from "@/lib/query";
import { options, useCan, useCompany, useList, type Component, type Employee, type Line, type Payslip, type Run } from "../lib";

type Detail = Run & { payslips: Payslip[] };
const GROUPS = [["EARNING", "Earnings"], ["DEDUCTION", "Deductions"], ["EMPLOYER", "Employer contributions"]] as const;

export function PayrollDetail() {
  const { api, page } = useCompany();
  const { runId } = useParams<{ runId: string }>();
  const base = `${api}/runs/${runId}`;
  const q = useGet<Detail>(base);
  const act = useAct();
  const can = useCan();
  const [dialog, setDialog] = useState<"bulk" | "import" | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [slipId, setSlipId] = useState<string | null>(null);
  const run = q.data;
  if (!run) return <p className="muted">{q.error?.message ?? "Loading…"}</p>;

  const open = run.status === "OPEN";
  const slip = run.payslips.find((p) => p.id === slipId);
  const stale = open && run.employees > 0 && !run.calculatedAt;
  const step = async (path: string, done: string, question?: string) => {
    if (question && !confirm(question)) return;
    setBusy(true);
    await act(base + path, "POST", undefined, done);
    setBusy(false);
  };

  return (
    <>
      <Link className="link no-print" href={`${page}/payrolls`}>← Payrolls</Link>
      <PageHeader title={`Payroll ${run.number} · ${monthName(run.month)}`} hint={run.description ?? undefined}>
        <span className="self-center"><Badge value={run.status} /></span>
        {can("calculation.export") && <DownloadButton path={`${base}/export`} fileName={`payroll-${run.number}.xlsx`}>Export Excel</DownloadButton>}
        {open ? (
          <>
            {can("calculation.bulk_update") && run.employees > 0 && (
              <>
                <button className="btn" onClick={() => setDialog("bulk")}>Bulk change</button>
                <button className="btn" onClick={() => setDialog("import")}>Import components</button>
              </>
            )}
            {can("calculation.edit") && (
              <>
                <button className="btn" onClick={() => setAdding(true)}>Add employees</button>
                <button className="btn" disabled={busy || !run.employees} onClick={() => step("/calculate", "Payroll calculated.")}>Calculate</button>
              </>
            )}
            {can("calculation.approve") && (
              <button className="btn btn-primary" disabled={busy || !run.calculatedAt || !run.employees}
                onClick={() => step("/approve", "Payroll approved.", "Approve this payroll? Loan and advance deductions will be recorded.")}>Approve</button>
            )}
          </>
        ) : (
          <>
            {can("calculation.print") && <DownloadButton path={`${base}/pdf`} fileName={`payslips-${run.number}.pdf`}>All payslips (PDF)</DownloadButton>}
            {can("calculation.export") && <DownloadButton path={`${base}/journal`} fileName={`journal-${run.number}.csv`}>Export journal (CSV)</DownloadButton>}
            {can("calculation.reopen") && (
              <button className="btn btn-danger" disabled={busy}
                onClick={() => step("/reopen", "Payroll reopened.", "Reopen this payroll? Loan and advance deductions will be reversed.")}>Reopen</button>
            )}
          </>
        )}
      </PageHeader>

      {stale && <p className="card mb-3 p-3">This payroll has changed. Calculate it before approving.</p>}
      {open && !stale && run.calculatedAt && <p className="muted mb-3">If you change rates, attendance, loans or advances, calculate again before approving.</p>}

      <div className="mb-4 grid gap-3 sm:grid-cols-4">
        {[["Earnings", run.earnings], ["Deductions", run.deductions], ["Employer cost", run.employerCost], ["Net pay", run.net]].map(([label, value]) => (
          <div key={label} className="card p-3"><p className="muted text-xs font-semibold">{label}</p><p className="text-lg font-semibold tabular-nums">{money(value)}</p></div>
        ))}
      </div>

      <DataTable source={{ data: run.payslips, error: null, isLoading: false }} empty="Add employees to this payroll." search={(p) => `${p.snapshot.code} ${p.snapshot.name} ${p.snapshot.department}`} columns={[
        { head: "Employee", cell: (p) => <button className="link" onClick={() => setSlipId(p.id)}>{p.snapshot.code} · {p.snapshot.name}</button> },
        { head: "Department", cell: (p) => p.snapshot.department },
        { head: "Earnings", num: true, cell: (p) => money(p.earnings) },
        { head: "Deductions", num: true, cell: (p) => money(p.deductions) },
        { head: "Net pay", num: true, cell: (p) => money(p.net) },
        { head: "Warnings", cell: (p) => p.snapshot.warnings?.map((w) => <p key={w} className="error">{w}</p>) },
        { head: "", cell: (p) => open && can("calculation.edit") && (
          <button className="link link-danger" onClick={() => confirm(`Remove ${p.snapshot.name} from this payroll?`) && act(`${base}/payslips/${p.id}`, "DELETE", undefined, "Employee removed.")}>Remove</button>
        ) },
      ]} />

      {adding && <AddEmployees base={base} onClose={() => setAdding(false)} />}
      {dialog === "bulk" && (
        <BulkModal path={`${base}/components/bulk`} onClose={() => setDialog(null)}
          people={run.payslips.map((p) => ({ id: p.employeeId, label: `${p.snapshot.code} · ${p.snapshot.name}` }))} />
      )}
      {dialog === "import" && (
        <ImportModal title="Import components into this payroll" path={`${base}/components/import`} onClose={() => setDialog(null)}>
          <p className="muted">Use the component template from Employees → Import components.</p>
        </ImportModal>
      )}
      {slip && <PayslipModal base={base} run={run} slip={slip} onClose={() => setSlipId(null)} />}
    </>
  );
}

function AddEmployees({ base, onClose }: { base: string; onClose: () => void }) {
  const q = useGet<Employee[]>(`${base}/eligible`);
  const act = useAct();
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const rows = q.data ?? [];
  const chosen = picked ?? new Set(rows.map((e) => e.id));
  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  return (
    <Modal title="Add employees" onClose={onClose}>
      {q.isLoading && <p className="muted">Loading…</p>}
      {q.data?.length === 0 && <p className="muted">No more eligible employees. Only active employees whose payroll has started are listed.</p>}
      <div className="max-h-80 overflow-y-auto">
        {rows.map((e) => (
          <label key={e.id} className="flex items-center gap-2 py-1">
            <input type="checkbox" checked={chosen.has(e.id)} onChange={() => toggle(e.id)} />
            {e.code} · {e.firstName} {e.lastName}
          </label>
        ))}
      </div>
      <div className="mt-4 flex justify-end">
        <button className="btn btn-primary" disabled={!chosen.size || !rows.length}
          onClick={async () => (await act(`${base}/employees`, "POST", { employeeIds: [...chosen] }, "Employees added.")) && onClose()}>
          Add {rows.length ? chosen.size : ""}
        </button>
      </div>
    </Modal>
  );
}

function PayslipModal({ base, run, slip, onClose }: { base: string; run: Detail; slip: Payslip; onClose: () => void }) {
  const open = run.status === "OPEN";
  const act = useAct();
  const can = useCan();
  const components = useList<Component>("components");
  const [form, setForm] = useState<{ line?: Line } | null>(null);
  const s = slip.snapshot;
  const amountFields = [{ name: "unit", label: "Unit", type: "decimal" as const, required: true }, { name: "rate", label: "Rate", type: "decimal" as const, required: true }];

  return (
    <>
      <Modal title={`Payslip · ${monthName(run.month)}`} wide onClose={onClose}>
        <div className="mb-3 grid grid-cols-2 gap-x-6 gap-y-1">
          <p><span className="muted">Employee </span>{s.code} · {s.name}</p>
          <p><span className="muted">CNIC </span>{s.cnic ?? "—"}</p>
          <p><span className="muted">Department </span>{s.department}</p>
          <p><span className="muted">Designation </span>{s.designation}</p>
          <p><span className="muted">Joined </span>{day(s.joiningDate)}</p>
          <p><span className="muted">Payment </span>{s.paymentMethod ?? "—"}</p>
        </div>
        {GROUPS.map(([kind, title]) => {
          const lines = slip.lines.filter((l) => l.kind === kind);
          if (!lines.length) return null;
          return (
            <table key={kind} className="table mb-3">
              <thead><tr><th>{title}</th><th className="num w-40">Unit × rate</th><th className="num w-36">Amount</th>{open && <th className="no-print w-36" />}</tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.id}>
                    <td>{l.name}</td>
                    <td className="num">{l.unit ? `${trim(l.unit)} × ${trim(l.rate)}` : ""}</td>
                    <td className="num">{money(l.amount)}</td>
                    {open && (
                      <td className="num no-print space-x-3">
                        {!l.code.startsWith("S") && <button className="link" onClick={() => setForm({ line: l })}>Edit</button>}
                        {l.code !== "E001" && kind !== "EMPLOYER" && (
                          <button className="link link-danger" onClick={() => confirm(`Remove ${l.name}?`) && act(`${base}/lines/${l.id}`, "DELETE")}>Remove</button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        })}
        <p className="flex justify-between text-base font-semibold"><span>Net pay</span><span>{money(slip.net)}</span></p>
        <div className="no-print mt-4 flex justify-end gap-2">
          {open && can("calculation.edit") && <button className="btn" onClick={() => setForm({})}>Add component</button>}
          <button className="btn" onClick={() => window.print()}>Print screen</button>
          {can("calculation.print") && <DownloadButton className="btn btn-primary" path={`${base}/payslips/${slip.id}/pdf`} fileName={`payslip-${s.code}.pdf`}>Download PDF</DownloadButton>}
        </div>
      </Modal>
      {form && !form.line && (
        <FormModal title="Add component" path={`${base}/payslips/${slip.id}/lines`} onClose={() => setForm(null)} defaults={{ unit: "1" }} fields={[
          { name: "componentId", label: "Component", type: "select", required: true, wide: true,
            options: options(components.data?.filter((c) => c.active && c.kind !== "SYSTEM" && !slip.lines.some((l) => l.code === c.code)), (c) => c.id, (c) => `${c.name} (${c.kind.toLowerCase()})`) },
          ...amountFields,
        ]} />
      )}
      {form?.line && (
        <FormModal title={`Edit ${form.line.name}`} path={`${base}/lines/${form.line.id}`} method="PATCH" onClose={() => setForm(null)}
          defaults={{ unit: trim(form.line.unit), rate: trim(form.line.rate) }} fields={amountFields} />
      )}
    </>
  );
}
