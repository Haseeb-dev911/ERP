"use client";
import { Eye, Paperclip, Pencil, Plus, Printer, ReceiptText, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { askConfirm } from "@/components/confirm";
import { DataTable, Modal, PageHeader, Pending, type Column } from "@/components/ui";
import { useAct, useGet } from "@/lib/query";
import { money, sumCents } from "@/lib/format";
import { plainNumber } from "@/lib/validation";
import { Attachments, CheckList, distinct, Filter, printDocument, Status, useRemove } from "../components";
import { arranged, choices, employeeChoices, title, todayIn, useCan, useHr, useMeta, useOptions } from "../lib";

interface Who { employee: string; employeeId: string; code: string; department: string; departmentId: string | null; team: string; teamId: string | null }
interface Expense extends Who { id: string; typeId: string; tagId: string | null; type: string; tag: string; date: string; amount: string; tax: string; total: string; notes: string | null; status: string }
interface Claim extends Who { id: string; managerId: string; manager: string; claimDate: string; remarks: string | null; status: string; total: string; lines: number }
interface Detail {
  id: string; status: string; claimDate: string; remarks: string | null; decidedByName: string | null; employee: string; manager: string; total: string;
  lines: { id: string; date: string; type: string; tag: string; notes: string | null; amount: string; tax: string; total: string; files: { id: string }[] }[];
}

const AMOUNT = /^\d{1,11}(\.\d{1,2})?$/;

function ExpenseForm({ expense, onClose }: { expense: Expense | null; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const meta = useMeta();
  const options = useOptions();
  const [value, setValue] = useState({
    employeeId: expense?.employeeId ?? "", typeId: expense?.typeId ?? "", tagId: expense?.tagId ?? "", date: expense?.date ?? todayIn(meta.data?.timeZone),
    amount: expense?.amount ?? "", tax: expense?.tax ?? "", notes: expense?.notes ?? "",
  });
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const amount = plainNumber(value.amount);
  const tax = plainNumber(value.tax);
  const problems = {
    employeeId: value.employeeId ? "" : "Select an employee.", typeId: value.typeId ? "" : "Select an expense type.", date: value.date ? "" : "Enter the date.",
    amount: AMOUNT.test(amount) && Number(amount) > 0 ? "" : "Enter an amount such as 500 or 500.50.", tax: !tax || AMOUNT.test(tax) ? "" : "Enter an amount.",
  };
  const set = (key: keyof typeof value, next: string) => setValue((v) => ({ ...v, [key]: next, ...(key === "typeId" ? { tagId: "" } : {}) }));
  const error = (key: keyof typeof problems) => tried && problems[key] ? <p className="error" role="alert">{problems[key]}</p> : null;
  const select = (key: "employeeId" | "typeId" | "tagId", label: string, list: { value: string; label: string }[], disabled = false) => (
    <label><span className="label">{label}</span>
      <select className="input" value={value[key]} disabled={disabled} onChange={(e) => set(key, e.target.value)}>
        <option value="">Select…</option>
        {list.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {key !== "tagId" && error(key)}
    </label>
  );
  const submit = async () => {
    setTried(true);
    if (Object.values(problems).some(Boolean)) return;
    setBusy(true);
    const done = await act(expense ? `${api}/expenses/${expense.id}` : `${api}/expenses`, expense ? "PUT" : "POST", { ...value, amount, tax }, "Expense saved.");
    if (done) onClose();
    else setBusy(false);
  };
  return (
    <Modal title={expense ? "Edit Expense" : "Add Expense"} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        {select("employeeId", "Employee *", employeeChoices(options.data, !expense), !!expense)}
        {select("typeId", "Expense Type *", choices(options.data?.expenseTypes))}
        {select("tagId", "Expense Tag", choices(options.data?.expenseTypes.find((t) => t.id === value.typeId)?.tags), !value.typeId)}
        <label><span className="label">Expense Date *</span><input className="input" type="date" value={value.date} onChange={(e) => set("date", e.target.value)} />{error("date")}</label>
        <label><span className="label">Amount *</span><input className="input" inputMode="decimal" value={value.amount} onChange={(e) => set("amount", e.target.value)} />{error("amount")}</label>
        <label><span className="label">Tax Amount</span><input className="input" inputMode="decimal" value={value.tax} onChange={(e) => set("tax", e.target.value)} />{error("tax")}</label>
        <p className="font-semibold sm:col-span-2">Total Amount: {AMOUNT.test(amount) && (!tax || AMOUNT.test(tax)) ? money(sumCents([amount, tax || "0"])) : "—"}</p>
        <label className="sm:col-span-2"><span className="label">Notes</span><textarea className="input" rows={2} maxLength={500} value={value.notes} onChange={(e) => set("notes", e.target.value)} /></label>
        {!options.data?.expenseTypes.length && <p className="muted sm:col-span-2">Add an expense type under Settings first.</p>}
        <p className="muted text-xs sm:col-span-2">Attach receipts from the list after saving.</p>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy} onClick={submit}>{busy ? "Saving…" : "Save"}</button>
        </div>
      </div>
    </Modal>
  );
}

function ClaimForm({ expenses, onClose }: { expenses: Expense[]; onClose: () => void }) {
  const { api } = useHr();
  const act = useAct();
  const options = useOptions();
  const [employeeId, setEmployee] = useState("");
  const [managerId, setManager] = useState("");
  const [ids, setIds] = useState<string[]>([]);
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState(false);
  const open = expenses.filter((e) => e.employeeId === employeeId && e.status === "PENDING");
  const chosen = open.filter((e) => ids.includes(e.id));
  return (
    <Modal title="Claim Expense" onClose={onClose}>
      <div className="space-y-3">
        <label className="block"><span className="label">Employee *</span>
          <select className="input" value={employeeId} onChange={(e) => {
            setEmployee(e.target.value);
            setIds([]);
            setManager(options.data?.employees.find((x) => x.id === e.target.value)?.expenseApproverId ?? "");
          }}>
            <option value="">Select…</option>
            {distinct(expenses.filter((e) => e.status === "PENDING"), (e) => e.employeeId, (e) => e.employee).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="block"><span className="label">Manager *</span>
          <select className="input" value={managerId} onChange={(e) => setManager(e.target.value)}>
            <option value="">Select…</option>
            {employeeChoices(options.data, true).filter((c) => c.value !== employeeId).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {employeeId && (
          <CheckList label="Expenses" value={ids} onChange={setIds}
            options={open.map((e) => ({ value: e.id, label: `${e.date} · ${e.type}${e.tag ? ` / ${e.tag}` : ""} · ${money(e.total)}` }))} />
        )}
        <p className="font-semibold">Total: {money(sumCents(chosen.map((e) => e.total)))}</p>
        <label className="block"><span className="label">Remarks</span><textarea className="input" rows={2} maxLength={250} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></label>
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy || !employeeId || !managerId || !ids.length} onClick={async () => {
            setBusy(true);
            if (await act(`${api}/claims`, "POST", { employeeId, managerId, expenseIds: ids, remarks }, "Claim submitted.")) onClose();
            else setBusy(false);
          }}>Submit Claim</button>
        </div>
      </div>
    </Modal>
  );
}

export function Expenses() {
  const { api } = useHr();
  const can = useCan();
  const meta = useMeta();
  const remove = useRemove();
  const list = useGet<Expense[]>(`${api}/expenses`);
  const [editing, setEditing] = useState<Expense | "new" | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [filesOf, setFilesOf] = useState<Expense | null>(null);
  const [filter, setFilter] = useState({ department: "", team: "", employee: "" });
  const set = (key: keyof typeof filter) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));
  const rows = list.data?.filter((r) =>
    (!filter.department || r.departmentId === filter.department) && (!filter.team || r.teamId === filter.team) && (!filter.employee || r.employeeId === filter.employee));
  const manage = can("expenses.manage");
  const all: (Column<Expense> & { key: string })[] = [
    { key: "employee", head: "Employee", cell: (r) => r.employee },
    { key: "department", head: "Department", cell: (r) => r.department || "—" },
    { key: "team", head: "Team", cell: (r) => r.team || "—" },
    { key: "type", head: "Expense Type", cell: (r) => r.type },
    { key: "tag", head: "Expense Tag", cell: (r) => r.tag || "—" },
    { key: "date", head: "Expense Date", cell: (r) => r.date },
    { key: "amount", head: "Amount", num: true, cell: (r) => money(r.amount) },
    { key: "tax", head: "Tax Amount", num: true, cell: (r) => money(r.tax) },
    { key: "total", head: "Total Amount", num: true, cell: (r) => money(r.total) },
    { key: "status", head: "Status", sort: (r) => r.status, cell: (r) => <Status value={r.status} /> },
  ];
  const shown = arranged(meta.data?.content, "expenses", all, (c) => c.key, (c, head) => ({ ...c, head }));
  return (
    <>
      <PageHeader title="Expense Detail">
        {manage && (
          <>
            <button className="btn" disabled={!list.data?.some((e) => e.status === "PENDING")} onClick={() => setClaiming(true)}><ReceiptText size={15} />Claim Expense</button>
            <button className="btn btn-primary" onClick={() => setEditing("new")}><Plus size={15} />Add Expense</button>
          </>
        )}
      </PageHeader>
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Filter label="Department" value={filter.department} onChange={set("department")} options={distinct(list.data, (r) => r.departmentId, (r) => r.department)} />
        <Filter label="Team" value={filter.team} onChange={set("team")} options={distinct(list.data, (r) => r.teamId, (r) => r.team)} />
        <Filter label="Employee" value={filter.employee} onChange={set("employee")} options={distinct(list.data, (r) => r.employeeId, (r) => r.employee)} />
      </div>
      <DataTable controls source={{ data: rows, error: list.error, isLoading: list.isLoading }} empty="No expenses yet." search={(r) => `${r.employee} ${r.type} ${r.tag} ${r.notes}`}
        columns={[...shown, { head: "Action", cell: (r) => (
          <div className="flex gap-1">
            <button className="btn" aria-label="Attachments" onClick={() => setFilesOf(r)}><Paperclip size={14} /></button>
            {manage && r.status === "PENDING" && (
              <>
                <button className="btn" aria-label="Edit" onClick={() => setEditing(r)}><Pencil size={14} /></button>
                <button className="btn btn-danger" aria-label="Delete" onClick={() => remove(`${api}/expenses/${r.id}`, "expense")}><Trash2 size={14} /></button>
              </>
            )}
          </div>
        ) }]} />
      {editing && <ExpenseForm expense={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {claiming && <ClaimForm expenses={list.data ?? []} onClose={() => setClaiming(false)} />}
      {filesOf && <Attachments ownerType="expense" ownerId={filesOf.id} canEdit={manage && filesOf.status === "PENDING"} onClose={() => setFilesOf(null)} />}
    </>
  );
}

function ClaimView({ id, onClose }: { id: string; onClose: () => void }) {
  const { api } = useHr();
  const can = useCan();
  const act = useAct();
  const detail = useGet<Detail>(`${api}/claims/${id}`, true, { fresh: true });
  const [filesOf, setFilesOf] = useState<string | null>(null);
  const data = detail.data;
  const run = (path: string, label: string, message: string, body?: object, danger = false) =>
    askConfirm({
      title: label, message, label, danger,
      run: async () => {
        const done = await act(`${api}/claims/${id}/${path}`, "POST", body, "Saved.");
        if (done) onClose();
        return done;
      },
    });
  // Where a claim can be sent back to from each step.
  const returns: [string, string][] = !data ? [] : data.status === "PAID" ? [["APPROVED", "Return to Approved"]]
    : data.status === "SUBMITTED" ? [["EXPENSES", "Return to Expense Detail"]] : [["EXPENSES", "Return to Expense Detail"], ["SUBMITTED", "Return to Submitted"]];
  return (
    <Modal title="Expense Claim" onClose={onClose} wide>
      {!data ? <Pending error={detail.error} /> : (
        <div className="space-y-3">
          <p>Employee: <b>{data.employee}</b> · Manager: <b>{data.manager}</b> · {data.claimDate} · <Status value={data.status} /></p>
          {data.remarks && <p className="muted">{data.remarks}</p>}
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>Date</th><th>Type</th><th>Tag</th><th>Note</th><th>Documents</th><th className="num">Amount</th><th className="num">Tax</th><th className="num">Total</th></tr></thead>
              <tbody>
                {data.lines.map((l) => (
                  <tr key={l.id}>
                    <td>{l.date}</td><td>{l.type}</td><td>{l.tag || "—"}</td><td>{l.notes ?? "—"}</td>
                    <td><button className="btn" aria-label="Documents" onClick={() => setFilesOf(l.id)}><Paperclip size={14} />{l.files.length}</button></td>
                    <td className="num">{money(l.amount)}</td><td className="num">{money(l.tax)}</td><td className="num">{money(l.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-right font-semibold">Claim total: {money(data.total)}</p>
          <button className="btn" onClick={() => printDocument(api, "claim", { claimId: id })}><Printer size={14} />Print</button>
          {can("claims.approve") && (
            <div className="flex flex-wrap justify-end gap-2">
              {returns.map(([to, label]) => <button key={to} className="btn" onClick={() => run("return", label, "Send this claim back?", { to })}>{label}</button>)}
              {data.status === "SUBMITTED" && (
                <>
                  <button className="btn btn-danger" onClick={() => run("reject", "Reject", "Reject this claim?", undefined, true)}>Reject</button>
                  <button className="btn btn-primary" onClick={() => run("approve", "Approve", `Approve ${money(data.total)} for ${data.employee}?`)}>Approve</button>
                </>
              )}
              {data.status === "APPROVED" && <button className="btn btn-primary" onClick={() => run("pay", "Mark as paid", `Record ${money(data.total)} as paid to ${data.employee}? This does not move any money.`)}>Mark as paid</button>}
            </div>
          )}
        </div>
      )}
      {filesOf && <Attachments ownerType="expense" ownerId={filesOf} canEdit={false} onClose={() => setFilesOf(null)} />}
    </Modal>
  );
}

export function Claims() {
  const { api } = useHr();
  const list = useGet<Claim[]>(`${api}/claims`);
  const [viewing, setViewing] = useState<string | null>(null);
  const [filter, setFilter] = useState({ department: "", team: "", employee: "", status: useSearchParams().get("status") ?? "" });
  const set = (key: keyof typeof filter) => (value: string) => setFilter((f) => ({ ...f, [key]: value }));
  const rows = list.data?.filter((r) =>
    (!filter.department || r.departmentId === filter.department) && (!filter.team || r.teamId === filter.team)
    && (!filter.employee || r.employeeId === filter.employee) && (!filter.status || r.status === filter.status));
  return (
    <>
      <PageHeader title="Expense Claim" hint="Claims are made from Expense Detail." />
      <div className="mb-3 flex flex-wrap items-end gap-2">
        <Filter label="Department" value={filter.department} onChange={set("department")} options={distinct(list.data, (r) => r.departmentId, (r) => r.department)} />
        <Filter label="Team" value={filter.team} onChange={set("team")} options={distinct(list.data, (r) => r.teamId, (r) => r.team)} />
        <Filter label="Employee" value={filter.employee} onChange={set("employee")} options={distinct(list.data, (r) => r.employeeId, (r) => r.employee)} />
        <Filter label="Status" value={filter.status} onChange={set("status")} options={["SUBMITTED", "APPROVED", "REJECTED", "PAID"].map((v) => ({ value: v, label: title(v) }))} />
      </div>
      <DataTable controls source={{ data: rows, error: list.error, isLoading: list.isLoading }} empty="No claims yet." search={(r) => `${r.employee} ${r.manager} ${r.remarks}`} columns={[
        { head: "Employee", cell: (r) => r.employee }, { head: "Department", cell: (r) => r.department || "—" }, { head: "Team", cell: (r) => r.team || "—" },
        { head: "Claim Date", cell: (r) => r.claimDate }, { head: "Remarks", cell: (r) => r.remarks ?? "—" },
        { head: "Total Amount", num: true, cell: (r) => money(r.total) }, { head: "Approver", cell: (r) => r.manager },
        { head: "Status", sort: (r) => r.status, cell: (r) => <Status value={r.status} /> },
        { head: "Action", cell: (r) => <button className="btn" aria-label={`View claim of ${r.employee}`} onClick={() => setViewing(r.id)}><Eye size={14} /></button> },
      ]} />
      {viewing && <ClaimView id={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
