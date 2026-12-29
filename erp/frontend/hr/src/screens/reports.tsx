"use client";
import { FileDown, Play, Printer, Settings2, Star } from "lucide-react";
import { useState } from "react";
import { DownloadButton, Modal, PageHeader, Pending } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { Filter, Tabs } from "../components";
import { choices, employeeChoices, names, title, useCan, useHr, useOptions } from "../lib";

interface Column { key: string; label: string; type: "text" | "number" | "minutes" }
interface Report {
  key: string; label: string; tab: string; criteria: string[]; groupBy: string[]; columns: Column[];
  settings: { title?: string; hidden?: string[]; landscape?: boolean } | null;
}
interface Result { title: string; columns: Column[]; rows: Record<string, string | number>[]; totals: Record<string, string> | null; criteriaText: string }
interface Period { id: string; startDate: string; endDate: string; status: string }

const RANGE_LABELS: [string, string][] = [
  ["today", "Today"], ["thisWeek", "This Week"], ["lastWeek", "Last Week"], ["thisMonth", "This Month"], ["lastMonth", "Last Month"],
  ["tomorrow", "Tomorrow"], ["nextWeek", "Next Week"], ["nextMonth", "Next Month"], ["custom", "Custom"],
];
const GROUPS: Record<string, string> = { department: "Department", team: "Team", attendanceMode: "Attendance Mode", claim: "Claim ID", employee: "Employee" };
const FAVOURITES = "erp-hr-report-favourites";
const stored = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(FAVOURITES) ?? "[]");
  } catch {
    return [];
  }
};

function ReportSettings({ report, onClose }: { report: Report; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const [name, setName] = useState(report.settings?.title ?? "");
  const [hidden, setHidden] = useState(report.settings?.hidden ?? []);
  const [landscape, setLandscape] = useState(report.settings?.landscape ?? true);
  return (
    <Modal title={`${report.label}: Report Settings`} onClose={onClose}>
      <div className="space-y-3">
        <label className="block"><span className="label">Report title</span><input className="input" maxLength={100} value={name} placeholder={`${report.label} Report`} onChange={(e) => setName(e.target.value)} /></label>
        <label className="block"><span className="label">PDF orientation</span>
          <select className="input" value={landscape ? "l" : "p"} onChange={(e) => setLandscape(e.target.value === "l")}><option value="l">Landscape</option><option value="p">Portrait</option></select>
        </label>
        <fieldset>
          <legend className="label">Columns</legend>
          <div className="grid max-h-60 grid-cols-2 overflow-auto">
            {report.columns.map((c) => (
              <label key={c.key} className="flex items-center gap-2 py-1">
                <input type="checkbox" checked={!hidden.includes(c.key)} onChange={(e) => setHidden(e.target.checked ? hidden.filter((h) => h !== c.key) : [...hidden, c.key])} />{c.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={async () => (await act(`${api}/reports/${report.key}/settings`, "DELETE", undefined, "Default restored.")) && onClose()}>Restore Default</button>
          <button className="btn btn-primary" onClick={async () => (await act(`${api}/reports/${report.key}/settings`, "PUT", { title: name, hidden, landscape }, "Saved.")) && onClose()}>Save</button>
        </div>
      </div>
    </Modal>
  );
}

function Runner({ report }: { report: Report }) {
  const { api } = useHr();
  const can = useCan();
  const options = useOptions();
  const periods = useGet<Period[]>(`${api}/leave-periods`, report.criteria.includes("period") && can("settings.view"));
  const [value, setValue] = useState<Record<string, string>>({ range: "thisMonth", groupBy: "", departmentId: "", teamId: "", employeeId: "", from: "", to: "", attendanceMode: "", category: "", periodId: "" });
  const [asked, setAsked] = useState("");
  const [settings, setSettings] = useState(false);
  const set = (key: string) => (next: string) => setValue((v) => ({ ...v, [key]: next }));
  const query = new URLSearchParams(Object.entries(value).filter(([k, v]) => v && (k !== "range" || report.criteria.includes("range")) && ((k !== "from" && k !== "to") || value.range === "custom"))).toString();
  const result = useGet<Result>(`${api}/reports/${report.key}${asked ? `?${asked}` : ""}`, asked !== "", { fresh: true });
  const data = result.data;
  const has = (c: string) => report.criteria.includes(c);

  return (
    <>
      <div className="card no-print mb-4 p-4">
        <div className="flex flex-wrap items-end gap-2">
          {has("department") && <Filter label="Department" value={value.departmentId!} onChange={set("departmentId")} options={choices(options.data?.lists.department)} />}
          {has("team") && <Filter label="Team" value={value.teamId!} onChange={set("teamId")} options={choices(options.data?.lists.team)} />}
          {has("employee") && <Filter label="Employee" value={value.employeeId!} onChange={set("employeeId")} options={employeeChoices(options.data)} />}
          {has("attendanceMode") && <Filter label="Attendance Mode" value={value.attendanceMode!} onChange={set("attendanceMode")} options={names(["Onsite", "Flexible", "Flexible Check-out"])} />}
          {has("category") && <Filter label="Leave Type" value={value.category!} onChange={set("category")} options={["ANNUAL", "CASUAL", "SICK", "OTHER", "TOIL"].map((v) => ({ value: v, label: title(v) }))} />}
          {has("period") && !!periods.data && <Filter label="Leave Period" all="Current" width="!w-60" value={value.periodId!} onChange={set("periodId")} options={periods.data.map((p) => ({ value: p.id, label: `${p.startDate} to ${p.endDate}` }))} />}
          {has("range") && <Filter label="Range" all={null} value={value.range!} onChange={set("range")} options={RANGE_LABELS.map(([v, l]) => ({ value: v, label: l }))} />}
          {has("range") && value.range === "custom" && (["from", "to"] as const).map((k) => (
            <label key={k}><span className="label">{k === "from" ? "From" : "To"}</span><input className="input !w-40" type="date" value={value[k]} onChange={(e) => set(k)(e.target.value)} /></label>
          ))}
          <Filter label="Group By" all="None" value={value.groupBy!} onChange={set("groupBy")} options={report.groupBy.map((g) => ({ value: g, label: GROUPS[g] ?? g }))} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {/* The range is always sent when asked, so an unchanged query still runs. */}
          <button className="btn btn-primary" onClick={() => (query === asked ? void result.refetch() : setAsked(query || "range=thisMonth"))}><Play size={14} />Run Report</button>
          {can("reports.export") && (
            <>
              <DownloadButton path={`${api}/reports/${report.key}/export?format=xlsx&${query}`} fileName={`${report.key}.xlsx`}><FileDown size={14} />Excel</DownloadButton>
              <DownloadButton path={`${api}/reports/${report.key}/export?format=pdf&${query}`} fileName={`${report.key}.pdf`}><FileDown size={14} />PDF</DownloadButton>
            </>
          )}
          <button className="btn" disabled={!data} onClick={() => window.print()}><Printer size={14} />Print</button>
          {can("settings.manage") && <button className="btn" onClick={() => setSettings(true)}><Settings2 size={14} />Report Settings</button>}
        </div>
      </div>
      {asked && !data && <Pending error={result.error} />}
      {data && (
        <div className="card printable overflow-x-auto p-4">
          <h2 className="text-center text-base font-bold">{data.title}</h2>
          <p className="muted mb-3 text-center text-xs">{data.criteriaText}</p>
          <table className="table">
            <thead><tr>{data.columns.map((c) => <th key={c.key} className={c.type === "text" ? "" : "num"}>{c.label}</th>)}</tr></thead>
            <tbody>
              {data.rows.flatMap((row, i) => [
                ...(row.group !== undefined && row.group !== data.rows[i - 1]?.group
                  ? [<tr key={`g${i}`}><td colSpan={data.columns.length} className="font-bold">{row.group || "(none)"}</td></tr>] : []),
                <tr key={i}>{data.columns.map((c) => <td key={c.key} className={c.type === "text" ? "" : "num"}>{row[c.key]}</td>)}</tr>,
              ])}
              {data.totals && <tr className="font-bold">{data.columns.map((c, i) => <td key={c.key} className={c.type === "text" ? "" : "num"}>{data.totals![c.key] ?? (i === 0 ? "Total" : "")}</td>)}</tr>}
              {!data.rows.length && <tr><td colSpan={data.columns.length} className="muted text-center">No records for these criteria.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {settings && <ReportSettings report={report} onClose={() => setSettings(false)} />}
    </>
  );
}

export function Reports() {
  const { api } = useHr();
  const list = useGet<Report[]>(`${api}/reports`);
  const [tab, setTab] = useState("All");
  const [selected, setSelected] = useState("");
  const [favourites, setFavourites] = useState<string[]>(() => (typeof window === "undefined" ? [] : stored()));
  if (!list.data) return <Pending error={list.error} />;
  const toggle = (key: string) => {
    const next = favourites.includes(key) ? favourites.filter((f) => f !== key) : [...favourites, key];
    setFavourites(next);
    localStorage.setItem(FAVOURITES, JSON.stringify(next));
  };
  const shown = list.data.filter((r) => tab === "All" || (tab === "Favorites" ? favourites.includes(r.key) : r.tab === tab));
  const report = list.data.find((r) => r.key === selected);
  return (
    <>
      <PageHeader title="Reports">{report && <button className="btn" onClick={() => setSelected("")}>All reports</button>}</PageHeader>
      {report ? <><h2 className="mb-3 text-base font-semibold">{report.label}</h2><Runner key={report.key} report={report} /></> : (
        <>
          <Tabs tabs={["All", "Favorites", "Employee", "Overtime", "TOIL", "Leave", "Attendance", "Expense"].map((t) => [t, t] as [string, string])} value={tab} onChange={setTab} />
          {!shown.length && <p className="card muted p-6">{tab === "Favorites" ? "Star a report to keep it here." : "No reports for your role."}</p>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((r) => (
              <li key={r.key} className="card card-hover flex items-center gap-2 p-4">
                <button className="min-w-0 flex-1 cursor-pointer text-left font-semibold" onClick={() => setSelected(r.key)}>{r.label}<span className="muted block text-xs font-normal">{r.tab}</span></button>
                <button className="btn" aria-pressed={favourites.includes(r.key)} aria-label={`Favourite ${r.label}`} onClick={() => toggle(r.key)}>
                  <Star size={14} fill={favourites.includes(r.key) ? "currentColor" : "none"} />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
