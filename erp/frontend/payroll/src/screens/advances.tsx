"use client";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { FormModal } from "@/components/form";
import { Badge, DataTable, Modal, PageHeader } from "@/components/ui";
import { day, fullName, money, today, trim } from "@/lib/format";
import { useAct } from "@/lib/query";
import { accountOptions, options, useCan, useCompany, useList, type Account, type Advance, type Employee } from "../lib";

export function Advances() {
  const { api } = useCompany();
  const rows = useList<Advance>("advances");
  const act = useAct();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Advance | null>(null);
  const can = useCan();
  const employees = useList<Employee>("employees");
  const accounts = useList<Account>("accounts");
  return (
    <>
      <PageHeader title="Salary advances" hint="Recovered in the payroll whose period contains the payroll date.">
        {can("advances.add") && <button className="btn btn-primary" onClick={() => setAdding(true)}>New advances</button>}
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
            {can("advances.edit") && <button className="link" onClick={() => setEditing(a)}>Edit</button>}
            {can("advances.delete") && <button className="link link-danger" onClick={() => confirm("Delete this advance?") && act(`${api}/advances/${a.id}`, "DELETE", undefined, "Advance deleted.")}>Delete</button>}
          </div>
        ) },
      ]} />
      {adding && <AdvanceBatch onClose={() => setAdding(false)} />}
      {editing && (
        <FormModal title="Edit advance" path={`${api}/advances/${editing.id}`} method="PUT" onClose={() => setEditing(null)}
          defaults={{ ...editing, transactionDate: editing.transactionDate.slice(0, 10), payrollDate: editing.payrollDate.slice(0, 10), amount: trim(editing.amount), reference: editing.reference ?? "", description: editing.description ?? "" }}
          fields={[
            { name: "employeeId", label: "Employee", type: "select", required: true, options: options(employees.data, (e) => e.id, (e) => `${e.code} · ${fullName(e)}`) },
            { name: "accountId", label: "Advance account", type: "select", required: true, options: accountOptions(accounts.data) },
            { name: "bankAccountId", label: "Paid from", type: "select", required: true, options: accountOptions(accounts.data, true) },
            { name: "amount", label: "Amount", type: "decimal", required: true },
            { name: "transactionDate", label: "Paid on", type: "date", required: true },
            { name: "payrollDate", label: "Payroll date", type: "date", required: true },
            { name: "reference", label: "Reference" },
            { name: "description", label: "Description", type: "textarea" },
          ]} />
      )}
    </>
  );
}

const emptyRow = { employeeId: "", accountId: "", amount: "", reference: "", description: "" };

function AdvanceBatch({ onClose }: { onClose: () => void }) {
  const { api } = useCompany();
  const employees = useList<Employee>("employees");
  const accounts = useList<Account>("accounts");
  const act = useAct();
  const { register, control, handleSubmit, formState } = useForm({
    defaultValues: { transactionDate: today(), payrollDate: today(), bankAccountId: "", rows: [emptyRow] },
  });
  const list = useFieldArray({ control, name: "rows" });
  const submit = handleSubmit(async (values) => {
    if (await act(`${api}/advances`, "POST", values, "Advances saved.")) onClose();
  });
  const select = (name: Parameters<typeof register>[0], label: string, opts: { value: string; label: string }[]) => (
    <label className="min-w-40 flex-1">
      <span className="label">{label}</span>
      <select className="input" {...register(name)}>
        <option value="">Select…</option>
        {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
  );
  return (
    <Modal title="New advances" wide onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-3">
        <div className="flex flex-wrap gap-3">
          <label><span className="label">Paid on</span><input type="date" className="input" {...register("transactionDate")} /></label>
          <label><span className="label">Payroll date</span><input type="date" className="input" {...register("payrollDate")} /></label>
          {select("bankAccountId", "Paid from", accountOptions(accounts.data, true))}
        </div>
        {list.fields.map((row, i) => (
          <div key={row.id} className="flex flex-wrap items-end gap-2 border-t pt-3" style={{ borderColor: "var(--line)" }}>
            {select(`rows.${i}.employeeId`, "Employee", (employees.data ?? []).map((e) => ({ value: e.id, label: `${e.code} · ${fullName(e)}` })))}
            {select(`rows.${i}.accountId`, "Advance account", accountOptions(accounts.data))}
            <label className="w-28"><span className="label">Amount</span><input className="input" inputMode="decimal" {...register(`rows.${i}.amount`)} /></label>
            <label className="w-28"><span className="label">Reference</span><input className="input" {...register(`rows.${i}.reference`)} /></label>
            <button type="button" className="btn btn-danger" disabled={list.fields.length === 1} onClick={() => list.remove(i)}>Remove</button>
          </div>
        ))}
        <div className="flex justify-between">
          <button type="button" className="btn" onClick={() => list.append(emptyRow)}>Add row</button>
          <button className="btn btn-primary" disabled={formState.isSubmitting}>Save advances</button>
        </div>
      </form>
    </Modal>
  );
}
