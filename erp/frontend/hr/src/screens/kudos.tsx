"use client";
import { Pencil, Plus, Trash2, Trophy } from "lucide-react";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { PageHeader, Pending } from "@/components/ui";
import { useGet } from "@/lib/query";
import { distinct, Filter, Panel, Tabs, useRemove } from "../components";
import { employeeChoices, names, useCan, useHr, useOptions } from "../lib";

const BADGES = ["Bronze Star", "Silver Shield", "Gold Medal", "Platinum Trophy"];
interface Kudos { id: string; employeeId: string; employee: string; type: string; badge: string | null; detail: string | null; givenByName: string; createdAt: string }
interface Rank { id: string; employee: string; total: number; badges: Record<string, number> }

function Leaderboard() {
  const { api } = useHr();
  const [period, setPeriod] = useState<"week" | "month" | "year">("month");
  const board = useGet<Rank[]>(`${api}/kudos/leaderboard?period=${period}`);
  return (
    <Panel title="Kudos Leaderboard">
      <Tabs tabs={[["week", "This Week"], ["month", "This Month"], ["year", "This Year"]]} value={period} onChange={setPeriod} />
      {!board.data ? <Pending error={board.error} /> : !board.data.length ? <p className="muted">No kudos in this period.</p> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th>Rank</th><th>Employee</th><th className="num">Kudos</th>{BADGES.map((b) => <th key={b} className="num" title={b}>{b.split(" ")[0]}</th>)}</tr></thead>
            <tbody>
              {board.data.map((r, i) => (
                <tr key={r.id}><td>{i + 1}</td><td>{r.employee}</td><td className="num">{r.total}</td>{BADGES.map((b) => <td key={b} className="num">{r.badges[b] ?? 0}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export function KudosFeed() {
  const { api } = useHr();
  const can = useCan();
  const options = useOptions();
  const remove = useRemove();
  const list = useGet<Kudos[]>(`${api}/kudos`);
  const [editing, setEditing] = useState<Kudos | "new" | null>(null);
  const [filter, setFilter] = useState({ type: "", badge: "", term: "" });
  const [shown, setShown] = useState(20);
  const manage = can("kudos.manage");
  const weekAgo = Date.now() - 7 * 86_400_000;
  const recent = list.data?.filter((k) => Date.parse(k.createdAt) >= weekAgo).length ?? 0;
  const rows = list.data?.filter((k) =>
    (!filter.type || k.type === filter.type) && (!filter.badge || k.badge === filter.badge)
    && `${k.employee} ${k.givenByName} ${k.detail}`.toLowerCase().includes(filter.term.trim().toLowerCase()));
  return (
    <>
      <PageHeader title="Kudos" hint={`${recent} kudos shared in the last 7 days`}>
        {manage && <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add Kudos</button>}
      </PageHeader>
      <div className="grid gap-4 lg:grid-cols-[1fr_26rem]">
        <div>
          <div className="mb-3 flex flex-wrap items-end gap-2">
            <label><span className="label">Search</span><input className="input !w-48" type="search" value={filter.term} onChange={(e) => setFilter({ ...filter, term: e.target.value })} /></label>
            <Filter label="Kudos Type" value={filter.type} onChange={(type) => setFilter({ ...filter, type })} options={distinct(list.data, (k) => k.type)} />
            <Filter label="Badge" value={filter.badge} onChange={(badge) => setFilter({ ...filter, badge })} options={names(BADGES)} />
            <button className="btn" onClick={() => setFilter({ type: "", badge: "", term: "" })}>Clear Filters</button>
          </div>
          {!rows ? <Pending error={list.error} /> : !rows.length ? <p className="card muted p-8 text-center">No kudos to show.</p> : (
            <ul className="space-y-3">
              {rows.slice(0, shown).map((k) => (
                <li key={k.id} className="card flex gap-3 p-4">
                  <Trophy size={22} style={{ color: "var(--accent)" }} className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p><b>{k.givenByName}</b> gave <b>{k.employee}</b> {k.type}{k.badge && <span className="badge badge-info ml-2">{k.badge}</span>}</p>
                    {k.detail && <p>{k.detail}</p>}
                    <p className="muted text-xs">{new Date(k.createdAt).toLocaleString("en-GB")}</p>
                  </div>
                  {manage && (
                    <div className="flex gap-1 self-start">
                      <button className="btn" aria-label="Edit" onClick={() => setEditing(k)}><Pencil size={14} /></button>
                      <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${api}/kudos/${k.id}`, "kudos")}><Trash2 size={14} /></button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!!rows && rows.length > shown && <button className="btn mt-3 w-full" onClick={() => setShown(shown + 20)}>Show more</button>}
        </div>
        <div><Leaderboard /></div>
      </div>
      {editing && (
        <FormModal title={editing === "new" ? "Add Kudos" : "Edit Kudos"} path={editing === "new" ? `${api}/kudos` : `${api}/kudos/${editing.id}`} method={editing === "new" ? "POST" : "PUT"}
          defaults={editing === "new" ? undefined : editing} onClose={() => setEditing(null)}
          fields={[
            { name: "employeeId", label: "Employee", type: "select", required: true, options: employeeChoices(options.data, editing === "new") },
            { name: "type", label: "Type", type: "select", required: true, options: names((options.data?.lists.kudos_type ?? []).filter((t) => t.active !== false).map((t) => t.name)) },
            { name: "badge", label: "Badge", type: "select", options: names(BADGES) },
            { name: "detail", label: "Detail", type: "textarea" },
          ]} />
      )}
    </>
  );
}
