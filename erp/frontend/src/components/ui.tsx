"use client";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Inbox, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { create } from "zustand";
import { download } from "@/lib/api";

/** What a screen shows until its record is there: loading, or why it is not coming. */
export const Pending = ({ error }: { error?: Error | null }) =>
  error ? <p className="error" role="alert">{error.message}</p> : <p className="muted">Loading…</p>;

export function PageHeader({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  return (
    <header className="no-print enter mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {hint && <p className="muted">{hint}</p>}
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </header>
  );
}

// Open dialogs, oldest first. Only the newest is interactive and answers Escape.
const layers: HTMLElement[] = [];
function arrange() {
  const app = document.getElementById("app-root");
  if (app) app.inert = layers.length > 0;
  layers.forEach((layer, i) => (layer.inert = i < layers.length - 1));
  document.body.style.overflow = layers.length ? "hidden" : "";
}

/** Rendered on <body>, so no parent's transform, filter or overflow can clip it or draw over it. */
export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const own = layer.current!;
    const opener = document.activeElement as HTMLElement | null;
    layers.push(own);
    arrange();
    if (!own.contains(document.activeElement)) own.querySelector<HTMLElement>("[role=dialog]")!.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && layers.at(-1) === own) {
        e.preventDefault();
        close.current();
      }
    };
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      layers.splice(layers.indexOf(own), 1);
      arrange();
      opener?.focus();
    };
  }, []);
  return createPortal(
    <div ref={layer} className="modal-layer" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={`card printable pop my-4 w-full p-4 outline-none sm:my-8 sm:p-6 ${wide ? "max-w-3xl" : "max-w-lg"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button className="btn no-print" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  num?: boolean;
  /** What sorting compares, when the cell is not plain text or a number. */
  sort?: (row: T) => string | number;
}

interface Source<T> {
  data?: T[];
  error: Error | null;
  isLoading: boolean;
}

export const PAGE_SIZES = [10, 25, 50, 100];
const PAGE_KEY = "erp.rowsPerPage";

function storedPageSize() {
  const saved = Number(typeof window === "undefined" ? 0 : window.localStorage.getItem(PAGE_KEY));
  return PAGE_SIZES.includes(saved) ? saved : 25;
}
/** Each person's choice, kept on this device. */
export const usePageSize = create<{ size: number }>(() => ({ size: storedPageSize() }));
export function savePageSize(size: number) {
  window.localStorage.setItem(PAGE_KEY, String(size));
  usePageSize.setState({ size });
}

/** Numbers (with or without thousands separators) compare as numbers; blanks and dashes are empty. */
function sortKey(value: unknown) {
  if (typeof value === "number") return value;
  if (typeof value !== "string" || !value || value === "—") return null;
  return /^-?\d[\d,]*(\.\d+)?$/.test(value) ? Number(value.replaceAll(",", "")) : value;
}

const sortable = <T,>(column: Column<T>, rows: T[]) =>
  !!column.head && (!!column.sort || rows.every((row) => ["string", "number"].includes(typeof column.cell(row))));

/** Empty values stay at the end whichever way the list is sorted. */
function sorted<T>(rows: T[], column: Column<T>, descending: boolean) {
  return rows
    .map((row) => ({ row, key: sortKey((column.sort ?? column.cell)(row)) }))
    .sort((a, b) => {
      if (a.key === null || b.key === null) return Number(a.key === null) - Number(b.key === null);
      const order = typeof a.key === "number" && typeof b.key === "number" ? a.key - b.key
        : String(a.key).localeCompare(String(b.key), undefined, { numeric: true, sensitivity: "base" });
      return descending ? -order : order;
    })
    .map((x) => x.row);
}

export function DataTable<T extends { id: string }>({ source, columns, empty, search, toolbar, controls, bulk }: {
  source: Source<T>; columns: Column<T>[]; empty: ReactNode; search?: (row: T) => string;
  /** Filters and actions shown beside the search box. */
  toolbar?: ReactNode;
  /** Sortable headers and a choice of entries per page. */
  controls?: boolean;
  /** Adds tick boxes; returns the actions for the ticked rows. */
  bulk?: (selected: T[], clear: () => void) => ReactNode;
}) {
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(0);
  const chosen = usePageSize((s) => s.size);
  const size = controls ? chosen : 25;
  const [order, setOrder] = useState<{ head: string; descending: boolean } | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  if (source.isLoading) return <div className="card space-y-3 p-4" aria-label="Loading">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-6" />)}</div>;
  if (source.error && !source.data) return <p className="card p-6" style={{ color: "var(--danger)" }}>{source.error.message}</p>;
  const all = source.data ?? [];
  const wanted = term.trim().toLowerCase();
  const found = search && wanted ? all.filter((r) => search(r).toLowerCase().includes(wanted)) : all;
  const by = controls && order ? columns.find((c) => c.head === order.head) : undefined;
  const rows = by ? sorted(found, by, order!.descending) : found;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const current = Math.min(page, pages - 1);
  const shown = rows.slice(current * size, (current + 1) * size);
  // Only rows still on the list count: a deleted or filtered-out row is never acted on.
  const selected = bulk ? rows.filter((r) => ticked.has(r.id)) : [];
  const pageTicked = shown.length > 0 && shown.every((r) => ticked.has(r.id));
  const tick = (ids: string[], on: boolean) => setTicked((was) => {
    const next = new Set(was);
    for (const id of ids) {
      if (on) next.add(id);
      else next.delete(id);
    }
    return next;
  });
  const sortBy = (head: string) => {
    setOrder(order?.head !== head ? { head, descending: false } : order.descending ? null : { head, descending: true });
    setPage(0);
  };
  const chooseSize = controls && rows.length > PAGE_SIZES[0]!;
  return (
    <>
      {(toolbar || (search && all.length > 0)) && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {search && (
            <div className="relative w-72 max-w-full">
              <Search size={15} className="muted absolute top-1/2 left-3 -translate-y-1/2" />
              <input className="input !pl-9" type="search" placeholder="Search" aria-label="Search" value={term}
                onChange={(e) => { setTerm(e.target.value); setPage(0); }} />
            </div>
          )}
          {toolbar}
          {search && <span className="muted ml-auto text-xs">{rows.length} of {all.length}</span>}
        </div>
      )}
      {selected.length > 0 && (
        <div className="card mb-2 flex flex-wrap items-center gap-2 p-2">
          <span className="muted">{selected.length} selected</span>
          {bulk!(selected, () => setTicked(new Set()))}
          <button type="button" className="btn" onClick={() => setTicked(new Set())}>Clear selection</button>
        </div>
      )}
      {!rows.length ? <div className="card muted enter grid place-items-center gap-2 p-10 text-center"><Inbox size={28} />{wanted ? "Nothing matches your search." : <div>{empty}</div>}</div> : (
        <div className="card enter overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                {bulk && (
                  <th className="w-px">
                    <input type="checkbox" aria-label="Select every row on this page" checked={pageTicked} onChange={(e) => tick(shown.map((r) => r.id), e.target.checked)} />
                  </th>
                )}
                {columns.map((c, i) => {
                  const active = order?.head === c.head ? order : null;
                  return (
                    <th key={i} className={c.num ? "num" : ""} aria-sort={active ? (active.descending ? "descending" : "ascending") : undefined}>
                      {controls && sortable(c, all) ? (
                        <button type="button" className="inline-flex cursor-pointer items-center gap-1 [font-weight:inherit] [text-transform:inherit]" onClick={() => sortBy(c.head)}>
                          {c.head}{active && (active.descending ? <ChevronDown size={12} /> : <ChevronUp size={12} />)}
                        </button>
                      ) : c.head}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.id}>
                  {bulk && <td className="w-px"><input type="checkbox" aria-label="Select row" checked={ticked.has(row.id)} onChange={(e) => tick([row.id], e.target.checked)} /></td>}
                  {columns.map((c, i) => <td key={i} className={c.num ? "num" : ""}>{c.cell(row)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(pages > 1 || chooseSize) && (
        <div className="mt-2 flex flex-wrap items-center justify-end gap-2">
          {chooseSize && (
            <label className="muted mr-auto flex items-center gap-2 text-xs">
              Entries per page
              <select className="input w-20!" value={size} onChange={(e) => { savePageSize(Number(e.target.value)); setPage(0); }}>
                {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          )}
          {pages > 1 && (
            <>
              <button className="btn" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft size={14} />Previous</button>
              <span className="muted">Page {current + 1} of {pages}</span>
              <button className="btn" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next<ChevronRight size={14} /></button>
            </>
          )}
        </div>
      )}
    </>
  );
}

export function DownloadButton({ path, fileName, children, className = "btn", disabled }: { path: string; fileName: string; children: ReactNode; className?: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <button type="button" className={className} disabled={busy || disabled} onClick={async () => {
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
