import { memo, useCallback, useRef, useState } from "react";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, FieldError, RequiredNote } from "@/components/field";
import { Drafted, useSend } from "@/components/form";
import { Modal } from "@/components/ui";
import { fullName, today } from "@/lib/format";
import type { FormDraft } from "@/lib/use-draft";
import { serverErrors, useErrors } from "@/lib/use-errors";
import { problem } from "@/lib/validation";
import { useCompany, useList, type Employee, type Leave } from "../lib";

type Entry = { unpaidDays?: string; lateActual?: string };
interface Sheet { month: string; values: Record<string, Entry> }

export function RecordAttendance({ existing, onClose }: { existing: Leave[]; onClose: () => void }) {
  const { api } = useCompany();
  return (
    <Modal title="Record attendance" wide onClose={onClose}>
      <Drafted<Sheet> form={`${api}/leaves/new`} initial={{ month: today().slice(0, 7), values: {} }}>
        {(draft) => <Attendance draft={draft} existing={existing} onClose={onClose} />}
      </Drafted>
    </Modal>
  );
}

function Attendance({ draft, existing, onClose }: { draft: FormDraft<Sheet>; existing: Leave[]; onClose: () => void }) {
  const { api } = useCompany();
  const employees = useList<Employee>("employees");
  const send = useSend();
  const form = useRef<HTMLDivElement>(null);
  const [sheet, setSheet] = useState(draft.value);
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const { errors, check, show, clear } = useErrors();
  const { month, values } = sheet;
  const recorded = new Set(existing.filter((l) => l.month.startsWith(month)).map((l) => l.employeeId));
  const list = (employees.data ?? []).filter((e) => e.status === "ACTIVE" && !recorded.has(e.id));
  // The latest sheet, so `set` can stay the same function and untouched rows are not redrawn.
  const latest = useRef(sheet);
  const { save: keep } = draft;
  const change = useCallback((next: Sheet) => {
    latest.current = next;
    setSheet(next);
    keep(next);
  }, [keep]);
  const set = useCallback((id: string, key: keyof Entry, value: string) => {
    const { month, values } = latest.current;
    change({ month, values: { ...values, [id]: { ...values[id], [key]: value } } });
  }, [change]);

  const save = async () => {
    setFailure("");
    const filled = list.filter((e) => values[e.id]?.unpaidDays || values[e.id]?.lateActual);
    const ok = check({
      month: problem({ type: "month", required: true }, month),
      ...Object.fromEntries(filled.flatMap((e) => [
        [`unpaidDays.${e.id}`, problem({ type: "decimal", max: 31 }, values[e.id]!.unpaidDays)],
        [`lateActual.${e.id}`, problem({ type: "integer", max: 99 }, values[e.id]!.lateActual)],
      ])),
    }, form.current);
    if (!ok) return;
    if (!filled.length) return setFailure("Enter unpaid days or late arrivals for at least one employee.");
    const rows = filled.map((e) => ({ employeeId: e.id, unpaidDays: values[e.id]!.unpaidDays || "0", lateAllowed: e.lateAllowed, lateActual: values[e.id]!.lateActual || "0" }));
    setBusy(true);
    try {
      await send(`${api}/leaves`, "POST", { month, recordDate: today(), rows }, "Attendance saved.");
      draft.complete();
      onClose();
    } catch (e) {
      // "rows.2.lateActual" belongs to the third employee that was sent.
      const found = Object.fromEntries(Object.entries(serverErrors(e)).map(([field, message]) =>
        [field.replace(/^rows\.(\d+)\.(\w+)$/, (_, i, name) => `${name}.${filled[Number(i)]?.id}`), message]));
      if (Object.keys(found).length) show(found, form.current);
      else setFailure((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div ref={form}>
      <DraftNotice show={draft.restored} className="mb-3" onDiscard={() => { draft.discard(); latest.current = { month: today().slice(0, 7), values: {} }; setSheet(latest.current); clear(); }} />
      <Box id="month" label="Month" required error={errors.month} className="mb-3 w-48">
        <input type="month" className="input" value={month} onChange={(e) => change({ month: e.target.value, values })} {...controlProps("month", errors.month, true)} />
      </Box>
      <div className="max-h-96 overflow-auto">
        <table className="table">
          <thead><tr><th>Employee</th><th>Unpaid days</th><th>Late arrivals</th><th className="num">Allowed</th></tr></thead>
          <tbody>
            {list.map((e) => (
              <AttendanceRow key={e.id} employee={e} entry={values[e.id]} unpaidError={errors[`unpaidDays.${e.id}`]} lateError={errors[`lateActual.${e.id}`]} onChange={set} />
            ))}
          </tbody>
        </table>
        {!list.length && <p className="muted p-3">No active employees left to record for this month.</p>}
      </div>
      {failure && <p className="error" role="alert">{failure}</p>}
      <div className="mt-4 flex items-center justify-between">
        <RequiredNote />
        <button className="btn btn-primary" onClick={save} disabled={busy || !list.length}>{busy ? "Saving…" : "Save"}</button>
      </div>
    </div>
  );
}

const AttendanceRow = memo(function AttendanceRow({ employee: e, entry, unpaidError, lateError, onChange }: {
  employee: Employee; entry?: Entry; unpaidError?: string; lateError?: string; onChange: (id: string, key: keyof Entry, value: string) => void;
}) {
  const cell = (key: keyof Entry, label: string, error?: string) => {
    const id = `${key}.${e.id}`;
    return (
      <td>
        <input className="input !w-24" inputMode={key === "lateActual" ? "numeric" : "decimal"} aria-label={`${label} for ${fullName(e)}`}
          value={entry?.[key] ?? ""} onChange={(ev) => onChange(e.id, key, ev.target.value)} {...controlProps(id, error)} />
        <FieldError id={id} error={error} />
      </td>
    );
  };
  return (
    <tr>
      <td>{e.code} · {fullName(e)}</td>
      {cell("unpaidDays", "Unpaid days", unpaidError)}
      {cell("lateActual", "Late arrivals", lateError)}
      <td className="num">{e.lateAllowed}</td>
    </tr>
  );
});
