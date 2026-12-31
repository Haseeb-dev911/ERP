"use client";
import { Calculator, Eye, Plus, Trash2 } from "lucide-react";
import { Fragment, useState } from "react";
import { FormModal } from "@/components/form";
import { DataTable, Pending } from "@/components/ui";
import { useGet } from "@/lib/query";
import { Filter, Panel, Status, Tabs, useRemove } from "../components";
import { title, todayIn, useCan, useHr, useMeta } from "../lib";
import { AdjustmentCalculator } from "./leave-calculator";
import { LeaveForm } from "./leave-form";
import { LeaveDetails, leaveName, type Leave } from "./leaves";

interface Summary {
  periods: { id: string; startDate: string; endDate: string; status: string }[];
  periodId: string | null;
  balances: {
    category: string; policy: string; allowance: string; prorata: string; adjustment: string; carried: string; expired: string; expiresOn: string | null;
    approved: string; pending: string; available: string;
  }[];
  ledger: { id: string; date: string; leave: string; type: string; detail: string; days: string; balance: string; by: string }[];
  toil: { id: string; fromDate: string; toDate: string; allowance: string; consumed: string; remaining: string; expiresOn: string | null; detail: string | null; expired: boolean }[];
  adjustments: { id: string; category: string; kind: string; allowance: string; date: string; reason: string | null; balanceBefore: string | null; createdByName: string }[];
  holidays: { id: string; name: string; fromDate: string; toDate: string }[];
}

/** The profile's Leave tab: balances for one period, with its requests, adjustments, holidays and TOIL. */
export function LeaveTab({ employeeId }: { employeeId: string }) {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const remove = useRemove();
  const [periodId, setPeriod] = useState("");
  const [tab, setTab] = useState<"requests" | "ledger" | "adjustments" | "holidays" | "toil">("requests");
  const [calculating, setCalculating] = useState(false);
  const [booking, setBooking] = useState(false);
  const [adjusting, setAdjusting] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const summary = useGet<Summary>(`${api}/employees/${employeeId}/leave${periodId ? `?periodId=${periodId}` : ""}`);
  const leaves = useGet<Leave[]>(`${api}/leaves?employeeId=${employeeId}`);
  const data = summary.data;
  if (!data) return <Pending error={summary.error} />;

  const today = todayIn(meta.data?.timeZone);
  const rows = leaves.data?.filter((l) => l.periodId === data.periodId);
  const viewed = leaves.data?.find((l) => l.id === viewing);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2">
        <Filter label="Leave period" all={null} width="!w-72" value={data.periodId ?? ""} onChange={setPeriod}
          options={data.periods.map((p) => ({ value: p.id, label: `${p.startDate} to ${p.endDate}${p.status === "ACTIVE" ? " (current)" : ""}` }))} />
        <span className="flex-1" />
        {can("leaves.add") && (
          <>
            <button className="btn" onClick={() => setCalculating(true)}><Calculator size={14} />Calculate Adjustment</button>
            <button className="btn" onClick={() => setAdjusting(true)}><Plus size={14} />Adjustment</button>
            <button className="btn btn-primary" onClick={() => setBooking(true)}><Plus size={14} />Add Leave</button>
          </>
        )}
      </div>
      {!data.balances.length && !data.toil.length && <p className="card muted p-4">No leave policy is assigned. Choose one on the Policy tab.</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data.balances.map((b) => (
          <Panel key={b.category + b.policy} title={b.category === "OTHER" ? b.policy : title(b.category)}>
            <p className="text-2xl font-bold tabular-nums">{b.available}</p>
            <p className="muted text-xs">Available balance</p>
            <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 text-xs tabular-nums">
              {([["Allowance", b.allowance], ["Pro rata", b.prorata], ["Adjustments", b.adjustment], ["Carried forward", b.carried],
                [b.expiresOn ? `Lapsed (after ${b.expiresOn})` : "Lapsed", b.expired], ["Approved", b.approved], ["Pending", b.pending]] as const)
                // The rows that do not apply to this person are left out.
                .filter(([label, value]) => ["Allowance", "Approved", "Pending"].includes(label) || Number(value) !== 0)
                .map(([label, value]) => <Fragment key={label}><dt className="muted">{label}</dt><dd className="text-right">{value}</dd></Fragment>)}
            </dl>
          </Panel>
        ))}
        {data.toil.length > 0 && (() => {
          const usable = data.toil.filter((t) => !t.expired);
          const sum = (key: "allowance" | "remaining") => usable.reduce((s, t) => s + Math.round(Number(t[key]) * 100), 0) / 100;
          return (
            <Panel title="TOIL">
              <p className="text-2xl font-bold tabular-nums">{sum("remaining").toFixed(2)}</p>
              <p className="muted text-xs">Remaining</p>
              <p className="mt-2 text-xs">Assigned {sum("allowance").toFixed(2)}</p>
            </Panel>
          );
        })()}
      </div>
      <Tabs tabs={[["requests", "Current & Future / Consumed"], ["ledger", "Ledger"], ["adjustments", "Adjustment"], ["holidays", "Public Holidays"], ["toil", "TOIL"]]} value={tab} onChange={setTab} />
      {tab === "ledger" && (
        <DataTable controls source={{ data: data.ledger, error: null, isLoading: false }} empty="Nothing in this period." search={(l) => `${l.leave} ${l.type} ${l.detail}`} columns={[
          { head: "Date", cell: (l) => l.date }, { head: "Leave Type", cell: (l) => l.leave }, { head: "Entry", cell: (l) => l.type },
          { head: "Detail", cell: (l) => l.detail || "—" }, { head: "Days", num: true, cell: (l) => l.days }, { head: "Balance", num: true, cell: (l) => l.balance },
          { head: "By", cell: (l) => l.by || "—" },
        ]} />
      )}
      {tab === "requests" && (
        <DataTable controls source={{ data: rows, error: leaves.error, isLoading: leaves.isLoading }} empty="No leave in this period." columns={[
          { head: "Leave Type", cell: leaveName },
          { head: "Start Date", cell: (l) => l.fromDate },
          { head: "End Date", cell: (l) => <>{l.toDate}{l.toDate < today && <span className="badge ml-2">Past</span>}</> },
          { head: "Days", num: true, cell: (l) => l.units },
          { head: "Status", cell: (l) => <Status value={l.status} /> },
          { head: "Actions", cell: (l) => <button className="btn" aria-label="View" onClick={() => setViewing(l.id)}><Eye size={14} /></button> },
        ]} />
      )}
      {tab === "adjustments" && (
        <DataTable controls source={{ data: data.adjustments, error: null, isLoading: false }} empty="No adjustments in this period." columns={[
          { head: "Leave Type", cell: (a) => title(a.category) },
          { head: "Kind", cell: (a) => a.kind },
          { head: "Date", cell: (a) => a.date },
          { head: "Detail", cell: (a) => a.reason ?? "—" },
          { head: "Balance Before", num: true, cell: (a) => a.balanceBefore ?? "—" },
          { head: "Allowance", num: true, cell: (a) => a.allowance },
          { head: "Posted By", cell: (a) => a.createdByName },
          { head: "Actions", cell: (a) => can("leaves.add") && (
            <button className="btn btn-danger" aria-label="Delete adjustment" onClick={() => remove(`${api}/employees/${employeeId}/adjustments/${a.id}`, "adjustment")}><Trash2 size={14} /></button>
          ) },
        ]} />
      )}
      {tab === "holidays" && (
        <DataTable controls source={{ data: data.holidays, error: null, isLoading: false }} empty="No public holidays in this period. Assign a holiday calendar on the Policy tab." columns={[
          { head: "Holiday", cell: (h) => h.name }, { head: "From", cell: (h) => h.fromDate }, { head: "To", cell: (h) => h.toDate },
        ]} />
      )}
      {tab === "toil" && (
        <DataTable controls source={{ data: data.toil, error: null, isLoading: false }} empty="No approved TOIL." columns={[
          { head: "From", cell: (t) => t.fromDate }, { head: "Allowance", num: true, cell: (t) => t.allowance }, { head: "Consumed", num: true, cell: (t) => t.consumed },
          { head: "Remaining", num: true, cell: (t) => t.remaining }, { head: "Expires", cell: (t) => t.expiresOn ? `${t.expiresOn}${t.expired ? " (expired)" : ""}` : "Never" },
          { head: "Detail", cell: (t) => t.detail ?? "—" },
        ]} />
      )}
      {calculating && <AdjustmentCalculator employeeId={employeeId} onClose={() => setCalculating(false)} />}
      {booking && <LeaveForm employeeId={employeeId} onClose={() => setBooking(false)} />}
      {viewed && <LeaveDetails leave={viewed} onClose={() => setViewing(null)} />}
      {adjusting && (
        <FormModal title="Add Leave Adjustment" path={`${api}/employees/${employeeId}/adjustments`} submit="Post Adjustment" onClose={() => setAdjusting(false)} fields={[
          { name: "category", label: "Leave Policy Type", type: "select", required: true, options: ["ANNUAL", "CASUAL", "SICK"].map((v) => ({ value: v, label: title(v) })) },
          { name: "allowance", label: "Allowance (days; negative takes away)", required: true, check: (v) => (/^-?\d{1,3}(\.\d{1,2})?$/.test(v) && Number(v) !== 0 ? undefined : "Enter days such as 2 or -1.5.") },
          { name: "date", label: "Date", type: "date", required: true },
          { name: "reason", label: "Reason", type: "textarea" },
        ]} />
      )}
    </div>
  );
}
