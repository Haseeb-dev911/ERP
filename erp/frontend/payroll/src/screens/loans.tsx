"use client";
import { useState } from "react";
import { FormModal } from "@/components/form";
import { Badge, DataTable, Modal, PageHeader } from "@/components/ui";
import { day, fullName, money, sumCents, today, trim } from "@/lib/format";
import { useAct } from "@/lib/query";
import { accountOptions, options, useCan, useCompany, useList, type Account, type Employee, type Loan } from "../lib";

export function Loans() {
  const { api } = useCompany();
  const loans = useList<Loan>("loans");
  const employees = useList<Employee>("employees");
  const accounts = useList<Account>("accounts");
  const act = useAct();
  const can = useCan();
  const [editing, setEditing] = useState<{ row?: Loan } | null>(null);
  const [repaying, setRepaying] = useState<Loan | null>(null);
  const [history, setHistory] = useState<Loan | null>(null);
  return (
    <>
      <PageHeader title="Loans" hint="Monthly instalments are deducted when a payroll is approved.">
        {can("loans.add") && <button className="btn btn-primary" onClick={() => setEditing({})}>New loan</button>}
      </PageHeader>
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {[["Total loans", loans.data?.length ?? 0], ["Active loans", loans.data?.filter((l) => l.status === "ACTIVE").length ?? 0],
          ["Active balance", money(sumCents(loans.data?.filter((l) => l.status === "ACTIVE").map((l) => l.balance) ?? []))]].map(([label, value]) => (
          <div key={label} className="card p-3"><p className="muted text-xs font-semibold">{label}</p><p className="text-lg font-semibold tabular-nums">{value}</p></div>
        ))}
      </div>
      <DataTable source={loans} empty="No loans yet." search={(l) => `${l.reference} ${l.employee.code} ${fullName(l.employee)}`} columns={[
        { head: "Reference", cell: (l) => l.reference },
        { head: "Employee", cell: (l) => `${l.employee.code} · ${fullName(l.employee)}` },
        { head: "Loan date", cell: (l) => day(l.loanDate) },
        { head: "Amount", num: true, cell: (l) => money(l.amount) },
        { head: "Monthly", num: true, cell: (l) => money(l.monthlyDeduction) },
        { head: "Balance", num: true, cell: (l) => money(l.balance) },
        { head: "Status", cell: (l) => <Badge value={l.status} /> },
        { head: "", cell: (l) => (
          <div className="space-x-3 text-right whitespace-nowrap">
            <button className="link" onClick={() => setHistory(l)}>History</button>
            {can("loans.edit") && <button className="link" onClick={() => setEditing({ row: l })}>Edit</button>}
            {l.status === "ACTIVE" && can("loans.repayment") && <button className="link" onClick={() => setRepaying(l)}>Repay</button>}
            {l.status === "ACTIVE" && can("loans.close") && <button className="link" onClick={() => confirm(`Close ${l.reference}? No more instalments will be deducted.`) && act(`${api}/loans/${l.id}/close`, "POST", undefined, "Loan closed.")}>Close</button>}
            {!l.repayments.length && can("loans.delete") && <button className="link link-danger" onClick={() => confirm(`Delete ${l.reference}?`) && act(`${api}/loans/${l.id}`, "DELETE", undefined, "Loan deleted.")}>Delete</button>}
          </div>
        ) },
      ]} />
      {editing && (
        <FormModal title={editing.row ? `Edit ${editing.row.reference}` : "New loan"} path={`${api}/loans${editing.row ? `/${editing.row.id}` : ""}`}
          method={editing.row ? "PUT" : "POST"} onClose={() => setEditing(null)}
          defaults={editing.row ? {
            ...editing.row, loanDate: editing.row.loanDate.slice(0, 10), startDate: editing.row.startDate.slice(0, 10), notes: editing.row.notes ?? "",
            amount: trim(editing.row.amount), alreadyRepaid: trim(editing.row.alreadyRepaid), monthlyDeduction: trim(editing.row.monthlyDeduction),
          } : { loanDate: today(), startDate: today(), alreadyRepaid: "0" }}
          fields={[
            { name: "employeeId", label: "Employee", type: "select", required: true, options: options(employees.data, (e) => e.id, (e) => `${e.code} · ${fullName(e)}`) },
            { name: "accountId", label: "Loan account", type: "select", required: true, options: accountOptions(accounts.data) },
            { name: "loanDate", label: "Loan date", type: "date", required: true },
            { name: "startDate", label: "Deductions start", type: "date", required: true },
            { name: "amount", label: "Loan amount", type: "decimal", required: true },
            { name: "alreadyRepaid", label: "Already repaid", type: "decimal" },
            { name: "monthlyDeduction", label: "Monthly instalment", type: "decimal", required: true },
            { name: "notes", label: "Notes", type: "textarea" },
          ]} />
      )}
      {repaying && (
        <FormModal title={`Repayment · ${repaying.reference}`} path={`${api}/loans/${repaying.id}/repayments`} onClose={() => setRepaying(null)} defaults={{ date: today() }}
          fields={[
            { name: "date", label: "Date", type: "date", required: true },
            { name: "amount", label: `Amount (balance ${money(repaying.balance)})`, type: "decimal", required: true },
            { name: "bankAccountId", label: "Received into", type: "select", required: true, options: accountOptions(accounts.data, true) },
            { name: "reference", label: "Reference" },
            { name: "description", label: "Description", type: "textarea" },
          ]} />
      )}
      {history && (
        <Modal title={`Repayments · ${history.reference}`} onClose={() => setHistory(null)}>
          <DataTable source={{ data: history.repayments, error: null, isLoading: false }} empty="No repayments yet." columns={[
            { head: "Date", cell: (r) => day(r.date) },
            { head: "Source", cell: (r) => (r.runId ? "Payroll" : "Direct") },
            { head: "Amount", num: true, cell: (r) => money(r.amount) },
          ]} />
        </Modal>
      )}
    </>
  );
}
