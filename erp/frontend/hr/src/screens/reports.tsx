"use client";
import { ArrowDown, ArrowUp, FileDown, Play, Printer, Settings2, Star } from "lucide-react";
import { useState } from "react";
import { DownloadButton, Modal, PageHeader, Pending } from "@/components/ui";
import { useAct, useFileUrl, useGet } from "@/lib/query";
import { Filter, Tabs } from "../components";
import { choices, employeeChoices, names, title, useCan, useHr, useOptions } from "../lib";

type Align = "left" | "center" | "right";
interface Column { key: string; label: string; type: "text" | "number" | "minutes"; align?: Align; width?: number }
interface ColumnStyle { width?: number; align?: Align; decimals?: number }
type Side = "top" | "right" | "bottom" | "left";
interface Layout {
  title?: string; hidden: string[]; order: string[]; columns: Record<string, ColumnStyle>; range?: string; landscape: boolean;
  margins: Record<Side, number>; pageNumbers: boolean; printedDate: boolean; grandTotal: boolean; criteria: boolean; header: string[];
}
interface Report {
  key: string; label: string; tab: string; criteria: string[]; groupBy: string[]; columns: Column[];
  settings: Partial<Layout> | null;
}
interface Result {
  title: string; columns: Column[]; rows: Record<string, string | number>[]; totals: Record<string, string> | null; criteriaText: string; printedOn: string;
  layout: { landscape: boolean; margins: Record<Side, number>; printedDate: boolean; criteria: boolean; header: { business: string; lines: string[]; logo: boolean } };
}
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

const HEADER_FIELDS: [string, string][] = [
  ["logo", "Logo"], ["businessName", "Business name"], ["branch", "Branch"], ["address", "Address"], ["phone", "Phone"],
  ["email", "Email"], ["website", "Website"], ["ntn", "NTN"], ["stn", "STN"],
];
const DEFAULT_LAYOUT: Layout = {
  title: "", hidden: [], order: [], columns: {}, landscape: true, margins: { top: 10, right: 10, bottom: 10, left: 10 },
  pageNumbers: true, printedDate: true, grandTotal: true, criteria: true, header: ["logo", "businessName", "address", "phone", "email"],
};

/** Columns in the saved order; any the saved order does not name keep their place after it. */
const arranged = (columns: Column[], order: string[]) => {
  const at = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length + columns.findIndex((c) => c.key === key));
  return [...columns].sort((a, b) => at(a.key) - at(b.key));
};

function ReportSettings({ report, onClose }: { report: Report; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const [layout, setLayout] = useState<Layout>({ ...DEFAULT_LAYOUT, ...report.settings });
  const change = (next: Partial<Layout>) => setLayout((l) => ({ ...l, ...next }));
  const style = (key: string, next: ColumnStyle) => change({ columns: { ...layout.columns, [key]: { ...layout.columns[key], ...next } } });
  const columns = arranged(report.columns, layout.order);
  const move = (index: number, by: number) => {
    const keys = columns.map((c) => c.key);
    [keys[index], keys[index + by]] = [keys[index + by]!, keys[index]!];
    change({ order: keys });
  };
  const toggle = (list: string[], value: string, on: boolean) => (on ? [...list, value] : list.filter((v) => v !== value));
  const number = (value: string) => (value === "" ? undefined : Number(value));

  return (
    <Modal title={`${report.label}: Report Settings`} onClose={onClose} wide>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block"><span className="label">Report title</span><input className="input" maxLength={100} value={layout.title ?? ""} placeholder={`${report.label} Report`} onChange={(e) => change({ title: e.target.value })} /></label>
          {report.criteria.includes("range") && (
            <label className="block"><span className="label">Default range</span>
              <select className="input" value={layout.range ?? "thisMonth"} onChange={(e) => change({ range: e.target.value })}>
                {RANGE_LABELS.filter(([v]) => v !== "custom").map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
          )}
          <label className="block"><span className="label">Page orientation</span>
            <select className="input" value={layout.landscape ? "l" : "p"} onChange={(e) => change({ landscape: e.target.value === "l" })}><option value="l">Landscape</option><option value="p">Portrait</option></select>
          </label>
        </div>
        <fieldset className="grid grid-cols-4 gap-3">
          <legend className="label">Margins (mm)</legend>
          {(["top", "right", "bottom", "left"] as const).map((side) => (
            <label key={side} className="block"><span className="label">{title(side.toUpperCase())}</span>
              <input className="input" type="number" min={5} max={40} value={layout.margins[side]} onChange={(e) => change({ margins: { ...layout.margins, [side]: Number(e.target.value) } })} />
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap gap-4">
          {([["criteria", "Print the chosen filters"], ["grandTotal", "Grand total"], ["printedDate", "Printed date"], ["pageNumbers", "Page numbers (PDF)"]] as const).map(([key, label]) => (
            <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={layout[key]} onChange={(e) => change({ [key]: e.target.checked })} />{label}</label>
          ))}
        </div>
        <fieldset>
          <legend className="label">Business header</legend>
          <div className="flex flex-wrap gap-4">
            {HEADER_FIELDS.map(([key, label]) => (
              <label key={key} className="flex items-center gap-2"><input type="checkbox" checked={layout.header.includes(key)} onChange={(e) => change({ header: toggle(layout.header, key, e.target.checked) })} />{label}</label>
            ))}
          </div>
        </fieldset>
        <div className="max-h-72 overflow-auto">
          <table className="table">
            <thead><tr><th>Column</th><th>Order</th><th>Width (1 to 10)</th><th>Alignment</th><th>Decimals</th></tr></thead>
            <tbody>
              {columns.map((c, i) => (
                <tr key={c.key}>
                  <td><label className="flex items-center gap-2"><input type="checkbox" checked={!layout.hidden.includes(c.key)} onChange={(e) => change({ hidden: toggle(layout.hidden, c.key, !e.target.checked) })} />{c.label}</label></td>
                  <td className="whitespace-nowrap">
                    <button type="button" className="btn px-2!" disabled={!i} aria-label={`Move ${c.label} up`} onClick={() => move(i, -1)}><ArrowUp size={13} /></button>{" "}
                    <button type="button" className="btn px-2!" disabled={i === columns.length - 1} aria-label={`Move ${c.label} down`} onClick={() => move(i, 1)}><ArrowDown size={13} /></button>
                  </td>
                  <td><input className="input w-20!" type="number" min={1} max={10} aria-label={`Width of ${c.label}`} placeholder="3" value={layout.columns[c.key]?.width ?? ""} onChange={(e) => style(c.key, { width: number(e.target.value) })} /></td>
                  <td>
                    <select className="input w-28!" aria-label={`Alignment of ${c.label}`} value={layout.columns[c.key]?.align ?? ""} onChange={(e) => style(c.key, { align: (e.target.value || undefined) as Align | undefined })}>
                      <option value="">Default</option><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option>
                    </select>
                  </td>
                  <td>{c.type === "number" && <input className="input w-20!" type="number" min={0} max={4} aria-label={`Decimals of ${c.label}`} value={layout.columns[c.key]?.decimals ?? ""} onChange={(e) => style(c.key, { decimals: number(e.target.value) })} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted text-xs">The screen, Print, Excel and PDF all follow these settings. Page numbers are on the PDF; a browser adds its own when printing.</p>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={async () => (await act(`${api}/reports/${report.key}/settings`, "DELETE", undefined, "Default restored.")) && onClose()}>Restore Default</button>
          <button className="btn btn-primary" onClick={async () => (await act(`${api}/reports/${report.key}/settings`, "PUT", layout, "Saved.")) && onClose()}>Save</button>
        </div>
      </div>
    </Modal>
  );
}

const align = (c: Column): Align => c.align ?? (c.type === "text" ? "left" : "right");

/** The page the browser prints: the same header, columns, order and totals as the exports. */
function Sheet({ data }: { data: Result }) {
  const { api } = useHr();
  const { layout } = data;
  const logo = useFileUrl(`${api}/reports/logo`, layout.header.logo);
  const widths = data.columns.map((c, i) => (i === 0 ? 1 : (c.width ?? 3)));
  const total = widths.reduce((a, b) => a + b, 0);
  const sized = data.columns.some((c) => c.width);
  const { top, right, bottom, left } = layout.margins;
  return (
    <div className="card printable overflow-x-auto p-4">
      <style>{`@page { size: A4 ${layout.landscape ? "landscape" : "portrait"}; margin: ${top}mm ${right}mm ${bottom}mm ${left}mm; }`}</style>
      <div className="hidden items-start justify-between gap-4 print:flex">
        {logo.url ? <img src={logo.url} alt="" className="max-h-14 max-w-40" /> : <span />}
        <div className="text-right text-xs">
          {layout.header.business && <p className="text-base font-bold">{layout.header.business}</p>}
          {layout.header.lines.map((line) => <p key={line}>{line}</p>)}
        </div>
      </div>
      <h2 className="text-center text-base font-bold">{data.title}</h2>
      {layout.criteria && <p className="muted mb-3 text-center text-xs">{data.criteriaText}</p>}
      <table className="table">
        {sized && <colgroup>{widths.map((w, i) => <col key={data.columns[i]!.key} style={{ width: `${(w / total) * 100}%` }} />)}</colgroup>}
        <thead><tr>{data.columns.map((c) => <th key={c.key} style={{ textAlign: align(c) }}>{c.label}</th>)}</tr></thead>
        <tbody>
          {data.rows.flatMap((row, i) => [
            ...(row.group !== undefined && row.group !== data.rows[i - 1]?.group
              ? [<tr key={`g${i}`}><td colSpan={data.columns.length} className="font-bold">{row.group || "(none)"}</td></tr>] : []),
            <tr key={i}>{data.columns.map((c) => <td key={c.key} style={{ textAlign: align(c) }}>{row[c.key]}</td>)}</tr>,
          ])}
          {data.totals && <tr className="font-bold">{data.columns.map((c, i) => <td key={c.key} style={{ textAlign: align(c) }}>{data.totals![c.key] ?? (i === 0 ? "Total" : "")}</td>)}</tr>}
          {!data.rows.length && <tr><td colSpan={data.columns.length} className="muted text-center">No records for these criteria.</td></tr>}
        </tbody>
      </table>
      {layout.printedDate && <p className="muted mt-2 hidden text-right text-[10px] print:block">Printed {data.printedOn}</p>}
    </div>
  );
}

function Runner({ report }: { report: Report }) {
  const { api } = useHr();
  const can = useCan();
  const options = useOptions();
  const periods = useGet<Period[]>(`${api}/leave-periods`, report.criteria.includes("period") && can("settings.view"));
  const [value, setValue] = useState<Record<string, string>>({ range: report.settings?.range ?? "thisMonth", groupBy: "", departmentId: "", teamId: "", employeeId: "", from: "", to: "", attendanceMode: "", category: "", periodId: "" });
  // The query last run, or null before the first run. It may be empty: a report without a date range
  // can have no filter at all, and its result must still belong to an enabled query to survive a save.
  const [asked, setAsked] = useState<string | null>(null);
  const [settings, setSettings] = useState(false);
  const set = (key: string) => (next: string) => setValue((v) => ({ ...v, [key]: next }));
  const query = new URLSearchParams(Object.entries(value).filter(([k, v]) => v && (k !== "range" || report.criteria.includes("range")) && ((k !== "from" && k !== "to") || value.range === "custom"))).toString();
  const result = useGet<Result>(`${api}/reports/${report.key}${asked ? `?${asked}` : ""}`, asked !== null, { fresh: true });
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
            <label key={k}><span className="label">{k === "from" ? "From" : "To"}</span><input className="input w-40!" type="date" value={value[k]} onChange={(e) => set(k)(e.target.value)} /></label>
          ))}
          <Filter label="Group By" all="None" value={value.groupBy!} onChange={set("groupBy")} options={report.groupBy.map((g) => ({ value: g, label: GROUPS[g] ?? g }))} />
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => (query === asked ? void result.refetch() : setAsked(query))}><Play size={14} />Run Report</button>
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
      {asked !== null && !data && <Pending error={result.error} />}
      {data && <Sheet data={data} />}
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
