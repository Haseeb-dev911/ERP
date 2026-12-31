"use client";
import { ArrowDown, ArrowUp, Copy, Eye, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FormModal } from "@/components/form";
import { Modal, Pending } from "@/components/ui";
import { apiFile } from "@/lib/api";
import { errorText, useAct, useGet } from "@/lib/query";
import { openFile, Tabs, useRemove } from "../components";
import { useCan, useHr } from "../lib";

type Side = "top" | "right" | "bottom" | "left";
interface Choice { key: string; show: boolean }
interface Signer { show: boolean; name: string; label: string; signatureId: string | null }
interface Settings {
  title: string; pageSize: string; orientation: string; margins: Record<Side, number>; fontSize: number; textColor: string; headerColor: string; pageNumbers: boolean;
  headerFields: (Choice & { zone: string })[]; businessFooter: string; employeeFields: (Choice & { side: string })[];
  columns: Choice[]; summary: Choice[]; footerNote: string; signatures: Signer[];
}
interface Options {
  documents: { key: string; label: string; columns: Record<string, string>; summary: Record<string, string>; defaults: Settings }[];
  employeeFields: Record<string, string>; businessFields: Record<string, string>; signatures: { id: string; name: string }[];
}
interface Template { id: string; document: string; name: string; settings: Settings; isDefault: boolean; active: boolean }

const SECTIONS = ["Style", "Header & footer", "Employee header", "Table", "Summary & signatures"] as const;

/** A template keeps the fields it was saved with; ones added since are offered, switched off. */
const merged = <T extends Choice>(saved: T[], defaults: T[]) => [...saved, ...defaults.filter((d) => !saved.some((s) => s.key === d.key)).map((d) => ({ ...d, show: false }))];

function Designer({ options, template, onClose }: { options: Options; template: Template; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const manage = useCan()("settings.manage");
  const def = options.documents.find((d) => d.key === template.document)!;
  const [name, setName] = useState(template.name);
  const [isDefault, setDefault] = useState(template.isDefault);
  const [active, setActive] = useState(template.active);
  const [section, setSection] = useState<(typeof SECTIONS)[number]>("Style");
  const [s, setS] = useState<Settings>(() => ({
    ...template.settings,
    headerFields: merged(template.settings.headerFields, def.defaults.headerFields),
    employeeFields: merged(template.settings.employeeFields, def.defaults.employeeFields),
    columns: merged(template.settings.columns, def.defaults.columns),
    summary: merged(template.settings.summary, def.defaults.summary),
  }));
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setS((v) => ({ ...v, [key]: value }));
  const patch = <T,>(list: T[], index: number, next: Partial<T>) => list.map((x, i) => (i === index ? { ...x, ...next } : x));

  const text = (label: string, value: string | number, onChange: (v: string) => void, type = "text", extra: object = {}) => (
    <label className="block"><span className="label">{label}</span><input className="input" type={type} value={value} onChange={(e) => onChange(e.target.value)} {...extra} /></label>
  );
  const select = (label: string, value: string, values: [string, string][], onChange: (v: string) => void) => (
    <label className="block"><span className="label">{label}</span>
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>{values.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
  /** Tick boxes with up and down arrows, and one choice of where each goes. */
  const rows = <T extends Choice>(list: T[], labels: Record<string, string>, onChange: (next: T[]) => void, place?: { key: keyof T & string; values: string[] }) => (
    <ul className="space-y-1">
      {list.map((item, i) => {
        const label = labels[item.key] ?? item.key;
        const move = (by: number) => {
          const next = [...list];
          [next[i], next[i + by]] = [next[i + by]!, next[i]!];
          onChange(next);
        };
        return (
          <li key={item.key} className="flex items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2"><input type="checkbox" checked={item.show} onChange={(e) => onChange(patch(list, i, { show: e.target.checked } as Partial<T>))} />{label}</label>
            {place && (
              <select className="input !w-28" aria-label={`Position of ${label}`} value={String(item[place.key])} onChange={(e) => onChange(patch(list, i, { [place.key]: e.target.value } as Partial<T>))}>
                {place.values.map((v) => <option key={v} value={v}>{v.charAt(0).toUpperCase() + v.slice(1)}</option>)}
              </select>
            )}
            <button type="button" className="btn !px-2" disabled={!i} aria-label={`Move ${label} up`} onClick={() => move(-1)}><ArrowUp size={13} /></button>
            <button type="button" className="btn !px-2" disabled={i === list.length - 1} aria-label={`Move ${label} down`} onClick={() => move(1)}><ArrowDown size={13} /></button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <Modal title={`${def.label}: ${template.name}`} onClose={onClose} wide>
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          {text("Template name", name, setName, "text", { maxLength: 60 })}
          <label className="flex items-center gap-2 pb-2"><input type="checkbox" checked={isDefault} onChange={(e) => setDefault(e.target.checked)} />Default</label>
          <label className="flex items-center gap-2 pb-2"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Active</label>
        </div>
        <div className="flex flex-wrap gap-2">{SECTIONS.map((t) => <button type="button" key={t} className={`btn ${section === t ? "btn-primary" : ""}`} aria-pressed={section === t} onClick={() => setSection(t)}>{t}</button>)}</div>
        <div className="max-h-[50vh] overflow-auto">
          {section === "Style" && (
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="sm:col-span-2">{text("Document title", s.title, (v) => set("title", v), "text", { maxLength: 60 })}</div>
              {select("Page size", s.pageSize, [["A4", "A4"], ["A5", "A5"], ["LETTER", "Letter"], ["LEGAL", "Legal"]], (v) => set("pageSize", v))}
              {select("Orientation", s.orientation, [["portrait", "Portrait"], ["landscape", "Landscape"]], (v) => set("orientation", v))}
              {(["top", "right", "bottom", "left"] as const).map((side) => (
                <div key={side}>{text(`${side.charAt(0).toUpperCase() + side.slice(1)} margin (mm)`, s.margins[side], (v) => set("margins", { ...s.margins, [side]: Number(v) }), "number", { min: 5, max: 50 })}</div>
              ))}
              {text("Font size", s.fontSize, (v) => set("fontSize", Number(v)), "number", { min: 7, max: 16 })}
              {text("Text colour", s.textColor, (v) => set("textColor", v), "color")}
              {text("Table header colour", s.headerColor, (v) => set("headerColor", v), "color")}
              <label className="flex items-center gap-2 self-end pb-2"><input type="checkbox" checked={s.pageNumbers} onChange={(e) => set("pageNumbers", e.target.checked)} />Page numbers</label>
            </div>
          )}
          {section === "Header & footer" && (
            <div className="space-y-3">
              {rows(s.headerFields, options.businessFields, (next) => set("headerFields", next), { key: "zone", values: ["left", "center", "right"] })}
              <label className="block"><span className="label">Footer on every page</span><textarea className="input" rows={2} maxLength={500} value={s.businessFooter} onChange={(e) => set("businessFooter", e.target.value)} /></label>
            </div>
          )}
          {section === "Employee header" && rows(s.employeeFields, options.employeeFields, (next) => set("employeeFields", next), { key: "side", values: ["left", "right"] })}
          {section === "Table" && rows(s.columns, def.columns, (next) => set("columns", next))}
          {section === "Summary & signatures" && (
            <div className="space-y-3">
              {rows(s.summary, def.summary, (next) => set("summary", next))}
              <label className="block"><span className="label">Note under the summary</span><textarea className="input" rows={2} maxLength={500} value={s.footerNote} onChange={(e) => set("footerNote", e.target.value)} /></label>
              {s.signatures.map((signer, i) => (
                <fieldset key={i} className="flex flex-wrap items-end gap-2 border-t pt-2" style={{ borderColor: "var(--line)" }}>
                  <label className="flex items-center gap-2 pb-2"><input type="checkbox" checked={signer.show} onChange={(e) => set("signatures", patch(s.signatures, i, { show: e.target.checked }))} />Signature {i + 1}</label>
                  <div className="w-40">{text("Name", signer.name, (v) => set("signatures", patch(s.signatures, i, { name: v })), "text", { maxLength: 60 })}</div>
                  <div className="w-40">{text("Label", signer.label, (v) => set("signatures", patch(s.signatures, i, { label: v })), "text", { maxLength: 60 })}</div>
                  <div className="w-44">{select("E-signature image", signer.signatureId ?? "", [["", "None"], ...options.signatures.map((x): [string, string] => [x.id, x.name])], (v) => set("signatures", patch(s.signatures, i, { signatureId: v || null })))}</div>
                </fieldset>
              ))}
              {s.signatures.length < 5 && <button type="button" className="btn" onClick={() => set("signatures", [...s.signatures, { show: true, name: "", label: "", signatureId: null }])}><Plus size={14} />Add signature</button>}
              <p className="muted text-xs">Signature images are added under Payroll Printing by the company&apos;s owner.</p>
            </div>
          )}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {manage && <button type="button" className="btn" onClick={() => setS(def.defaults)}>Restore Settings</button>}
          <button type="button" className="btn" onClick={() => openFile(() => apiFile(`${api}/printing/preview`, "POST", { document: def.key, settings: s }))
            .catch((e) => toast.error(errorText(e)))}><Eye size={14} />Preview PDF</button>
          {manage && (
            <button type="button" className="btn btn-primary" onClick={async () =>
              (await act(`${api}/printing/templates/${template.id}`, "PUT", { name, isDefault, active, settings: s }, "Saved.")) && onClose()}>Save</button>
          )}
        </div>
      </div>
    </Modal>
  );
}

export function PrintTemplates() {
  const { api } = useHr();
  const act = useAct();
  const remove = useRemove();
  const manage = useCan()("settings.manage");
  const options = useGet<Options>(`${api}/printing/options`);
  const templates = useGet<Template[]>(`${api}/printing/templates`);
  const [kind, setKind] = useState("employee");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Template | null>(null);
  if (!options.data || !templates.data) return <Pending error={options.error ?? templates.error} />;
  const list = templates.data.filter((t) => t.document === kind);
  return (
    <div className="space-y-3">
      <p className="muted">Without a template of your own, a document prints with the built-in layout. The payslip is designed under Payroll Printing.</p>
      <Tabs tabs={options.data.documents.map((d) => [d.key, d.label] as [string, string])} value={kind} onChange={setKind} />
      {manage && <button className="btn btn-primary" onClick={() => setAdding(true)}><Plus size={14} />Add New</button>}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Template Name</th><th>Default</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {list.map((t) => (
              <tr key={t.id}>
                <td>{t.name}</td><td>{t.isDefault ? "Yes" : "No"}</td><td>{t.active ? "Active" : "Inactive"}</td>
                <td>
                  <div className="flex gap-1">
                    <button className="btn" aria-label={`Design ${t.name}`} onClick={() => setEditing(t)}><SlidersHorizontal size={14} /></button>
                    {manage && <button className="btn" aria-label={`Copy ${t.name}`} onClick={() => void act(`${api}/printing/templates/${t.id}/copy`, "POST")}><Copy size={14} /></button>}
                    {manage && <button className="btn btn-danger" aria-label={`Delete ${t.name}`} onClick={() => remove(`${api}/printing/templates/${t.id}`, "template")}><Trash2 size={14} /></button>}
                  </div>
                </td>
              </tr>
            ))}
            {!list.length && <tr><td colSpan={4} className="muted text-center">Using the built-in layout.</td></tr>}
          </tbody>
        </table>
      </div>
      {adding && (
        <FormModal title="Add print template" path={`${api}/printing/templates`} extra={() => ({ document: kind })} onClose={() => setAdding(false)}
          fields={[{ name: "name", label: "Template Name", required: true }, { name: "isDefault", label: "Set as default", type: "checkbox" }]} />
      )}
      {editing && <Designer options={options.data} template={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
