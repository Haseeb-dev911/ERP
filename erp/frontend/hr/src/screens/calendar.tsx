"use client";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Modal, PageHeader, Pending } from "@/components/ui";
import { useGet } from "@/lib/query";
import { Filter, Status, Tabs } from "../components";
import { CATEGORY_COLOURS, choices, employeeChoices, title, todayIn, useHr, useMeta, useOptions } from "../lib";

interface Entry { id: string; employeeId: string; category: string; status: string; fromDate: string; toDate: string; units: string; notes: string | null }
interface Year { employee: string; leaves: Entry[]; holidays: { id: string; name: string; fromDate: string; toDate: string }[] }
interface Team { start: string; previous: string; next: string; employees: { id: string; name: string; departmentId: string | null; teamId: string | null }[]; leaves: Entry[] }

const covers = (l: { fromDate: string; toDate: string }, day: string) => l.fromDate <= day && day <= l.toDate;
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

const Legend = () => (
  <div className="mb-3 flex flex-wrap gap-3 text-xs">
    {Object.entries(CATEGORY_COLOURS).map(([k, colour]) => <span key={k} className="flex items-center gap-1"><i className="size-3 rounded" style={{ background: colour }} />{title(k)}</span>)}
    <span className="flex items-center gap-1"><i className="size-3 rounded" style={{ background: "var(--line)" }} />Holiday</span>
    <span className="muted">A striped cell is still pending.</span>
  </div>
);

/** A role without access to leave details sees the days, in grey. */
const fill = (l: Entry) => {
  const colour = CATEGORY_COLOURS[l.category] ?? "#8a8a99";
  return { background: l.status === "PENDING" ? `repeating-linear-gradient(45deg, ${colour}, ${colour} 3px, transparent 3px, transparent 6px)` : colour };
};

function Details({ leave, employee, onClose }: { leave: Entry; employee: string; onClose: () => void }) {
  return (
    <Modal title="Leave Details" onClose={onClose}>
      <p><b>{employee}</b> · {title(leave.category)} · <Status value={leave.status} /></p>
      <p>{leave.fromDate} to {leave.toDate} · {leave.units} day(s)</p>
      {leave.category !== "LEAVE" && <p className="muted">{leave.notes ?? "No reason given."}</p>}
    </Modal>
  );
}

function MyCalendar() {
  const { api } = useHr();
  const meta = useMeta();
  const options = useOptions();
  const thisYear = Number(todayIn(meta.data?.timeZone).slice(0, 4));
  const [employee, setEmployee] = useState("");
  const [year, setYear] = useState(thisYear);
  const [open, setOpen] = useState<Entry | null>(null);
  const id = employee || options.data?.employees[0]?.id || "";
  const data = useGet<Year>(`${api}/calendar?year=${year}&employeeId=${id}`, !!id);
  if (options.data && !options.data.employees.length) return <p className="card muted p-6">Add an employee to see a calendar.</p>;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Filter label="Employee" all={null} value={id} onChange={setEmployee} options={employeeChoices(options.data)} />
        <Filter label="Year" all={null} value={String(year)} onChange={(v) => setYear(Number(v))} options={[-2, -1, 0, 1].map((n) => ({ value: String(thisYear + n), label: String(thisYear + n) }))} />
      </div>
      <Legend />
      {!data.data ? <Pending error={data.error} /> : (
        <div className="card overflow-x-auto p-3">
          <table className="w-full border-separate border-spacing-0.5 text-center text-[11px]">
            <thead><tr><th className="w-px" />{Array.from({ length: 31 }, (_, i) => <th key={i} className="muted w-6 font-normal">{i + 1}</th>)}</tr></thead>
            <tbody>
              {Array.from({ length: 12 }, (_, m) => (
                <tr key={m}>
                  <th className="w-px pr-3 text-left font-semibold whitespace-nowrap">{new Date(Date.UTC(year, m, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</th>
                  {Array.from({ length: 31 }, (_, d) => {
                    if (d >= new Date(Date.UTC(year, m + 1, 0)).getUTCDate()) return <td key={d} />;
                    const day = iso(year, m + 1, d + 1);
                    const leave = data.data!.leaves.find((l) => covers(l, day));
                    const holiday = data.data!.holidays.find((h) => covers(h, day));
                    const weekend = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());
                    return (
                      <td key={d} className="h-6 rounded" style={leave ? fill(leave) : { background: holiday ? "var(--line)" : weekend ? "var(--surface-2)" : undefined, border: "1px solid var(--line)" }}>
                        {leave ? <button className="h-full w-full cursor-pointer" aria-label={`${title(leave.category)} leave on ${day}`} title={`${title(leave.category)} (${title(leave.status)})`} onClick={() => setOpen(leave)} />
                          : holiday ? <span title={holiday.name}>H</span> : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {open && data.data && <Details leave={open} employee={data.data.employee} onClose={() => setOpen(null)} />}
    </>
  );
}

function TeamCalendar() {
  const { api } = useHr();
  const options = useOptions();
  const [start, setStart] = useState("");
  const [filter, setFilter] = useState({ department: "", team: "", employee: "", category: "" });
  const [open, setOpen] = useState<{ leave: Entry; employee: string } | null>(null);
  const data = useGet<Team>(`${api}/calendar/team${start ? `?start=${start}` : ""}`, true, { keepPrevious: true });
  const set = (key: keyof typeof filter) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));
  if (!data.data) return <Pending error={data.error} />;
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(`${data.data!.start}T00:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10));
  const people = data.data.employees.filter((e) =>
    (!filter.department || e.departmentId === filter.department) && (!filter.team || e.teamId === filter.team) && (!filter.employee || e.id === filter.employee));
  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Filter label="Department" value={filter.department} onChange={set("department")} options={choices(options.data?.lists.department)} />
        <Filter label="Team" value={filter.team} onChange={set("team")} options={choices(options.data?.lists.team)} />
        <Filter label="Employee" value={filter.employee} onChange={set("employee")} options={employeeChoices(options.data)} />
        <Filter label="Leave Type" value={filter.category} onChange={set("category")} options={Object.keys(CATEGORY_COLOURS).map((v) => ({ value: v, label: title(v) }))} />
        <span className="flex-1" />
        <button className="btn" onClick={() => setStart(data.data!.previous)} aria-label="Previous week"><ChevronLeft size={14} /></button>
        <button className="btn" onClick={() => setStart("")}>This week</button>
        <button className="btn" onClick={() => setStart(data.data!.next)} aria-label="Next week"><ChevronRight size={14} /></button>
      </div>
      <Legend />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>Employee</th>{days.map((d) => <th key={d}>{new Date(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}</th>)}</tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td>{p.name}</td>
                {days.map((d) => {
                  const leaves = data.data!.leaves.filter((l) => l.employeeId === p.id && covers(l, d) && (!filter.category || l.category === filter.category));
                  return (
                    <td key={d}>
                      {leaves.map((l) => (
                        <button key={l.id} className="mb-1 block h-5 w-full cursor-pointer rounded" style={fill(l)} title={`${title(l.category)} (${title(l.status)})`}
                          aria-label={`${p.name}: ${title(l.category)} leave on ${d}`} onClick={() => setOpen({ leave: l, employee: p.name })} />
                      ))}
                    </td>
                  );
                })}
              </tr>
            ))}
            {!people.length && <tr><td colSpan={8} className="muted">No employees match.</td></tr>}
          </tbody>
        </table>
      </div>
      {open && <Details leave={open.leave} employee={open.employee} onClose={() => setOpen(null)} />}
    </>
  );
}

export function LeaveCalendar() {
  const [tab, setTab] = useState<"mine" | "team">("mine");
  return (
    <>
      <PageHeader title="Calendar" />
      <Tabs tabs={[["mine", "My Calendar"], ["team", "Team Calendar"]]} value={tab} onChange={setTab} />
      {tab === "mine" ? <MyCalendar /> : <TeamCalendar />}
    </>
  );
}
