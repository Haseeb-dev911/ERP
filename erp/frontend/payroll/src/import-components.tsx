"use client";
import { useState } from "react";
import { Star } from "@/components/field";
import { ImportModal } from "@/components/files";
import { DownloadButton } from "@/components/ui";
import { useCompany, useList, type Component, type Master } from "./lib";

/** Choose components, download the template, upload it. `base` is the payroll's or the employees' path. */
export function ImportComponentsModal({ base, title, onClose }: { base: string; title: string; onClose: () => void }) {
  const components = useList<Component>("components");
  const departments = useList<Master>("departments");
  const designations = useList<Master>("designations");
  const [picked, setPicked] = useState<string[]>([]);
  const [departmentId, setDepartment] = useState("");
  const [designationId, setDesignation] = useState("");
  const query = new URLSearchParams({ componentIds: picked.join(","), ...(departmentId && { departmentId }), ...(designationId && { designationId }) });
  const filter = (label: string, value: string, set: (v: string) => void, rows?: Master[]) => (
    <label>
      <span className="label">{label}s</span>
      <select className="input" value={value} onChange={(e) => set(e.target.value)}>
        <option value="">All {label.toLowerCase()}s</option>
        {rows?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </select>
    </label>
  );
  return (
    <ImportModal title={title} path={`${base}/import`} onClose={onClose}>
      <fieldset className="space-y-3">
        <legend className="font-semibold">1. Download the template</legend>
        <div>
          <span className="label">Components<Star /></span>
          <div className="max-h-32 overflow-y-auto">
            {components.data?.filter((c) => c.kind !== "SYSTEM" && c.active).map((c) => (
              <label key={c.id} className="flex items-center gap-2 py-0.5">
                <input type="checkbox" checked={picked.includes(c.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, c.id] : picked.filter((x) => x !== c.id))} />
                {c.name}
              </label>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {filter("Department", departmentId, setDepartment, departments.data)}
          {filter("Designation", designationId, setDesignation, designations.data)}
        </div>
        <DownloadButton path={`${base}/template?${query}`} fileName="components-template.xlsx" disabled={!picked.length}>Download Template</DownloadButton>
      </fieldset>
      <p className="font-semibold">2. Upload the file</p>
      <p className="muted">Enter monthly amounts. A blank cell changes nothing; 0 removes the component.</p>
    </ImportModal>
  );
}
