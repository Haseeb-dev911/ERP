"use client";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { FormModal } from "@/components/form";
import { Badge, DataTable, Modal, PageHeader, Pending } from "@/components/ui";
import { day, fullName, money, trim } from "@/lib/format";
import { useAct } from "@/lib/query";
import { AdvanceBatch } from "../advances/advance-batch";
import { accountOptions, options, useCompany, useList, type Account, type Advance, type Employee } from "../lib";

export function Advances() {
  const { api } = useCompany();
  const rows = useList<Advance>("advances");
  const act = useAct();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Advance | null>(null);
  // Only the edit dialog needs these, and the employee list is large.
  const employees = useList<Employee>("employees", !!editing);
  const accounts = useList<Account>("accounts", !!editing);
  return (
    <>
      <PageHeader title="Salary advances" hint="Recovered in the payroll whose period contains the payroll date.">
        {<button className="btn btn-primary" onClick={() => setAdding(true)}>New advances</button>}
      </PageHeader>
      <DataTable source={rows} empty="No advances yet." search={(a) => `${a.employee.code} ${fullName(a.employee)} ${a.reference ?? ""}`} columns={[
        { head: "Employee", cell: (a) => `${a.employee.code} · ${fullName(a.employee)}` },
        { head: "Paid on", cell: (a) => day(a.transactionDate) },
        { head: "Payroll date", cell: (a) => day(a.payrollDate) },
        { head: "Reference", cell: (a) => a.reference ?? "—" },
        { head: "Amount", num: true, cell: (a) => money(a.amount) },
        { head: "Recovery", cell: (a) => <Badge value={a.recoveredRunId ? "RECOVERED" : "PENDING"} /> },
        { head: "", cell: (a) => !a.recoveredRunId && (
          <div className="space-x-3 text-right">
            {<button className="link" onClick={() => setEditing(a)}>Edit</button>}
            {<button className="link link-danger" onClick={() => askConfirm({ title: "Delete advance?", message: "This action cannot be undone.", label: "Delete advance", run: () => act(`${api}/advances/${a.id}`, "DELETE", undefined, "Advance deleted.") })}>Delete</button>}
          </div>
        ) },
      ]} />
      {adding && <AdvanceBatch onClose={() => setAdding(false)} />}
      {editing && !(employees.data && accounts.data) && (
        <Modal title="Edit advance" onClose={() => setEditing(null)}><Pending error={employees.error ?? accounts.error} /></Modal>
      )}
      {editing && employees.data && accounts.data && (
        <FormModal title="Edit advance" path={`${api}/advances/${editing.id}`} method="PUT" onClose={() => setEditing(null)}
          defaults={{ ...editing, transactionDate: editing.transactionDate.slice(0, 10), payrollDate: editing.payrollDate.slice(0, 10), amount: trim(editing.amount), reference: editing.reference ?? "", description: editing.description ?? "" }}
          fields={[
            { name: "employeeId", label: "Employee", type: "select", required: true, options: options(employees.data, (e) => e.id, (e) => `${e.code} · ${fullName(e)}`) },
            { name: "accountId", label: "Advance account", type: "select", required: true, options: accountOptions(accounts.data) },
            { name: "bankAccountId", label: "Paid from", type: "select", required: true, options: accountOptions(accounts.data, true) },
            { name: "amount", label: "Amount", type: "money", required: true, positive: true },
            { name: "transactionDate", label: "Paid on", type: "date", required: true },
            { name: "payrollDate", label: "Payroll date", type: "date", required: true },
            { name: "reference", label: "Reference" },
            { name: "description", label: "Description", type: "textarea" },
          ]} />
      )}
    </>
  );
}
