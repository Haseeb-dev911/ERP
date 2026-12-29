"use client";
import { useState } from "react";
import { useSend } from "@/components/form";
import { Modal } from "@/components/ui";
import { fullName } from "@/lib/format";
import { useGet } from "@/lib/query";
import type { Employee } from "../lib";

/** Nobody is ticked at first: who is paid this month is the user's choice. */
export function AddEmployeesDialog({ base, onClose }: { base: string; onClose: () => void }) {
  const q = useGet<Employee[]>(`${base}/eligible`, true, { fresh: true });
  const skipped = useGet<{ id: string; code: string; name: string; missing: string[] }[]>(`${base}/skipped`, true, { fresh: true });
  const send = useSend();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const rows = q.data ?? [];
  const chosen = rows.filter((e) => picked.has(e.id));
  const toggle = (ids: string[], on: boolean) => setPicked((old) => {
    const next = new Set(old);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  });
  const add = async () => {
    setBusy(true);
    setFailure("");
    try {
      await send(`${base}/employees`, "POST", { employeeIds: chosen.map((e) => e.id) }, "Employees added.");
      onClose();
    } catch (e) {
      setFailure((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Modal title="Add Employees" wide onClose={() => !busy && onClose()}>
      <p className="muted mb-3">Active employees eligible for this period who are not in the payroll yet.</p>
      {q.isLoading && <p className="muted">Loading…</p>}
      {q.error && <p className="error" role="alert">{q.error.message}</p>}
      {q.data && !rows.length && <p className="card muted p-6 text-center">Every eligible employee is already in this payroll.</p>}
      {rows.length > 0 && (
        <div className="max-h-80 overflow-auto">
          <table className="table">
            <thead>
              <tr>
                <th><input type="checkbox" aria-label="Select all" checked={chosen.length === rows.length} onChange={(e) => toggle(rows.map((r) => r.id), e.target.checked)} /></th>
                <th>Employee</th><th>Code</th><th>Department</th><th>Designation</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td><input type="checkbox" aria-label={`Select ${fullName(e)}`} checked={picked.has(e.id)} onChange={(x) => toggle([e.id], x.target.checked)} /></td>
                  <td>{fullName(e)}</td><td>{e.code}</td><td>{e.department?.name ?? "—"}</td><td>{e.designation?.name ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!!skipped.data?.length && (
        <div className="draft-notice mt-3">
          <span>{skipped.data.length} active employee(s) are left out until these are entered:</span>
          <ul className="max-h-32 w-full overflow-auto">
            {skipped.data.map((e) => <li key={e.id}>{e.name} ({e.code}): {e.missing.join(", ")}</li>)}
          </ul>
        </div>
      )}
      {failure && <p className="error mt-2" role="alert">{failure}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !chosen.length} onClick={add}>{busy ? "Adding…" : `Add (${chosen.length})`}</button>
      </div>
    </Modal>
  );
}
