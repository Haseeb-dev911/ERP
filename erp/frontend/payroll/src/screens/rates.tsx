"use client";
import { askConfirm } from "@/components/confirm";
import { useState } from "react";
import { useFieldArray, useForm } from "react-hook-form";
import { DraftNotice } from "@/components/draft-notice";
import { Box, controlProps, RequiredNote } from "@/components/field";
import { Drafted, placeErrors, useAutosave, useSend } from "@/components/form";
import { PageHeader } from "@/components/ui";
import { focusFirstInvalid } from "@/lib/focus";
import { today, trim } from "@/lib/format";
import { useAct, useGet } from "@/lib/query";
import type { FormDraft } from "@/lib/use-draft";
import { plainNumber, problem, type Rules } from "@/lib/validation";
import { useCompany } from "../lib";

const STATUTORY = [
  ["eobiWageBase", "EOBI wage base (monthly)"], ["eobiEmployeeRate", "EOBI employee %"], ["eobiEmployerRate", "EOBI employer %"],
  ["pfEmployeeRate", "Provident fund employee % of basic"], ["pfEmployerRate", "Provident fund employer % of basic"],
  ["unpaidDayDivisor", "Days used to price one unpaid day (0 = days in the month)"],
] as const;
const SLAB = [["fromAmount", "Annual income from"], ["toAmount", "To (blank = no limit)"], ["fixedTax", "Fixed tax"], ["ratePercent", "% above 'from'"]] as const;
type Row = Record<string, string>;
const clean = (row: Row, keys: readonly (readonly [string, string])[]) => Object.fromEntries(keys.map(([k]) => [k, trim(row[k])]));
// The tax year runs July to June and is named after the year it starts.
const currentTaxYear = () => Number(today().slice(0, 4)) - (Number(today().slice(5, 7)) >= 7 ? 0 : 1);

export function Rates() {
  const { api } = useCompany();
  const act = useAct();
  const [version, setVersion] = useState(0);
  const [year, setYear] = useState(currentTaxYear);
  const statutory = useGet<Row>(`${api}/rates/statutory`, true, { fresh: true });
  const slabs = useGet<Row[]>(`${api}/rates/tax-slabs?taxYear=${year}`, true, { fresh: true });
  return (
    <>
      <PageHeader title="Tax & statutory rates" hint="New companies start with Pakistan figures. Check them against current notifications before paying anyone.">
        {(
          <button className="btn" onClick={() => askConfirm({
            title: "Load Pakistan defaults?",
            message: "Your tax slabs, EOBI settings and provincial social security are replaced. This cannot be undone.",
            label: "Replace rates",
            run: async () => {
              const ok = await act(`${api}/rates/pakistan-defaults`, "POST", undefined, "Pakistan rates loaded.");
              if (ok) setVersion((v) => v + 1);
              return ok;
            },
          })}>Load Pakistan defaults</button>
        )}
      </PageHeader>
      {statutory.data && statutory.isFetchedAfterMount ? (
        <Drafted<Row> key={version} form={`${api}/rates/statutory`} initial={clean({ ...statutory.data, unpaidDayDivisor: String(statutory.data.unpaidDayDivisor) }, STATUTORY) as Row}>
          {(draft, initial) => <Statutory draft={draft} initial={initial} />}
        </Drafted>
      ) : <p className="muted">{statutory.error?.message ?? "Loading…"}</p>}
      <div className="mt-6 mb-2 flex flex-wrap items-center gap-3">
        <h2 className="font-semibold">Income tax slabs</h2>
        <select className="input !w-52" aria-label="Tax year" value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {[-2, -1, 0, 1].map((d) => { const y = currentTaxYear() + d; return <option key={y} value={y}>July {y} – June {y + 1}</option>; })}
        </select>
      </div>
      {slabs.data && slabs.isFetchedAfterMount ? (
        <Drafted<SlabForm> key={`${year}-${version}`} form={`${api}/rates/tax-slabs/${year}`} initial={{ slabs: slabs.data.map((row) => clean(row, SLAB) as Row) }}>
          {(draft, initial) => <Slabs year={year} draft={draft} initial={initial} />}
        </Drafted>
      ) : <p className="muted">{slabs.error?.message ?? "Loading…"}</p>}
    </>
  );
}

const amountRule = (rules: Rules) => ({ validate: (v: unknown) => problem(rules, v) ?? true });
const statutoryRules = (name: string): Rules =>
  name === "unpaidDayDivisor" ? { type: "integer", required: true, max: 31 } : { type: "decimal", required: true, max: name.endsWith("Rate") ? 100 : undefined };

function Statutory({ draft, initial }: { draft: FormDraft<Row>; initial: Row }) {
  const { api } = useCompany();
  const send = useSend();
  const [failure, setFailure] = useState("");
  const { register, handleSubmit, setError, watch, reset, formState } = useForm<Row>({ defaultValues: draft.value, shouldFocusError: false });
  useAutosave(watch, draft.save);
  const submit = handleSubmit(async (values) => {
    setFailure("");
    try {
      await send(`${api}/rates/statutory`, "PUT", Object.fromEntries(Object.entries(values).map(([k, v]) => [k, plainNumber(v)])), "Rates saved.");
      draft.commit(values);
    } catch (e) {
      setFailure(placeErrors(e, setError));
      focusFirstInvalid();
    }
  }, () => focusFirstInvalid());
  return (
    <form noValidate onSubmit={submit} className="card grid max-w-3xl gap-3 p-5 sm:grid-cols-3">
      <DraftNotice show={draft.restored} outdated={draft.outdated} className="sm:col-span-3" onDiscard={() => { draft.discard(); reset(initial); }} />
      {STATUTORY.map(([name, label]) => {
        const error = formState.errors[name]?.message;
        return (
          <Box key={name} id={name} label={label} required error={error}>
            <input className="input" inputMode="decimal" {...register(name, amountRule(statutoryRules(name)))} {...controlProps(name, error, true)} />
          </Box>
        );
      })}
      {failure && <p className="error sm:col-span-3" role="alert">{failure}</p>}
      <RequiredNote className="self-center sm:col-span-2" />
      <div className="flex justify-end"><button className="btn btn-primary" disabled={formState.isSubmitting}>Save rates</button></div>
    </form>
  );
}

interface SlabForm { slabs: Row[] }

function Slabs({ year, draft, initial }: { year: number; draft: FormDraft<SlabForm>; initial: SlabForm }) {
  const { api } = useCompany();
  const send = useSend();
  const [failure, setFailure] = useState("");
  const { register, control, handleSubmit, setError, watch, reset, formState } = useForm<SlabForm>({ defaultValues: draft.value, shouldFocusError: false });
  const list = useFieldArray({ control, name: "slabs" });
  useAutosave(watch, draft.save);
  const submit = handleSubmit(async (values) => {
    setFailure("");
    const slabs = values.slabs.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, plainNumber(v)])));
    try {
      await send(`${api}/rates/tax-slabs`, "PUT", { taxYear: year, slabs }, "Tax slabs saved.");
      draft.commit(values);
    } catch (e) {
      setFailure(placeErrors(e, setError));
      focusFirstInvalid();
    }
  }, () => focusFirstInvalid());
  return (
    <form noValidate onSubmit={submit} className="card max-w-3xl space-y-2 p-5">
      <DraftNotice show={draft.restored} outdated={draft.outdated} onDiscard={() => { draft.discard(); reset(initial); }} />
      {!list.fields.length && <p className="muted">No slabs for this year. Income tax is not calculated until you add them.</p>}
      {list.fields.map((row, i) => (
        <div key={row.id} className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
          {SLAB.map(([name, label]) => {
            const path = `slabs.${i}.${name}` as const;
            const error = formState.errors.slabs?.[i]?.[name]?.message;
            const required = name !== "toAmount";
            return (
              <Box key={name} id={path} label={label} required={required} error={error}>
                <input className="input" inputMode="decimal" {...register(path, amountRule({ type: "decimal", required, max: name === "ratePercent" ? 100 : undefined }))}
                  {...controlProps(path, error, required)} />
              </Box>
            );
          })}
          <button type="button" className="btn btn-danger mt-[1.45rem]" onClick={() => list.remove(i)}>Remove</button>
        </div>
      ))}
      {failure && <p className="error" role="alert">{failure}</p>}
      {list.fields.length > 0 && <RequiredNote />}
      <div className="flex justify-between pt-2">
        <button type="button" className="btn" onClick={() => list.append({ fromAmount: "", toAmount: "", fixedTax: "0", ratePercent: "" })}>Add slab</button>
        <button className="btn btn-primary" disabled={formState.isSubmitting}>Save slabs</button>
      </div>
    </form>
  );
}
