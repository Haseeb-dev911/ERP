"use client";
import clsx from "clsx";
import { Download, MoreVertical, Paperclip, Trash2 } from "lucide-react";
import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { askConfirm } from "@/components/confirm";
import { readDataUrl } from "@/components/files";
import { DownloadButton, Modal, Pending } from "@/components/ui";
import { api, apiFile } from "@/lib/api";
import { errorText, invalidateAfter, useAct, useGet } from "@/lib/query";
import { title, useHr, type Choice } from "./lib";

export const Status = ({ value }: { value: string }) => (
  <span className={clsx("badge", ["ACTIVE", "APPROVED", "PAID", "Present", "Active"].includes(value) && "badge-good", ["PENDING", "SUBMITTED", "OPEN", "Clocked In"].includes(value) && "badge-info")}
    style={["REJECTED", "Missing clock-out"].includes(value) || value.startsWith("Late") ? { color: "var(--danger)" } : undefined}>
    {value === value.toUpperCase() ? title(value) : value}
  </span>
);

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: [T, string][]; value: T; onChange: (tab: T) => void }) {
  return (
    <div className="no-print mb-4 flex flex-wrap gap-1" role="tablist">
      {tabs.map(([key, label]) => (
        <button key={key} role="tab" aria-selected={value === key} className={clsx("btn", value === key && "btn-primary")} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  );
}

/** A labelled select that filters what is already on screen. Empty means all. */
export function Filter({ label, value, onChange, options, all = "All", width = "!w-44" }: { label: string; value: string; onChange: (v: string) => void; options: Choice[]; all?: string | null; width?: string }) {
  return (
    <label>
      <span className="label">{label}</span>
      <select className={clsx("input", width)} value={value} onChange={(e) => onChange(e.target.value)}>
        {all !== null && <option value="">{all}</option>}
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
}

/** The distinct values a column of rows holds, as filter choices. */
export const distinct = <T,>(rows: T[] | undefined, value: (r: T) => string | null | undefined, label: (r: T) => string = (r) => String(value(r))): Choice[] => {
  const seen = new Map<string, string>();
  for (const row of rows ?? []) {
    const key = value(row);
    if (key && !seen.has(key)) seen.set(key, label(row));
  }
  return [...seen].map(([v, l]) => ({ value: v, label: l })).sort((a, b) => a.label.localeCompare(b.label));
};

/** A searchable list of tick boxes. */
export function CheckList({ label, options, value, onChange, error }: { label: string; options: Choice[]; value: string[]; onChange: (v: string[]) => void; error?: string }) {
  const [term, setTerm] = useState("");
  const shown = options.filter((o) => o.label.toLowerCase().includes(term.trim().toLowerCase()));
  const chosen = new Set(value);
  const all = shown.length > 0 && shown.every((o) => chosen.has(o.value));
  return (
    <fieldset>
      <legend className="label">{label} ({value.length} selected)</legend>
      <input className="input mb-1" type="search" placeholder="Search" aria-label={`Search ${label}`} value={term} onChange={(e) => setTerm(e.target.value)} />
      <div className="max-h-44 overflow-y-auto rounded-lg border p-2" style={{ borderColor: error ? "var(--danger)" : "var(--line)" }}>
        {shown.length > 1 && (
          <label className="flex items-center gap-2 py-1 font-semibold">
            <input type="checkbox" checked={all}
              onChange={() => onChange(all ? value.filter((v) => !shown.some((o) => o.value === v)) : [...new Set([...value, ...shown.map((o) => o.value)])])} />
            Select all
          </label>
        )}
        {shown.map((o) => (
          <label key={o.value} className="flex items-center gap-2 py-1">
            <input type="checkbox" checked={chosen.has(o.value)} onChange={() => onChange(chosen.has(o.value) ? value.filter((v) => v !== o.value) : [...value, o.value])} />
            {o.label}
          </label>
        ))}
        {!shown.length && <p className="muted">Nothing to choose from.</p>}
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </fieldset>
  );
}

/** A three-dot menu. It opens in the browser's top layer, so a scrolling table cannot clip it. */
export function RowMenu({ label, items, children, className = "btn !px-2", style }: {
  label: string; items: { label: string; icon: ReactNode; danger?: boolean; run: () => void }[];
  /** What the button shows instead of the three dots. */
  children?: ReactNode; className?: string; style?: CSSProperties;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  return (
    <>
      <button type="button" className={className} style={style} aria-label={label} aria-haspopup="menu" popoverTarget={id}
        onClick={(e) => {
          const at = e.currentTarget.getBoundingClientRect();
          // Upwards when there is no room below.
          const below = window.innerHeight - at.bottom > 40 * items.length + 24;
          Object.assign(menu.current!.style, {
            top: below ? `${at.bottom + 4}px` : "auto", bottom: below ? "auto" : `${window.innerHeight - at.top + 4}px`,
            right: `${window.innerWidth - at.right}px`,
          });
        }}>
        {children ?? <MoreVertical size={14} />}
      </button>
      <div id={id} ref={menu} popover="auto" role="menu" className="card min-w-44 p-1" style={{ position: "fixed", inset: "auto", margin: 0 }}>
        {items.map((item) => (
          <button key={item.label} type="button" role="menuitem" className={clsx("btn w-full !justify-start !border-0", item.danger && "btn-danger")}
            onClick={() => { menu.current!.hidePopover(); item.run(); }}>{item.icon}{item.label}</button>
        ))}
      </div>
    </>
  );
}

/**
 * Opens a file the server makes in a new tab, ready to print. The tab is opened at once, while the
 * click still allows it, and filled when the file arrives.
 */
export async function openFile(load: () => Promise<Blob>) {
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  try {
    const url = URL.createObjectURL(await load());
    if (tab) tab.location.href = url;
    else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/** A printed document of one record, from the server's template. */
export const printDocument = (api: string, document: "employee" | "leave" | "equipment" | "overtime" | "toil" | "claim", query: Record<string, string>) =>
  void openFile(() => apiFile(`${api}/print/${document}?${new URLSearchParams(query)}`)).catch((err) => toast.error(errorText(err)));

/** A delete that asks first. */
export function useRemove() {
  const act = useAct();
  return (path: string, what: string, message = "This cannot be undone.") =>
    askConfirm({ title: `Delete ${what}`, message, label: "Delete", run: () => act(path, "DELETE", undefined, "Deleted.") });
}

interface FileRow { id: string; name: string; size: number }
const MAX_BYTES = 2 * 1024 * 1024;

/** The files attached to one record: list, add, download and remove. */
export function Attachments({ ownerType, ownerId, canEdit, onClose }: { ownerType: "record" | "expense" | "leave" | "document"; ownerId: string; canEdit: boolean; onClose: () => void }) {
  const { api: root } = useHr();
  const client = useQueryClient();
  const files = useGet<FileRow[]>(`${root}/files?ownerType=${ownerType}&ownerId=${ownerId}`);
  const remove = useRemove();
  const [busy, setBusy] = useState(false);
  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > MAX_BYTES) return toast.error("The file must be at most 2 MB.");
    setBusy(true);
    try {
      const data = (await readDataUrl(file)).split(",")[1] ?? "";
      await api(`${root}/files`, "POST", { ownerType, ownerId, name: file.name, data });
      toast.success("File attached.");
      await invalidateAfter(client, `${root}/files`);
    } catch (e) {
      toast.error(errorText(e));
    }
    setBusy(false);
  };
  return (
    <Modal title="Attachments" onClose={onClose}>
      {!files.data ? <Pending error={files.error} /> : (
        <div className="space-y-2">
          {!files.data.length && <p className="muted">No files yet.</p>}
          {files.data.map((f) => (
            <div key={f.id} className="flex items-center gap-2">
              <Paperclip size={14} />
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="muted text-xs">{Math.max(1, Math.round(f.size / 1024))} KB</span>
              <DownloadButton path={`${root}/files/${f.id}`} fileName={f.name}><Download size={14} /></DownloadButton>
              {canEdit && <button className="btn btn-danger" aria-label={`Remove ${f.name}`} onClick={() => remove(`${root}/files/${f.id}`, "file")}><Trash2 size={14} /></button>}
            </div>
          ))}
          {canEdit && files.data.length < 5 && (
            <label className="block pt-2">
              <span className="label">Add a file (PDF, image, DOCX, XLSX, CSV or TXT, up to 2 MB)</span>
              <input type="file" className="input" disabled={busy} accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.xlsx,.csv,.txt"
                onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          )}
        </div>
      )}
    </Modal>
  );
}

/** A titled card. */
export const Panel = ({ title: heading, actions, children, className }: { title: string; actions?: ReactNode; children: ReactNode; className?: string }) => (
  <section className={clsx("card p-4", className)}>
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 className="text-base font-semibold">{heading}</h2>
      <div className="flex gap-2">{actions}</div>
    </div>
    {children}
  </section>
);
