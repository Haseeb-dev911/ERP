"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/ui";
import { apiFile } from "@/lib/api";
import { errorText, useAct, useGet } from "@/lib/query";
import { useCan, useCompany, useList } from "../lib";

type Zone = "left" | "center" | "right";
interface Row { key: string; show: boolean; zone?: Zone }
interface Signer { show: boolean; name: string; label: string; signatureId: string | null }
interface Settings {
  title: string; pageSize: string; orientation: string; margins: Record<"top" | "right" | "bottom" | "left", number | string>;
  fontSize: number | string; textColor: string; headerColor: string; pageNumbers: boolean; headerEveryPage: boolean;
  footerLastPage: boolean; footerEveryPage: boolean; headerFields: Row[]; businessFooter: string; documentFields: Row[];
  showNet: boolean; showEmployer: boolean; footerNote: string; signatures: Signer[];
}

const LABELS: Record<string, string> = {
  logo: "Logo", businessName: "Business name", branch: "Branch", address: "Address", phone: "Phone", mobile: "Mobile", email: "Email", website: "Website",
  ntn: "NTN", stn: "STN", code: "Employee code", name: "Name", department: "Department", designation: "Designation", month: "Payroll month",
  year: "Year", period: "Pay period", periodFrom: "Period from", periodTo: "Period to", cnic: "CNIC", joiningDate: "Joining date", paymentMethod: "Payment method",
};
const TABS = ["Style", "Header & footer", "Document header", "Summary"] as const;

export function Designer() {
  const { api } = useCompany();
  const { templateId } = useParams<{ templateId: string }>();
  const q = useGet<{ id: string; name: string; settings: Settings }>(`${api}/print-templates/${templateId}`);
  if (!q.data) return <p className="muted">{q.error?.message ?? "Loading…"}</p>;
  return <Editor key={q.data.id} id={q.data.id} name={q.data.name} saved={q.data.settings} />;
}

/** Reorder by dragging, or with the arrow buttons. */
function Rows({ rows, zones, onChange }: { rows: Row[]; zones?: boolean; onChange: (rows: Row[]) => void }) {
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

function Editor({ id, name, saved }: { id: string; name: string; saved: Settings }) {
  const { api, page } = useCompany();
  const can = useCan();
  const act = useAct();
  const signatures = useList<{ id: string; name: string; active: boolean }>("signatures");
  const [s, setS] = useState(saved);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Style");
  const [preview, setPreview] = useState("");
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setS((v) => ({ ...v, [key]: value }));

  const refresh = async (settings: Settings) => {
    try {
      const url = URL.createObjectURL(await apiFile(`${api}/print-templates/preview`, "POST", settings));
      setPreview((old) => { if (old) URL.revokeObjectURL(old); return url; });
    } catch (e) {
      toast.error(errorText(e));
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { refresh(saved); }, []);

  const check = (key: "pageNumbers" | "headerEveryPage" | "footerLastPage" | "footerEveryPage" | "showNet" | "showEmployer", label: string) => (
    <label className="flex items-center gap-2"><input type="checkbox" checked={s[key]} onChange={(e) => set(key, e.target.checked)} />{label}</label>
  );
  const input = (label: string, value: string | number, onChange: (v: string) => void, type = "text") => (
    <label><span className="label">{label}</span><input className="input" type={type} value={value} onChange={(e) => onChange(e.target.value)} /></label>
  );
  const choose = (label: string, key: "pageSize" | "orientation", values: string[]) => (
    <label><span className="label">{label}</span><select className="input" value={s[key]} onChange={(e) => set(key, e.target.value)}>{values.map((v) => <option key={v}>{v}</option>)}</select></label>
  );

  return (
    <>
      <Link className="link" href={`${page}/printing`}>← Payslip design</Link>
      <PageHeader title={name}>
        <button className="btn" onClick={() => setS(saved)}>Undo changes</button>
        {can("printing.preview") && <button className="btn" onClick={() => refresh(s)}>Refresh preview</button>}
        {can("printing.design") && <button className="btn btn-primary" onClick={() => act(`${api}/print-templates/${id}`, "PUT", { settings: s }, "Design saved.")}>Save design</button>}
      </PageHeader>
      <div className="grid gap-4 xl:grid-cols-2">
        <div>
          <div className="mb-3 flex flex-wrap gap-2">{TABS.map((t) => <button key={t} className={`btn ${tab === t ? "btn-primary" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>
          <div className="card space-y-3 p-4">
            {tab === "Style" && (
              <div className="grid gap-3 sm:grid-cols-2">
                {input("Title", s.title, (v) => set("title", v))}
                {input("Base font size", s.fontSize, (v) => set("fontSize", v), "number")}
                {choose("Page size", "pageSize", ["A4", "A5", "LETTER", "LEGAL"])}
                {choose("Orientation", "orientation", ["portrait", "landscape"])}
                {(["top", "bottom", "left", "right"] as const).map((side) => <div key={side}>{input(`${side} margin (mm)`, s.margins[side], (v) => set("margins", { ...s.margins, [side]: v }), "number")}</div>)}
                {input("Text colour", s.textColor, (v) => set("textColor", v), "color")}
                {input("Table header colour", s.headerColor, (v) => set("headerColor", v), "color")}
                {check("pageNumbers", "Page numbers")}
                {check("headerEveryPage", "Header on every page")}
                {check("footerLastPage", "Footer on last page")}
                {check("footerEveryPage", "Footer on every page")}
              </div>
            )}
            {tab === "Header & footer" && (
              <>
                <Rows rows={s.headerFields} zones onChange={(r) => set("headerFields", r)} />
                <label className="block"><span className="label">Business footer</span><textarea className="input" maxLength={500} rows={2} value={s.businessFooter} onChange={(e) => set("businessFooter", e.target.value)} /></label>
              </>
            )}
            {tab === "Document header" && <Rows rows={s.documentFields} onChange={(r) => set("documentFields", r)} />}
            {tab === "Summary" && (
              <>
                {check("showNet", "Show net salary")}
                {check("showEmployer", "Show employer contributions")}
                <label className="block"><span className="label">Footer note</span><textarea className="input" maxLength={500} rows={2} value={s.footerNote} onChange={(e) => set("footerNote", e.target.value)} /></label>
                {s.signatures.map((signer, i) => {
                  const update = (patch: Partial<Signer>) => set("signatures", s.signatures.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                  return (
                    <fieldset key={i} className="flex flex-wrap items-end gap-2 border-t pt-2" style={{ borderColor: "var(--line)" }}>
                      <label className="flex items-center gap-2 pb-2"><input type="checkbox" checked={signer.show} onChange={(e) => update({ show: e.target.checked })} />Slot {i + 1}</label>
                      <div className="w-32">{input("Name", signer.name, (v) => update({ name: v }))}</div>
                      <div className="w-32">{input("Label", signer.label, (v) => update({ label: v }))}</div>
                      <label className="w-40"><span className="label">E-signature</span>
                        <select className="input" value={signer.signatureId ?? ""} onChange={(e) => update({ signatureId: e.target.value || null })}>
                          <option value="">None</option>
                          {signatures.data?.filter((x) => x.active).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      </label>
                    </fieldset>
                  );
                })}
              </>
            )}
          </div>
        </div>
        <div className="card min-h-[640px] overflow-hidden">
          {preview ? <iframe title="Payslip preview" src={preview} className="h-full min-h-[640px] w-full" /> : <p className="muted p-6">Preview loading…</p>}
        </div>
      </div>
    </>
  );
}
