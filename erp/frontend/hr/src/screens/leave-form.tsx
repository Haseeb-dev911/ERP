"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Modal } from "@/components/ui";
import { api as call } from "@/lib/api";
import { errorText, invalidateAfter, useGet } from "@/lib/query";
import { CheckList } from "../components";
import { choices, employeeChoices, title, useHr, useMeta, useOptions, type Choice } from "../lib";

interface Preview {
  units: number; available: string; exceeding: string; problems: string[]; warnings: string[];
  conflicts: { employee: string; from: string; to: string; status: string }[];
}
interface Toil { id: string; fromDate: string; remaining: string; expired: boolean; expiresOn: string | null }

const HALVES: Choice[] = [{ value: "FULL", label: "Full Day" }, { value: "FIRST", label: "First Half (Off)" }, { value: "SECOND", label: "Second Half (Off)" }];

/** Books leave for one employee, or the same leave for several (all or none). */
export function LeaveForm({ employeeId, onClose }: { employeeId?: string; onClose: () => void }) {
  const { api } = useHr();
  const client = useQueryClient();
  const meta = useMeta();
  const options = useOptions();
  const [bulk, setBulk] = useState(false);
  const [several, setSeveral] = useState<string[]>([]);
  const [value, setValue] = useState({ employeeId: employeeId ?? "", category: "", policyId: "", subType: "", toilId: "", fromDate: "", toDate: "", fromHalf: "FULL", toHalf: "FULL", notes: "" });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const toil = useGet<{ toil: Toil[] }>(`${api}/employees/${value.employeeId}/leave`, value.category === "TOIL" && !!value.employeeId);

  const set = (key: keyof typeof value, next: string) => {
    setValue((v) => ({ ...v, [key]: next, ...(key === "fromDate" && (!v.toDate || v.toDate < next) ? { toDate: next } : {}) }));
    setPreview(null);
    setError("");
  };
  const missing = () => {
    if (bulk ? !several.length : !value.employeeId) return "Select the employee.";
    if (!value.category) return "Select a leave type.";
    if (value.category === "OTHER" && !value.policyId) return "Select which leave this is.";
    if (value.category === "TOIL" && !value.toilId) return "Select a TOIL allowance.";
    if (!value.fromDate || !value.toDate) return "Enter the dates.";
    return "";
  };
  const body = () => {
    const { employeeId: one, ...rest } = value;
    return bulk ? { ...rest, employeeIds: several } : { ...rest, employeeId: one };
  };

  const run = async (save: boolean) => {
    const problem = missing();
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    try {
      if (!save) setPreview(await call<Preview>(`${api}/leaves/preview`, "POST", body()));
      else {
        await call(bulk ? `${api}/leaves/bulk` : `${api}/leaves`, "POST", body());
        toast.success("Leave request saved.");
        await invalidateAfter(client, `${api}/leaves`);
        onClose();
      }
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };

  const select = (key: keyof typeof value, label: string, list: Choice[], required = false, blank: string | null = "Select…") => (
    <label><span className="label">{label}{required && " *"}</span>
      <select className="input" value={value[key]} onChange={(e) => set(key, e.target.value)}>
        {blank !== null && <option value="">{blank}</option>}
        {list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
  const date = (key: "fromDate" | "toDate", label: string) => (
    <label><span className="label">{label} *</span><input className="input" type="date" value={value[key]} onChange={(e) => set(key, e.target.value)} /></label>
  );
  const subTypes = value.category === "SICK" ? options.data?.lists.sick_type : options.data?.lists.leave_type;

  return (
    <Modal title="Book Leave" onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        {!employeeId && (
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" checked={bulk} onChange={(e) => { setBulk(e.target.checked); setPreview(null); }} />Book the same leave for several employees
          </label>
        )}
        {!employeeId && (bulk
          ? <div className="sm:col-span-2"><CheckList label="Employees" options={employeeChoices(options.data, true)} value={several} onChange={setSeveral} /></div>
          : select("employeeId", "Employee", employeeChoices(options.data, true), true))}
        {select("category", "Leave Type", (meta.data?.leaveTypes ?? []).map((c) => ({ value: c, label: title(c) })), true)}
        {value.category === "OTHER" && select("policyId", "Leave Policy", choices(options.data?.leavePolicies.filter((p) => p.category === "OTHER")), true)}
        {value.category === "TOIL" && (bulk
          ? <p className="error sm:col-span-2">TOIL belongs to one employee, so it cannot be booked in bulk.</p>
          : select("toilId", "TOIL Allowance", (toil.data?.toil ?? []).filter((t) => Number(t.remaining) > 0 && !t.expired)
              .map((t) => ({ value: t.id, label: `${t.fromDate}: ${t.remaining} day(s) left${t.expiresOn ? `, expires ${t.expiresOn}` : ""}` })), true))}
        {value.category && value.category !== "TOIL" && !!subTypes?.length
          && select("subType", value.category === "SICK" ? "Sick Leave Type" : "Leave Sub-Type", choices(subTypes).map((c) => ({ value: c.label, label: c.label })))}
        {date("fromDate", "From Date")}
        {date("toDate", "To Date")}
        {select("fromHalf", value.fromDate && value.fromDate === value.toDate ? "Day" : "From Half", HALVES, false, null)}
        {value.fromDate !== value.toDate && select("toHalf", "To Half", HALVES, false, null)}
        <label className="sm:col-span-2"><span className="label">Notes</span><textarea className="input" rows={2} maxLength={500} value={value.notes} onChange={(e) => set("notes", e.target.value)} /></label>

        {preview && (
          <div className="sm:col-span-2 rounded-lg p-3" style={{ background: "var(--surface-2)" }}>
            <p className="font-semibold">Total leave days requested: {preview.units} · Available: {preview.available} · Days exceeding allowance: {preview.exceeding}</p>
            {preview.problems.map((p) => <p key={p} className="error">{p}</p>)}
            {preview.warnings.map((w) => <p key={w} style={{ color: "var(--warn)" }}>{w}</p>)}
            {preview.conflicts.length > 0 && (
              <>
                <p className="label mt-2">Team Conflicts</p>
                <table className="table">
                  <thead><tr><th>Employee</th><th>From</th><th>To</th></tr></thead>
                  <tbody>{preview.conflicts.map((c, i) => <tr key={i}><td>{c.employee}</td><td>{c.from}</td><td>{c.to}</td></tr>)}</tbody>
                </table>
              </>
            )}
          </div>
        )}
        {error && <p className="error sm:col-span-2" role="alert">{error}</p>}
        <p className="muted text-xs sm:col-span-2">A request counts against the balance while it is pending. Attach files from the leave list after saving.</p>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button className="btn" disabled={busy} onClick={onClose}>Close</button>
          {!bulk && <button className="btn" disabled={busy} onClick={() => run(false)}>Preview</button>}
          <button className="btn btn-primary" disabled={busy || (bulk && value.category === "TOIL")} onClick={() => run(true)}>{busy ? "Please wait…" : "Save"}</button>
        </div>
      </div>
    </Modal>
  );
}
