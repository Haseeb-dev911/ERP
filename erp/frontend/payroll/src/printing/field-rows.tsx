import { useRef } from "react";

export type Zone = "left" | "center" | "right";
export interface Row { key: string; show: boolean; zone?: Zone }

const LABELS: Record<string, string> = {
  logo: "Logo", businessName: "Business name", branch: "Branch", address: "Address", phone: "Phone", mobile: "Mobile", email: "Email", website: "Website",
  ntn: "NTN", stn: "STN", code: "Employee code", name: "Name", department: "Department", designation: "Designation", month: "Payroll month",
  year: "Year", period: "Pay period", periodFrom: "Period from", periodTo: "Period to", cnic: "CNIC", joiningDate: "Joining date", paymentMethod: "Payment method",
};
/** Reorder by dragging, or with the arrow buttons. */
export function FieldRows({ rows, zones, onChange }: { rows: Row[]; zones?: boolean; onChange: (rows: Row[]) => void }) {
  const dragged = useRef<number | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= rows.length) return;
    const next = [...rows];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  const set = (i: number, patch: Partial<Row>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <ul>
      {rows.map((r, i) => (
        <li key={r.key} draggable onDragStart={() => (dragged.current = i)} onDragOver={(e) => e.preventDefault()}
          onDrop={() => dragged.current !== null && move(dragged.current, i)} className="flex cursor-grab items-center gap-2 border-b py-1.5" style={{ borderColor: "var(--line)" }}>
          <label className="flex flex-1 items-center gap-2"><input type="checkbox" checked={r.show} onChange={(e) => set(i, { show: e.target.checked })} />{LABELS[r.key]}</label>
          {zones && (
            <select className="input !w-24" aria-label={`${LABELS[r.key]} position`} value={r.zone} onChange={(e) => set(i, { zone: e.target.value as Zone })}>
              <option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option>
            </select>
          )}
          <button type="button" className="btn" aria-label={`Move ${LABELS[r.key]} up`} onClick={() => move(i, i - 1)}>↑</button>
          <button type="button" className="btn" aria-label={`Move ${LABELS[r.key]} down`} onClick={() => move(i, i + 1)}>↓</button>
        </li>
      ))}
    </ul>
  );
}
