"use client";
import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { download } from "@/lib/api";

export function PageHeader({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <header className="no-print mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        {hint && <p className="muted">{hint}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </header>
  );
}

export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-20 flex items-start justify-center overflow-y-auto bg-black/50 p-4">
      <div role="dialog" aria-modal="true" aria-label={title} className={`card printable my-8 w-full p-5 ${wide ? "max-w-3xl" : "max-w-lg"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button className="btn no-print" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  num?: boolean;
}

interface Source<T> {
  data?: T[];
  error: Error | null;
  isLoading: boolean;
}

const PAGE = 25;

export function DataTable<T extends { id: string }>({ source, columns, empty, search }: {
  source: Source<T>; columns: Column<T>[]; empty: string; search?: (row: T) => string;
}) {
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  if (source.isLoading) return <p className="card muted p-6">Loading…</p>;
  if (source.error) return <p className="card p-6" style={{ color: "var(--danger)" }}>{source.error.message}</p>;
  const all = source.data ?? [];
  const wanted = term.trim().toLowerCase();
  const rows = search && wanted ? all.filter((r) => search(r).toLowerCase().includes(wanted)) : all;
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const current = Math.min(page, pages - 1);
  return (
    <>
      {search && all.length > 0 && (
        <input className="input mb-2 !w-64" type="search" placeholder="Search" aria-label="Search" value={term}
          onChange={(e) => { setTerm(e.target.value); setPage(0); }} />
      )}
      {!rows.length ? <p className="card muted p-6 text-center">{wanted ? "Nothing matches your search." : empty}</p> : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead>
              <tr>{columns.map((c, i) => <th key={i} className={c.num ? "num" : ""}>{c.head}</th>)}</tr>
            </thead>
            <tbody>
              {rows.slice(current * PAGE, (current + 1) * PAGE).map((row) => (
                <tr key={row.id}>{columns.map((c, i) => <td key={i} className={c.num ? "num" : ""}>{c.cell(row)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <div className="mt-2 flex items-center justify-end gap-2">
          <button className="btn" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
          <span className="muted">Page {current + 1} of {pages}</span>
          <button className="btn" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
        </div>
      )}
    </>
  );
}

export function DownloadButton({ path, fileName, children, className = "btn" }: { path: string; fileName: string; children: ReactNode; className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button className={className} disabled={busy} onClick={async () => {
      setBusy(true);
      await download(path, fileName).catch((e: Error) => toast.error(e.message));
      setBusy(false);
    }}>{children}</button>
  );
}

export const Badge = ({ value }: { value: string }) => (
  <span className={`badge ${["ACTIVE", "APPROVED"].includes(value) ? "badge-good" : value === "OPEN" ? "badge-info" : ""}`}>
    {value.charAt(0) + value.slice(1).toLowerCase()}
  </span>
);
