"use client";
import { PageLink } from "@/components/page-link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, RequiredNote } from "@/components/field";
import { Drafted, useSend } from "@/components/form";
import { PageHeader, Pending } from "@/components/ui";
import { apiFile } from "@/lib/api";
import { errorText, useGet } from "@/lib/query";
import type { FormDraft } from "@/lib/use-draft";
import { serverErrors, useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { useCompany, useList } from "../lib";
import { FieldRows, type Row } from "../printing/field-rows";

interface Signer { show: boolean; name: string; label: string; signatureId: string | null }
interface Settings {
  title: string; pageSize: string; orientation: string; margins: Record<"top" | "right" | "bottom" | "left", number | string>;
  fontSize: number | string; textColor: string; headerColor: string; pageNumbers: boolean; headerEveryPage: boolean;
  footerLastPage: boolean; footerEveryPage: boolean; headerFields: Row[]; businessFooter: string; documentFields: Row[];
  showNet: boolean; showEmployer: boolean; footerNote: string; signatures: Signer[];
}

const TABS = ["Style", "Header & footer", "Document header", "Summary"] as const;

export function Designer() {
  const { api } = useCompany();
  const { templateId } = useParams<{ templateId: string }>();
  const q = useGet<{ id: string; name: string; settings: Settings }>(`${api}/print-templates/${templateId}`, true, { fresh: true });
  const template = q.data;
  if (!template || !q.isFetchedAfterMount) return <Pending error={q.error} />;
  return (
    <Drafted<Settings> key={template.id} form={`${api}/print-templates/${template.id}`} initial={template.settings}>
      {(draft, saved) => <Editor id={template.id} name={template.name} saved={saved} draft={draft} />}
    </Drafted>
  );
}

function Editor({ id, name, saved, draft }: { id: string; name: string; saved: Settings; draft: FormDraft<Settings> }) {
  const { api, page } = useCompany();
  const send = useSend();
  const { errors, check: valid, show, clear } = useErrors();
  const signatures = useList<{ id: string; name: string; active: boolean }>("signatures");
  const [s, setS] = useState(draft.value);
  const { save: keep } = draft;
  useEffect(() => keep(s), [s, keep]);
  const [tab, setTab] = useState<(typeof TABS)[number]>("Style");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState<"preview" | "save" | null>(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const set = <K extends keyof Settings>(key: K, value: Settings[K]) => setS((v) => ({ ...v, [key]: value }));

  const refresh = async (settings: Settings) => {
    setBusy("preview");
    try {
      setPreview(URL.createObjectURL(await apiFile(`${api}/print-templates/preview`, "POST", settings)));
    } catch (e) {
      toast.error(errorText(e));
    }
    setBusy(null);
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { refresh(s); }, []);

  const save = async () => {
    const found = {
      title: problem({ required: true }, s.title),
      fontSize: problem({ type: "decimal", required: true, max: 16, check: (v) => (Number(v) < 7 ? "Use 7 to 16." : undefined) }, s.fontSize),
      ...Object.fromEntries(Object.entries(s.margins).map(([side, v]) =>
        [`margins.${side}`, problem({ type: "decimal", required: true, max: 50, check: (x) => (Number(x) < 5 ? "Use 5 to 50." : undefined) }, v)])),
    };
    // The invalid fields are on the Style tab.
    if (Object.values(found).some(Boolean)) setTab("Style");
    if (!valid(found)) return;
    setBusy("save");
    try {
      await send(`${api}/print-templates/${id}`, "PUT", { settings: s }, "Design saved.");
      draft.commit(s);
    } catch (e) {
      const fields = Object.fromEntries(Object.entries(serverErrors(e)).map(([k, v]) => [k.replace(/^settings\./, ""), v]));
      if (Object.keys(fields).length) show(fields);
      else toast.error(errorText(e));
    }
    setBusy(null);
  };

  const check = (key: "pageNumbers" | "headerEveryPage" | "footerLastPage" | "footerEveryPage" | "showNet" | "showEmployer", label: string) => (
    <label className="flex items-center gap-2"><input type="checkbox" checked={s[key]} onChange={(e) => set(key, e.target.checked)} />{label}</label>
  );
  const input = (label: string, value: string | number, onChange: (v: string) => void, type = "text", field = label, required = false) => (
    <Box id={field} label={label} required={required} error={errors[field]}>
      <input className="input" type={type} value={value} onChange={(e) => onChange(e.target.value)} {...controlProps(field, errors[field], required)} />
    </Box>
  );
  const choose = (label: string, key: "pageSize" | "orientation", values: string[]) => (
    <label><span className="label">{label}</span><select className="input" value={s[key]} onChange={(e) => set(key, e.target.value)}>{values.map((v) => <option key={v}>{v}</option>)}</select></label>
  );

  return (
    <>
      <PageLink className="link" href={`${page}/printing`}>← Payslip design</PageLink>
      <PageHeader title={name}>
        <button className="btn" onClick={() => { draft.discard(); setS(saved); clear(); }}>Undo changes</button>
        <button className="btn" disabled={!!busy} onClick={() => refresh(s)}>Refresh preview</button>
        <button className="btn btn-primary" disabled={!!busy} onClick={save}>{busy === "save" ? "Saving…" : "Save design"}</button>
      </PageHeader>
      <DraftNotice show={draft.restored} outdated={draft.outdated} className="mb-3" onDiscard={() => { draft.discard(); setS(saved); clear(); void refresh(saved); }} />
      <div className="grid gap-4 xl:grid-cols-2">
        <div>
          <div className="mb-3 flex flex-wrap gap-2">{TABS.map((t) => <button key={t} className={`btn ${tab === t ? "btn-primary" : ""}`} onClick={() => setTab(t)}>{t}</button>)}</div>
          <div className="card space-y-3 p-4">
            {tab === "Style" && (
              <div className="grid gap-3 sm:grid-cols-2">
                {input("Title", s.title, (v) => set("title", v), "text", "title", true)}
                {input("Base font size", s.fontSize, (v) => set("fontSize", v), "number", "fontSize", true)}
                {choose("Page size", "pageSize", ["A4", "A5", "LETTER", "LEGAL"])}
                {choose("Orientation", "orientation", ["portrait", "landscape"])}
                {(["top", "bottom", "left", "right"] as const).map((side) => <div key={side}>{input(`${side} margin (mm)`, s.margins[side], (v) => set("margins", { ...s.margins, [side]: v }), "number", `margins.${side}`, true)}</div>)}
                {input("Text colour", s.textColor, (v) => set("textColor", v), "color")}
                {input("Table header colour", s.headerColor, (v) => set("headerColor", v), "color")}
                {check("pageNumbers", "Page numbers")}
                {check("headerEveryPage", "Header on every page")}
                {check("footerLastPage", "Footer on last page")}
                {check("footerEveryPage", "Footer on every page")}
                <RequiredNote className="sm:col-span-2" />
              </div>
            )}
            {tab === "Header & footer" && (
              <>
                <FieldRows rows={s.headerFields} zones onChange={(r) => set("headerFields", r)} />
                <label className="block"><span className="label">Business footer</span><textarea className="input" maxLength={500} rows={2} value={s.businessFooter} onChange={(e) => set("businessFooter", e.target.value)} /></label>
              </>
            )}
            {tab === "Document header" && <FieldRows rows={s.documentFields} onChange={(r) => set("documentFields", r)} />}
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
