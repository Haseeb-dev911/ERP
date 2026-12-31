"use client";
import { Eye, Plus, Printer, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { DataTable, Modal, PageHeader, type Column } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { Attachments, distinct, Filter, printDocument, Status, useRemove } from "../components";
import { arranged, title, useCan, useHr, useMeta } from "../lib";
import { LeaveForm } from "./leave-form";

export interface Leave {
  id: string; employeeId: string; employee: string; code: string; department: string; departmentId: string | null; team: string; teamId: string | null;
  jobTitle: string; designationId: string | null; isManager: boolean; category: string; policy: string | null; subType: string | null; units: string;
  fromDate: string; toDate: string; fromHalf: string; toHalf: string; status: string; notes: string | null; periodId: string;
  decidedByName: string | null; decidedAt: string | null; createdByName: string; createdAt: string;
}

export const leaveName = (l: Pick<Leave, "category" | "policy">) => (l.category === "OTHER" ? l.policy ?? "Other" : title(l.category));
const HALF: Record<string, string> = { FIRST: " (first half)", SECOND: " (second half)", FULL: "" };

/** One request: its details, its files, and what can still be done with it. */
export function LeaveDetails({ leave, onClose }: { leave: Leave; onClose: () => void }) {
  const { api } = useHr();
  const can = useCan();
  const act = useAct();
  const [files, setFiles] = useState(false);
  const decide = (action: "approve" | "reject" | "cancel") =>
    askConfirm({
      title: `${title(action.toUpperCase())} leave`,
      message: `${title(action.toUpperCase())} ${leave.employee}'s ${leaveName(leave)} leave from ${leave.fromDate} to ${leave.toDate}?`,
      label: title(action.toUpperCase()), danger: action !== "approve",
      run: async () => {
        const done = await act(`${api}/leaves/${leave.id}/${action}`, "POST", undefined, "Saved.");
        if (done) onClose();
        return done;
      },
    });
  const rows: [string, string][] = [
    ["Employee", `${leave.employee} (${leave.code})`], ["Leave Type", leaveName(leave) + (leave.subType ? ` · ${leave.subType}` : "")],
    ["From", leave.fromDate + HALF[leave.fromHalf]], ["To", leave.toDate + (leave.fromDate === leave.toDate ? "" : HALF[leave.toHalf])],
    ["Total Days", leave.units], ["Reason", leave.notes ?? "—"], ["Applied At", new Date(leave.createdAt).toLocaleString("en-GB")],
    ["Decided By", leave.decidedByName ?? "—"], ["Decided At", leave.decidedAt ? new Date(leave.decidedAt).toLocaleString("en-GB") : "—"],
  ];
  return (
    <Modal title="Leave Details" onClose={onClose}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="muted">{k}</dt><dd>{v}</dd></div>)}
        <dt className="muted">Status</dt><dd><Status value={leave.status} /></dd>
      </dl>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <button className="btn" onClick={() => setFiles(true)}>Attachments</button>
        {can("leaves.approve") && leave.status === "PENDING" && (
          <>
            <button className="btn btn-danger" onClick={() => decide("reject")}>Reject</button>
            <button className="btn btn-primary" onClick={() => decide("approve")}>Approve</button>
          </>
        )}
        {can("leaves.approve") && (leave.status === "PENDING" || leave.status === "APPROVED") && <button className="btn" onClick={() => decide("cancel")}>Cancel leave</button>}
      </div>
      {files && <Attachments ownerType="leave" ownerId={leave.id} canEdit={can("leaves.add")} onClose={() => setFiles(false)} />}
    </Modal>
  );
}

export function Leaves() {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const remove = useRemove();
  const list = useGet<Leave[]>(`${api}/leaves`);
  const [booking, setBooking] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const [filter, setFilter] = useState({ department: "", team: "", status: useSearchParams().get("status") ?? "", manager: "", job: "" });
  const set = (key: keyof typeof filter) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));
  const rows = list.data?.filter((r) =>
    (!filter.department || r.departmentId === filter.department) && (!filter.team || r.teamId === filter.team) && (!filter.status || r.status === filter.status)
    && (!filter.job || r.designationId === filter.job) && (!filter.manager || r.isManager === (filter.manager === "yes")));
  const viewed = list.data?.find((l) => l.id === viewing);

  const all: (Column<Leave> & { key: string })[] = [
    { key: "employee", head: "Employee", cell: (r) => r.employee },
    { key: "department", head: "Department", cell: (r) => r.department || "—" },
    { key: "team", head: "Team", cell: (r) => r.team || "—" },
    { key: "jobTitle", head: "Job Title", cell: (r) => r.jobTitle || "—" },
    { key: "leaveType", head: "Leave Type", cell: leaveName },
    { key: "units", head: "Units Consumed", num: true, cell: (r) => r.units },
    { key: "fromDate", head: "From Date", cell: (r) => r.fromDate },
    { key: "toDate", head: "To Date", cell: (r) => r.toDate },
    { key: "status", head: "Status", sort: (r) => r.status, cell: (r) => <Status value={r.status} /> },
    { key: "decidedBy", head: "Approved / Rejected By", cell: (r) => r.decidedByName ?? "—" },
  ];
  const shown = arranged(meta.data?.content, "leaves", all, (c) => c.key, (c, head) => ({ ...c, head }));

  return (
    <>
      <PageHeader title="Leaves">
        {can("leaves.add") && <button className="btn btn-primary" onClick={() => setBooking(true)}><Plus size={15} />Book Leave</button>}
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Filter label="Department" value={filter.department} onChange={set("department")} options={distinct(list.data, (r) => r.departmentId, (r) => r.department)} />
        <Filter label="Team" value={filter.team} onChange={set("team")} options={distinct(list.data, (r) => r.teamId, (r) => r.team)} />
        <Filter label="Status" value={filter.status} onChange={set("status")} options={["PENDING", "APPROVED", "REJECTED", "CANCELLED"].map((v) => ({ value: v, label: title(v) }))} />
        <Filter label="Is Manager" value={filter.manager} onChange={set("manager")} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} />
        <Filter label="Job Title" value={filter.job} onChange={set("job")} options={distinct(list.data, (r) => r.designationId, (r) => r.jobTitle)} />
        <button className="btn" onClick={() => setFilter({ department: "", team: "", status: "", manager: "", job: "" })}>Reset</button>
      </div>
      <DataTable controls source={{ data: rows, error: list.error, isLoading: list.isLoading }} empty="No leave requests." search={(r) => `${r.employee} ${r.code} ${leaveName(r)}`}
        columns={[...shown, { head: "Action", cell: (r) => (
          <div className="flex gap-1">
            <button className="btn" aria-label={`View leave of ${r.employee}`} onClick={() => setViewing(r.id)}><Eye size={14} /></button>
            <button className="btn" aria-label={`Print leave of ${r.employee}`} title="Print" onClick={() => printDocument(api, "leave", { employeeId: r.employeeId, from: r.fromDate, to: r.toDate })}><Printer size={14} /></button>
            {can("leaves.delete") && r.status !== "APPROVED" && (
              <button className="btn btn-danger" aria-label={`Delete leave of ${r.employee}`} onClick={() => remove(`${api}/leaves/${r.id}`, "leave request")}><Trash2 size={14} /></button>
            )}
          </div>
        ) }]} />
      {booking && <LeaveForm onClose={() => setBooking(false)} />}
      {viewed && <LeaveDetails leave={viewed} onClose={() => setViewing(null)} />}
    </>
  );
}
