"use client";
import { memo, useCallback, useDeferredValue, useState } from "react";
import { useSend } from "@/components/form";
import { Modal } from "@/components/ui";
import { money, trim } from "@/lib/format";
import { useGet } from "@/lib/query";
import { plainNumber, problem } from "@/lib/validation";
import { useCompany, useList, type Component } from "./lib";

export interface Person { id: string; code: string; name: string; department: string; designation: string; note?: string }
export interface Figures { unit: string; rate: string }
/** Who has the component now, and at what figures, by employee id. */
export type Holders = Record<string, Figures>;

const ACTIONS = [["add", "Add Components"], ["update", "Update Components"], ["delete", "Delete Components"]] as const;
type Action = (typeof ACTIONS)[number][0];

// Exact preview of units x rate (4 decimals each) to 2 places; the server computes what is stored.
function amount(unit: string, rate: string) {
  const scaled = (v: string) => {
    const [whole, part = ""] = plainNumber(v).split(".");
    return BigInt(whole || "0") * 10000n + BigInt(part.padEnd(4, "0").slice(0, 4));
  };
  if (problem({ type: "decimal", required: true }, unit) || problem({ type: "decimal", required: true }, rate)) return "—";
  const cents = (scaled(unit) * scaled(rate) + 500000n) / 1000000n;
  return money(`${cents / 100n}.${String(cents % 100n).padStart(2, "0")}`);
}

/**
 * Add, change or remove one component for many employees. Shared by a payroll (its own copy of
 * each salary) and the Employees page (the permanent salaries).
 */
export function BulkModal({ path, people, holders: given, onClose }: {
  path: string; people: Person[];
  /** For a payroll. Without it the permanent salaries are looked up. */
  holders?: (component: Component) => Holders;
  onClose: () => void;
}) {
  const { api } = useCompany();
  const components = useList<Component>("components");
  const send = useSend();
  const [action, setAction] = useState<Action>("add");
  const [componentId, setComponentId] = useState("");
  const [shared, setShared] = useState<Figures>({ unit: "", rate: "" });
  const [edits, setEdits] = useState<Record<string, Partial<Figures>>>({});
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [designation, setDesignation] = useState("");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  const usable = components.data?.filter((c) => c.kind !== "SYSTEM" && c.active && !(action === "delete" && c.code === "E001")) ?? [];
  const component = usable.find((c) => c.id === componentId);
  const saved = useGet<(Figures & { employeeId: string })[]>(`${api}/employees/components/holders?componentId=${componentId}`, !!component && !given, { fresh: true });
  const holders: Holders | undefined = !component ? undefined
    : given ? given(component)
    : saved.data && Object.fromEntries(saved.data.map((h) => [h.employeeId, { unit: h.unit, rate: h.rate }]));

  const eligible = holders ? people.filter((p) => (action === "add" ? !holders[p.id] : !!holders[p.id])) : [];
  const wanted = search.trim().toLowerCase();
  const visible = eligible.filter((p) =>
    (!wanted || `${p.code} ${p.name}`.toLowerCase().includes(wanted)) && (!department || p.department === department) && (!designation || p.designation === designation));
  const chosen = eligible.filter((p) => picked.has(p.id));
  const allShown = visible.length > 0 && visible.every((p) => picked.has(p.id));

  // A row's own entry wins, then the figure for everyone, then what the employee has now.
  const figures = (id: string, everyone = shared): Figures => ({
    unit: edits[id]?.unit ?? (everyone.unit || trim(holders?.[id]?.unit) || "1"),
    rate: edits[id]?.rate ?? (everyone.rate || trim(holders?.[id]?.rate)),
  });
  // Hundreds of rows follow "For everyone"; they catch up after the box being typed in.
  const rowsShared = useDeferredValue(shared);

  const restart = () => {
    setEdits({});
    setPicked(new Set());
    setShared({ unit: "", rate: "" });
    setFailure("");
  };
  const toggle = useCallback((ids: string[], on: boolean) => setPicked((old) => {
    const next = new Set(old);
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
    return next;
  }), []);
  const edit = useCallback((id: string, key: keyof Figures, value: string) => setEdits((e) => ({ ...e, [id]: { ...e[id], [key]: value } })), []);

  const post = async () => {
    setFailure("");
    const values: Holders = {};
    if (action !== "delete") {
      for (const p of chosen) {
        const f = figures(p.id);
        const wrong = problem({ type: "decimal", required: true }, f.unit) ?? problem({ type: "decimal", required: true }, f.rate);
        if (wrong) return setFailure(`${p.code} ${p.name}: enter the unit and rate.`);
        values[p.id] = { unit: plainNumber(f.unit), rate: plainNumber(f.rate) };
      }
    }
    setBusy(true);
    try {
      await send(path, "POST", { action, componentId, employeeIds: chosen.map((p) => p.id), ...(action !== "delete" && { values }) }, "Components updated.");
      onClose();
    } catch (e) {
      setFailure((e as Error).message);
      setBusy(false);
    }
  };

  const filter = (label: string, value: string, set: (v: string) => void, names: string[]) => (
    <select className="input !w-44" aria-label={label} value={value} onChange={(e) => set(e.target.value)}>
      <option value="">All {label.toLowerCase()}s</option>
      {[...new Set(names)].sort().map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );

  return (
    <Modal title="Bulk Actions" wide onClose={() => !busy && onClose()}>
      <div className="mb-3 flex flex-wrap gap-2" role="tablist">
        {ACTIONS.map(([key, label]) => (
          <button key={key} role="tab" aria-selected={action === key} className={`btn ${action === key ? "btn-primary" : ""}`}
            onClick={() => { setAction(key); setComponentId(""); restart(); }}>{label}</button>
        ))}
      </div>
      <label className="block">
        <span className="label">Component</span>
        <select className="input" value={componentId} onChange={(e) => { setComponentId(e.target.value); restart(); }}>
          <option value="">Select…</option>
          {usable.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
        </select>
      </label>

      {!component ? <p className="muted mt-4 text-center">Pick a component to see the employees.</p>
        : !holders ? <p className="muted mt-4 text-center">{saved.error?.message ?? "Loading…"}</p>
        : !eligible.length ? (
          <p className="muted mt-4 text-center">
            {action === "add" ? "Every employee here already has this component." : action === "update" ? "No employee here has this component." : "There is nothing to delete: no employee here has this component."}
          </p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap gap-2">
              <input className="input !w-52" type="search" placeholder="Search code or name" aria-label="Search employees" value={search} onChange={(e) => setSearch(e.target.value)} />
              {filter("Department", department, setDepartment, eligible.map((p) => p.department))}
              {filter("Designation", designation, setDesignation, eligible.map((p) => p.designation))}
            </div>
            {action !== "delete" && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="muted">For everyone:</span>
                <FigureInput label="Units for everyone" placeholder="Units" value={shared.unit} onChange={(unit) => { setShared({ ...shared, unit }); setEdits({}); }} />
                <FigureInput label="Rate for everyone" placeholder="Rate" value={shared.rate} onChange={(rate) => { setShared({ ...shared, rate }); setEdits({}); }} />
              </div>
            )}
            <div className="mt-3 max-h-64 overflow-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th><label className="flex items-center gap-2"><input type="checkbox" checked={allShown} onChange={(e) => toggle(visible.map((p) => p.id), e.target.checked)} />Select all</label></th>
                    <th className="num">Units</th><th className="num">Rate</th><th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((p) => {
                    const f = action === "delete" ? { unit: trim(holders[p.id]!.unit), rate: trim(holders[p.id]!.rate) } : figures(p.id, rowsShared);
                    return <BulkRow key={p.id} person={p} unit={f.unit} rate={f.rate} checked={picked.has(p.id)} fixed={action === "delete"} onToggle={toggle} onEdit={edit} />;
                  })}
                </tbody>
              </table>
              {!visible.length && <p className="muted p-3 text-center">Nothing matches your search.</p>}
            </div>
          </>
        )}

      {failure && <p className="error mt-2" role="alert">{failure}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <span className="muted">{chosen.length} of {eligible.length} selected</span>
        <div className="flex gap-2">
          <button className="btn" disabled={busy} onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !chosen.length} onClick={post}>{busy ? "Posting…" : `Post (${chosen.length})`}</button>
        </div>
      </div>
    </Modal>
  );
}

const FigureInput = ({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string }) => (
  <input className="input !w-24 text-right" inputMode="decimal" aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
);

const BulkRow = memo(function BulkRow({ person: p, unit, rate, checked, fixed, onToggle, onEdit }: {
  person: Person; unit: string; rate: string; checked: boolean;
  /** Being removed, so the figures are only shown. */
  fixed: boolean;
  onToggle: (ids: string[], on: boolean) => void;
  onEdit: (id: string, key: keyof Figures, value: string) => void;
}) {
  return (
    <tr>
      <td>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={checked} onChange={(e) => onToggle([p.id], e.target.checked)} />
          <span>{p.code} · {p.name}{p.note && <span className="muted"> ({p.note})</span>}</span>
        </label>
      </td>
      {fixed ? (
        <><td className="num">{unit}</td><td className="num">{rate}</td></>
      ) : (
        <>
          <td className="num"><FigureInput label={`Units for ${p.name}`} value={unit} onChange={(v) => onEdit(p.id, "unit", v)} /></td>
          <td className="num"><FigureInput label={`Rate for ${p.name}`} value={rate} onChange={(v) => onEdit(p.id, "rate", v)} /></td>
        </>
      )}
      <td className="num">{amount(unit, rate)}</td>
    </tr>
  );
});
