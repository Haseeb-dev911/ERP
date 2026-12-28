"use client";
import { PageLink } from "@/components/page-link";
import { useState } from "react";
import { toast } from "sonner";
import { askConfirm } from "@/components/confirm";
import { FormModal } from "@/components/form";
import { Badge, DataTable, DownloadButton, PageHeader } from "@/components/ui";
import { money, monthName, today } from "@/lib/format";
import { useAct } from "@/lib/query";
import { useCompany, useList, type Run } from "../lib";
import { deletePayroll } from "../payroll/delete-payroll";

export function Payrolls() {
  const { api, page } = useCompany();
  const runs = useList<Run>("runs");
  const act = useAct();
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState("");
  const [year, setYear] = useState("");
  const open = runs.data?.some((r) => r.status === "OPEN");
  const years = [...new Set((runs.data ?? []).map((r) => r.taxYear))];
  const data = runs.data?.filter((r) => (!status || r.status === status) && (!year || r.taxYear === Number(year)));
  return (
    <>
      <PageHeader title="Payrolls" hint={open ? "Approve the open payroll before starting another." : "One payroll per month."}>
        <select className="input !w-36" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option><option value="OPEN">Open</option><option value="APPROVED">Approved</option>
        </select>
        <select className="input !w-40" aria-label="Tax year" value={year} onChange={(e) => setYear(e.target.value)}>
          <option value="">All tax years</option>
          {years.map((y) => <option key={y} value={y}>{y}–{y + 1}</option>)}
        </select>
        {<DownloadButton path={`${api}/runs/export`} fileName="payrolls.xlsx">Export Excel</DownloadButton>}
        {<button className="btn btn-primary" onClick={() => (open ? toast.error("Another payroll is open, first approve to create new payroll.") : setAdding(true))}>New payroll</button>}
      </PageHeader>
      <DataTable source={{ ...runs, data }} empty="No payrolls yet." search={(r) => monthName(r.month)} columns={[
        { head: "No.", cell: (r) => r.number },
        { head: "Month", cell: (r) => <PageLink className="link" href={`${page}/payrolls/${r.id}`}>{monthName(r.month)}</PageLink> },
        { head: "Employees", num: true, cell: (r) => r.employees },
        { head: "Earnings", num: true, cell: (r) => money(r.earnings) },
        { head: "Deductions", num: true, cell: (r) => money(r.deductions) },
        { head: "Employer cost", num: true, cell: (r) => money(r.employerCost) },
        { head: "Net pay", num: true, cell: (r) => money(r.net) },
        { head: "Status", cell: (r) => <Badge value={r.status} /> },
        { head: "", cell: (r) => r.status === "OPEN" && (
          <button className="link link-danger" onClick={() => askConfirm(deletePayroll(() => act(`${api}/runs/${r.id}`, "DELETE", undefined, "Payroll deleted.")))}>Delete</button>
        ) },
      ]} />
      {adding && (
        <FormModal title="New payroll" path={`${api}/runs`} submit="Create" onClose={() => setAdding(false)} defaults={{ month: today().slice(0, 7) }}
          fields={[{ name: "month", label: "Payroll month", type: "month", required: true }, { name: "description", label: "Description", type: "textarea" }]} />
      )}
    </>
  );
}
