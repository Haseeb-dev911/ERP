"use client";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { FormModal } from "@/components/form";
import { DownloadButton, Modal } from "@/components/ui";
import { day, money, monthName, trim } from "@/lib/format";
import { useAct } from "@/lib/query";
import { options, useList, type Component, type Line, type Payslip, type Run } from "../lib";

const GROUPS = [["EARNING", "Earnings"], ["DEDUCTION", "Deductions"], ["EMPLOYER", "Employer contributions"]] as const;

export function PayslipModal({ base, run, slip, onClose }: { base: string; run: Run; slip: Payslip; onClose: () => void }) {
  const open = run.status === "OPEN";
  const act = useAct();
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
                          <button className="link link-danger" onClick={() => askConfirm({ title: "Remove component?", message: `Remove ${l.name} from this payslip?`, label: "Remove", run: () => act(`${base}/lines/${l.id}`, "DELETE", undefined, "Removed.") })}>Remove</button>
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
          {open && <button className="btn" onClick={() => setForm({})}>Add component</button>}
          <button className="btn" onClick={() => window.print()}>Print screen</button>
          {<DownloadButton className="btn btn-primary" path={`${base}/payslips/${slip.id}/pdf`} fileName={`payslip-${s.code}.pdf`}>Download PDF</DownloadButton>}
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
