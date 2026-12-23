"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Modal } from "@/components/ui";
import { useAct } from "@/lib/query";
import { useList, type Component } from "./lib";

export interface Person { id: string; label: string }

/** Add, change or remove one component for many employees at once. */
export function BulkModal({ path, people, onClose }: { path: string; people: Person[]; onClose: () => void }) {
  const components = useList<Component>("components");
  const act = useAct();
  const [action, setAction] = useState("add");
  const [componentId, setComponentId] = useState("");
  const [unit, setUnit] = useState("1");
  const [rate, setRate] = useState("");
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  const chosen = people.filter((p) => !skipped.has(p.id));
  const toggle = (id: string) => setSkipped((s) => {
    const next = new Set(s);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const apply = async () => {
    if (!componentId) return toast.error("Select a component.");
    if (await act(path, "POST", { action, componentId, unit, rate, employeeIds: chosen.map((p) => p.id) }, "Components updated.")) onClose();
  };
  return (
    <Modal title="Bulk component change" onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">Action</span>
          <select className="input" value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="add">Add where missing</option><option value="update">Update where present</option><option value="delete">Remove</option>
          </select>
        </label>
        <label><span className="label">Component</span>
          <select className="input" value={componentId} onChange={(e) => setComponentId(e.target.value)}>
            <option value="">Select…</option>
            {components.data?.filter((c) => c.kind !== "SYSTEM" && c.active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        {action !== "delete" && (
          <>
            <label><span className="label">Unit</span><input className="input" inputMode="decimal" value={unit} onChange={(e) => setUnit(e.target.value)} /></label>
            <label><span className="label">Rate</span><input className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></label>
          </>
        )}
      </div>
      <p className="label mt-3">Employees ({chosen.length} of {people.length})</p>
      <div className="max-h-56 overflow-y-auto">
        {people.map((p) => (
          <label key={p.id} className="flex items-center gap-2 py-1"><input type="checkbox" checked={!skipped.has(p.id)} onChange={() => toggle(p.id)} />{p.label}</label>
        ))}
      </div>
      <div className="mt-4 flex justify-end"><button className="btn btn-primary" disabled={!chosen.length} onClick={apply}>Apply</button></div>
    </Modal>
  );
}
