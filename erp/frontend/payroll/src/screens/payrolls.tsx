"use client";
import Link from "next/link";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { Badge, DataTable, DownloadButton, PageHeader } from "@/components/ui";
import { money, monthName, today } from "@/lib/format";
import { useAct } from "@/lib/query";
import { useCan, useCompany, useList, type Run } from "../lib";

export function Payrolls() {
  const can = useCan();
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
        {can("calculation.export") && <DownloadButton path={`${api}/runs/export`} fileName="payrolls.xlsx">Export Excel</DownloadButton>}
        {can("calculation.add") && <button className="btn btn-primary" disabled={open} onClick={() => setAdding(true)}>New payroll</button>}
      </PageHeader>
      <DataTable source={{ ...runs, data }} empty="No payrolls yet." search={(r) => monthName(r.month)} columns={[
        { head: "No.", cell: (r) => r.number },
        { head: "Month", cell: (r) => <Link className="link" href={`${page}/payrolls/${r.id}`}>{monthName(r.month)}</Link> },
        { head: "Employees", num: true, cell: (r) => r.employees },
        { head: "Earnings", num: true, cell: (r) => money(r.earnings) },
        { head: "Deductions", num: true, cell: (r) => money(r.deductions) },
        { head: "Employer cost", num: true, cell: (r) => money(r.employerCost) },
        { head: "Net pay", num: true, cell: (r) => money(r.net) },
        { head: "Status", cell: (r) => <Badge value={r.status} /> },
        { head: "", cell: (r) => r.status === "OPEN" && can("calculation.delete") && (
          <button className="link link-danger" onClick={() => confirm("Delete this payroll?") && act(`${api}/runs/${r.id}`, "DELETE", undefined, "Payroll deleted.")}>Delete</button>
        ) },
      ]} />
      {adding && (
        <FormModal title="New payroll" path={`${api}/runs`} submit="Create" onClose={() => setAdding(false)} defaults={{ month: today().slice(0, 7) }}
          fields={[{ name: "month", label: "Payroll month", type: "month", required: true }, { name: "description", label: "Description", type: "textarea" }]} />
      )}
    </>
  );
}
