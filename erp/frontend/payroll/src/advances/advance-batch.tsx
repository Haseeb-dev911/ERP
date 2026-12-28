import { useRef, useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, RequiredNote } from "@/components/field";
import { Drafted, placeErrors, useAutosave, useSend } from "@/components/form";
import { Modal } from "@/components/ui";
import { focusFirstInvalid } from "@/lib/focus";
import { fullName, today } from "@/lib/format";
import type { FormDraft } from "@/lib/use-draft";
import { plainNumber, problem, type Rules } from "@/lib/validation";
import { accountOptions, useCompany, useList, type Account, type Employee } from "../lib";

const emptyRow = { employeeId: "", accountId: "", amount: "", reference: "", description: "" };
const blank = () => ({ transactionDate: today(), payrollDate: today(), bankAccountId: "", rows: [emptyRow] });
type Batch = ReturnType<typeof blank>;
const rule = (rules: Rules) => ({ validate: (v: unknown) => problem(rules, v) ?? true });
const chosen = rule({ type: "select", required: true });
const dated = rule({ type: "date", required: true });

/** Several advances paid from one account on one day. */
export function AdvanceBatch({ onClose }: { onClose: () => void }) {
  const { api } = useCompany();
  return (
    <Modal title="New advances" wide onClose={onClose}>
      <Drafted form={`${api}/advances/new`} initial={blank()}>
        {(draft, initial) => <BatchForm draft={draft} initial={initial} onClose={onClose} />}
      </Drafted>
    </Modal>
  );
}

function BatchForm({ draft, initial, onClose }: { draft: FormDraft<Batch>; initial: Batch; onClose: () => void }) {
  const { api } = useCompany();
  const employees = useList<Employee>("employees");
  const accounts = useList<Account>("accounts");
  const send = useSend();
  const form = useRef<HTMLFormElement>(null);
  const [failure, setFailure] = useState("");
  const { register, control, handleSubmit, setError, watch, reset, formState } = useForm<Batch>({ defaultValues: draft.value, shouldFocusError: false });
  const list = useFieldArray({ control, name: "rows" });
  useAutosave(watch, draft.save);

  const submit = handleSubmit(async (values) => {
    setFailure("");
    try {
      await send(`${api}/advances`, "POST", { ...values, rows: values.rows.map((r) => ({ ...r, amount: plainNumber(r.amount) })) }, "Advances saved.");
      draft.complete();
      onClose();
    } catch (e) {
      setFailure(placeErrors(e, setError));
      focusFirstInvalid(form.current);
    }
  }, () => focusFirstInvalid(form.current));

  const errors = formState.errors;
  const select = (name: Parameters<typeof register>[0], label: string, error: string | undefined, opts: { value: string; label: string }[]) => (
    <Box id={name} label={label} required error={error} className="min-w-40 flex-1">
      <select key={opts.length} className="input" {...register(name, chosen)} {...controlProps(name, error, true)}>
        <option value="">Select…</option>
        {opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Box>
  );
  const input = (name: Parameters<typeof register>[0], label: string, error: string | undefined, rules: Rules, type = "text", className = "") => (
    <Box id={name} label={label} required={!!rules.required} error={error} className={className}>
      <input type={type} className="input" inputMode={rules.type === "money" ? "decimal" : undefined} {...register(name, rule(rules))} {...controlProps(name, error, !!rules.required)} />
    </Box>
  );
  return (
    <form ref={form} onSubmit={submit} noValidate className="space-y-3">
      <DraftNotice show={draft.restored} onDiscard={() => { draft.discard(); reset(initial); }} />
      <div className="flex flex-wrap items-start gap-3">
        <Box id="transactionDate" label="Paid on" required error={errors.transactionDate?.message}>
          <input type="date" className="input" {...register("transactionDate", dated)} {...controlProps("transactionDate", errors.transactionDate?.message, true)} />
        </Box>
        <Box id="payrollDate" label="Payroll date" required error={errors.payrollDate?.message}>
          <input type="date" className="input" {...register("payrollDate", dated)} {...controlProps("payrollDate", errors.payrollDate?.message, true)} />
        </Box>
        {select("bankAccountId", "Paid from", errors.bankAccountId?.message, accountOptions(accounts.data, true))}
      </div>
      {list.fields.map((row, i) => (
        <div key={row.id} className="flex flex-wrap items-start gap-2 border-t pt-3" style={{ borderColor: "var(--line)" }}>
          {select(`rows.${i}.employeeId`, "Employee", errors.rows?.[i]?.employeeId?.message, (employees.data ?? []).map((e) => ({ value: e.id, label: `${e.code} · ${fullName(e)}` })))}
          {select(`rows.${i}.accountId`, "Advance account", errors.rows?.[i]?.accountId?.message, accountOptions(accounts.data))}
          {input(`rows.${i}.amount`, "Amount (PKR)", errors.rows?.[i]?.amount?.message, { type: "money", required: true, positive: true }, "text", "w-32")}
          {input(`rows.${i}.reference`, "Reference", errors.rows?.[i]?.reference?.message, {}, "text", "w-28")}
          <button type="button" className="btn btn-danger mt-[1.45rem]" disabled={list.fields.length === 1} onClick={() => list.remove(i)}>Remove</button>
        </div>
      ))}
      {failure && <p className="error" role="alert">{failure}</p>}
      <RequiredNote />
      <div className="flex justify-between">
        <button type="button" className="btn" onClick={() => list.append(emptyRow)}>Add row</button>
        <button className="btn btn-primary" disabled={formState.isSubmitting}>Save advances</button>
      </div>
    </form>
  );
}
