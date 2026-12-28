"use client";
import { useEffect, useState } from "react";
import { DataTable, PageHeader, type Column } from "@/components/ui";
import { useGet } from "@/lib/query";
import { useCompany } from "../lib";

interface Log { id: string; createdAt: string; userName: string; event: string; record: string; summary: string; ip: string | null }

const LOG_COLUMNS: Column<Log>[] = [
  { head: "When", cell: (l) => new Date(l.createdAt).toLocaleString("en-GB") },
  { head: "User", cell: (l) => l.userName },
  { head: "Event", cell: (l) => l.event },
  { head: "Record", cell: (l) => l.record },
  { head: "Summary", cell: (l) => l.summary },
  { head: "IP", cell: (l) => l.ip ?? "—" },
];

/** The value, once it has stopped changing for a moment. */
function useSettled<T>(value: T, delay = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

export function Logs() {
  const { api } = useCompany();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState({ user: "", event: "", record: "", from: "", to: "" });
  const typed = useSettled(filter);
  const query = new URLSearchParams(Object.entries({ ...typed, page: String(page) }).filter(([, v]) => v));
  const q = useGet<{ items: Log[]; total: number }>(`${api}/logs?${query}`, true, { keepPrevious: true });
  const set = (key: keyof typeof filter, value: string) => { setFilter((f) => ({ ...f, [key]: value })); setPage(1); };
  const input = (key: keyof typeof filter, label: string, type = "text") => (
    <label><span className="label">{label}</span><input className="input !w-40" type={type} value={filter[key]} onChange={(e) => set(key, e.target.value)} /></label>
  );
  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / 20));
  return (
    <>
      <PageHeader title="Audit logs" />
      <div className="mb-3 flex flex-wrap items-end gap-2">
        {input("user", "User")}
        <label><span className="label">Event</span>
          <select className="input !w-32" value={filter.event} onChange={(e) => set("event", e.target.value)}>
            <option value="">All</option><option>Created</option><option>Updated</option><option>Deleted</option><option>Action</option>
          </select>
        </label>
        {input("record", "Record")}
        {input("from", "From", "date")}
        {input("to", "To", "date")}
      </div>
      <DataTable source={{ data: q.data?.items, error: q.error, isLoading: q.isLoading }} empty="No activity yet." columns={LOG_COLUMNS} />
      <div className="mt-3 flex items-center justify-end gap-2">
        <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span className="muted">Page {page} of {pages}</span>
        <button className="btn" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
      </div>
    </>
  );
}
